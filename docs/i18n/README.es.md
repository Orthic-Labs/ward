[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · Español · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> Esta página es una traducción. Si difiere del [README en inglés](../../README.md), la versión vigente es la inglesa.

<img src="../../assets/brand/ward.svg" alt="Logotipo de Ward" width="96">

# Ward

Un gestor de contraseñas para escritorio, teléfono y navegador que además permite a los agentes de programación usar una credencial después de que la apruebes.

> **Estado: no publicado.** Todavía no hay nada que descargar. Sigue pendiente una revisión independiente de la criptografía, así que usa Ward solo con datos de prueba inventados, nunca con contraseñas reales.

## Qué hace

- **Una bóveda en tus propios dispositivos.** Créala, bloquéala y desbloquéala, busca en ella, importa inicios de sesión, haz copias de seguridad y restáuralas.
- **Sincronización entre dispositivos emparejados.** Funciona sin conexión, resuelve conflictos y te permite quitar un dispositivo.
- **Credenciales para agentes de programación.** Apruebas cada solicitud en la ventana de la app:
  - `rp run` entrega secretos a un solo programa.
  - `rp read` y `rp totp` imprimen un secreto, y `rp inject` rellena una plantilla. **Un agente que ejecute estos comandos puede ver lo que imprimen.**
  - El servidor MCP permite que un agente use una credencial a través de un conector y nunca le entrega el secreto.

## En qué punto está cada parte

| Parte | Estado |
|---|---|
| App para Windows y macOS | Las compilaciones firmadas de la 0.1.1 se probaron en nuestros propios equipos, con datos inventados |
| Extensión de navegador (Chromium y Firefox) | Código escrito; no está en ninguna tienda de extensiones |
| Apps para iPhone y Android, proveedor de claves de acceso (passkeys) para Windows, bóveda web, broker para equipos desatendidos | Código escrito; nunca se ha ejecutado en un dispositivo, navegador o equipo real |
| Linux | Todavía no funciona ([qué falta](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) enumera todas las pruebas, en qué equipo se superó cada una y qué sigue pendiente.

Ward se llamó RightPass hasta el 25 de diciembre de 2026. Las propias ventanas de la app, los nombres de su programa y de sus archivos y los documentos más antiguos todavía usan ese nombre. Los identificadores internos (`rightpass`, `com.orthiclabs.rightpass`) se quedan como están, porque las bóvedas guardadas y las claves almacenadas dependen de ellos.

## Seguridad

- [Documentación para la revisión criptográfica](../../docs/security-review)
- [Qué protege Ward cuando un agente trabaja en un navegador y qué no](../../docs/BROWSER_ISOLATION.md)
- [Arquitectura](../../docs/pack-v2/02_Architecture.md) y [acceso de los agentes](../../docs/pack-v2/04_Agent_Access.md)
- [Informar de una vulnerabilidad en privado](../../SECURITY.md)

## Trabajar en el código

Un clon limpio todavía no compila por completo: algunas de las versiones de [RightKit](https://github.com/bogusyogi/rightkit) que fija no están publicadas. Las compilaciones y pruebas de Rust se ejecutan mediante `gate`, la herramienta de compilación de [RustRight](https://github.com/bogusyogi/rustright); los comandos de los paquetes se ejecutan mediante `pnpm exec`. Consulta [CONTRIBUTING.md](../../CONTRIBUTING.md).

Este repositorio contiene los nombres, textos, pantallas, configuración y pruebas de la app. La lógica está en RightKit.

| Carpeta | Qué contiene |
|---|---|
| `src`, `src-tauri` | La ventana de escritorio y su host |
| `crates` | El proceso del motor, la línea de comandos `rp`, el servidor MCP, el host del navegador, el broker de cargas de trabajo, el proveedor de claves de acceso para Windows, los puentes para teléfonos y la compilación para testers (`dev`) |
| `extension`, `web` | La extensión de navegador y la bóveda web |
| `apple`, `android` | Los proveedores para teléfonos y Mac, y sus apps anfitrionas |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | Los recorridos de usuario de extremo a extremo (journeys) de la app |
| `legal`, `packaging`, `assets` | Textos legales, componentes del instalador y archivos de marca |

## Licencia

[Apache License 2.0](../../LICENSE); consulta [NOTICE](../../NOTICE). El software de terceros conserva sus propias licencias ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). El nombre y el logotipo de Ward no se licencian: la sección 6 de la licencia no concede ningún derecho de marca.

Hecho por [Orthic Labs](https://orthiclabs.com), nombre comercial de Rotten Hand LLC.
