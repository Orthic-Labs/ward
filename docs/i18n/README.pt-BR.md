[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · Português (Brasil) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> Esta página é uma tradução. Se houver diferença em relação ao [README em inglês](../../README.md), vale a versão em inglês.

<img src="../../assets/brand/ward.svg" alt="Logotipo do Ward" width="96">

# Ward

Um gerenciador de senhas para desktop, celular e navegador que também permite que agentes de programação usem uma credencial depois da sua aprovação.

> **Status: não lançado.** Ainda não há nada para baixar. Uma revisão independente da criptografia continua pendente, então use o Ward somente com dados de teste fictícios, nunca com senhas reais.

## O que ele faz

- **Um cofre nos seus próprios dispositivos.** Crie, bloqueie e desbloqueie o cofre, pesquise nele, importe logins, faça backups e restaure-os.
- **Sincronização entre dispositivos pareados.** Funciona offline, resolve conflitos e permite remover um dispositivo.
- **Credenciais para agentes de programação.** Você aprova cada solicitação na janela do app:
  - `rp run` entrega segredos a um único programa.
  - `rp read` e `rp totp` exibem um segredo, e `rp inject` preenche um template. **Um agente que executa esses comandos pode ver o que eles exibem.**
  - O servidor MCP permite que um agente use uma credencial por meio de um conector e nunca entrega o segredo a ele.

## Situação de cada parte

| Parte | Situação |
|---|---|
| App para Windows e macOS | Builds assinados da versão 0.1.1 foram testados nos nossos próprios computadores, com dados fictícios |
| Extensão de navegador (Chromium e Firefox) | Código escrito; não está em nenhuma loja de extensões |
| Apps para iPhone e Android, provedor de chaves de acesso (passkeys) do Windows, cofre web, broker para máquinas não assistidas | Código escrito; nunca executado em um dispositivo, navegador ou máquina real |
| Linux | Ainda não funciona ([o que falta](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) lista todos os testes, em qual computador cada um passou e o que ainda está pendente.

O Ward se chamava RightPass até 25 de dezembro de 2026. As janelas do próprio app, os nomes do programa e dos arquivos e os documentos mais antigos ainda usam esse nome. Os identificadores internos (`rightpass`, `com.orthiclabs.rightpass`) continuam como estão, porque os cofres salvos e as chaves armazenadas dependem deles.

## Segurança

- [Material para a revisão da criptografia](../../docs/security-review)
- [O que o Ward protege quando um agente trabalha em um navegador, e o que ele não protege](../../docs/BROWSER_ISOLATION.md)
- [Arquitetura](../../docs/pack-v2/02_Architecture.md) e [acesso de agentes](../../docs/pack-v2/04_Agent_Access.md)
- [Relate uma vulnerabilidade de forma privada](../../SECURITY.md)

## Como trabalhar no código

Um clone limpo ainda não compila por completo: algumas das versões do [RightKit](https://github.com/bogusyogi/rightkit) que ele fixa não foram publicadas. Os builds e testes em Rust rodam pelo `gate`, a ferramenta de build do [RustRight](https://github.com/bogusyogi/rustright); os comandos dos pacotes rodam pelo `pnpm exec`. Veja [CONTRIBUTING.md](../../CONTRIBUTING.md).

Este repositório contém os nomes, os textos, as telas, a configuração e os testes do app. A lógica está no RightKit.

| Pasta | O que contém |
|---|---|
| `src`, `src-tauri` | A janela do app para desktop e o host dela |
| `crates` | O processo do motor, a linha de comando `rp`, o servidor MCP, o host do navegador, o broker de workloads, o provedor de chaves de acesso do Windows, as pontes para celular e o build para testadores (`dev`) |
| `extension`, `web` | A extensão de navegador e o cofre web |
| `apple`, `android` | Os provedores para celular e Mac e os apps que os hospedam |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | As jornadas do app (testes de ponta a ponta) |
| `legal`, `packaging`, `assets` | Textos legais, partes do instalador e os arquivos da marca |

## Licença

[Apache License 2.0](../../LICENSE); veja [NOTICE](../../NOTICE). O software de terceiros mantém as próprias licenças ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). O nome e o logotipo do Ward não são licenciados: a seção 6 da licença não concede nenhum direito de marca.

Feito pela [Orthic Labs](https://orthiclabs.com), nome fantasia da Rotten Hand LLC.
