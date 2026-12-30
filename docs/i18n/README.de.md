[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · **Deutsch** · [हिन्दी](README.hi.md)

<img src="../../assets/brand/ward.svg" alt="Ward-Logo" width="96">

# Ward

Ein Passwortmanager für Desktop, Smartphone und Browser, mit dem Coding-Agenten nach deiner Freigabe Zugangsdaten nutzen können, ohne das Geheimnis zu sehen.

> **Status: nicht veröffentlicht.** Es gibt noch keinen Download. Eine unabhängige Prüfung der Kryptografie steht noch aus; nutze Ward daher nur mit frei erfundenen Testdaten, niemals mit echten Passwörtern.

## Was es kann

- **Ein Tresor auf deinen eigenen Geräten.** Erstellen, sperren und entsperren, durchsuchen, Logins importieren, Backups erstellen und wiederherstellen.
- **Synchronisierung zwischen gekoppelten Geräten.** Funktioniert offline, löst Konflikte und erlaubt das Entfernen einzelner Geräte.
- **Zugangsdaten für Coding-Agenten.**
  - Der MCP-Server (`ward-mcp`) lässt einen Agenten nach deiner Freigabe in Ward eine Zugangsdatei über einen erlaubten, typisierten Connector nutzen und gibt das Geheimnis weder aus noch zurück, solange du die Ausgabe nicht erlaubst. Das ist keine Isolation: Agenten unter demselben Betriebssystembenutzer sind nicht voneinander getrennt.
  - Die Kommandozeile (`ward-cli`) ist bewusst nicht-offenlegend: sie bietet nur `ward-cli status`, `ward-cli lock`, `ward-cli generate` und `ward-cli completions`. Befehle zum Ausgeben von Geheimnissen oder Auflisten von Einträgen sind absichtlich entfernt; öffne Ward direkt, um Zugangsdaten anzuzeigen oder zu kopieren.

## Stand der einzelnen Teile

| Teil | Zustand |
|---|---|
| Windows- und macOS-App | Signierte Test-Builds auf eigenen Rechnern mit Testdaten geprüft |
| Browser-Erweiterung (Chromium) | Gestenbasierte MV3-Erweiterung gebaut und per Policy-Check geprüft; nicht in Stores |
| iPhone- und Android-Apps, Windows-Passkey-Provider, Web-Tresor, Broker für unbeaufsichtigte Rechner | Geschrieben; noch nicht auf echten Geräten oder Rechnern ausgeführt |
| Linux | Headless-Testlauf angebunden; automatische Sperre bei Ruhezustand/Bildschirmsperre noch offen ([was fehlt](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) führt alle ausgeführten Tests und offenen Punkte auf.

Ward hieß bis zum 25. Dezember 2026 RightPass. Da nur synthetische Test-Tresore existieren, wurden alle App-Namen, Binärdateien (`ward`, `ward-engine`, `ward-cli`, `ward-mcp`, `ward-browser-host`), Bundle-IDs (`com.orthiclabs.ward`) und Native-Messaging-Host-IDs (`com.orthiclabs.ward.vault`) dauerhaft auf Ward umgestellt.

## Sicherheit

- [Endgültige Release-Spezifikation und Grenzen](../../docs/WARD-FINAL-SHAPE.md)
- [Kryptografie-Prüfpaket](../../docs/security-review)
- [Was Ward schützt, wenn ein Agent im Browser arbeitet, und was nicht](../../docs/BROWSER_ISOLATION.md)
- [Architektur](../../docs/pack-v2/02_Architecture.md) und [Agentenzugriff](../../docs/pack-v2/04_Agent_Access.md)
- [Sicherheitslücke privat melden](../../SECURITY.md)

## Am Code arbeiten

Rust-Builds und -Tests laufen über `gate` aus [RustRight](https://github.com/bogusyogi/rustright); Paketbefehle über `pnpm exec`. Siehe [CONTRIBUTING.md](../../CONTRIBUTING.md).

Dieses Repository enthält Namen, Texte, Oberflächen, Konfiguration und Tests der App; die Logik liegt in [RightKit](https://github.com/bogusyogi/rightkit).

| Ordner | Inhalt |
|---|---|
| `src`, `src-tauri` | Desktop-Fenster und Host |
| `crates` | Engine-Prozess, `ward-cli`, MCP-Server, Browser-Host, Workload-Broker, Windows-Passkey-Provider, Mobil-Bridges und Test-Build (`dev`) |
| `extension`, `web` | Browser-Erweiterung und Web-Tresor |
| `apple`, `android` | Mobil- und Mac-Provider sowie Host-Apps |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | E2E-Journeys der App |
| `legal`, `packaging`, `assets` | Rechtliche Texte, Installer-Teile und Markendateien |

## Lizenz

[Apache License 2.0](../../LICENSE); siehe [NOTICE](../../NOTICE). Drittanbieter-Software behält ihre eigenen Lizenzen ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). Name und Logo von Ward sind nicht lizenziert: Abschnitt 6 gewährt keine Markenrechte.

Entwickelt von [Orthic Labs](https://orthiclabs.com), einem Handelsnamen der Rotten Hand LLC.
