[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · Français · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> Cette page est une traduction. En cas de différence avec le [README en anglais](../../README.md), c’est la version anglaise qui est à jour.

<img src="../../assets/brand/ward.svg" alt="Logo de Ward" width="96">

# Ward

Un gestionnaire de mots de passe pour ordinateur, téléphone et navigateur, qui permet aussi aux agents de codage d’utiliser des identifiants de connexion après votre approbation.

> **Statut : non publié.** Il n’y a encore rien à télécharger. Une revue indépendante de la cryptographie reste à mener à terme : n’utilisez donc Ward qu’avec des données de test inventées, jamais avec de vrais mots de passe.

## Ce que fait l’application

- **Un coffre-fort sur vos propres appareils.** Créez-le, verrouillez-le et déverrouillez-le, faites-y des recherches, importez des identifiants, effectuez des sauvegardes et restaurez-les.
- **Synchronisation entre appareils associés.** Fonctionne hors ligne, résout les conflits et vous permet de retirer un appareil.
- **Des identifiants de connexion pour les agents de codage.** Vous approuvez chaque demande dans la fenêtre de l’application :
  - `rp run` transmet des secrets à un seul programme.
  - `rp read` et `rp totp` affichent un secret, et `rp inject` remplit un template. **Un agent qui exécute ces commandes peut voir ce qu’elles affichent.**
  - Le serveur MCP permet à un agent d’utiliser des identifiants de connexion par l’intermédiaire d’un connecteur et ne lui donne jamais le secret.

## Où en est chaque partie

| Partie | État |
|---|---|
| Application Windows et macOS | Des builds 0.1.1 signés ont été testés sur nos propres ordinateurs, avec des données inventées |
| Extension de navigateur (Chromium et Firefox) | Code écrit ; absente de toutes les boutiques d’extensions |
| Applications iPhone et Android, fournisseur de clés d’accès (passkeys) pour Windows, coffre-fort web, broker pour les machines sans opérateur | Code écrit ; jamais exécuté sur un véritable appareil, un véritable navigateur ou une véritable machine |
| Linux | Ne fonctionne pas encore ([ce qui manque](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) énumère tous les tests, l’ordinateur sur lequel chacun a réussi et ce qui reste ouvert.

Ward s’appelait RightPass jusqu’au 25 décembre 2026. Les fenêtres de l’application elle-même, ses noms de programme et de fichiers ainsi que les documents plus anciens utilisent encore ce nom. Les identifiants internes (`rightpass`, `com.orthiclabs.rightpass`) restent tels quels, car les coffres-forts enregistrés et les clés stockées en dépendent.

## Sécurité

- [Dossier de revue de la cryptographie](../../docs/security-review)
- [Ce que Ward protège quand un agent travaille dans un navigateur, et ce qu’il ne protège pas](../../docs/BROWSER_ISOLATION.md)
- [Architecture](../../docs/pack-v2/02_Architecture.md) et [accès des agents](../../docs/pack-v2/04_Agent_Access.md)
- [Signaler une vulnérabilité en privé](../../SECURITY.md)

## Travailler sur le code

Un clone propre ne compile pas encore entièrement : certaines des versions de [RightKit](https://github.com/bogusyogi/rightkit) qu’il épingle ne sont pas publiées. Les builds et les tests Rust passent par `gate`, l’outil de build de [RustRight](https://github.com/bogusyogi/rustright) ; les commandes des paquets passent par `pnpm exec`. Voir [CONTRIBUTING.md](../../CONTRIBUTING.md).

Ce dépôt contient les noms, les textes, les écrans, la configuration et les tests de l’application. La logique se trouve dans RightKit.

| Dossier | Contenu |
|---|---|
| `src`, `src-tauri` | La fenêtre de bureau et son hôte |
| `crates` | Le processus du moteur, la ligne de commande `rp`, le serveur MCP, l’hôte du navigateur, le broker de workloads, le fournisseur de clés d’accès pour Windows, les ponts pour téléphone et le build destiné aux testeurs (`dev`) |
| `extension`, `web` | L’extension de navigateur et le coffre-fort web |
| `apple`, `android` | Les fournisseurs pour téléphone et Mac et leurs applications hôtes |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | Les parcours de l’application (tests de bout en bout) |
| `legal`, `packaging`, `assets` | Textes juridiques, éléments du programme d’installation et fichiers de marque |

## Licence

[Apache License 2.0](../../LICENSE) ; voir [NOTICE](../../NOTICE). Les logiciels tiers conservent leurs propres licences ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). Le nom et le logo de Ward ne sont pas concédés sous licence : la section 6 de la licence n’accorde aucun droit sur les marques.

Créé par [Orthic Labs](https://orthiclabs.com), nom commercial de Rotten Hand LLC.
