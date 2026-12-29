# Yaori (nome provvisorio)

🌐 [yaori.ai](https://yaori.ai/it/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · [Deutsch](../de/README.md) · Italiano · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

Personaggi IA che conservano i propri ricordi, sul tuo dispositivo, con IA nel cloud o LLM locali.

**Yaori è un software per creare personaggi IA che conservano i propri ricordi e continuare a conversare con loro.**
Funziona sul tuo dispositivo, e la memoria e la personalità dei personaggi restano nelle tue mani. L'uso non commerciale è gratuito e anche il codice sorgente è pubblico.

I personaggi di Yaori continuano la conversazione successiva ricordando ciò di cui hanno parlato, ciò che hanno cercato e ciò che hanno pensato da sé.

## Caratteristiche

- **Non dimenticano**: conservano i ricordi da una chat all'altra (memoria a breve termine, memoria a lungo termine, conoscenze apprese).
- **Pensano e agiscono da sé**: il personaggio fa ricerche per conto suo e decide da sé cosa fare dopo.
- **Funziona sul tuo dispositivo**: non serve installare nulla. Basta estrarre lo ZIP e avviarlo.
- **Puoi scegliere l'IA**: puoi usare le chiavi API di diversi fornitori, router compatibili con OpenAI e LLM locali. Anche se cambi modello IA, la memoria e la personalità del personaggio continuano.
- **Uno a uno o in gruppo**: puoi parlare con più personaggi insieme.
- **Da SillyTavern e RisuAI**: puoi copiare i personaggi e le chat che usi.
- **Si possono aggiungere lingue**: include 20 lingue e cambia lingua automaticamente (comprese le lingue che si scrivono da destra a sinistra, come l'arabo). Anche per le altre lingue, se la tua IA le supporta, quell'IA traduce la schermata in pochi minuti. Sull'uso, la concierge ti risponde nella tua lingua.

## Cosa serve ( Requisiti di sistema )

- Dispositivo: Windows, Linux o macOS
- Memoria: 8 GB o più (16 GB o più se usi un'IA locale)
- SSD / HDD: almeno 1 GB libero (se usi un'IA locale, uno spazio libero pari a tre volte i pesi del modello)
- IA: una delle due
  - Una chiave API di un'IA nel cloud
  - Una GPU / NPU che possa usare 10 GB o più di memoria (IA locale)

**Consigliato**

- Memoria: 32 GB o più
- SSD: 1 TB o più
- IA nel cloud: chiavi API di due o più aziende (la conversazione continua anche se una si ferma)
- IA locale: una GPU / NPU da 24 GB o più

## Per iniziare

1. Avvialo con start-all nella cartella in cui hai estratto lo ZIP.

   - Windows: fai doppio clic su `start-all.cmd`
   - Linux: avvialo con `./start-all.sh` (oppure `sh start-all.sh`) e apri <http://127.0.0.1:8010/> nel browser
   - macOS: nel Terminale, esegui `./start-all.sh` (oppure `sh start-all.sh`) in questa cartella (il browser si apre da solo)
   - Non viene installato nulla. Poiché usa percorsi relativi, puoi spostare, copiare o fare il backup dell'intera cartella estratta.
   - Attenzione: se la sposti in una cartella condivisa, vengono condivisi anche le chiavi API, le informazioni e i ricordi dei personaggi e altro.

2. Seguendo le indicazioni sullo schermo, inserisci una chiave API oppure configura un LLM locale.
   Puoi anche copiare personaggi e altro da SillyTavern o RisuAI.

3. Dopo qualche secondo compaiono la concierge e il maggiordomo. Tutti e due sanno come si usa, quindi se fai una domanda ti rispondono.

4. Un tablet Windows può eseguire Yaori direttamente. Puoi parlare anche da Android o da iPhone / iPad (per ora serve in più un dispositivo che esegua Yaori nella stessa LAN di casa, ma per il prossimo aggiornamento importante è previsto anche il funzionamento sul solo Android o iPhone / iPad). L'accesso si consente nelle impostazioni.

## Come funziona (per sviluppatori)

In Yaori ogni personaggio funziona come un'app indipendente. La chiamiamo **Independent Character**.

- Quando crei un personaggio, viene generato un nuovo Independent Character, che inizia a funzionare come processo indipendente.
- La memoria e la personalità si trovano nella cartella del personaggio stesso.
- I personaggi e Akane Chat funzionano come app separate.
- Poiché il personaggio è separato dal luogo in cui si parla, si possono aggiungere via via ingressi e uscite diversi dalla chat (social network e forum, conversazione vocale e, in futuro, gli input dei cinque sensi o un corpo protesico) senza modificare il personaggio stesso.

Con la v0.8, l'insieme, che fino ad allora era un unico processo, è stato separato tra i personaggi e il resto, con questa struttura.

| Componente | Ruolo |
|---|---|
| Personaggio (Independent Character) | Il personaggio stesso. Un processo per personaggio |
| Akane Chat | L'app di chat inclusa. È uno dei luoghi in cui parlare con i personaggi, accanto ai social network e ai forum. Fa anche da ingresso per aprire gli aggiornamenti e le impostazioni dell'app |
| Impostazioni e manutenzione | Impostazioni, controllo dello stato dei personaggi |
| Migrazione dei dati | Copia da SillyTavern e RisuAI |
| AI Model Activity | Mostra come ogni personaggio usa i modelli IA (oltre al modello di conversazione, anche i modelli di Embedding e di immagini) |
| Avvio e aggiornamento | Avvio, arresto e applicazione degli aggiornamenti |

## Panoramica della guida utente

Tutto ciò che riguarda l'uso si trova nella [guida utente](USER-GUIDE.md). Qui si riassume solo cosa contiene ciascun capitolo.

- [Componenti](USER-GUIDE.md#1-componenti): le porte predefinite di ogni componente e la struttura delle cartelle. Una struttura portatile, senza installer né registro.
- [Primo utilizzo](USER-GUIDE.md#3-primo-utilizzo): configurazione di chiavi API, router compatibili con OpenAI e LLM locali. Il modello IA predefinito e il fallback quando si verifica un errore.
- [Avvio e arresto](USER-GUIDE.md#4-avvio-e-arresto): `start-all` e `stop-all`. Se chiudi tutte le schermate, dopo 10 minuti si fermano anche i personaggi. I personaggi con [Continua a funzionare a schermate chiuse] attivo non si fermano e continuano la ricerca autonoma e la partecipazione ai social network.
- [Aggiungere un personaggio](USER-GUIDE.md#5-aggiungere-un-personaggio): i tipi di personaggio (umano, Prosthetic, Synthetic, AI), la creazione da una scheda personaggio, la copia da SillyTavern e RisuAI (versione alfa).
- [Modificare un personaggio](USER-GUIDE.md#6-modificare-un-personaggio): le impostazioni per ogni tipo di memoria (memoria a breve termine, memoria episodica, memoria a lungo termine, memoria completa), la ricerca autonoma, il RAG (documenti) e l'ambientazione (Lorebook).
- [Aggiornamento](USER-GUIDE.md#8-aggiornamento): dall'icona di aggiornamento del menu, aggiorna all'ultima versione delle Releases di GitHub.
- [Schermata della chat](USER-GUIDE.md#9-schermata-della-chat): chat uno a uno e di gruppo, la concierge e il maggiordomo, la riflessione (consultazione interiore), l'uso da smartphone o tablet (LAN).
- [Lingua e fuso orario](USER-GUIDE.md#10-lingua-e-fuso-orario): l'elenco delle 20 lingue incluse e l'aggiunta di lingue all'interfaccia.
- [Dove si trovano i dati e backup](USER-GUIDE.md#11-dove-si-trovano-i-dati-e-backup): le cartelle in cui si trovano i ricordi dei personaggi e le registrazioni delle chat, e il backup manuale e automatico periodico.
- [Risoluzione dei problemi](USER-GUIDE.md#12-risoluzione-dei-problemi): per ogni sintomo, dove controllare e quali log guardare.
- [Un luogo esterno: Misskey](USER-GUIDE.md#13-un-luogo-esterno-misskey): le impostazioni perché un personaggio partecipi con il proprio account a un server Misskey, e le regole per pubblicare.

## Documentazione

- [Guida utente](USER-GUIDE.md)
- [Roadmap](ROADMAP.md)

## Licenza

Licenza Yaori (nome provvisorio) 0.8 (bozza). È una licenza a sorgente disponibile, limitata all'uso non commerciale, con clausole copyleft. Per l'uso commerciale esiste un'altra versione, che richiede un contratto separato (ciò che è distribuito al pubblico non si può usare a fini commerciali). Vedi [LICENSE](../../LICENSE). Questa licenza è una bozza in esame e sarà sostituita in seguito dalla versione definitiva. Licenziante: [Yaori Lab](https://yaori-lab.com/).

I diagrammi della chat sono disegnati con [Mermaid](https://mermaid.js.org/) (licenza MIT). Non è incluso nel prodotto; viene scaricato automaticamente la prima volta che si mostra un diagramma.
