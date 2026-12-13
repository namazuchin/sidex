# SideX の内蔵機能

アクティビティバーの「内蔵機能」（英語 UI では **Built-in Features**）から個別に切り替える。
設定はローカルのユーザー設定に保存される。既定値はすべて OFF。ワークスペースとリモートユーザーの設定は有効化に使わない。
ON は機能を使える状態にする。処理はコマンドの明示操作で始まる。

| 機能 | ユーザー設定と使い方 | 対応範囲 |
| --- | --- | --- |
| Markdown 編集 | `sidex.features.markdownEditing`。書き込み可能な Markdown エディターで ⌘B／⌘I。コマンドパレットからリスト、タスク、目次を操作できる。 | 太字・斜体、リストマーカー、チェック状態、目次の挿入・更新。目次には SideX のコメントマーカーを使う。ほかの書式、保存時の自動更新、原版のエクスポート機能は未対応。 |
| 拡張 Markdown プレビュー | `sidex.features.markdownPreview`。「Markdown: 拡張プレビューを横に開く」を実行する。 | 開いている間、選択した Markdown ファイルと編集中の内容に追従する。GFM の表と引用などを描画する。画像は埋め込みデータのみ。隣接画像の表示には通常のプレビューを使う。数式、図表エンジン、Crossnote、コード実行、外部リソースの自動取得、エクスポートは未対応。 |
| 画像の貼り付け | `sidex.features.pasteImage`。ローカルフォルダーを開き、保存済みの Markdown 文書で「Markdown: クリップボードの画像を貼り付け」を実行する。 | macOS クリップボードを明示操作時に読み、文書の隣に一意名の PNG を作る。成功後に相対リンクを挿入する。32 MiB を超える RGBA 画像、既存ファイルの上書き、保存先の任意カスタマイズは対象外。作成中に文書が変わったり OFF にしたりした場合、保存成功済みの画像は残る。 |
| リモート SSH | `sidex.features.remoteSsh`。「リモート SSH: リモート SSH を参照」でユーザー SSH 設定の `Host` エイリアスと絶対パスを選ぶ。開いた下書きの書き戻しには「リモート SSH: リモート SSH ファイルを保存」を使う。 | 標準 OpenSSH/SFTP を使い、一覧・最大 1 MiB の UTF-8 テキストの開閉と明示保存に対応する。エイリアスはユーザーの `~/.ssh/config` に直接記載された名前に限る。ジャンプホスト、接続先シェル、リモート Git／拡張、ターミナル統合、バイナリ編集、再起動後の下書きと宛先の再関連付けは未対応。 |

旧拡張ビューのキーとメニュー項目は内蔵機能を開く。通常の Markdown プレビュー、宣言的な言語文法・テーマ、
編集、ローカル Git、ローカルターミナルはそれぞれ既存の経路を使う。既存の拡張インストールファイルは保管される。
macOS アプリではギャラリー情報とインストール用 IPC を外し、ユーザー拡張の実行ホストを起動しない。

## 停止とファイル保全

- 拡張プレビューを閉じるか OFF にすると、WebView、文書切替・変更の購読、描画タイマーを解放する。
  通常のプレビューは従来のコマンドから利用できる。
- 貼り付けは文書の親をワークスペース境界内で確認し、親の各パス要素と文書をシンボリックリンクを追わずに開く。
  新しい PNG は排他的に作成する。書き込みが既に始まっていれば完了またはエラー処理まで進み、OFF 後にリンクを挿入しない。
- SSH は操作ごとの短命な SFTP セッションを使う。OpenSSH の厳格なホスト鍵検証を強制し、未知・変更鍵の自動受諾を許可しない。
  SSH のユーザー設定にある既存の非対話認証を利用する。OFF で実行中の SFTP/SSH プロセスグループを停止し、次の要求を拒否する。
  [OpenSSH sftp(1)](https://man.openbsd.org/sftp) · [OpenSSH ssh_config(5)](https://man.openbsd.org/ssh_config)
- SSH 保存は元の内容を再確認し、同じフォルダーに一時ファイルを書き、転送に成功してから名前を変更する。
  失敗時に元ファイルを削除する代替処理は行わない。比較から置換までの他クライアントによる同時変更は検出できない場合がある。
  サーバーが置換をサポートしない場合や中断時は、リモートに一時ファイルが残る場合がある。

## 比較した公開資料

下のコードは取り込まず、SideX と既存の依存で実装した。Anysphere Remote - SSH は再配布可能な公式ソースとライセンスを確認できなかった。
Open Remote - SSH は作業手順の比較に使った。

| プロジェクト | 確認した版とライセンス | 照合した動作 |
| --- | --- | --- |
| Markdown All in One | 3.6.3、MIT。[固定ソース](https://github.com/yzhang-gh/vscode-markdown/tree/066996a8d053f0f8d69978663a41222417b352a8) · [LICENSE](https://github.com/yzhang-gh/vscode-markdown/blob/066996a8d053f0f8d69978663a41222417b352a8/LICENSE) | キー操作、リスト、目次 |
| Markdown Preview Enhanced | 0.8.42、University of Illinois/NCSA。[固定ソース](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/tree/30e48c83eba14d80ac5dfd57428bff8d44cf0c35) · [LICENSE](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/blob/30e48c83eba14d80ac5dfd57428bff8d44cf0c35/LICENSE.md) · [依存ロック](https://github.com/shd101wyy/vscode-markdown-preview-enhanced/blob/30e48c83eba14d80ac5dfd57428bff8d44cf0c35/pnpm-lock.yaml) | 分割プレビュー、Markdown 拡張、Crossnote 依存 |
| Crossnote | 0.9.47、University of Illinois/NCSA。[固定ソース](https://github.com/shd101wyy/crossnote/tree/5043635859b0264b2f87d2119fed210bc7d65746) · [LICENSE](https://github.com/shd101wyy/crossnote/blob/5043635859b0264b2f87d2119fed210bc7d65746/LICENSE.md) | MPE が使う別パッケージの版とライセンス |
| Paste Image | 1.0.4、MIT。[固定ソース](https://github.com/mushanshitiancai/vscode-paste-image/tree/fb795320aedea24a03e5c7d43d1059e4080277b3) · [LICENSE](https://github.com/mushanshitiancai/vscode-paste-image/blob/fb795320aedea24a03e5c7d43d1059e4080277b3/LICENSE.txt) | macOS クリップボード画像の保存とリンク挿入 |
| Open Remote - SSH | 0.6.2、MIT。[固定ソース](https://github.com/jeanp413/open-remote-ssh/tree/e925fc0f0fbe8cb13220365d1300d6c3356383e8) · [LICENSE](https://github.com/jeanp413/open-remote-ssh/blob/e925fc0f0fbe8cb13220365d1300d6c3356383e8/LICENSE.txt) | ホストエイリアスの選択と SSH 接続 |

## 検証

`npm run test:security` はユーザー層の有効化条件、リスト編集、目次と見出し ID、従来の WebView 制限を確認する。
`cargo test --locked --manifest-path src-tauri/Cargo.toml --target aarch64-apple-darwin` には
画像保存先のローカル境界と SSH のエイリアス、引数、一覧の無通信テストを含む。
実機 GUI での日英切替、再起動後の状態、通常の編集・Git・PTY、画像クリップボード、SSH 実接続、
CPU・メモリ・応答時間は今回未計測・未検証。
