[English](../../README.md) · 简体中文 · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> 本页是译文。如与[英文版 README](../../README.md) 不一致，以英文版为准。

<img src="../../assets/brand/ward.svg" alt="Ward 标志" width="96">

# Ward

一款适用于桌面、手机和浏览器的密码管理器，还能让编程智能体在你批准后使用凭据。

> **状态：未发布。** 目前还没有任何可下载的内容。针对密码学部分的独立评审仍未完成，因此只能配合虚构的测试数据使用 Ward，绝不要用于真实密码。

## 功能

- **密码库保存在你自己的设备上。** 创建、锁定和解锁密码库，在其中搜索，导入登录信息，创建备份并从备份恢复。
- **在已配对的设备之间同步。** 可离线使用，能解决同步冲突，也可以移除设备。
- **为编程智能体提供凭据。** 每个请求都由你在应用窗口中批准：
  - `rp run` 把机密信息提供给一个程序。
  - `rp read` 和 `rp totp` 输出一条机密信息，`rp inject` 填充模板。**运行这些命令的智能体能看到它们输出的内容。**
  - MCP 服务器让智能体通过连接器使用凭据，但绝不会把机密信息交给它。

## 各部分的状态

| 部分 | 状态 |
|---|---|
| Windows 和 macOS 应用 | 已签名的 0.1.1 构建版本在我们自己的电脑上用虚构数据测试过 |
| 浏览器扩展（Chromium 和 Firefox） | 已编写；未在任何扩展商店上架 |
| iPhone 和 Android 应用、Windows 通行密钥提供程序、网页版密码库、面向无人值守机器的代理服务（broker） | 已编写；从未在真实的设备、浏览器或机器上运行过 |
| Linux | 尚不能运行（[还缺什么](../../docs/LINUX.md)） |

[docs/HANDOFF.md](../../docs/HANDOFF.md) 列出了每一项测试、在哪台电脑上通过，以及仍未完成的事项。

Ward 在 2026 年 12 月 25 日之前名为 RightPass。应用自身的窗口、程序名和文件名，以及较早的文档仍在使用旧名。内部标识符（`rightpass`、`com.orthiclabs.rightpass`）保持不变，因为已保存的密码库和已存储的密钥依赖它们。

## 安全

- [密码学评审资料](../../docs/security-review)
- [智能体在浏览器中工作时，Ward 能保护什么、不能保护什么](../../docs/BROWSER_ISOLATION.md)
- [架构](../../docs/pack-v2/02_Architecture.md)和[智能体访问](../../docs/pack-v2/04_Agent_Access.md)
- [以非公开方式报告漏洞](../../SECURITY.md)

## 参与开发

全新克隆的仓库目前还无法完整构建：它锁定的部分 [RightKit](https://github.com/bogusyogi/rightkit) 版本尚未发布。Rust 的构建和测试通过 `gate` 运行，这是来自 [RustRight](https://github.com/bogusyogi/rustright) 的构建工具；软件包命令通过 `pnpm exec` 运行。见 [CONTRIBUTING.md](../../CONTRIBUTING.md)。

本仓库存放应用的名称、文案、界面、配置和测试。逻辑部分在 RightKit 中。

| 文件夹 | 内容 |
|---|---|
| `src`、`src-tauri` | 桌面窗口及其宿主 |
| `crates` | 引擎进程、`rp` 命令行工具、MCP 服务器、浏览器宿主程序、工作负载代理服务（broker）、Windows 通行密钥提供程序、手机桥接层和供测试人员使用的构建版本（`dev`） |
| `extension`、`web` | 浏览器扩展和网页版密码库 |
| `apple`、`android` | 手机和 Mac 上的提供程序及其宿主应用 |
| `qa-e2e`、`journeys.toml`、`tests/scenarios` | 应用的用户旅程测试（驱动真实应用的端到端测试） |
| `legal`、`packaging`、`assets` | 法律文本、安装程序组件和品牌文件 |

## 许可证

[Apache License 2.0](../../LICENSE)；见 [NOTICE](../../NOTICE)。第三方软件保留各自的许可证（[legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)）。Ward 的名称和标志不在许可范围内：该许可证第 6 条不授予任何商标权。

由 [Orthic Labs](https://orthiclabs.com) 开发，该名称是 Rotten Hand LLC 对外经营使用的商号。
