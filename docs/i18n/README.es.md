[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<img src="../../assets/brand/ward.svg" alt="Logotipo de Ward" width="96">

# Ward

Un gestor de contraseñas para escritorio, teléfono y navegador que también permite a los agentes de programación usar una credencial tras tu aprobación, sin exponer el secreto.

> **Estado: no publicado.** Todavía no hay descargas disponibles. La auditoría independiente de la criptografía sigue abierta; usa Ward solo con datos ficticios de prueba, nunca con contraseñas reales.

## Qué hace

- **Una bóveda en tus propios dispositivos.** Crear, bloquear y desbloquear, buscar, importar accesos, hacer copias de seguridad y restaurarlas.
- **Sincronización entre dispositivos vinculados.** Funciona sin conexión, resuelve conflictos y permite eliminar dispositivos.
- **Credenciales para agentes de programación.**
  - El servidor MCP (`ward-mcp`) permite a un agente usar una credencial mediante un conector tipado autorizado tras aprobar la solicitud en Ward, y no imprime ni devuelve el secreto salvo que permitas la salida. Esto no es aislamiento: los agentes que se ejecutan con el mismo usuario del sistema no están separados entre sí.
  - La línea de comandos (`ward-cli`) es deliberadamente no divulgativa: solo ofrece `ward-cli status`, `ward-cli lock`, `ward-cli generate` y `ward-cli completions`. Los comandos que imprimen secretos o listan elementos se eliminaron por diseño; abre Ward directamente para ver o copiar una credencial.

## Estado de cada parte

| Parte | Estado |
|---|---|
| Aplicación de Windows y macOS | Compilaciones de prueba firmadas ejecutadas en nuestros equipos con datos ficticios |
| Extensión de navegador (Chromium) | Extensión MV3 solo por gesto compilada y validada por políticas; no publicada en tiendas |
| Apps de iPhone y Android, proveedor de passkeys de Windows, bóveda web, broker para máquinas desatendidas | Escritos; aún no probados en un dispositivo o máquina real |
| Linux | Pruebas sintéticas headless conectadas; falta el bloqueo automático al suspender o bloquear pantalla ([qué falta](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) detalla cada prueba ejecutada y lo que sigue pendiente.

Ward se llamó RightPass hasta el 25 de diciembre de 2026. Como solo existen bóvedas sintéticas de prueba, todos los nombres de aplicación, binarios (`ward`, `ward-engine`, `ward-cli`, `ward-mcp`, `ward-browser-host`), identificadores de paquete (`com.orthiclabs.ward`) e identificadores del host de mensajería nativa (`com.orthiclabs.ward.vault`) se han renombrado permanentemente a Ward.

## Seguridad

- [Especificación final de lanzamiento y límites](../../docs/WARD-FINAL-SHAPE.md)
- [Paquete de revisión criptográfica](../../docs/security-review)
- [Qué protege Ward cuando un agente trabaja en el navegador y qué no](../../docs/BROWSER_ISOLATION.md)
- [Arquitectura](../../docs/pack-v2/02_Architecture.md) y [acceso de agentes](../../docs/pack-v2/04_Agent_Access.md)
- [Informar de una vulnerabilidad de forma privada](../../SECURITY.md)

## Trabajar en el código

Las compilaciones y pruebas de Rust se ejecutan mediante `gate` de [RustRight](https://github.com/bogusyogi/rustright); los comandos de paquetes se ejecutan con `pnpm exec`. Consulta [CONTRIBUTING.md](../../CONTRIBUTING.md).

Este repositorio contiene los nombres, textos, pantallas, configuración y pruebas de la app; la lógica reside en [RightKit](https://github.com/bogusyogi/rightkit).

| Carpeta | Contenido |
|---|---|
| `src`, `src-tauri` | Ventana de escritorio y su host |
| `crates` | Motor, CLI `ward-cli`, servidor MCP, host de navegador, broker de cargas, proveedor de passkeys de Windows, puentes móviles y compilación de pruebas (`dev`) |
| `extension`, `web` | Extensión de navegador y bóveda web |
| `apple`, `android` | Proveedores de móvil y Mac y sus apps anfitrionas |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | Recorridos de pruebas E2E |
| `legal`, `packaging`, `assets` | Textos legales, empaquetado y archivos de marca |

## Licencia

[Apache License 2.0](../../LICENSE); consulta [NOTICE](../../NOTICE). El software de terceros conserva sus propias licencias ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). El nombre y el logotipo de Ward no están licenciados: la sección 6 no concede derechos de marca.

Creado por [Orthic Labs](https://orthiclabs.com), nombre comercial de Rotten Hand LLC.
