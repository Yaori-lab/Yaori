# Yaori (nome provvisorio), già AkaneChat

[日本語](../ja/README.md) / [English](../en/README.md)

Crea personaggi che conservano la memoria e non dimenticano, e interagisci con loro.
Ogni personaggio pensa e agisce da sé.

## Requisiti

- Windows o Linux
- Spazio libero sull'SSD:
  - Yaori: circa 30 MB.
  - Node.js, su cui funziona Yaori: se questo PC non lo ha (o ne ha uno vecchio), `start-all` propone di scaricarlo in questa cartella (`servers/local/node`) e di usarlo (prima mostra la licenza e chiede): circa 120 MB su Windows, 240 MB su Linux (circa 160 MB / 300 MB durante l'estrazione).
  - Spazio per chat, ricordi e immagini, che cresce con l'uso.
  - Un LLM locale o un altro modello locale: per sicurezza, circa tre volte la dimensione dei suoi pesi (durante la preparazione, il download e il file creato da esso sono sul disco insieme).
- Una chiave API, oppure un ambiente LLM locale (10 GB di VRAM o più)

## Per iniziare

1. Avvialo con start-all nella cartella in cui hai estratto lo ZIP.
   - Windows: fai doppio clic su `start-all.cmd`
   - Linux: `./start-all.sh` (oppure `sh start-all.sh`)
   - Su Linux apri <http://127.0.0.1:8010/> nel browser
   - Non viene installato nulla. Sposta la cartella dove preferisci

2. Seguendo le indicazioni, inserisci una chiave API oppure configura un LLM locale.
   ※ Puoi anche migrare da SillyTavern o RisuAI.

3. Dopo qualche secondo compaiono la concierge e il maggiordomo, che ti spiegano come usarlo.

4. Se hai una LAN domestica, nelle impostazioni puoi consentire l'accesso da smartphone o tablet.

## Licenza

Licenza Yaori (nome provvisorio) 0.8 (bozza). È una licenza a sorgente disponibile, limitata all'uso non commerciale, con clausole copyleft. Per l'uso commerciale serve un contratto separato. Vedi [LICENSE](../../LICENSE). Questa licenza è una bozza in esame e sarà sostituita in seguito dalla versione definitiva.
