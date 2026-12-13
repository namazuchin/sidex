# Apple Silicon 運用メモ

## 初期状態と任意機能

文章編集、エクスプローラー、Git、ローカル PTY、内蔵 Markdown プレビューは独立して使う。
内蔵言語の宣言的な文法・スニペット・テーマを保持する。通常のファイル監視も保持する。
共用 TypeScript の browser/URI/shell 判定、遠隔 OS のプロトコル定義、Cargo の他ターゲット用
推移エントリは、共通コード・解決器の整合性や将来の修正比較のため残す。

既存の SideX ユーザー設定 JSON（`~/Library/Application Support/SideX/UserData/User/settings.json`）に次の任意キーを追加できる。値は JSON boolean。
ワークスペース設定からの有効化を防ぐため、起動時に Rust 側でユーザー層だけを読む。
変更を反映するときはアプリを終了し再起動する。

| 設定 | 既定 | 有効時 |
| --- | --- | --- |
| `sidex.ai.enabled` | OFF | ローカル AI サーバーを監督して起動し、チャットと補完を利用できる。任意の AI 機能なので常用の文章編集には不要。 |
| `sidex.extensions.enabled` | OFF | Node 拡張ホストと Web Worker 拡張を利用できる。Wasmtime の Engine/Linker は最初の WASM モジュールのロード時に構築する。 |
| `sidex.indexing.autoIndex` | OFF | AI 有効時に限り、既存チャットのコンテキストインデックス、ファイル監視と再索引タイマーを開始する。 |

OFF で起動した場合は Node 拡張ホスト、Web Worker 拡張ホスト、AI サーバーと watchdog、
AI 自動索引を開始しない。明示的なインデックス操作や通常のファイル監視は利用できる。
ステータスバーの 500 ms ポーリングを削除し、既存の表示変更イベントを購読する。
起動条件はソースで照合済み。実プロセスは未計測。拡張を有効にする前に
[依存の残件](security-review-2026-12-13.md#依存関係)を確認すること。

SideX 内蔵 SSH はホスト鍵検証を実装できるまで停止中。ローカル PTY や Git から
macOS に設定済みの OpenSSH を使う操作はこれまでどおり。SideX の設定や秘密鍵を移行する作業は不要。

## ビルドと通常操作の検証

低空き容量のホストでは最初と最後に `df -k .` を確認する。Actions を使う場合は
フォークの `Build Check` と `Tests` を選ぶ。両者は `macos-15`（Apple Silicon）、
`aarch64-apple-darwin`、Cargo 並列度 2。フォークの Actions はこの 2 本のみ。
公開用 workflow と updater artifact 設定は削除済み。アプリは自動更新フィードを構成せず、
環境変数による上書きも受け付けない。ローカルで `npm run tauri build -- --target
aarch64-apple-darwin --bundles app` を実行する構成を保持する。
[GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)

```sh
npm ci --ignore-scripts
npm run test:security
node --experimental-strip-types --test src/vs/workbench/contrib/sidexChat/browser/test/localServer.test.ts
npm audit --omit=dev
npm audit
npm exec -- tsc --noEmit
cargo audit --file Cargo.lock
CARGO_BUILD_JOBS=2 cargo check --locked --manifest-path src-tauri/Cargo.toml --target aarch64-apple-darwin
CARGO_BUILD_JOBS=2 cargo test --locked --target aarch64-apple-darwin -p sidex-remote ssh_connect_is_disabled_before_opening_transport
git diff --check
```

手元で未署名の ARM smoke が可能なら、テスト専用のローカルフォルダで Markdown を開いて
編集・保存し、隣接ディレクトリの普通の画像をプレビューする。別の Markdown に切り替えて
それぞれの画像が更新されることを確認する。Git の状態・差分表示と、PTY の新規起動・再起動で
`pwd` が成功することを確認する。制限モードのまま PTY 起動を拒否した場合は子プロセスが
作られないことを確認する。AI と拡張を OFF にしたコールド起動で、関連 helper・Web Worker と
AI の監視を起動しないことを確認する。SSH 検証は無通信のユニットテストに限定する。

## 8 GB 実測

同一の MacBook Neo、同じ macOS ビルド、同じローカルフォルダ、同じウィンドウ数と操作順で比較する。
VS Code でもサードパーティ拡張と AI を OFF にする。両アプリの展開済みビルドを使い、
コールド起動直後、安定後のアイドル、文章編集・プレビュー・PTY を同じ時間幅で採取する。
各アプリに帰属する WKWebView WebContent/Networking/GPU または Chromium helper と
拡張・ターミナルプロセスを含めて CPU とメモリ（指標名と単位）を記録する。
共有プロセスで帰属を分離できない場合はその扱いを明記する。今回、Neo 実測は行っていない。
