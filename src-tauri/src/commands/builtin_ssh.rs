//! One-shot SFTP over the system OpenSSH client. The existing russh transport stays disabled.
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;
use std::time::Duration;

use rustix::process::{kill_process_group, Pid, Signal};
use tauri::{AppHandle, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::oneshot;

const SSH_FEATURE: &str = "sidex.features.remoteSsh";
const TEXT_LIMIT: u64 = 1024 * 1024;
const OUTPUT_LIMIT: u64 = 128 * 1024;

#[derive(Default)]
pub struct BuiltinSshState(Mutex<Option<Option<oneshot::Sender<()>>>>);

struct Operation<'a> {
    state: &'a BuiltinSshState,
    app: &'a AppHandle,
    cancelled: oneshot::Receiver<()>,
}

impl BuiltinSshState {
    fn start<'a>(&'a self, app: &'a AppHandle) -> Result<Operation<'a>, String> {
        super::settings::require_user_feature(app, SSH_FEATURE)?;
        let mut active = self.0.lock().map_err(|error| error.to_string())?;
        if active.is_some() {
            return Err("an SFTP request is already running".to_string());
        }
        let (send, cancelled) = oneshot::channel();
        *active = Some(Some(send));
        Ok(Operation { state: self, app, cancelled })
    }
}

impl Drop for Operation<'_> {
    fn drop(&mut self) {
        if let Ok(mut active) = self.state.0.lock() {
            *active = None;
        }
    }
}

#[tauri::command]
pub fn builtin_ssh_cancel(state: State<'_, BuiltinSshState>) -> Result<(), String> {
    let mut active = state.0.lock().map_err(|error| error.to_string())?;
    if let Some(send) = active.as_mut().and_then(Option::take) {
        let _ = send.send(());
    }
    Ok(())
}

fn valid_alias(alias: &str) -> bool {
    !alias.is_empty()
        && alias.len() <= 253
        && !alias.starts_with('-')
        && alias.bytes().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, b'.' | b'_' | b'-'))
}

fn aliases(config: &str) -> Vec<String> {
    let mut aliases = Vec::new();
    for line in config.lines() {
        let line = line.split('#').next().unwrap_or_default();
        let mut parts = line.split(|ch: char| ch.is_whitespace() || ch == '=').filter(|s| !s.is_empty());
        if parts.next().is_some_and(|key| key.eq_ignore_ascii_case("host")) {
            aliases.extend(parts.filter(|alias| valid_alias(alias)).map(str::to_owned));
        }
    }
    aliases.sort_unstable();
    aliases.dedup();
    aliases
}

fn ssh_config() -> Result<PathBuf, String> {
    Ok(dirs::home_dir().ok_or("no home folder")?.join(".ssh").join("config"))
}

#[tauri::command]
pub fn builtin_ssh_aliases(app: AppHandle) -> Result<Vec<String>, String> {
    super::settings::require_user_feature(&app, SSH_FEATURE)?;
    user_aliases()
}

fn user_aliases() -> Result<Vec<String>, String> {
    let config = std::fs::read_to_string(ssh_config()?).map_err(|error| error.to_string())?;
    Ok(aliases(&config))
}

fn confirm_alias(alias: &str) -> Result<(), String> {
    if !valid_alias(alias) || !user_aliases()?.iter().any(|entry| entry.eq_ignore_ascii_case(alias)) {
        return Err("choose an explicit Host alias from the user SSH configuration".to_string());
    }
    Ok(())
}

fn quoted_path(path: &str) -> Result<String, String> {
    if !path.starts_with('/') || path.len() > 4096 || path.chars().any(|ch|
        ch.is_control() || matches!(ch, '"' | '\\' | '*' | '?' | '[' | ']' | '{' | '}'))
    {
        return Err("expected an absolute SFTP path without glob or control characters".to_string());
    }
    Ok(format!("\"{path}\""))
}

const SSH_OPTIONS: &[&str] = &[
    "-oStrictHostKeyChecking=yes",
    "-oBatchMode=yes",
    "-oAddKeysToAgent=no",
    "-oNoHostAuthenticationForLocalhost=no",
    "-oCheckHostIP=no",
    "-oUpdateHostKeys=no",
    "-oVerifyHostKeyDNS=no",
    "-oKnownHostsCommand=none",
    "-oControlMaster=no",
    "-oControlPath=none",
    "-oControlPersist=no",
    "-oPermitLocalCommand=no",
    "-oRemoteCommand=none",
    "-oForkAfterAuthentication=no",
    "-oClearAllForwardings=yes",
    "-oForwardAgent=no",
    "-oForwardX11=no",
    "-oTunnel=no",
    "-oProxyCommand=none",
    "-oProxyJump=none",
    "-oConnectTimeout=10",
];

fn sftp_command(alias: &str, config: &Path, home: &Path) -> tokio::process::Command {
    let mut command = tokio::process::Command::new("/usr/bin/sftp");
    command
        .args(["-q", "-b", "-", "-S", "/usr/bin/ssh", "-F"])
        .arg(config)
        .args(SSH_OPTIONS)
        .arg(alias)
        .current_dir(home)
        .env_remove("LC_ALL")
        .env("LC_TIME", "C")
        .process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    command
}

struct SftpChild(tokio::process::Child);

impl SftpChild {
    fn terminate(&mut self) {
        // The unreaped child owns the fresh process group from process_group(0).
        // An already reaped child has no id and must never be signalled.
        let group = self.0.id().and_then(|id| i32::try_from(id).ok()).and_then(Pid::from_raw);
        if let Some(group) = group {
            if kill_process_group(group, Signal::KILL).is_err() {
                let _ = self.0.start_kill();
            }
        }
    }
}

impl Drop for SftpChild {
    fn drop(&mut self) {
        self.terminate();
    }
}

impl Operation<'_> {
    async fn batch(&mut self, alias: &str, commands: &str) -> Result<String, String> {
        let mut child = {
            let active = self.state.0.lock().map_err(|error| error.to_string())?;
            if !active.as_ref().is_some_and(Option::is_some) {
                return Err("SFTP request cancelled".to_string());
            }
            super::settings::require_user_feature(self.app, SSH_FEATURE)?;
            let home = dirs::home_dir().ok_or("no home folder")?;
            let child = sftp_command(alias, &ssh_config()?, &home)
                .spawn()
                .map_err(|error| error.to_string())?;
            SftpChild(child)
        };
        let mut input = child.0.stdin.take().ok_or("missing SFTP input pipe")?;
        let stdout = child.0.stdout.take().ok_or("missing SFTP output pipe")?;

        let result = {
            let transfer = async {
                input.write_all(commands.as_bytes()).await.map_err(|error| error.to_string())?;
                drop(input);
                let mut stdout = stdout.take(OUTPUT_LIMIT + 1);
                let mut output = Vec::new();
                stdout.read_to_end(&mut output).await.map_err(|error| error.to_string())?;
                if output.len() as u64 > OUTPUT_LIMIT {
                    return Err("SFTP output is too large".to_string());
                }
                if !child.0.wait().await.map_err(|error| error.to_string())?.success() {
                    return Err("SFTP request failed. Check host keys, credentials and remote permissions.".to_string());
                }
                String::from_utf8(output).map_err(|_| "SFTP output is not UTF-8".to_string())
            };
            tokio::select! {
                biased;
                _ = &mut self.cancelled => Err("SFTP request cancelled".to_string()),
                result = tokio::time::timeout(Duration::from_secs(30), transfer) => {
                    result.unwrap_or_else(|_| Err("SFTP request timed out".to_string()))
                }
            }
        };
        if result.is_err() {
            child.terminate();
            let _ = child.0.wait().await;
        }
        result
    }

    async fn regular_file(&mut self, alias: &str, path: &str) -> Result<RemoteEntry, String> {
        quoted_path(path)?;
        let (directory, name) = path.rsplit_once('/').ok_or("expected an absolute remote path")?;
        let directory = if directory.is_empty() { "/" } else { directory };
        let listing = self.batch(alias, &format!("@cd {}\n@ls -lan\n", quoted_path(directory)?)).await?;
        listing.lines().filter_map(parse_entry).find(|entry| {
            entry.name == name && !entry.directory && entry.size <= TEXT_LIMIT
        }).ok_or_else(|| "select a regular remote file no larger than 1 MiB".to_string())
    }

    async fn download(
        &mut self,
        alias: &str,
        path: &str,
        destination: &Path,
    ) -> Result<(String, u32), String> {
        let entry = self.regular_file(alias, path).await?;
        let local = quoted_path(destination.to_str().ok_or("temporary path is not UTF-8")?)?;
        // The destination is already a private tempfile. Never copy a remote
        // executable bit or other remote mode onto a local file.
        self.batch(alias, &format!("@get {} {local}\n", quoted_path(path)?)).await?;
        use std::io::Read;
        let mut contents = Vec::new();
        std::fs::File::open(destination).map_err(|error| error.to_string())?
            .take(TEXT_LIMIT + 1).read_to_end(&mut contents).map_err(|error| error.to_string())?;
        if contents.len() as u64 > TEXT_LIMIT || contents.contains(&0) {
            return Err("select a UTF-8 text file no larger than 1 MiB".to_string());
        }
        let contents = String::from_utf8(contents).map_err(|_| "remote file is not UTF-8".to_string())?;
        Ok((contents, entry.permissions))
    }
}

#[derive(serde::Serialize)]
pub struct RemoteEntry {
    name: String,
    directory: bool,
    #[serde(skip)]
    size: u64,
    #[serde(skip)]
    permissions: u32,
}

fn parse_entry(mut line: &str) -> Option<RemoteEntry> {
    let directory = match line.as_bytes().first()? {
        b'd' => true,
        b'-' => false,
        _ => return None,
    };
    let mut fields = line.split_whitespace();
    let mut permissions = 0;
    let modes = fields.next()?.as_bytes().get(1..10)?;
    for (bit, expected) in modes.iter().copied().zip(*b"rwxrwxrwx") {
        permissions <<= 1;
        permissions |= match (bit, expected) {
            (b'-', _) | (b'S' | b'T', b'x') => 0,
            (b's' | b't', b'x') => 1,
            _ if bit == expected => 1,
            _ => return None,
        };
    }
    let size = fields.nth(3)?.parse().ok()?;
    // OpenSSH prints one separator after the time/year. Keep spaces that
    // actually belong to the filename.
    for _ in 0..7 {
        let end = line.find(char::is_whitespace)?;
        line = line[end..].trim_start();
    }
    let (_, line) = line.split_once(' ')?;
    if line.is_empty() || matches!(line, "." | "..") || line.contains('/') || quoted_path(&format!("/{line}")).is_err() {
        return None;
    }
    Some(RemoteEntry { name: line.to_owned(), directory, size, permissions })
}

#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub async fn builtin_ssh_list(
    app: AppHandle,
    state: State<'_, BuiltinSshState>,
    alias: String,
    folder: String,
) -> Result<Vec<RemoteEntry>, String> {
    let mut operation = state.start(&app)?;
    confirm_alias(&alias)?;
    let folder = quoted_path(&folder)?;
    let output = operation.batch(&alias, &format!("@cd {folder}\n@ls -ln\n")).await?;
    Ok(output.lines().filter_map(parse_entry).collect())
}

#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub async fn builtin_ssh_read(
    app: AppHandle,
    state: State<'_, BuiltinSshState>,
    alias: String,
    path: String,
) -> Result<String, String> {
    let mut operation = state.start(&app)?;
    confirm_alias(&alias)?;
    let temp = tempfile::tempdir().map_err(|error| error.to_string())?;
    let local = tempfile::NamedTempFile::new_in(temp.path()).map_err(|error| error.to_string())?;
    operation.download(&alias, &path, local.path()).await.map(|(contents, _)| contents)
}

#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub async fn builtin_ssh_save(
    app: AppHandle,
    state: State<'_, BuiltinSshState>,
    alias: String,
    path: String,
    original: String,
    contents: String,
) -> Result<(), String> {
    let mut operation = state.start(&app)?;
    confirm_alias(&alias)?;
    if contents.len() as u64 > TEXT_LIMIT || original.len() as u64 > TEXT_LIMIT || contents.contains('\0') {
        return Err("select a UTF-8 text file no larger than 1 MiB".to_string());
    }
    let temp = tempfile::tempdir().map_err(|error| error.to_string())?;
    let local_file = tempfile::NamedTempFile::new_in(temp.path()).map_err(|error| error.to_string())?;
    let local_path = local_file.path();
    let (previous, permissions) = operation.download(&alias, &path, local_path).await?;
    if previous != original {
        return Err("the remote file changed; reopen it before saving".to_string());
    }
    std::fs::write(local_path, contents).map_err(|error| error.to_string())?;

    let (directory, _) = path.rsplit_once('/').ok_or("expected an absolute remote path")?;
    let staging = quoted_path(&format!("{directory}/.sidex-{}.tmp", uuid::Uuid::new_v4()))?;
    let local = quoted_path(local_path.to_str().ok_or("temporary path is not UTF-8")?)?;
    let target = quoted_path(&path)?;
    // Restore ordinary permissions only on the completed remote staging file.
    // OpenSSH uses posix-rename when available. A server may reject replacement.
    let batch = format!(
        "@put -f {local} {staging}\n@chmod {permissions:o} {staging}\n@rename {staging} {target}\n"
    );
    operation.batch(&alias, &batch).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_explicit_aliases_and_absolute_paths() {
        assert_eq!(aliases("Host blog backup.local\n  HostName example.invalid\nHost *\nHost=lab"), ["backup.local", "blog", "lab"]);
        assert_eq!(quoted_path("/blog/new post.md").unwrap(), "\"/blog/new post.md\"");
        assert!(quoted_path("post.md").is_err());
        assert!(quoted_path("/blog/*.md").is_err());
        assert!(quoted_path("/blog/line\nbreak").is_err());
        let command = sftp_command("blog", Path::new("/test/user config"), Path::new("/test"));
        let command = command.as_std();
        assert_eq!(command.get_program(), "/usr/bin/sftp");
        let args: Vec<_> = command.get_args().collect();
        assert_eq!(args[4], "/usr/bin/ssh");
        assert_eq!(args[6], "/test/user config");
        assert!(args.iter().any(|arg| *arg == "-oStrictHostKeyChecking=yes"));
        assert!(args.iter().any(|arg| *arg == "-oControlPath=none"));
        assert_eq!(args.last().unwrap().to_str(), Some("blog"));
    }

    #[test]
    fn lists_regular_files_and_directories_only() {
        let file = parse_entry("-rw-r--r--  1 501 20 41 Dec 13 10:20 new post.md").unwrap();
        assert_eq!(file.name, "new post.md");
        assert!(!file.directory);
        assert_eq!(file.permissions, 0o644);
        let file = parse_entry("-rwxr-sr--  1 501 20 41 Dec 13 10:20  draft.md").unwrap();
        assert_eq!(file.name, " draft.md");
        assert_eq!(file.permissions, 0o754);
        assert!(parse_entry("drwx------  1 501 20 0 Dec 13 2025 drafts").unwrap().directory);
        assert!(parse_entry("lrwxr-xr-x  1 501 20 0 Dec 13 2025 link").is_none());
    }

    #[tokio::test]
    async fn terminating_the_owned_group_leaves_an_unrelated_process_running() {
        let sleeper = || {
            tokio::process::Command::new("/bin/sleep")
                .arg("15")
                .process_group(0)
                .kill_on_drop(true)
                .spawn()
                .unwrap()
        };
        let mut owned = SftpChild(sleeper());
        let mut unrelated = sleeper();
        owned.terminate();
        let status = tokio::time::timeout(Duration::from_secs(3), owned.0.wait())
            .await.unwrap().unwrap();
        assert!(!status.success());
        assert!(unrelated.try_wait().unwrap().is_none());
        unrelated.kill().await.unwrap();
    }
}
