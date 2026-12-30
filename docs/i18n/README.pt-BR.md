[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Português (Brasil)** · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<img src="../../assets/brand/ward.svg" alt="Logotipo do Ward" width="96">

# Ward

Um gerenciador de senhas para desktop, celular e navegador que também permite que agentes de programação usem uma credencial após sua aprovação, sem expor o segredo.

> **Status: não lançado.** Ainda não há nada para baixar. Uma revisão independente da criptografia segue aberta; use o Ward apenas com dados fictícios de teste, nunca com senhas reais.

## O que ele faz

- **Um cofre nos seus próprios dispositivos.** Criar, bloquear e desbloquear, pesquisar, importar logins, fazer backups e restaurá-los.
- **Sincronização entre dispositivos pareados.** Funciona offline, resolve conflitos e permite remover dispositivos.
- **Credenciais para agentes de programação.**
  - O servidor MCP (`ward-mcp`) permite que um agente use uma credencial por meio de um conector tipado autorizado após você aprovar o pedido no Ward, sem exibir nem devolver o segredo, a menos que você permita a saída. Isso não é isolamento: agentes executados pelo mesmo usuário do sistema não são separados entre si.
  - A linha de comando (`ward-cli`) não divulga segredos por design: oferece apenas `ward-cli status`, `ward-cli lock`, `ward-cli generate` e `ward-cli completions`. Comandos que imprimem segredos ou listam itens foram removidos; abra o Ward diretamente para ver ou copiar uma credencial.

## Onde cada parte está

| Parte | Estado |
|---|---|
| App para Windows e macOS | Compilações de teste assinadas executadas em nossos computadores com dados fictícios |
| Extensão de navegador (Chromium) | Extensão MV3 acionada apenas por gesto compilada e verificada; fora das lojas |
| Apps de iPhone e Android, provedor de passkeys do Windows, cofre web, broker para máquinas sem supervisão | Escritos; ainda não executados em dispositivo ou máquina real |
| Linux | Suite sintética headless conectada; bloqueio automático ao suspender/bloquear tela ainda aberto ([o que falta](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) lista cada teste realizado e o que ainda está em aberto.

O Ward se chamava RightPass até 25 de dezembro de 2026. Como existem apenas cofres sintéticos de teste, todos os nomes do app, binários (`ward`, `ward-engine`, `ward-cli`, `ward-mcp`, `ward-browser-host`), IDs de pacote (`com.orthiclabs.ward`) e IDs do host de mensagens nativas (`com.orthiclabs.ward.vault`) foram renomeados permanentemente para Ward.

## Segurança

- [Forma final de lançamento e limites](../../docs/WARD-FINAL-SHAPE.md)
- [Pacote de revisão criptográfica](../../docs/security-review)
- [O que o Ward protege quando um agente usa o navegador, e o que não protege](../../docs/BROWSER_ISOLATION.md)
- [Arquitetura](../../docs/pack-v2/02_Architecture.md) e [acesso de agentes](../../docs/pack-v2/04_Agent_Access.md)
- [Relatar uma vulnerabilidade em privado](../../SECURITY.md)

## Trabalhando no código

Compilações e testes Rust rodam exclusivamente via `gate`, do [RustRight](https://github.com/bogusyogi/rustright); comandos de pacotes rodam com `pnpm exec`. Veja [CONTRIBUTING.md](../../CONTRIBUTING.md).

Este repositório mantém os nomes, textos, telas, configuração e testes do app; a lógica fica no [RightKit](https://github.com/bogusyogi/rightkit).

| Pasta | Conteúdo |
|---|---|
| `src`, `src-tauri` | Janela desktop e seu host |
| `crates` | Motor, CLI `ward-cli`, servidor MCP, host do navegador, broker de cargas, provedor de passkeys do Windows, pontes móveis e build de teste (`dev`) |
| `extension`, `web` | Extensão do navegador e cofre web |
| `apple`, `android` | Provedores de celular e Mac e seus apps hospedeiros |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | Jornadas de teste E2E |
| `legal`, `packaging`, `assets` | Textos legais, instalador e arquivos de marca |

## Licença

[Apache License 2.0](../../LICENSE); consulte [NOTICE](../../NOTICE). Softwares de terceiros mantêm suas licenças próprias ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). O nome e o logotipo do Ward não são licenciados: a seção 6 não concede direitos de marca.

Feito pela [Orthic Labs](https://orthiclabs.com), nome comercial da Rotten Hand LLC.
