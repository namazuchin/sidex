# SideX fork

- Work on `namazuchin/sidex` only. Confirm the worktree and `origin` before
  writing or committing. Read upstream source and advisories for comparison.
  Never push to, open PRs or issues on, or contact `Sidenai/sidex`,
  `microsoft/vscode`, or other upstream projects. Follow the current user's
  authorization for actions on the fork.
- Target only Apple Silicon macOS (`aarch64-apple-darwin`), including the 8 GB
  MacBook Neo. Use Tauri and the system WKWebView. Keep Electron and bundled
  Chromium out of the application.
- Compare SideX and VS Code on the same machine with identical files, settings,
  workload, sampling windows, and optional-feature configuration. Count WebView,
  renderer, GPU, and helper processes as well as the app process.
- Keep extensions and AI off by default. Optional features must be independently
  switchable. Start their runtime, process, and watchers only when enabled and
  needed. Stop their processes, timers, and watchers when switched off, including
  on app exit for settings that require a restart.
- Use normal-operation and safe boundary tests for security changes. Keep
  exploit reproductions, payloads, credentials, and local user data out of the repo.
- See [operations](docs/apple-silicon-operations.md) for checks and
  [the security review](docs/security-review-2026-12-13.md) for the backport scope.
