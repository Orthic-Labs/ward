[English](../../README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<img src="../../assets/brand/ward.svg" alt="Ward 标志" width="96">

# Ward

适用于桌面、手机与浏览器的密码管理器，并可在你批准后让编程代理安全地使用凭据。

> **状态：尚未发布。** 目前暂无可供下载的版本。独立的密码学审计仍在进行中，因此请仅使用虚构的测试数据，切勿存放真实密码。

## 功能

- **保存在自己设备上的密码库。** 创建、锁定与解锁、搜索、导入登录项、制作备份并恢复。
- **在已配对设备间同步。** 支持离线工作、解决冲突以及移除设备。
- **面向编程代理的凭据访问。**
  - MCP 服务器（`ward-mcp`）在你于 Ward 窗口批准后，允许编程代理通过白名单类型化连接器使用凭据，除非你允许输出，否则不会打印或返回密钥内容。但这并非隔离：以同一操作系统用户运行的代理之间并不相互隔离。
  - 命令行工具（`ward-cli`）刻意设计为不泄露秘密：仅提供 `ward-cli status`、`ward-cli lock`、`ward-cli generate` 和 `ward-cli completions`。打印密码或列出条目的命令已按设计移除；查看或复制凭据请直接打开 Ward。

## 各部分现状

| 部分 | 状态 |
|---|---|
| Windows 与 macOS 应用 | 已在自有电脑上使用虚构测试数据测试签名构建 |
| 浏览器扩展（Chromium） | 仅手势触发的 MV3 扩展已完成构建并通过策略检查；尚未上架扩展商店 |
| iPhone 与 Android 应用、Windows 通行密钥提供程序、网页密码库、无人值守机器代理 | 已编写；尚未在真实设备、浏览器或机器上运行 |
| Linux | 已接入无头合成测试流程；休眠/锁屏自动锁定仍待实现（[缺失项](../../docs/LINUX.md)） |

[docs/HANDOFF.md](../../docs/HANDOFF.md) 列出了每项测试、通过该测试的电脑以及仍待完成的事项。

Ward 在 2026 年 12 月 25 日前曾名为 RightPass。由于目前仅有合成测试密码库，所有应用名称、可执行程序（`ward`、`ward-engine`、`ward-cli`、`ward-mcp`、`ward-browser-host`）、包标识符（`com.orthiclabs.ward`）和原生消息宿主标识符（`com.orthiclabs.ward.vault`）均已永久更名为 Ward。

## 安全性

- [最终发布形态与边界](../../docs/WARD-FINAL-SHAPE.md)
- [密码学审计资料包](../../docs/security-review)
- [代理使用浏览器时 Ward 保护什么、不保护什么](../../docs/BROWSER_ISOLATION.md)
- [架构](../../docs/pack-v2/02_Architecture.md) 与 [代理访问](../../docs/pack-v2/04_Agent_Access.md)
- [私密报告漏洞](../../SECURITY.md)

## 参与开发

Rust 构建与测试统一通过 [RustRight](https://github.com/bogusyogi/rustright) 的 `gate` 运行；前端与包命令通过 `pnpm exec` 运行。详见 [CONTRIBUTING.md](../../CONTRIBUTING.md)。

本仓库包含应用的名称、文案、界面、配置与端到端测试；核心逻辑位于 [RightKit](https://github.com/bogusyogi/rightkit)。

| 目录 | 内容 |
|---|---|
| `src`、`src-tauri` | 桌面窗口及其宿主 |
| `crates` | 引擎进程、`ward-cli` 命令行、MCP 服务器、浏览器宿主、工作负载代理、Windows 通行密钥提供程序、移动端桥接与测试构建（`dev`） |
| `extension`、`web` | 浏览器扩展与网页密码库 |
| `apple`、`android` | 手机与 Mac 提供程序及其宿主应用 |
| `qa-e2e`、`journeys.toml`、`tests/scenarios` | 应用的端到端测试旅程 |
| `legal`、`packaging`、`assets` | 法律文本、安装包组件与品牌资源 |

## 许可证

[Apache License 2.0](../../LICENSE)；详见 [NOTICE](../../NOTICE)。第三方软件保留其各自许可证（[legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)）。Ward 名称与标志不在许可范围内：许可证第 6 条不授予商标权。

由 Rotten Hand LLC 旗下品牌 [Orthic Labs](https://orthiclabs.com) 打造。
