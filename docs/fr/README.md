# Yaori (nom provisoire)

🌐 [yaori.ai](https://yaori.ai/fr/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · Français · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

Des personnages IA qui gardent leurs souvenirs, sur votre propre appareil, avec une IA dans le cloud ou des LLM locaux.

**Yaori est un logiciel pour créer des personnages IA qui gardent leurs souvenirs et poursuivre la conversation avec eux.**
Il fonctionne sur votre propre appareil, et la mémoire et la personnalité des personnages restent chez vous. L'usage non commercial est gratuit, et le code source est également public.

Les personnages de Yaori poursuivent la conversation suivante en se souvenant de ce dont ils ont parlé, de ce qu'ils ont recherché et de ce qu'ils ont pensé par eux-mêmes.

## Caractéristiques

- **Ils n'oublient pas** : ils gardent leurs souvenirs d'une discussion à l'autre (mémoire à court terme, mémoire à long terme, connaissances apprises).
- **Ils pensent et agissent par eux-mêmes** : le personnage fait ses propres recherches et décide lui-même de ce qu'il fera ensuite.
- **Fonctionne sur votre propre appareil** : aucune installation. Il suffit de décompresser le ZIP et de le lancer.
- **Vous choisissez l'IA** : vous pouvez utiliser les clés API de différents fournisseurs, des routeurs compatibles OpenAI et des LLM locaux. Même si vous changez de modèle d'IA, la mémoire et la personnalité du personnage continuent.
- **En tête-à-tête ou en groupe** : vous pouvez parler avec plusieurs personnages ensemble.
- **Depuis SillyTavern et RisuAI** : vous pouvez copier les personnages et les discussions que vous utilisez.
- **Des langues peuvent être ajoutées** : 20 langues sont incluses, et la langue change automatiquement (y compris des langues qui s'écrivent de droite à gauche, comme l'arabe). Pour les autres langues aussi, si votre IA les prend en charge, cette IA traduit l'écran en quelques minutes. Pour l'utilisation, la concierge vous répond dans votre langue.

## Ce qu'il vous faut ( Configuration requise )

- Appareil : Windows, Linux ou macOS
- Mémoire : 8 Go ou plus (16 Go ou plus avec une IA locale)
- SSD / HDD : au moins 1 Go libre (avec une IA locale, un espace libre de trois fois les poids du modèle)
- IA : l'une des deux
  - Une clé d'API d'une IA dans le cloud
  - Un GPU / NPU pouvant utiliser 10 Go de mémoire ou plus (IA locale)

**Recommandé**

- Mémoire : 32 Go ou plus
- SSD : 1 To ou plus
- IA dans le cloud : des clés d'API de deux entreprises ou plus (la conversation continue même si l'une s'arrête)
- IA locale : un GPU / NPU de 24 Go ou plus

## Pour commencer

1. Lancez-le avec start-all dans le dossier où vous avez décompressé le ZIP.

   - Windows : double-cliquez sur `start-all.cmd`
   - Linux : lancez-le avec `./start-all.sh` (ou `sh start-all.sh`), puis ouvrez <http://127.0.0.1:8010/> dans le navigateur
   - macOS : dans le Terminal, exécutez `./start-all.sh` (ou `sh start-all.sh`) dans ce dossier (le navigateur s'ouvre tout seul)
   - Rien n'est installé. Comme tout fonctionne avec des chemins relatifs, vous pouvez déplacer, copier ou sauvegarder le dossier décompressé en entier.
   - Attention : si vous le déplacez dans un dossier partagé, les clés API, les informations et les souvenirs des personnages, etc. sont partagés aussi.

2. Suivez les indications à l'écran pour saisir une clé API ou configurer un LLM local.
   Vous pouvez aussi copier des personnages et plus encore depuis SillyTavern ou RisuAI.

3. Après quelques secondes, la concierge et le majordome apparaissent. Tous deux savent comment l'utiliser : posez-leur vos questions, ils vous répondront.

4. Une tablette Windows peut faire fonctionner Yaori directement. Vous pouvez aussi parler depuis Android ou un iPhone / iPad (pour l'instant, il faut en plus un appareil qui fait fonctionner Yaori sur le même réseau local de la maison, mais un fonctionnement sur Android ou iPhone / iPad seuls est prévu pour la prochaine mise à jour majeure). L'accès s'autorise dans les réglages.

## Fonctionnement (pour les développeurs)

Dans Yaori, chaque personnage fonctionne comme une application indépendante. Nous appelons cela **Independent Character**.

- Quand vous créez un personnage, un nouvel Independent Character est généré et commence à fonctionner comme un processus indépendant.
- La mémoire et la personnalité sont placées dans le dossier du personnage lui-même.
- Les personnages et Akane Chat fonctionnent comme des applications séparées.
- Comme le personnage est séparé du lieu où l'on parle, des entrées et sorties autres que la discussion (réseaux sociaux et forums, conversation vocale, et plus tard les entrées des cinq sens ou un corps prothétique) peuvent être ajoutées au fur et à mesure sans modifier le personnage lui-même.

Avec la v0.8, l'ensemble, qui formait jusque-là un seul processus, a été séparé entre les personnages et le reste, avec la structure suivante.

| Composant | Rôle |
|---|---|
| Personnage (Independent Character) | Le personnage lui-même. Un processus par personnage |
| Akane Chat | L'application de discussion incluse. Un des lieux où parler avec les personnages, au même titre que les réseaux sociaux et les forums. Sert aussi de point d'entrée pour ouvrir les mises à jour et les paramètres de l'application |
| Paramètres et maintenance | Paramètres, vérification de l'état des personnages |
| Migration des données | Copie depuis SillyTavern et RisuAI |
| AI Model Activity | Affiche l'utilisation des modèles d'IA par chaque personnage (en plus du modèle de conversation, aussi les modèles d'Embedding et d'image) |
| Démarrage et mise à jour | Démarrage, arrêt et application des mises à jour |

## Aperçu du guide d'utilisation

Tout ce qui concerne l'utilisation se trouve dans le [guide d'utilisation](USER-GUIDE.md). Ici, on résume seulement ce que contient chaque chapitre.

- [Composants](USER-GUIDE.md#1-composants) : les ports par défaut de chaque composant et l'organisation des dossiers. Une organisation portable, sans installateur ni registre.
- [Premiers pas](USER-GUIDE.md#3-premiers-pas) : configuration des clés API, des routeurs compatibles OpenAI et des LLM locaux. Le modèle d'IA par défaut et le modèle de secours en cas d'erreur.
- [Démarrage et arrêt](USER-GUIDE.md#4-démarrage-et-arrêt) : `start-all` et `stop-all`. Si vous fermez tous les écrans, les personnages s'arrêtent aussi au bout de 10 minutes. Les personnages pour lesquels [Continuer avec les écrans fermés] est activé ne s'arrêtent pas et poursuivent leur recherche autonome et leur participation aux réseaux sociaux.
- [Ajouter un personnage](USER-GUIDE.md#5-ajouter-un-personnage) : les types de personnage (humain, Prosthetic, Synthetic, AI), la création à partir d'une fiche de personnage, la copie depuis SillyTavern et RisuAI (version alpha).
- [Modifier un personnage](USER-GUIDE.md#6-modifier-un-personnage) : les réglages de chaque type de mémoire (mémoire à court terme, mémoire épisodique, mémoire à long terme, mémoire intégrale), la recherche autonome, le RAG (documents) et le cadre de l'univers (Lorebook).
- [Mise à jour](USER-GUIDE.md#8-mise-à-jour) : depuis l'icône de mise à jour du menu, mise à jour vers la dernière version des Releases de GitHub.
- [L'écran de discussion](USER-GUIDE.md#9-lécran-de-discussion) : discussions en tête-à-tête et en groupe, la concierge et le majordome, la réflexion approfondie (consultation intérieure), l'utilisation depuis un smartphone ou une tablette (réseau local).
- [Langue et fuseau horaire](USER-GUIDE.md#10-langue-et-fuseau-horaire) : la liste des 20 langues incluses et l'ajout de langues à l'interface.
- [Emplacement des données et sauvegarde](USER-GUIDE.md#11-emplacement-des-données-et-sauvegarde) : les dossiers où sont placés les souvenirs des personnages et l'historique des discussions, et les sauvegardes manuelles et automatiques périodiques.
- [En cas de problème](USER-GUIDE.md#12-en-cas-de-problème) : pour chaque symptôme, où regarder et quels journaux consulter.
- [Lieu extérieur : Misskey](USER-GUIDE.md#13-lieu-extérieur--misskey) : la configuration pour qu'un personnage participe avec son propre compte à un serveur Misskey, et les règles de publication.

## Documentation

- [Guide d'utilisation](USER-GUIDE.md)
- [Feuille de route](ROADMAP.md)

## Licence

Licence Yaori (nom provisoire) 0.8 (projet). Une licence à source disponible, réservée à un usage non commercial, avec des clauses copyleft. Pour un usage commercial, il existe une autre version, qui nécessite un contrat séparé (la version distribuée au public ne peut pas être utilisée à des fins commerciales). Voir [LICENSE](../../LICENSE). Cette licence est un projet à l'étude et sera remplacée plus tard par une version définitive. Concédant : [Yaori Lab](https://yaori-lab.com/).

Les diagrammes de la discussion sont dessinés avec [Mermaid](https://mermaid.js.org/) (licence MIT). Il n'est pas inclus dans le produit ; il est téléchargé automatiquement la première fois qu'un diagramme s'affiche.
