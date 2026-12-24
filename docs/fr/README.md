# Yaori (nom provisoire), anciennement AkaneChat

[日本語](../ja/README.md) / [English](../en/README.md)

Créez des personnages dont la mémoire se poursuit et qui n'oublient pas, et échangez avec eux.
Chaque personnage pense et agit par lui-même.

## Prérequis

- Windows ou Linux
- Espace libre sur le SSD :
  - Yaori lui-même : environ 30 Mo.
  - Node.js, sur lequel Yaori fonctionne : si ce PC n'en a pas (ou en a un ancien), `start-all` propose de le télécharger dans ce dossier (`servers/local/node`) et de fonctionner avec (il affiche d'abord la licence et demande) : environ 120 Mo sous Windows, 240 Mo sous Linux (environ 160 Mo / 300 Mo pendant la décompression).
  - De la place pour les conversations, les souvenirs et les images, qui grandit à l'usage.
  - Un LLM local ou un autre modèle local : par sécurité, environ trois fois la taille de ses poids (pendant sa préparation, le téléchargement et le fichier créé à partir de lui sont sur le disque en même temps).
- Une clé API, ou un environnement de LLM local (10 Go de VRAM ou plus)

## Pour commencer

1. Lancez-le avec start-all dans le dossier où vous avez décompressé le ZIP.
   - Windows : double-cliquez sur `start-all.cmd`
   - Linux : `./start-all.sh` (ou `sh start-all.sh`)
   - Sous Linux, ouvrez <http://127.0.0.1:8010/> dans le navigateur
   - Rien n'est installé. Déplacez le dossier où vous voulez

2. Suivez les indications pour saisir une clé API ou configurer un LLM local.
   ※ Vous pouvez aussi migrer depuis SillyTavern ou RisuAI.

3. Après quelques secondes, la concierge et le majordome apparaissent et vous expliquent comment l'utiliser.

4. Si vous avez un réseau local domestique, vous pouvez autoriser dans les réglages l'accès depuis un smartphone ou une tablette.

## Licence

Licence Yaori (nom provisoire) 0.8 (projet). Une licence à source disponible, réservée à un usage non commercial, avec des clauses copyleft. Un usage commercial nécessite un contrat distinct. Voir [LICENSE](../../LICENSE). Cette licence est un projet à l'étude et sera remplacée plus tard par une version définitive.
