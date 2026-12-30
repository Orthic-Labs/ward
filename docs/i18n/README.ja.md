[English](../../README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<img src="../../assets/brand/ward.svg" alt="Ward ロゴ" width="96">

# Ward

デスクトップ、スマートフォン、ブラウザ向けのパスワードマネージャー。承認したリクエストに限り、コーディングエージェントが秘密情報を読まずに認証情報を利用できます。

> **ステータス：未リリース。** まだダウンロード可能なリリースはありません。独立した暗号レビューが完了していないため、実際のパスワードは入れず、架空のテストデータのみで使用してください。

## できること

- **自分のデバイス上のボルト。** 作成、ロックと解除、検索、ログインのインポート、バックアップの作成と復元。
- **ペアリング済みデバイス間の同期。** オフライン動作、競合解決、デバイスの削除に対応。
- **コーディングエージェント向け認証情報アクセス。**
  - MCP サーバー（`ward-mcp`）は、Ward ウィンドウでの承認後に許可済みの型付きコネクタ経由で認証情報を利用でき、出力を許可しない限り、秘密の値を表示も返却もしません。ただしこれは分離ではありません。同じ OS ユーザーで動くエージェント同士は隔離されていません。
  - コマンドライン（`ward-cli`）は意図的に非開示設計となっており、`ward-cli status`、`ward-cli lock`、`ward-cli generate`、`ward-cli completions` のみを提供します。秘密の出力や一覧取得コマンドは設計上削除されています。認証情報の閲覧・コピーは Ward 本体を直接開いて行ってください。

## 各コンポーネントの状況

| パート | 状態 |
|---|---|
| Windows・macOS アプリ | 架空のテストデータによる署名済みビルドを手元マシンで検証中 |
| ブラウザ拡張機能（Chromium） | ジェスチャー専用の MV3 拡張をビルド・ポリシー検証済み（ストア未公開） |
| iPhone・Android アプリ、Windows パスキープロバイダ、Web ボルト、無人マシン向けブローカー | 実装済み；実機・実環境では未検証 |
| Linux | ヘッドレス合成検証ハーネス接続済み；スリープ／画面ロック時の自動ロックは未対応（[不足点](../../docs/LINUX.md)） |

[docs/HANDOFF.md](../../docs/HANDOFF.md) に各テスト結果と未解決事項をまとめています。

Ward は 2026 年 12 月 25 日まで RightPass という名称でした。現在はテスト用ボルトのみが存在するため、アプリ名、バイナリ（`ward`、`ward-engine`、`ward-cli`、`ward-mcp`、`ward-browser-host`）、バンドル ID（`com.orthiclabs.ward`）、ネイティブメッセージングホスト ID（`com.orthiclabs.ward.vault`）はすべて恒久的に Ward へ改称されました。

## セキュリティ

- [最終リリース仕様と境界](../../docs/WARD-FINAL-SHAPE.md)
- [暗号レビューパック](../../docs/security-review)
- [エージェントがブラウザを操作する際に Ward が保護する範囲と保護しない範囲](../../docs/BROWSER_ISOLATION.md)
- [アーキテクチャ](../../docs/pack-v2/02_Architecture.md) と [エージェントアクセス](../../docs/pack-v2/04_Agent_Access.md)
- [脆弱性を非公開で報告する](../../SECURITY.md)

## 開発への参加

Rust のビルドとテストは [RustRight](https://github.com/bogusyogi/rustright) の `gate` を通じて実行し、パッケージコマンドは `pnpm exec` で実行します。詳細は [CONTRIBUTING.md](../../CONTRIBUTING.md) を参照してください。

このリポジトリはアプリ名、文言、画面、設定、テストを保持し、中核ロジックは [RightKit](https://github.com/bogusyogi/rightkit) にあります。

| フォルダ | 内容 |
|---|---|
| `src`, `src-tauri` | デスクトップウィンドウとホスト |
| `crates` | エンジン、`ward-cli`、MCP サーバー、ブラウザホスト、ワークロードブローカー、Windows パスキープロバイダ、モバイルブリッジ、テスタービルド（`dev`） |
| `extension`, `web` | ブラウザ拡張機能と Web ボルト |
| `apple`, `android` | モバイルおよび Mac プロバイダとホストアプリ |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | アプリの E2E ジャーニー |
| `legal`, `packaging`, `assets` | 法務文書、インストーラー資材、ブランドファイル |

## ライセンス

[Apache License 2.0](../../LICENSE)（[NOTICE](../../NOTICE) も参照）。サードパーティソフトウェアは各ライセンスに従います（[legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)）。Ward の名称およびロゴはライセンス対象外です（第 6 条は商標権を付与しません）。

Rotten Hand LLC の事業ブランド [Orthic Labs](https://orthiclabs.com) によって開発されています。
