# SideX セキュリティ確認

確認日 2026-12-13 JST。起点は `namazuchin/sidex` の `ad978652`（2026-08-26 のローカル AI 更新）。
直前は `05d0710a`（2026-07-01）で、同日の `3c463e66` と `d4035a41` が独自 Markdown
プレビューを導入・修正している。

## 収録ソースの由来

`ce6ab2d6`（2026-03-31）が `src/vs` のインポート。インポート時の
`configurationModels.ts` と `terminalInstance.ts` を VS Code の公開タグ `1.114.0`
（`e7fb5e96c0730b9deb70b33781f98e2f35975036`、2026-04-01）と比較し、比較した
非空行の空白正規化後に両ファイルが一致した。terminal は `1.107.0` と一致しなかった。
`range.ts` は複数タグで一致し、単独では版を特定できない。
土台は **1.114.0 近傍** と判断する。インポートの正確な上流 commit は未確定。
[1.114 の公式リリース](https://code.visualstudio.com/updates/v1_114) ·
[1.114.0 の公開タグ](https://github.com/microsoft/vscode/tree/1.114.0)

`src/main.ts` の product version `1.110.0` は互換用表示。ルート・Tauri の
`0.1.3` は SideX のバージョン、`monaco-editor` の npm 版は別パッケージ。
`scripts/setup-extensions.sh` の `1.115.0` は、ローカル Code がない場合に
取得する拡張素材だけの版。ローカル Code からコピーする場合はそのインストールの版に依存する。

配布設定上のデスクトップは Tauri 2 / Wry / システム WKWebView。
`src-tauri/tauri.conf.json` の bundle はフロントエンド dist、拡張ホスト素材、
シェル統合を収録する。Electron バイナリ・Chromium・Node ランタイムを配布宣言に含めない。
Node を使うのは opt-in の独自 CJS 子プロセス。
`resolve_node_runtime` は明示指定や既存の開発用同梱候補を確認し、標準の bundle 設定ではシステム Node を利用する。
シェルは Rust PTY、Markdown は SideX 独自の marked ベース WebView。
実際の未署名 .app の中身、稼働 Chromium/WebView のプロセス、利用者が導入した任意の Node 拡張は
今回未検証。OS 提供の WKWebView は macOS の更新範囲に属する。

## 2026-08-26 から 2026-12-13 の比較

[公式アーカイブ](https://code.visualstudio.com/updates/archive) の
[1.135（8/26）](https://code.visualstudio.com/updates/v1_135) から
[1.150（12/09）](https://code.visualstudio.com/updates/v1_150) まで。
security issues が明記されたリリースは
[1.136.2](https://code.visualstudio.com/updates/v1_136)、
[1.141.1](https://code.visualstudio.com/updates/v1_141)、
[1.145.3](https://code.visualstudio.com/updates/v1_145)、
[1.149.1](https://code.visualstudio.com/updates/v1_149)。
[Microsoft GitHub Security Advisories](https://github.com/microsoft/vscode/security) の
[公式 API](https://api.github.com/repos/microsoft/vscode/security-advisories?per_page=100) から
公開日で 43 件（9/08 に 11、10/13 に 11、11/10 に 16、12/08 に 5）を抽出。
CVE リンクは [MSRC Security Update Guide](https://msrc.microsoft.com/update-guide)。
「非該当」は表の特定経路についての判断。

| 日付 / 上流修正版 | 公式告知 / MSRC | 修正対象 | SideX 判定・根拠・対処と検証 |
| --- | --- | --- | --- |
| 2026-12-08 / 1.149.1 | [GHSA-r9cv-jv78-67q5](https://github.com/microsoft/vscode/security/advisories/GHSA-r9cv-jv78-67q5) · [CVE-2026-145694](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-145694) | Information Disclosure via Unescaped Filename in Markdown Preview Error Page | **非該当・同面強化**。SideX 内蔵 Markdown は欠損モデルで描画を終了し、上流拡張のエラー HTML を生成しない。プレビューには HTML サニタイザーと CSP を追加。WKWebView の実描画は未検証。 |
| 2026-12-08 / 1.149.1 | [GHSA-x468-fqwv-r2vp](https://github.com/microsoft/vscode/security/advisories/GHSA-x468-fqwv-r2vp) · [CVE-2026-139931](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-139931) | Remote Code Execution via Untrusted Shell Environment in Terminal Suggestions | **非該当・配布確認待ち**。上流 Node 端末補完拡張のサブプロセス環境。SideX の Worker API は端末補完プロバイダーを登録せず、Node CJS ホストに同 API の接続を確認できなかった。内蔵補完は Rust PTY とファイルサービスを使う。任意の同梱物は未ビルド。 |
| 2026-12-08 / 1.149.1 | [GHSA-7qfr-jccp-vwq6](https://github.com/microsoft/vscode/security/advisories/GHSA-7qfr-jccp-vwq6) · [CVE-2026-139930](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-139930) | Security Feature Bypass via Task Label Collisions in the Create and Run Task Tool | **非該当**。Copilot の Create and Run Task ツール。SideX の AI ツールと通常の Tasks は別経路。 |
| 2026-12-08 / 1.149.1 | [GHSA-69r7-f49h-xw5p](https://github.com/microsoft/vscode/security/advisories/GHSA-69r7-f49h-xw5p) · [CVE-2026-139929](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-139929) | Remote Code Execution via Unsafe Terminal Completion Labels | **該当・修正**。端末補完サービスを使用。制御文字を拒否し、シェルごとのファイル名エスケープと CDPATH の処理を更新。TypeScript 変換済み、PTY smoke は未実施。 |
| 2026-12-08 / 1.149.1 | [GHSA-79rc-jp25-34c5](https://github.com/microsoft/vscode/security/advisories/GHSA-79rc-jp25-34c5) · [CVE-2026-139932](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-139932) | Agent network policy bypass for reserved localhost subdomains | **非該当**。上流 agent host のネットワークポリシー。SideX の独自 Go/Rust AI の通信ポリシーは別途評価。 |
| 2026-11-10 / 1.145.3 | [GHSA-f56j-7499-5hch](https://github.com/microsoft/vscode/security/advisories/GHSA-f56j-7499-5hch) · [CVE-2026-102230](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102230) | Information Disclosure via Integrated Browser File Uploads | **非該当**。VS Code 統合ブラウザーの貢献コードは Web エントリで無効。独自の browser IPC は別経路。 |
| 2026-11-10 / 1.145.3 | [GHSA-xfg5-fq3p-cx69](https://github.com/microsoft/vscode/security/advisories/GHSA-xfg5-fq3p-cx69) · [CVE-2026-120780](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-120780) | Remote Code Execution via serve-web Release Downgrade | **非該当**。SideX デスクトップの Vite は開発用。VS Code serve-web のリリースルーターは配布経路にない。 |
| 2026-11-10 / 1.145.3 | [GHSA-w9fm-7vcm-cvq4](https://github.com/microsoft/vscode/security/advisories/GHSA-w9fm-7vcm-cvq4) · [CVE-2026-120782](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-120782) | Command Execution via Agent-Originated Local Commands | **不明**。VS Code のエージェント起点コマンド確認。SideX に別の AI ツール実行経路があり、等価性は未検証。AI は既定 OFF。 |
| 2026-11-10 / 1.145.3 | [GHSA-g3fj-wc2g-v3j5](https://github.com/microsoft/vscode/security/advisories/GHSA-g3fj-wc2g-v3j5) · [CVE-2026-119985](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-119985) | Remote Code Execution via Network Workspace Trust Bypass | **非該当・同面停止**。上流のネットワークワークスペース機構は使用しない。SideX 独自 SSH は接続前に停止。 |
| 2026-11-10 / 1.145.3 | [GHSA-66hq-jw93-462h](https://github.com/microsoft/vscode/security/advisories/GHSA-66hq-jw93-462h) · [CVE-2026-120779](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-120779) | Remote Code Execution via MCP Elicitation Notifications | **不明**。VS Code MCP の elicitation 通知。独自 Rust MCP の通知・入力面との完全照合は未完。 |
| 2026-11-10 / 1.145.3 | [GHSA-4x35-6qr8-ww48](https://github.com/microsoft/vscode/security/advisories/GHSA-4x35-6qr8-ww48) · [CVE-2026-119983](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-119983) | Remote Code Execution via Unvalidated MCP SSE Endpoints | **不明**。VS Code MCP SSE 実装と SideX 独自 MCP の HTTP/SSE は別経路。独自エンドポイント検証の全体レビューは未完。 |
| 2026-11-10 / 1.145.3 | [GHSA-3grj-pfwj-fffm](https://github.com/microsoft/vscode/security/advisories/GHSA-3grj-pfwj-fffm) · [CVE-2026-70094](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-70094) | Remote Code Execution via JavaScript Debugger Auto-Attach | **非該当・配布確認待ち**。上流 JavaScript デバッガーの auto-attach。SideX は Rust DAP とシステム Node を任意に利用。同梱拡張の最終構成は未ビルド。 |
| 2026-11-10 / 1.145.3 | [GHSA-crhv-2887-p3xr](https://github.com/microsoft/vscode/security/advisories/GHSA-crhv-2887-p3xr) · [CVE-2026-114171](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-114171) | Remote Code Execution via Malicious MCP Installation Links | **不明**。上流 MCP インストールリンクの入口。独自 MCP の設定・通知面は追加精査が必要。 |
| 2026-11-10 / 1.145.3 | [GHSA-fp22-hgv9-mq6q](https://github.com/microsoft/vscode/security/advisories/GHSA-fp22-hgv9-mq6q) · [CVE-2026-121662](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-121662) | Workspace Trust Bypass via Prototype Pollution in Workspace Configuration | **該当・修正**。設定のマージ・ツリー参照は own property に限定し、プロトタイプを変更するキーを取り込まない。設定テストと静的確認。 |
| 2026-11-10 / 1.145.3 | [GHSA-x5cm-xmvw-73rv](https://github.com/microsoft/vscode/security/advisories/GHSA-x5cm-xmvw-73rv) · [CVE-2026-121663](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-121663) | Workspace Trust Bypass via Settings Group Key Override | **該当・修正**。Trust を無効化する有効値は明示的な boolean false。設定値の処理を静的確認。 |
| 2026-11-10 / 1.145.3 | [GHSA-5q2c-26xp-69q2](https://github.com/microsoft/vscode/security/advisories/GHSA-5q2c-26xp-69q2) · [CVE-2026-121660](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-121660) | Security Feature Bypass via Inherited Publisher Names in Allowed Extensions Policy | **該当・修正**。拡張許可設定を prototype なしで保持し、信頼の判定は明示的な true を要求。静的確認。 |
| 2026-11-10 / 1.145.3 | [GHSA-fr44-qgmq-4w24](https://github.com/microsoft/vscode/security/advisories/GHSA-fr44-qgmq-4w24) · [CVE-2026-121664](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-121664) | Remote Code Execution via Extension Text Rendered as Markdown | **該当・修正**。拡張名・説明・バージョンを文字列として描画し、拡張 hover のコマンド許可を絞った。静的確認。 |
| 2026-11-10 / 1.145.3 | [GHSA-h6q5-jg88-2p8v](https://github.com/microsoft/vscode/security/advisories/GHSA-h6q5-jg88-2p8v) · [CVE-2026-119975](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-119975) | Command Injection via Crafted Publisher Names in the Extension Trust Dialog | **該当・修正**。パブリッシャー/拡張の表示名をエスケープし、信頼ダイアログのコマンド許可を絞った。静的確認。 |
| 2026-11-10 / 1.145.3 | [GHSA-c367-h9jc-pjr7](https://github.com/microsoft/vscode/security/advisories/GHSA-c367-h9jc-pjr7) · [CVE-2026-121665](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-121665) | Workspace Trust Bypass via Unregistered Experiment Override Settings | **不明・共通面修正**。上流実験設定の到達性は未確定。Restricted Mode では未登録のワークスペース設定を除外。設定テスト。 |
| 2026-11-10 / 1.145.3 | [GHSA-g69c-c2mc-6h4j](https://github.com/microsoft/vscode/security/advisories/GHSA-g69c-c2mc-6h4j) · [CVE-2026-121661](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-121661) | Workspace Trust Bypass via Restricted Settings Written as Flat Dotted Keys | **該当・修正**。登録済み祖先の scope と restricted をドット付き設定に適用。Trust 変更時の構成更新も比較対象にした。設定テスト。 |
| 2026-11-10 / 1.145.3 | [GHSA-36gp-85m2-88vw](https://github.com/microsoft/vscode/security/advisories/GHSA-36gp-85m2-88vw) · [CVE-2026-119976](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-119976) | Information Disclosure via Images on UNC Paths | **非該当・同面強化**。上流 Windows UNC の画像。Apple Silicon のローカル WKWebView でスキーム/authority と実パスを照合。その他の画像面までは未検証。 |
| 2026-10-13 / 1.136.2 | [GHSA-86hw-69fm-2wc6](https://github.com/microsoft/vscode/security/advisories/GHSA-86hw-69fm-2wc6) · [CVE-2026-78461](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-78461) | Security Feature Bypass via Notebooks | **不明**。Notebook サービスのソースは残存。上流の修正箇所と起動・カーネル経路を一意に結び付けられず保留。 |
| 2026-10-13 / 1.141.1 | [GHSA-xf67-g42g-pg73](https://github.com/microsoft/vscode/security/advisories/GHSA-xf67-g42g-pg73) · [CVE-2026-69370](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-69370) | Remote Code Execution via Workspace-injected Error Notification Link | **該当・部分修正**。レガシー通知と拡張推奨の経路が残る。拡張インストール失敗通知の動的タイトルからリンク構文を排除し、ログは固定ボタンに変更。上流の通用通知 API 全体は移植対象外。 |
| 2026-10-13 / 1.141.1 | [GHSA-r2p5-jgfw-r5vw](https://github.com/microsoft/vscode/security/advisories/GHSA-r2p5-jgfw-r5vw) · [CVE-2026-70098](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-70098) | Remote Code Execution via Skipped Workspace Trust | **不明**。Workspace Trust の初期化・復元の上流変更を全箇所で確認できず。ローカル端末の Trust 検査を起動/再利用の直前に適用。 |
| 2026-10-13 / 1.141.1 | [GHSA-qghm-w43w-vx8v](https://github.com/microsoft/vscode/security/advisories/GHSA-qghm-w43w-vx8v) · [CVE-2026-102851](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102851) | Security Feature Bypass via Shared MCP Sandbox Permission Approvals | **不明**。上流 MCP sandbox 権限承認と独自 MCP の承認は別実装。独自側の完全な監査は保留。 |
| 2026-10-13 / 1.141.1 | [GHSA-89cr-6h4p-hpx9](https://github.com/microsoft/vscode/security/advisories/GHSA-89cr-6h4p-hpx9) · [CVE-2026-102229](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102229) | Information Disclosure via Remote Webview Resource Path Traversal | **該当・経路停止**。ベンダーのリソース読み込みに vscode-remote の書き換えがあった。リモート OS を確認できないので当該スキームを拒否。通常ローカル URI のテスト。 |
| 2026-10-13 / 1.141.1 | [GHSA-m8rw-hr26-pw53](https://github.com/microsoft/vscode/security/advisories/GHSA-m8rw-hr26-pw53) · [CVE-2026-102231](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102231) | Security Feature Bypass via Azure DevOps Code Search Endpoint Override | **非該当**。GitHub Copilot Chat の Azure DevOps Code Search。SideX AI は別配線。 |
| 2026-10-13 / 1.141.1 | [GHSA-vpr6-4m2g-43cx](https://github.com/microsoft/vscode/security/advisories/GHSA-vpr6-4m2g-43cx) · [CVE-2026-102233](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102233) | Workspace Trust Bypass via Terminal Relaunch and Reuse | **該当・修正**。起動と再利用の前に同じ Workspace Trust 判定を実行。macOS PTY smoke は未実施。 |
| 2026-10-13 / 1.141.1 | [GHSA-vmmp-977m-xvwx](https://github.com/microsoft/vscode/security/advisories/GHSA-vmmp-977m-xvwx) · [CVE-2026-102234](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102234) | Workspace Trust Bypass via Terminal Allowed Link Schemes Setting | **該当・修正**。端末のリンク許可スキーム設定を restricted とした。設定フィルターのテスト。 |
| 2026-10-13 / 1.141.1 | [GHSA-2j43-g4qc-7fc4](https://github.com/microsoft/vscode/security/advisories/GHSA-2j43-g4qc-7fc4) · [CVE-2026-102235](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102235) | OSC 99 通知のリンク処理 | **該当・修正**。OSC 99 通知の表示段で、実際の通知リンクパーサーを使ってリンクとして解釈されなくなるまで処理。静的確認。 |
| 2026-10-13 / 1.141.1 | [GHSA-fq62-m6f5-c7h9](https://github.com/microsoft/vscode/security/advisories/GHSA-fq62-m6f5-c7h9) · [CVE-2026-102232](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102232) | Remote Code Execution via Custom Hook Edits in the Copilot Harness | **非該当**。GitHub Copilot harness の custom hook。SideX 独自 hooks の安全性とは別。 |
| 2026-10-13 / 1.141.1 | [GHSA-pc77-xwc5-p6jp](https://github.com/microsoft/vscode/security/advisories/GHSA-pc77-xwc5-p6jp) · [CVE-2026-102238](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-102238) | Path Traversal and Workspace Trust Bypass | **不明**。上流のパス制約 / Trust の完全な移植箇所は未確認。独自の端末・WebView 実装は個別対応。 |
| 2026-09-08 / 1.136.2 | [GHSA-4gv7-q2x8-32p8](https://github.com/microsoft/vscode/security/advisories/GHSA-4gv7-q2x8-32p8) · [CVE-2026-81378](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81378) | Agent Network Filter Security Feature Bypass | **非該当**。上流 agent network filter。独自 AI 通信の安全性とは別。 |
| 2026-09-08 / 1.136.2 | [GHSA-4xcg-6mm5-hj26](https://github.com/microsoft/vscode/security/advisories/GHSA-4xcg-6mm5-hj26) · [CVE-2026-81357](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81357) | Agent Network Filter Security Feature Bypass | **非該当**。上流 agent network filter。独自 AI 通信の安全性とは別。 |
| 2026-09-08 / 1.136.2 | [GHSA-g6p5-6xp8-5jwg](https://github.com/microsoft/vscode/security/advisories/GHSA-g6p5-6xp8-5jwg) · [CVE-2026-81377](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81377) | Visual Studio Code MCP gallery metadata path traversal | **不明**。上流 MCP Gallery のメタデータ処理。独自 MCP 経路の全体監査は未完。 |
| 2026-09-08 / 1.136.2 | [GHSA-vww8-mqc2-4x8v](https://github.com/microsoft/vscode/security/advisories/GHSA-vww8-mqc2-4x8v) · [CVE-2026-81380](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81380) | Information Disclosure through Automatic Remote Image Fetch in Chat | **不明**。上流チャットの画像取得。SideX Chat の別画像経路の完全照合は未完。内蔵ファイル Markdown プレビューは別機能。 |
| 2026-09-08 / 1.136.2 | [GHSA-rvgr-2w56-2j67](https://github.com/microsoft/vscode/security/advisories/GHSA-rvgr-2w56-2j67) · [CVE-2026-81381](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81381) | Azure DevOps access token disclosure through GitHub Copilot Chat workspace settings | **非該当**。GitHub Copilot Chat の Azure DevOps Code Search を使用しない。 |
| 2026-09-08 / 1.136.2 | [GHSA-x5qc-gqm7-93qp](https://github.com/microsoft/vscode/security/advisories/GHSA-x5qc-gqm7-93qp) · [CVE-2026-81383](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81383) | Visual Studio Code webview resource path containment bypass | **該当・修正**。WebView のパス正規化と認可・読み取り先を統一。Tauri file provider の実パスも許可ルートと照合。局所テスト。 |
| 2026-09-08 / 1.136.2 | [GHSA-2cmq-rv52-5rf6](https://github.com/microsoft/vscode/security/advisories/GHSA-2cmq-rv52-5rf6) · [CVE-2026-78462](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-78462) | Remote code execution through workspace-configured remote agent host connections | **非該当・同面停止**。VS Code Agent Host Protocol で接続しない。SideX 独自 SSH を別件として停止。 |
| 2026-09-08 / 1.136.2 | [GHSA-hr37-8jwr-q8p8](https://github.com/microsoft/vscode/security/advisories/GHSA-hr37-8jwr-q8p8) · [CVE-2026-81379](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81379) | Agent Network Filter Bypass Vulnerability | **非該当**。上流 agent network filter。独自 AI 通信の安全性とは別。 |
| 2026-09-08 / 1.136.2 | [GHSA-r2gr-w3c8-wvqv](https://github.com/microsoft/vscode/security/advisories/GHSA-r2gr-w3c8-wvqv) · [CVE-2026-81376](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81376) | Visual Studio Code Workspace Trust bypass through attacker-controlled services | **該当・共通修正**。GHSA-q2f8 と同じ Microsoft パッチの設定フィルター面を移植。周辺サービスの完全な照合は未完。 |
| 2026-09-08 / 1.136.2 | [GHSA-q2f8-hh8x-wpc2](https://github.com/microsoft/vscode/security/advisories/GHSA-q2f8-hh8x-wpc2) · [CVE-2026-70334](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-70334) | Visual Studio Code Restricted Mode bypass via nested configuration objects | **該当・修正**。入れ子の設定を有効なドット付きパスでフィルター。Restricted Mode と信頼後の再解析をテスト。 |
| 2026-09-08 / 1.136.2 | [GHSA-2mjm-fqwf-jq98](https://github.com/microsoft/vscode/security/advisories/GHSA-2mjm-fqwf-jq98) · [CVE-2026-81356](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-81356) | Trusted URL Validation Security Feature Bypass | **該当・部分修正**。共有 Trusted Domains 判定は authority を検査。上流 Chat URL approval の変更は移植せず、SideX AI 固有のネットワーク検査は保留。 |

## 更新前の修正で確認できたもの

インポート時のソースは 8 月の修正版より古い。2026-04-01 以降から
2026-08-25 までの全変更を遡及した結果ではなく、現行コードの優先経路と重なったものを列挙した。

| 日付 / 上流修正版 | 公式告知 | SideX 判定・根拠・対処 |
| --- | --- | --- |
| 2026-08-11 / 1.132.1 | [GHSA-h9j4-x76r-fvj4](https://github.com/microsoft/vscode/security/advisories/GHSA-h9j4-x76r-fvj4) | **該当・修正**。PTY 起動拒否後に処理を継続していた。起動・再利用に共通の早期 return を適用。 |
| 2026-08-11 / 1.132.1 | [GHSA-h6v9-3cqc-v234](https://github.com/microsoft/vscode/security/advisories/GHSA-h6v9-3cqc-v234) | **該当・部分修正**。端末の拒否経路と拡張インストール通知を修正。推奨・通知全体は未精査。 |
| 2026-08-11 / 1.132.1 | [GHSA-fp6w-v29h-43rj](https://github.com/microsoft/vscode/security/advisories/GHSA-fp6w-v29h-43rj) · [GHSA-h29r-p8vr-4vfm](https://github.com/microsoft/vscode/security/advisories/GHSA-h29r-p8vr-4vfm) | **非該当**。VS Code Web リモート Node 起動経路。SideX は Tauri ローカル PTY で、独自 SSH は停止。 |
| 2026-08-11 / 1.132.1 | [GHSA-vcpf-2mpp-vx3v](https://github.com/microsoft/vscode/security/advisories/GHSA-vcpf-2mpp-vx3v) | **不明**。拡張・WebView の共有バッファに関する情報開示。SideX の IPC に対する同等の所有範囲チェックを未確認。 |
| 2026-08-11 / 1.132.1 | [GHSA-3hjg-cwxj-qfc6](https://github.com/microsoft/vscode/security/advisories/GHSA-3hjg-cwxj-qfc6) · [GHSA-w79w-rj9h-vg4f](https://github.com/microsoft/vscode/security/advisories/GHSA-w79w-rj9h-vg4f) | **非該当**。Copilot Chat 側の経路。SideX の Hooks と AI 実行は別途精査。 |
| 2026-08-12 / 1.132.1 | [GHSA-36qf-jgq9-4m6j](https://github.com/microsoft/vscode/security/advisories/GHSA-36qf-jgq9-4m6j) · [GHSA-6xp2-9cj3-f488](https://github.com/microsoft/vscode/security/advisories/GHSA-6xp2-9cj3-f488) | **非該当または未確認**。上流 Fetch Web Page・agent network filter 向け。SideX 独自 AI のネットワーク面は既定 OFF で別途調査。 |

## SideX 固有の到達経路

- SSH は `sidexRemoteService.ts` → Tauri `remote_connect_ssh` → `RemoteManager` →
  `SshTransport` → `SshConnectionPool::do_connect`。旧 `ClientHandler` は鍵検証を受理していた。
  プール・接続・再接続が通る共通関数で通信前に拒否し、コールバックも拒否側に変更した。
  無通信 Rust テストを追加し、実行は ARM CI に保留。
- WebView は request と許可ルートの正規化後、Tauri provider に実パスがあれば照合してから該当パスを開く。
  通常 Markdown の相対画像は `asWebviewUri` と WebView の resource loader を経由し、許可範囲は文書の親ディレクトリ。
  Tauri 標準の asset protocol を使う製品コードは確認できなかったため、全ホーム・一時ディレクトリの許可と Cargo の `protocol-asset` feature を外した。
  Tauri 2.10.3 はこの feature が有効な場合に標準スキームを登録する。 [固定版のスキーム登録](https://docs.rs/crate/tauri/2.10.3/source/src/manager/webview.rs)
  独自の `sidex-asset` 登録と `FileAccess` の変換を削除。同梱資産はアプリの既存オリジンを使い、
  エクスプローラーで明示的にダウンロードするローカルファイルは既存の保存ダイアログとファイルコピーを使い、既存の保存先は上書きしない。
  通常の相対画像と同梱資産のURIを軽量テストで確認。実アプリでの表示・操作と、既存 WebView リソース経路の同時ファイル差し替えの検査は保留。
- GitHub の公開 workflow と R2/CDN の配布経路は削除した。macOS の .app/.dmg 設定を保持。
  Tauri updater プラグイン設定、更新 IPC、環境変数によるフィード選択、フロントエンドの定期確認を除去。
  共有 Rust updater クレートは workspace のソースとして残るが、アプリから参照しない。
  リリース、署名、外部配布、更新サーバーへの通信はこの作業では実行していない。

## 依存関係

| 範囲 | 照合結果と対応 |
| --- | --- |
| npm のルート lock | npm 10.9.9 で全依存 16 件（critical 1、high 7、moderate 8）、`--omit=dev` 1 件（high）を検出した。ルートの本番依存は主に Tauri API、xterm、Monaco、TextMate 等。高リスクの `@nevware21/ts-utils` は 1DS の推移依存。dev 側は Vite、lint、子プロセス起動・ビルド関連を含む。 `npm audit fix --package-lock-only --ignore-scripts` 後は両監査とも報告 0 件。 [本番側の GitHub Advisory](https://github.com/advisories/GHSA-x7j8-49r8-mr43) |
| npm の出荷境界 | Vite/ESLint/Playwright/TypeScript はビルドや検証用。npm の dev フラグだけでは実出荷を判定できない。例として devDependencies の Tauri Dialog はフロント実行時に import される。CSS language server は任意の拡張ホスト配下の別 package で、ルート lock の監査範囲外。取得済みでない外部拡張、ベンダー化された marked と DOMPurify、システム Node / WKWebView も別途評価。 |
| Rust の有効 lock | ルート Cargo workspace の `Cargo.lock` を使用する。RustSec 公式 DB をレジストリ名・版で照合すると、初期 112 件、更新後 108 件の候補。対象外ターゲット・無効 feature・開発用または未到達の推移依存・保守情報を含む。実出荷の依存グラフの件数ではない。 `src-tauri/Cargo.lock` は別スナップショット（112 候補）で、ルート workspace のアプリ構築には使用しない。 [RustSec DB](https://github.com/RustSec/advisory-db) |
| Rust の先行修正 | `anyhow 1.0.103`、`cookie 0.18.3`、`h2 0.4.16`、`webpki-roots 1.0.10`。これらを含む `a62a1171` の Apple Silicon CI 結果は下記。 [anyhow](https://rustsec.org/advisories/RUSTSEC-2026-0190.html) · [cookie](https://rustsec.org/advisories/RUSTSEC-2026-0594.html) · [h2](https://rustsec.org/advisories/RUSTSEC-2026-0258.html) · [webpki-roots](https://rustsec.org/advisories/RUSTSEC-2026-0381.html) |

### ARM64 macOS での絞り込み

2026-12-13、`a62a1171` を起点に、既取得の RustSec DB とルート lock を再照合した。アプリの manifest、
固定版の crates.io feature/target メタデータ、固定版の API 実装と SideX の呼び出し元を確認した。
この照合で対象が絞れた経路を以下に記録する。今回の Studio では Cargo 実行環境がなく、
全 feature の最終解決とリンク結果はフォークの ARM64 CI で確認する。

| 境界 | 確認結果と扱い |
| --- | --- |
| 設定と Tauri IPC | **更新**。Tauri 2.10.3 は `raw_value` を有効にし、IPC の JSON を `serde_json::Value` に読む。SideX のユーザー設定起動ロードと JSONC 用 IPC も同じ系統を使用する。ルート lock を `1.0.157` に更新した。既存の `preserve_order` が必要とする `foldhash 0.2.0` は lock に存在し、その依存辺だけを追加した。 [0650](https://rustsec.org/advisories/RUSTSEC-2026-0650.html) · [0649](https://rustsec.org/advisories/RUSTSEC-2026-0649.html) · [0659](https://rustsec.org/advisories/RUSTSEC-2026-0659.html) |
| ZIP と Zstandard | **掲載された ZIP 条件への到達なし**。ネイティブ IPC の一覧と単一エントリ読み出しは `ZipArchive::by_index/by_name` を使い、展開結果をファイルに書かない。VSIX の処理も個別エントリを扱う。現行の呼び出しに `ZipArchive::extract`、ストリーム展開、パスワード付き読み出しはない。2.4.2 は通常の API で暗号化エントリを拒否する。Zstd は ZIP から既定 feature を切って入り、対象条件の旧フレーム・seekable は有効化されず、raw context 再利用も確認されなかった。通常 ZIP と VSIX の互換を保ち、メジャー更新は別途検討する。 [zip](https://rustsec.org/packages/zip.html) · [固定版の読み出し実装](https://docs.rs/crate/zip/2.4.2/source/src/read.rs) · [zstd 0391](https://rustsec.org/advisories/RUSTSEC-2026-0391.html) · [zstd-safe 0403](https://rustsec.org/advisories/RUSTSEC-2026-0403.html) |
| TLS・HTTP | **通常経路と予備依存を区別**。Workbench の HTTP(S) IPC は reqwest 0.12.28 の既定 backend を使用する。この構成では native-tls が Apple Security Framework に接続し、OpenSSL の lock 辺は Apple 対象外。rustls/webpki のコードは feature により依存するが、確認した通常クライアントに明示的な rustls 選択はなく、Quinn は未有効の HTTP/3 側。Tauri 側 reqwest 0.13 の該当辺は macOS 対象外。rustls の組更新は、ARM64 の逆依存と使用 backend を確認し、実際に使うなら `rustls >=0.23.46` と `rustls-webpki >=0.103.16` をセットで検証する。 [reqwest TLS 選択](https://docs.rs/crate/reqwest/0.12.28/source/src/tls.rs) · [native-tls の対象設定](https://index.crates.io/na/ti/native-tls) · [rustls](https://rustsec.org/packages/rustls.html) · [webpki 0382](https://rustsec.org/advisories/RUSTSEC-2026-0382.html) |
| Markdown・URL・plist | **保留**。Markdown は Workbench の描画・サニタイズと WKWebView を使用する。Rust `url` の問題は `origin()` 固有で、SideX Rust と確認した Tauri/Wry の ARM64 経路からその入力の到達を確認できなかった。`plist → quick-xml` は macOS でも残る。通常の TextMate IPC は JSON を読む。ネイティブ plist の外部取込を棚卸しし、必要なら `url 2.5.9`（`form_urlencoded 1.2.3` も必要）と `quick-xml >=0.41` に対応する親を個別に確認する。 [url 0592](https://rustsec.org/advisories/RUSTSEC-2026-0592.html) · [quick-xml 0194](https://rustsec.org/advisories/RUSTSEC-2026-0194.html) · [quick-xml 0195](https://rustsec.org/advisories/RUSTSEC-2026-0195.html) |
| SQLite | **保留**。同梱 SQLite は起動時のストレージと状態 DB で使う。通常起動はアプリデータ配下を開き、ワークスペースから DB と WAL を直接読み込む経路は確認されなかった。外部 DB 取込を追加する前に、共有の `rusqlite` を 0.41 系へ揃え、同梱 SQLite 3.54.0 以上と既存 DB の読み書き・移行を確認する。 [SQLite 0459](https://rustsec.org/advisories/RUSTSEC-2026-0459.html) |
| Wasmtime・旧 SSH・AI | **通常起動と分離**。拡張の WASM ロード／Node ホスト起動 IPC は登録されず、AI sidecar はユーザー設定で既定 OFF。旧 russh はハンドシェイク前に拒否する。内蔵 SSH は既定 OFF で、選択時は macOS の OpenSSH/SFTP を使用する。関連する Wasmtime/WASI、cap-primitives、russh と旧 SSH の暗号依存は、任意経路を再公開する前に見直す。 [Wasmtime](https://rustsec.org/packages/wasmtime.html) · [russh](https://rustsec.org/packages/russh.html) |
| 対象外・開発用・未確認の候補 | GTK/glib は macOS 対象外、curve25519-dalek の該当実装は x86_64、zstd-sys の該当 allocator は wasm32。rand 0.7 は PHF 生成側。ワークスペースの開発・ビルド依存や保守情報も lock 照合に混在する。rand 0.8 のログ再入、crossbeam のポインター整形、rustix の xattr API、Tokio の AsyncFd の条件と、rkyv の feature 採用は通常操作からの到達確認が残る。いずれも ARM64 の feature 逆依存から絞る。 [rand 0097](https://rustsec.org/advisories/RUSTSEC-2026-0097.html) · [rustix 0486](https://rustsec.org/advisories/RUSTSEC-2026-0486.html) · [Tokio 0386](https://rustsec.org/advisories/RUSTSEC-2026-0386.html) |

次の ARM64 CI では、まず `cargo tree --locked --target aarch64-apple-darwin -p sidex -e features -i serde_json` を確認して
`cargo check --locked --manifest-path src-tauri/Cargo.toml --target aarch64-apple-darwin` と既存 app tests を実行する。
保留項目の調査では `cargo tree` の逆依存対象を `rustls`、`quick-xml`、`zstd-safe` などに替え、実際に使う API と照合する。

### Workspace Trust の製品既定

従来の SideX は `src/main.ts` で Trust を無効化し、フォルダーを信頼済みとして提示していた。
無効時に Trust サービスが信頼済みを返すため、通常の初期設定では Restricted Mode の設定フィルターが働かなかった。
今回、製品上書きを外し、フォルダーの初期値を未判定に戻した。本体登録の既定は有効、初回に確認、バナーは閉じるまで表示。
信頼の明示操作と保存は既存の管理画面に委ねる。明示的なユーザー設定は引き続き尊重する。

本文編集と通常・拡張 Markdown プレビューのコマンドおよびローカル画像の解決経路に新しい信頼条件はない。
統合ターミナルの起動と再起動は、既存の Trust 確認を経由する。未信頼フォルダーの workspace 設定で
`terminal.integrated.allowInUntrustedWorkspace` を指定しても Restricted Mode で除外される。Trust は Workbench の制御であり、
任意の Tauri IPC への包括的な許可管理はこの変更の範囲外。

## 検証状態

- 先行の `a62a1171` は、フォーク PR #1 の Apple Silicon CI で Cargo check・app tests・SSH 無通信テストが成功したとオーナーが確認済み。
- 今回は Mac Studio の Node 22 で `npm run test:security` 9 件、既存 localServer テスト 17 件が成功。
  枠組みの既定値に戻したこと、Restricted Mode の設定フィルター、変更 TypeScript の構文変換、
  レジストリ checksum と lock 差分、`git diff --check` を確認した。
- この差分のフォーク CI、Cargo による lock 再解決、実アプリの初回確認・信頼の再起動後保持・編集・プレビュー・PTY smoke、
  8 GB MacBook Neo での実測は未確認。実アプリの検証は一時ローカルフォルダーで未信頼・明示信頼の両方を確認する。
  [Apple Silicon 運用メモ](apple-silicon-operations.md)
