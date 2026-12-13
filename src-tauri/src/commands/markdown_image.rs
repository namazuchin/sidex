use image::{codecs::png::PngEncoder, ExtendedColorType, ImageEncoder};
use rustix::fs::{open, openat, unlinkat, AtFlags, Mode, OFlags};
use std::fs::{self, File};
use std::os::fd::OwnedFd;
use std::path::{Component, Path};

fn open_directory(path: &Path) -> Result<OwnedFd, String> {
    let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let mut fd = open("/", flags, Mode::empty()).map_err(|error| error.to_string())?;
    for component in path.components() {
        match component {
            Component::RootDir => {}
            Component::Normal(name) => {
                fd = openat(&fd, name, flags, Mode::empty()).map_err(|error| error.to_string())?;
            }
            _ => return Err("invalid destination".to_string()),
        }
    }
    Ok(fd)
}

fn destination_directory(workspace: &Path, document: &Path) -> Result<OwnedFd, String> {
    if !workspace.is_absolute() || !document.is_absolute() {
        return Err("expected absolute local paths".to_string());
    }
    let extension = document.extension().and_then(std::ffi::OsStr::to_str);
    if !extension.is_some_and(|ext| ext.eq_ignore_ascii_case("md") || ext.eq_ignore_ascii_case("markdown")) {
        return Err("expected a Markdown document".to_string());
    }

    let root = fs::canonicalize(workspace).map_err(|error| error.to_string())?;
    let parent = fs::canonicalize(document.parent().ok_or("document has no parent")?)
        .map_err(|error| error.to_string())?;
    if !parent.starts_with(root) {
        return Err("document is outside the workspace".to_string());
    }

    let directory = open_directory(&parent)?;
    let document_fd = openat(
        &directory,
        document.file_name().ok_or("invalid document name")?,
        OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
        Mode::empty(),
    )
    .map_err(|error| error.to_string())?;
    let file = File::from(document_fd);
    if !file.metadata().map_err(|error| error.to_string())?.is_file() {
        return Err("document is not a regular file".to_string());
    }
    Ok(directory)
}

#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub fn paste_markdown_image(
    app: tauri::AppHandle,
    workspace: String,
    document: String,
) -> Result<String, String> {
    super::settings::require_user_feature(&app, "sidex.features.pasteImage")?;
    let directory = destination_directory(Path::new(&workspace), Path::new(&document))?;
    let mut clipboard = arboard::Clipboard::new().map_err(|error| error.to_string())?;
    let image = clipboard.get_image().map_err(|error| error.to_string())?;
    let size = image
        .width
        .checked_mul(image.height)
        .and_then(|pixels| pixels.checked_mul(4))
        .ok_or("image is too large")?;
    if size == 0 || size > 32 * 1024 * 1024 || size != image.bytes.len() {
        return Err("invalid or oversized clipboard image".to_string());
    }
    let width = u32::try_from(image.width).map_err(|error| error.to_string())?;
    let height = u32::try_from(image.height).map_err(|error| error.to_string())?;
    super::settings::require_user_feature(&app, "sidex.features.pasteImage")?;
    let filename = format!("image-{}.png", uuid::Uuid::new_v4());
    let fd = openat(
        &directory,
        filename.as_str(),
        OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC,
        Mode::RUSR | Mode::WUSR,
    )
    .map_err(|error| error.to_string())?;
    let mut file = File::from(fd);
    let result = PngEncoder::new(&mut file)
        .write_image(&image.bytes, width, height, ExtendedColorType::Rgba8)
        .map_err(|error| error.to_string())
        .and_then(|()| file.sync_all().map_err(|error| error.to_string()));
    if let Err(error) = result {
        let _ = unlinkat(&directory, filename.as_str(), AtFlags::empty());
        return Err(error);
    }
    Ok(filename)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_workspace_and_rejects_linked_documents() {
        let root = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let draft = root.path().join("draft.md");
        let outside = other.path().join("draft.md");
        fs::write(&draft, "# Draft").unwrap();
        fs::write(&outside, "# Outside").unwrap();

        assert!(destination_directory(root.path(), &draft).is_ok());
        assert!(destination_directory(root.path(), &outside).is_err());

        let linked = root.path().join("linked.md");
        std::os::unix::fs::symlink(&outside, &linked).unwrap();
        assert!(destination_directory(root.path(), &linked).is_err());

        let linked_dir = root.path().join("linked-dir");
        std::os::unix::fs::symlink(other.path(), &linked_dir).unwrap();
        assert!(destination_directory(root.path(), &linked_dir.join("draft.md")).is_err());
        assert_eq!(fs::read_to_string(outside).unwrap(), "# Outside");
    }
}
