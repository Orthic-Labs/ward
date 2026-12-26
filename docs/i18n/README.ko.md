[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> 이 페이지는 번역본입니다. [영어 README](../../README.md)와 내용이 다르면 영어판이 최신입니다.

<img src="../../assets/brand/ward.svg" alt="Ward 로고" width="96">

# Ward

데스크톱, 휴대폰, 브라우저에서 쓰는 비밀번호 관리자로, 사용자가 승인하면 코딩 에이전트도 자격 증명을 사용할 수 있습니다.

> **상태: 출시되지 않음.** 아직 다운로드할 수 있는 것이 없습니다. 암호화에 대한 독립적인 검토가 아직 끝나지 않았으므로, Ward는 가짜로 만든 테스트 데이터로만 사용하고 실제 비밀번호는 절대 넣지 마세요.

## 하는 일

- **사용자 기기에 있는 보관함(vault).** 보관함을 만들고, 잠그고, 잠금 해제하고, 검색할 수 있으며, 로그인 정보를 가져오고 백업을 만들어 복원할 수 있습니다.
- **페어링된 기기 간 동기화.** 오프라인에서도 작동하고, 동기화 충돌을 해결하며, 기기를 제거할 수 있습니다.
- **코딩 에이전트를 위한 자격 증명.** 사용자가 앱 창에서 요청을 하나하나 승인합니다.
  - `rp run`은 하나의 프로그램에 비밀 값을 전달합니다.
  - `rp read`와 `rp totp`는 비밀 값을 출력하고, `rp inject`는 템플릿을 채웁니다. **에이전트가 이 명령을 실행하면 출력된 내용을 볼 수 있습니다.**
  - MCP 서버를 이용하면 에이전트가 커넥터를 통해 자격 증명을 사용할 수 있으며, 비밀 값은 에이전트에 절대 전달되지 않습니다.

## 부분별 현황

| 부분 | 상태 |
|---|---|
| Windows 및 macOS 앱 | 서명된 0.1.1 빌드를 저희 컴퓨터에서 가짜 데이터로 테스트함 |
| 브라우저 확장 프로그램(Chromium 및 Firefox) | 작성됨, 어떤 확장 프로그램 스토어에도 올라가 있지 않음 |
| iPhone 및 Android 앱, Windows 패스키 공급자, 웹 보관함, 무인 머신용 브로커 | 작성됨, 실제 기기, 브라우저, 머신에서 실행한 적이 한 번도 없음 |
| Linux | 아직 실행되지 않음([빠진 것](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md)에는 모든 테스트와 각 테스트가 통과한 컴퓨터, 아직 남아 있는 작업이 정리되어 있습니다.

Ward의 이름은 2026년 12월 25일까지 RightPass였습니다. 앱의 창과 프로그램 및 파일 이름, 이전 문서에서는 아직 그 이름을 사용합니다. 저장된 보관함과 키가 내부 ID(`rightpass`, `com.orthiclabs.rightpass`)에 의존하므로 이 ID는 그대로 유지합니다.

## 보안

- [암호화 검토 자료](../../docs/security-review)
- [에이전트가 브라우저에서 작업할 때 Ward가 보호하는 것과 보호하지 않는 것](../../docs/BROWSER_ISOLATION.md)
- [아키텍처](../../docs/pack-v2/02_Architecture.md) 및 [에이전트 액세스](../../docs/pack-v2/04_Agent_Access.md)
- [취약점 비공개 제보](../../SECURITY.md)

## 코드 작업하기

새로 클론한 저장소는 아직 전체가 빌드되지는 않습니다. 고정해 둔 [RightKit](https://github.com/bogusyogi/rightkit) 버전 중 일부가 아직 공개되지 않았기 때문입니다. Rust 빌드와 테스트는 [RustRight](https://github.com/bogusyogi/rustright)의 빌드 도구인 `gate`로 실행하고, 패키지 명령은 `pnpm exec`로 실행합니다. [CONTRIBUTING.md](../../CONTRIBUTING.md)를 참고하세요.

이 저장소에는 앱의 이름, 문구, 화면, 구성, 테스트가 들어 있습니다. 로직은 RightKit에 있습니다.

| 폴더 | 내용 |
|---|---|
| `src`, `src-tauri` | 데스크톱 창과 그 호스트 |
| `crates` | 엔진 프로세스, `rp` 명령줄 도구, MCP 서버, 브라우저 호스트, 워크로드 브로커, Windows 패스키 공급자, 휴대폰 브리지, 테스터용 빌드(`dev`) |
| `extension`, `web` | 브라우저 확장 프로그램과 웹 보관함 |
| `apple`, `android` | 휴대폰 및 Mac용 공급자와 해당 호스트 앱 |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | 앱의 사용자 여정 테스트 |
| `legal`, `packaging`, `assets` | 법적 문서, 설치 프로그램 구성 요소, 브랜드 파일 |

## 라이선스

[Apache License 2.0](../../LICENSE)이 적용됩니다. [NOTICE](../../NOTICE)를 참고하세요. 서드파티 소프트웨어에는 각자의 라이선스가 그대로 적용됩니다([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). Ward 이름과 로고에는 사용 허가가 부여되지 않습니다. 라이선스 제6조는 상표권을 일절 부여하지 않습니다.

Rotten Hand LLC가 사용하는 상호인 [Orthic Labs](https://orthiclabs.com)에서 만들었습니다.
