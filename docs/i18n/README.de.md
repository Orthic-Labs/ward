[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · Deutsch · [हिन्दी](README.hi.md)

> Diese Seite ist eine Übersetzung. Weicht sie vom [englischen README](../../README.md) ab, gilt die englische Fassung.

<img src="../../assets/brand/ward.svg" alt="Ward-Logo" width="96">

# Ward

Ein Passwortmanager für Desktop, Smartphone und Browser, mit dem nach deiner Genehmigung auch Coding-Agenten Zugangsdaten nutzen können.

> **Status: nicht veröffentlicht.** Es gibt noch nichts zum Herunterladen. Eine unabhängige Prüfung der Kryptografie steht noch aus; verwende Ward daher nur mit erfundenen Testdaten, niemals mit echten Passwörtern.

## Was Ward kann

- **Ein Tresor auf deinen eigenen Geräten.** Anlegen, sperren und entsperren, durchsuchen, Logins importieren, Backups erstellen und wiederherstellen.
- **Synchronisierung zwischen gekoppelten Geräten.** Funktioniert offline, löst Konflikte auf und lässt dich ein Gerät entfernen.
- **Zugangsdaten für Coding-Agenten.** Du genehmigst jede Anfrage im Fenster der App:
  - `rp run` gibt Secrets an ein einzelnes Programm weiter.
  - `rp read` und `rp totp` geben ein Secret aus, und `rp inject` füllt eine Vorlage aus. **Ein Agent, der diese Befehle ausführt, kann sehen, was sie ausgeben.**
  - Der MCP-Server lässt einen Agenten Zugangsdaten über einen Connector nutzen und gibt ihm das Secret niemals.

## Stand der einzelnen Teile

| Teil | Stand |
|---|---|
| App für Windows und macOS | Signierte Builds der Version 0.1.1 wurden auf unseren eigenen Computern getestet, mit erfundenen Daten |
| Browsererweiterung (Chromium und Firefox) | Geschrieben; in keinem Erweiterungs-Store |
| iPhone- und Android-Apps, Windows-Passkey-Provider, Web-Tresor, Broker für unbeaufsichtigte Rechner | Geschrieben; nie auf einem echten Gerät, in einem echten Browser oder auf einem echten Rechner gelaufen |
| Linux | Läuft noch nicht ([was fehlt](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) listet jeden Test auf, dazu den Computer, auf dem er bestanden wurde, und was noch offen ist.

Ward hieß bis zum 25. Dezember 2026 RightPass. Die Fenster der App, ihre Programm- und Dateinamen und die älteren Dokumente verwenden diesen Namen noch. Die internen IDs (`rightpass`, `com.orthiclabs.rightpass`) bleiben, wie sie sind, weil gespeicherte Tresore und Schlüssel davon abhängen.

## Sicherheit

- [Unterlagen für die Kryptografieprüfung](../../docs/security-review)
- [Was Ward schützt, wenn ein Agent in einem Browser arbeitet, und was nicht](../../docs/BROWSER_ISOLATION.md)
- [Architektur](../../docs/pack-v2/02_Architecture.md) und [Agentenzugriff](../../docs/pack-v2/04_Agent_Access.md)
- [Eine Sicherheitslücke vertraulich melden](../../SECURITY.md)

## Am Code arbeiten

Ein frischer Klon lässt sich noch nicht vollständig bauen: Einige der fest vorgegebenen [RightKit](https://github.com/bogusyogi/rightkit)-Versionen sind nicht veröffentlicht. Rust-Builds und -Tests laufen über `gate`, das Build-Werkzeug aus [RustRight](https://github.com/bogusyogi/rustright); Paketbefehle laufen über `pnpm exec`. Siehe [CONTRIBUTING.md](../../CONTRIBUTING.md).

Dieses Repository enthält Namen, Texte, Ansichten, Konfiguration und Tests der App. Die Logik liegt in RightKit.

| Ordner | Inhalt |
|---|---|
| `src`, `src-tauri` | Das Desktop-Fenster und sein Host |
| `crates` | Der Engine-Prozess, die `rp`-Kommandozeile, der MCP-Server, der Browser-Host, der Workload-Broker, der Windows-Passkey-Provider, die Bridges für die Smartphone-Apps und der Tester-Build (`dev`) |
| `extension`, `web` | Die Browsererweiterung und der Web-Tresor |
| `apple`, `android` | Die Provider für Smartphone und Mac und ihre Host-Apps |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | Die Journeys der App (End-to-End-Tests) |
| `legal`, `packaging`, `assets` | Rechtstexte, Installer-Bestandteile und die Markendateien |

## Lizenz

[Apache License 2.0](../../LICENSE); siehe [NOTICE](../../NOTICE). Software von Drittanbietern behält ihre eigenen Lizenzen ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). Name und Logo von Ward werden nicht lizenziert: Abschnitt 6 der Lizenz gewährt keine Markenrechte.

Entwickelt von [Orthic Labs](https://orthiclabs.com), einem Handelsnamen der Rotten Hand LLC.
