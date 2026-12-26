[English](../../README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> このページは翻訳です。[英語版の README](../../README.md) と内容が異なる場合は、英語版が最新です。

<img src="../../assets/brand/ward.svg" alt="Ward のロゴ" width="96">

# Ward

デスクトップ、スマートフォン、ブラウザー向けのパスワードマネージャーです。ユーザーが承認すれば、コーディングエージェントに認証情報を使わせることもできます。

> **ステータス: 未リリース。** ダウンロードできるものはまだありません。暗号に関する独立したレビューがまだ完了していないため、Ward は架空のテストデータだけで使い、実際のパスワードは絶対に使わないでください。

## できること

- **自分のデバイス上の保管庫。** 作成、ロックとロック解除、検索、ログイン情報のインポート、バックアップの作成と復元ができます。
- **ペアリングしたデバイス間の同期。** オフラインでも動作し、競合を解決し、デバイスを削除することもできます。
- **コーディングエージェント用の認証情報。** リクエストは、アプリのウィンドウで 1 件ずつ承認します。
  - `rp run` は、ひとつのプログラムにシークレットを渡します。
  - `rp read` と `rp totp` はシークレットを出力し、`rp inject` はテンプレートにシークレットを埋め込みます。**これらを実行するエージェントは、出力された内容を見ることができます。**
  - MCP サーバーを使うと、エージェントはコネクター経由で認証情報を利用できます。シークレットそのものがエージェントに渡ることは決してありません。

## 各部分の現状

| 部分 | 状態 |
|---|---|
| Windows アプリと macOS アプリ | 署名済みの 0.1.1 ビルドを、私たち自身のコンピューターで架空のデータを使ってテスト済み |
| ブラウザー拡張機能（Chromium と Firefox） | コードは作成済み。どの拡張機能ストアにも未掲載 |
| iPhone アプリと Android アプリ、Windows パスキープロバイダー、Web 保管庫、無人マシン用ブローカー | コードは作成済み。実際のデバイス、ブラウザー、マシンで動かしたことは一度もなし |
| Linux | まだ動作しない（[不足しているもの](../../docs/LINUX.md)） |

[docs/HANDOFF.md](../../docs/HANDOFF.md) に、すべてのテスト、合格したコンピューター、まだ残っている項目をまとめています。

Ward は 2026年12月25日まで RightPass という名前でした。アプリ自体のウィンドウ、プログラム名とファイル名、古い文書では、今もこの名前を使っています。内部 ID（`rightpass`、`com.orthiclabs.rightpass`）は、保存済みの保管庫と鍵が依存しているため、そのまま残します。

## セキュリティ

- [暗号レビュー用資料一式](../../docs/security-review)
- [エージェントがブラウザーで作業するときに Ward が保護するもの、しないもの](../../docs/BROWSER_ISOLATION.md)
- [アーキテクチャ](../../docs/pack-v2/02_Architecture.md)と[エージェントのアクセス](../../docs/pack-v2/04_Agent_Access.md)
- [脆弱性を非公開で報告する](../../SECURITY.md)

## 開発

クリーンな状態でクローンしても、まだ全体はビルドできません。固定している [RightKit](https://github.com/bogusyogi/rightkit) のバージョンの一部が公開されていないためです。Rust のビルドとテストは [RustRight](https://github.com/bogusyogi/rustright) のビルドツール `gate` で、パッケージのコマンドは `pnpm exec` で実行します。[CONTRIBUTING.md](../../CONTRIBUTING.md) を参照してください。

このリポジトリには、アプリの名称、文言、画面、設定、テストを置いています。ロジックは RightKit にあります。

| フォルダー | 内容 |
|---|---|
| `src`、`src-tauri` | デスクトップのウィンドウとそのホスト |
| `crates` | エンジンプロセス、`rp` コマンドライン、MCP サーバー、ブラウザーホスト、ワークロードブローカー、Windows パスキープロバイダー、スマートフォン向けブリッジ、テスター向けビルド（`dev`） |
| `extension`、`web` | ブラウザー拡張機能と Web 保管庫 |
| `apple`、`android` | スマートフォンと Mac 向けのプロバイダーと、そのホストアプリ |
| `qa-e2e`、`journeys.toml`、`tests/scenarios` | アプリのジャーニーテスト（ユーザーの操作の流れに沿ったテスト） |
| `legal`、`packaging`、`assets` | 法的文書、インストーラーの部品、ブランド素材 |

## ライセンス

[Apache License 2.0](../../LICENSE) です。[NOTICE](../../NOTICE) を参照してください。サードパーティのソフトウェアには、それぞれのライセンスが適用されます（[legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)）。Ward の名称とロゴは、ライセンスの対象ではありません。ライセンスの第 6 条は、商標に関する権利を一切許諾していません。

開発元は [Orthic Labs](https://orthiclabs.com)（Rotten Hand LLC の屋号）です。
