[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<img src="../../assets/brand/ward.svg" alt="Ward 로고" width="96">

# Ward

데스크톱, 모바일 및 브라우저용 비밀번호 관리자이며, 사용자가 승인한 경우 코딩 에이전트가 비밀 값을 읽지 않고 자격 증명을 사용할 수 있도록 합니다.

> **상태: 미출시.** 아직 다운로드할 수 있는 릴리스가 없습니다. 독립적인 암호학 검토가 진행 중이므로 실제 비밀번호가 아닌 가상의 테스트 데이터만 사용하세요.

## 주요 기능

- **내 기기의 볼트.** 생성, 잠금 및 잠금 해제, 검색, 로그인 가져오기, 백업 생성 및 복원.
- **페어링된 기기 간 동기화.** 오프라인 작동, 충돌 해결, 기기 제거 지원.
- **코딩 에이전트를 위한 자격 증명 사용.**
  - MCP 서버(`ward-mcp`)는 Ward 창에서 승인한 후 허용된 형식화 커넥터를 통해 에이전트가 자격 증명을 사용하게 하며, 출력을 허용하지 않는 한 비밀 값을 표시하거나 반환하지 않습니다. 다만 이는 격리가 아닙니다. 같은 OS 사용자로 실행되는 에이전트끼리는 서로 분리되지 않습니다.
  - 명령줄 도구(`ward-cli`)는 의도적으로 비공개 설계되어 `ward-cli status`, `ward-cli lock`, `ward-cli generate`, `ward-cli completions`만 제공합니다. 비밀을 출력하거나 항목을 조회하는 명령은 설계상 제거되었으며, 자격 증명 확인 및 복사는 Ward 앱에서 직접 수행합니다.

## 구성 요소 현황

| 영역 | 상태 |
|---|---|
| Windows 및 macOS 앱 | 가상 테스트 데이터로 서명된 테스트 빌드 검증 중 |
| 브라우저 확장 프로그램(Chromium) | 제스처 전용 MV3 확장 빌드 및 정책 검증 완료(스토어 미등록) |
| iPhone 및 Android 앱, Windows 패스키 공급자, 웹 볼트, 무인 머신 브로커 | 구현 완료; 실제 기기·환경 미실행 |
| Linux | 헤드리스 합성 검증 하네스 연결 완료; 절전/화면 잠금 자동 잠금 미구현([누락 항목](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md)에서 전체 테스트 내역과 남은 과제를 확인할 수 있습니다.

Ward는 2026년 12월 25일까지 RightPass라는 이름이었습니다. 현재는 테스트용 볼트만 존재하므로 모든 앱 이름, 바이너리(`ward`, `ward-engine`, `ward-cli`, `ward-mcp`, `ward-browser-host`), 번들 ID(`com.orthiclabs.ward`), 네이티브 메시징 호스트 ID(`com.orthiclabs.ward.vault`)가 영구적으로 Ward로 변경되었습니다.

## 보안

- [최종 릴리스 형태 및 경계](../../docs/WARD-FINAL-SHAPE.md)
- [암호학 검토 팩](../../docs/security-review)
- [에이전트가 브라우저에서 작업할 때 Ward가 보호하는 범위와 보호하지 않는 범위](../../docs/BROWSER_ISOLATION.md)
- [아키텍처](../../docs/pack-v2/02_Architecture.md) 및 [에이전트 접근](../../docs/pack-v2/04_Agent_Access.md)
- [취약점 비공개 신고](../../SECURITY.md)

## 코드 작업

Rust 빌드 및 테스트는 [RustRight](https://github.com/bogusyogi/rustright)의 `gate`를 통해, 패키지 명령은 `pnpm exec`를 통해 실행합니다. 자세한 내용은 [CONTRIBUTING.md](../../CONTRIBUTING.md)를 참고하세요.

이 저장소에는 앱의 이름, 문구, 화면, 설정 및 테스트가 있으며 핵심 로직은 [RightKit](https://github.com/bogusyogi/rightkit)에 있습니다.

| 폴더 | 내용 |
|---|---|
| `src`, `src-tauri` | 데스크톱 창 및 호스트 |
| `crates` | 엔진 프로세스, `ward-cli`, MCP 서버, 브라우저 호스트, 워크로드 브로커, Windows 패스키 공급자, 모바일 브리지 및 테스터 빌드(`dev`) |
| `extension`, `web` | 브라우저 확장 및 웹 볼트 |
| `apple`, `android` | 모바일·Mac 공급자 및 호스트 앱 |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | 앱 E2E 저니 |
| `legal`, `packaging`, `assets` | 법적 문서, 설치 파일 구성 요소 및 브랜드 자산 |

## 라이선스

[Apache License 2.0](../../LICENSE); [NOTICE](../../NOTICE) 참조. 서드파티 소프트웨어는 각자의 라이선스를 따릅니다([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). Ward 이름과 로고는 라이선스 대상이 아니며 제6조는 상표권을 부여하지 않습니다.

Rotten Hand LLC의 사업 명칭인 [Orthic Labs](https://orthiclabs.com)가 제작했습니다.
