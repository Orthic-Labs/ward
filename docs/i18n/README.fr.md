[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · **Français** · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<img src="../../assets/brand/ward.svg" alt="Logo Ward" width="96">

# Ward

Un gestionnaire de mots de passe pour ordinateur, téléphone et navigateur qui permet aussi aux agents de code d'utiliser un identifiant après votre approbation, sans jamais exposer le secret.

> **Statut : non publié.** Aucun téléchargement n'est disponible pour l'instant. Un audit cryptographique indépendant reste en cours : utilisez Ward uniquement avec des données de test fictives, jamais avec de vrais mots de passe.

## Ce qu'il fait

- **Un coffre sur vos propres appareils.** Créer, verrouiller et déverrouiller, rechercher, importer des identifiants, sauvegarder et restaurer.
- **Synchronisation entre appareils appairés.** Fonctionne hors ligne, résout les conflits et permet de révoquer un appareil.
- **Identifiants pour agents de code.**
  - Le serveur MCP (`ward-mcp`) permet à un agent d'utiliser un identifiant via un connecteur typé autorisé après votre validation dans Ward, sans afficher ni renvoyer le secret sauf si vous autorisez la sortie. Ce n'est pas un cloisonnement : les agents exécutés sous le même utilisateur du système ne sont pas isolés les uns des autres.
  - La ligne de commande (`ward-cli`) est conçue pour ne rien divulguer : seuls `ward-cli status`, `ward-cli lock`, `ward-cli generate` et `ward-cli completions` sont disponibles. Les commandes qui affichent des secrets ou listent des entrées sont supprimées par conception ; ouvrez Ward directement pour consulter ou copier un identifiant.

## État de chaque composant

| Composant | État |
|---|---|
| Application Windows et macOS | Builds de test signés exécutés sur nos machines avec des données fictives |
| Extension de navigateur (Chromium) | Extension MV3 sur geste uniquement compilée et vérifiée ; non publiée sur les boutiques |
| Apps iPhone et Android, fournisseur passkeys Windows, coffre web, broker sans surveillance | Écrits ; pas encore exécutés sur un appareil ou une machine réelle |
| Linux | Qualification synthétique headless branchée ; verrouillage auto à la mise en veille/écran verrouillé encore ouvert ([ce qui manque](../../docs/LINUX.md)) |

[docs/HANDOFF.md](../../docs/HANDOFF.md) recense chaque test effectué et les points ouverts.

Ward s'appelait RightPass jusqu'au 25 décembre 2026. Comme seuls des coffres de test existent, tous les noms d'application, binaires (`ward`, `ward-engine`, `ward-cli`, `ward-mcp`, `ward-browser-host`), identifiants de bundle (`com.orthiclabs.ward`) et hôtes de messagerie native (`com.orthiclabs.ward.vault`) ont été définitivement renommés en Ward.

## Sécurité

- [Forme finale de publication et périmètre](../../docs/WARD-FINAL-SHAPE.md)
- [Dossier d'audit cryptographique](../../docs/security-review)
- [Ce que Ward protège lorsqu'un agent utilise un navigateur, et ce qu'il ne protège pas](../../docs/BROWSER_ISOLATION.md)
- [Architecture](../../docs/pack-v2/02_Architecture.md) et [accès des agents](../../docs/pack-v2/04_Agent_Access.md)
- [Signaler une vulnérabilité en privé](../../SECURITY.md)

## Contribuer au code

Les compilations et tests Rust passent par `gate` de [RustRight](https://github.com/bogusyogi/rustright) ; les commandes de paquets passent par `pnpm exec`. Voir [CONTRIBUTING.md](../../CONTRIBUTING.md).

Ce dépôt contient les noms, libellés, écrans, configurations et tests de l'application ; la logique réside dans [RightKit](https://github.com/bogusyogi/rightkit).

| Dossier | Contenu |
|---|---|
| `src`, `src-tauri` | Fenêtre desktop et son hôte |
| `crates` | Moteur, CLI `ward-cli`, serveur MCP, hôte navigateur, broker de charge, fournisseur passkeys Windows, ponts mobiles et build de test (`dev`) |
| `extension`, `web` | Extension de navigateur et coffre web |
| `apple`, `android` | Fournisseurs mobile et Mac et leurs apps hôtes |
| `qa-e2e`, `journeys.toml`, `tests/scenarios` | Parcours de tests E2E |
| `legal`, `packaging`, `assets` | Mentions légales, empaquetage et fichiers de marque |

## Licence

[Apache License 2.0](../../LICENSE) ; voir [NOTICE](../../NOTICE). Les logiciels tiers conservent leurs propres licences ([legal/THIRD_PARTY_NOTICES.md](../../legal/THIRD_PARTY_NOTICES.md)). Le nom et le logo Ward ne sont pas sous licence : la section 6 n'accorde aucun droit de marque.

Créé par [Orthic Labs](https://orthiclabs.com), nom commercial de Rotten Hand LLC.
