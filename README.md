# Claude Anywhere 🪧

どんなWebページでも、**選択したテキストを右クリック → Claude** で即座に要約・翻訳・整形・説明できる Chrome 拡張機能。
「単体アプリを作らず、ユーザーが既に触っている場所（ブラウザ）に寄生する」という発想で作った寄生ツールです。

## できること

- テキストを選択して右クリック →「Claude」メニューから処理を選ぶ
- 選択範囲のすぐ近くにカードが出て、**Claude の出力がストリーミング表示**される
- ワンクリックでコピー、ドラッグで移動、Esc で閉じる
- メニュー項目（プロンプト）はオプション画面で**自由に追加・編集**可能
- プロンプトを空にすると「実行時に毎回指示を尋ねる」カスタムモードになる

デフォルトのアクション: 要約 / 日本語に翻訳 / 英語に翻訳 / 整形・校正 / やさしく説明 / カスタム指示

## インストール手順

1. Chrome（または Edge など Chromium 系）で `chrome://extensions` を開く
2. 右上の「**デベロッパーモード**」をオン
3. 「**パッケージ化されていない拡張機能を読み込む**」→ この `claude-anywhere` フォルダを選択
4. ツールバーの拡張アイコン →「設定を開く」、または拡張一覧の「詳細 → 拡張機能のオプション」
5. **Anthropic API キー**を入力して保存（[console.anthropic.com](https://console.anthropic.com/settings/keys) で発行）

> 既に開いていたタブでは、拡張を読み込んだ後にページを再読み込みすると右クリックメニューが有効になります。

## 仕組み

- `background.js` … 右クリックメニューの構築と、Anthropic Messages API へのストリーミング呼び出し
- `content.js` … Shadow DOM で結果カードを描画（ホストページの CSS と干渉しない）
- API は `POST https://api.anthropic.com/v1/messages` を直接呼び出し。ブラウザからの直接アクセスには
  `anthropic-dangerous-direct-browser-access: true` ヘッダーを付与（CORS 許可）
- ストリーミングは Server-Sent Events を逐次パースしてトークン単位で表示

## 設定項目

| 項目 | 内容 |
|---|---|
| API キー | Anthropic のキー（`chrome.storage.sync` に保存） |
| モデル | `claude-haiku-4-5`（既定・高速低コスト）/ `claude-sonnet-4-6` / `claude-opus-4-8` |
| 最大出力トークン | 既定 1024 |
| アクション | メニュー名＋プロンプトのペアを自由に編集 |

## 注意 / セキュリティ

- API キーはあなたのブラウザのローカル（同期）ストレージにのみ保存され、Anthropic 以外には送信されません。
- `anthropic-dangerous-direct-browser-access` はキーがブラウザ上に存在することを前提とします。共有端末では使用に注意してください。
- 本ツールは個人利用向けの最小構成です。コストは選択テキスト量に依存します（Haiku は入力 $1 / 出力 $5 per 1M tokens）。

## カスタマイズのヒント

`options.js` / `background.js` の `DEFAULT_ACTIONS` を編集すれば初期メニューを変えられます。
たとえば「敬語に変換」「コードにコメントを付ける」「3行に圧縮」など、自分の日常作業に合わせて育ててください。
