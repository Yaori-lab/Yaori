# Manuale di configurazione di `models.json`

Si applica a: Yaori (nome provvisorio), già AkaneChat v0.9.104.2

## 0. Prima di iniziare: usare le schermate

> **Le impostazioni di base si possono fare dalle schermate del prodotto (1.1). Consigliamo di impostarle lì.**
>
> **Un'impostazione errata in `models.json` può impedire l'avvio del prodotto con un errore (per esempio, quel personaggio non si avvia).**

Questo documento descrive che cosa si può impostare in `config\models.json`, quali valori Yaori accetta, quali parametri vengono effettivamente inviati per ogni fornitore e modello, e come vengono risolti il fallback e le chiavi API.

> Importante: un valore accettato da `models.json` non è necessariamente un valore accettato dall'API. Le impostazioni comuni sono un sovrainsieme di quelle di più fornitori, quindi controlla sempre i limiti di ogni fornitore e modello.

## 1. Dove si trova il file e quando le modifiche hanno effetto

**Ogni personaggio** ha il proprio file (non è un'impostazione di Akane Chat).

| File | Ruolo |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | ciò che quel personaggio usa davvero |
| `independent-character-source\config\models.json` (IC-Source) | il modello per i nuovi personaggi; anche il «Modello IA predefinito» di Akane Chat si sceglie da qui |

- Un personaggio lo legge all'avvio. Dopo una modifica, **riavvia quel personaggio** (va bene anche `stop-all.cmd` → `start-all.cmd`).
- Per cambiare tutti i personaggi allo stesso modo, modifica IC-Source e tutti i personaggi.
- Il file viene controllato in modo rigoroso. Un campo sconosciuto o un valore fuori intervallo impedisce l'avvio di quel personaggio (l'errore compare in `console.txt` e in «Errori recenti»).
- Lo strumento di aggiornamento (deploy) unisce il `models.json` della release mantenendo i valori installati e i modelli che hai aggiunto.
  - L'elenco `models`: per un modello che anche la release include, i tuoi valori e le chiavi che hai aggiunto a quel modello (per esempio `temperature`) restano come sono, e vengono aggiunte solo le chiavi nuove della release; nulla viene rimosso o sostituito. I modelli che hai aggiunto restano. I modelli nuovi della release vengono aggiunti (nuovi modelli IA escono spesso, quindi ogni release include un `models.json` con i nuovi modelli).
  - Tutto tranne l'elenco `models` (`disabledProviders`, gli embedding e così via): le chiavi che la release non ha più vengono rimosse, quelle nuove vengono aggiunte. Dopo l'unione non c'è alcuna riparazione né riscrittura dei valori inclusi che sono cambiati. Se restano fornitori, campi o modelli che la release non supporta più, l'aggiornamento si ferma prima di sostituire i programmi e mostra il motivo (non cambia nulla); correggi `models.json`, poi aggiorna di nuovo.

### 1.1 Modificare da una schermata

Modificare a mano può impedire l'avvio di un personaggio, quindi le impostazioni di Akane Chat permettono di modificarlo.

- **[Impostazioni avanzate]** accanto a «Modello IA predefinito»: modifica la voce del modello IA predefinito in IC-Source (il modello per i nuovi personaggi). «Imposta per tutti i personaggi» consegna queste impostazioni anche a tutti i personaggi, che le usano **dal prossimo avvio**.
- Modificabili: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Vengono proposti solo i valori che il modello consente (le regole da 5. a 8.) e che vengono effettivamente inviati.** Il salvataggio avviene solo quando l'intero file supera lo stesso controllo dell'avvio di un personaggio (altrimenti viene mostrato il motivo e il file non cambia).
- **[Impostazioni avanzate]** in «Modifica» del personaggio di Akane Chat: modifica la voce del modello selezionato nel `models.json` di quel personaggio. Il personaggio la salva da sé e la usa **dal prossimo avvio** (mentre è in esecuzione non scrive `models.json`; le impostazioni attendono in `character-pending-model-entry.json` nella sua cartella — possono attendere più modelli, che vengono controllati e applicati insieme al prossimo avvio).
- **[Impostazioni avanzate] del modello Aux**: il pulsante a destra del modello Aux nella finestra modifica anche la voce di quel modello Aux. I modelli che non possono essere il modello IA di un personaggio (`selectable: false`) possono essere scelti come modello Aux. «Imposta per tutti i personaggi» del modello IA predefinito consegna insieme anche le impostazioni del modello Aux.
- **[Impostazioni avanzate]** nell'editor di Heaven's Door: come «Modifica» del personaggio di Akane Chat (per un personaggio trasformato in libro, il salvataggio va nella richiesta applicata al suo prossimo avvio; Heaven's Door non scrive `models.json`).
- **[Impostazioni avanzate]** in «Aggiungi personaggio»: parte dalle impostazioni del modello (IC-Source); le impostazioni salvate restano nella schermata e accompagnano la creazione (messe come richiesta del nuovo personaggio, applicata al suo primo avvio). Il `models.json` del modello non cambia.

## 2. Struttura generale

```json
{
  "version": 1,
  "disabledProviders": [],
  "embeddingModels": [
    { "id": "openai-3-small", "label": "OpenAI text-embedding-3-small", "provider": "openai", "model": "text-embedding-3-small", "size": 1536 }
  ],
  "models": [
    {
      "id": "fugu",
      "label": "Sakana Fugu",
      "provider": "sakana",
      "apiModel": "fugu",
      "auxModel": "fugu",
      "apiKeyEnv": "SAKANA_API_KEY",
      "fallback": ["gpt-5.6-sol", "claude-opus-4-8"],
      "selectable": true,
      "maxTokens": 8192,
      "contextWindowTokens": 1000000,
      "idleTimeoutSeconds": 300,
      "reasoning": { "effort": "high" }
    }
  ]
}
```

| Campo | Tipo | Significato |
|---|---|---|
| `version` | numero | solo `1` |
| `disabledProviders` | string[] | fornitori disattivati nel loro insieme (facoltativo) |
| `embeddingModels` | object[] | l'elenco dei modelli di embedding (obbligatorio; → 9.) |
| `imageModels` | object[] | l'elenco dei modelli di generazione di immagini (facoltativo; → 18.) |
| `models` | object[] | i modelli usati per la conversazione |

## 3. `disabledProviders`

Sono accettati questi undici valori (`local` è l'LLM locale, `router` il router compatibile con OpenAI).

```text
anthropic
google
sakana
openai
meta
xai
mistral
deepseek
moonshot
local
router
```

Esempio:

```json
"disabledProviders": ["sakana", "xai"]
```

I modelli di un fornitore disattivato:

- non vengono proposti come modello IA di un personaggio né come «Modello IA predefinito» di Akane Chat;
- vengono esclusi dal fallback della conversazione e dalla cognizione interna (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...);
- vengono saltati prima di qualsiasi richiesta, quindi non c'è attesa.

Le definizioni dei modelli restano.

## 4. Campi del modello

Sono accettati solo questi 25 campi. Qualsiasi altro campo (compreso `thinkingLevel`) è un errore.

| Campo | Obbligatorio | Tipo / intervallo | Predefinito |
|---|---|---|---|
| `id` | sì | da 1 a 80 tra lettere, cifre, `.` `_` `-`; univoco | — |
| `label` | sì | da 1 a 120 caratteri | — |
| `provider` | sì | uno degli otto di 3. | — |
| `apiModel` | sì | da 1 a 160 caratteri | — |
| `auxModel` | sì | l'`id` di un modello dello stesso fornitore | — |
| `deliberationModel` | no | l'`id` di un modello dello stesso fornitore (il modello che scrive la risposta dopo il consiglio interiore; un solo livello; → 4.5; i modelli di IA inclusi di OpenAI, Anthropic, Meta, xAI e DeepSeek indicano il modello di punta del loro produttore) | il modello di IA stesso |
| `apiKeyEnv` | sì tranne Sakana e local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (viene chiamato anche senza) |
| `fallback` | sì | array di `id` di modelli (può essere vuoto) | — |
| `selectable` | no | true / false | true |
| `defaultCharacterModel` | no | true / false | nessuno |
| `maxTokens` | no | intero 512–131072 | 8192 |
| `contextWindowTokens` | no | intero 2048–2000000 | 65536 per il calcolo del budget |
| `vision` | no | solo `true`. Il modello vede le immagini: gli vengono passati i PNG più recenti dello USER (per un modello di qualsiasi fornitore; sei tu a verificare se il modello gestisce le immagini e a scriverlo; attivo per i modelli inclusi che leggono immagini (tutti i modelli Sakana e Muse Spark 1.2 e 1.3 compresi), si cambia con «Vede le immagini» nelle [Impostazioni avanzate]) | nessuno (non vede) |
| `visionLimits` | no | l'immagine più grande passata («visionLimits» più sotto); inutilizzato finché `vision` è disattivato | nessuno (l'immagine viene passata così com'è; anche il decodificatore non ha limiti) |
| `idleTimeoutSeconds` | no | intero pari o superiore a 1, senza limite superiore | 900 |
| `temperature` | no | numero 0–2 | nessuno |
| `reasoning` | no | `{ "enabled": bool, "effort": … }` | nessuno |
| `verbosity` | no | low / medium / high (solo GPT 6 Sol) | nessuno |
| `embedding` | no | array di `id` di `embeddingModels` (→ 9.; i modelli OpenAI e Google AI inclusi indicano quello da 1536 del proprio produttore accanto ad `auxModel`; negli altri è omesso, e il loro predefinito dipende dalle chiavi e dai server locali registrati) | il predefinito (9.) |
| `baseUrl` | solo local, no | l'URL /v1 di un server compatibile con OpenAI (→ 7.15) | nessuno (non registrato) |
| `searchUrl` | solo local, no | l'URL di SearXNG per la ricerca web (→ 7.15) | nessuno (con la chiave API «Brave Search» cerca con quella, altrimenti nessuna ricerca) |
| `imageModel` | no | un `id` di `imageModels` (il modello di immagini del set di questo modello IA; i modelli IA OpenAI, Google e xAI inclusi indicano il primo del proprio produttore, accanto ad `auxModel`) | il primo di `imageModels` con lo stesso `provider` (local: il primo server di immagini locale; nessuno: non disegna) |
| `pricing` | no | il prezzo mostrato nei menu a discesa («pricing» più sotto). Senza di esso viene mostrato «Prezzo sconosciuto» |
| `capabilities` | no | ciò che il modello accetta (livelli di ragionamento, ragionamento attivo o no, `temperature`, `verbosity`); se scritto, sostituisce la tabella propria del prodotto (→ 7.19) | nessuno (la tabella del prodotto) |
| `imageFallback` | no | un array di `id` di `imageModels` (i modelli di immagini provati dall'alto quando il modello di immagini non riesce a disegnare; ogni `id` una sola volta; un array vuoto significa nessun fallback; uno cloud senza la sua chiave API, uno locale senza il suo URL, viene saltato; un server di immagini locale rimosso esce dall'array) | l'ordine predefinito: tutti i server di immagini locali (nell'ordine di `imageModels`), poi il primo (il più recente) di `imageModels` di OpenAI, Google, xAI e Meta |
| `custom` | no | `true` (nient'altro). Un modello IA personalizzato salvato con un altro nome nelle [Impostazioni avanzate]; la sua `label` non è quella di un altro modello IA; può essere eliminato | nessuno |

### 4.1 `id`

L'ID di modello proprio di Yaori. Viene usato dal `model` della scheda personaggio, da `fallback`, `auxModel`, dal «Modello IA predefinito», dai log e da AI Model Activity.

`id` non è il nome del modello inviato all'API: `"id": "namazu"` con `"apiModel": "sakana-namazu"` va bene. Lo stesso `apiModel` può essere registrato con più `id` (per esempio lo stesso Fugu come `fugu` per la chiave API in abbonamento e `fugu-payg` per la chiave API a consumo).

Quando cambi un `id`, cambia anche il `model` delle schede personaggio e i `fallback` e `auxModel` degli altri modelli che vi fanno riferimento.

### 4.2 `label`

Il nome mostrato nelle schermate e nei log. Non influisce sull'API. Più modelli possono condividere un'etichetta.

### 4.3 `provider`

Quale meccanismo di API viene usato. Non è solo un'etichetta: decide l'endpoint, il formato della richiesta, il nome standard della chiave API, come viene inviato il ragionamento e come funziona la ricerca web.

Quindi `models.json` da solo non può aggiungere un fornitore sconosciuto né un endpoint (URL) arbitrario.

| provider | Endpoint |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` durante la ricerca web) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (un LLM locale; l'URL è il `baseUrl` della voce; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (un router compatibile con OpenAI; l'URL è il `baseUrl` della voce (quello del router), la chiave quella di quel router (il primo `ROUTER_API_KEY`, il secondo `ROUTER_2_API_KEY` …: l'`apiKeyEnv` della voce); la finestra «Router compatibile con OpenAI» di «Chiavi API / impostazioni dell'LLM locale» scrive un modello IA personalizzato per ogni modello selezionato; nessun `searchUrl`) |

### 4.4 `apiModel`

L'ID del modello effettivamente inviato all'API del fornitore.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

Un ID di modello ufficiale sbagliato dà `404 Model not found` o simili anche con una chiave API corretta. Quando aggiungi un modello, controlla l'ID reale del modello API nell'elenco dei modelli del fornitore.

### 4.5 `auxModel`

L'`id` del modello Aux per la cognizione interna leggera. Queste attività usano l'`auxModel`, non il modello IA:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- Deve essere un modello **dello stesso fornitore** (altrimenti è un errore). Un modello può indicare se stesso.
- Viene seguito un solo livello (l'`auxModel` di un `auxModel` non viene usato).
- Il percorso del modello Aux è il `fallback` proprio del modello Aux.

### 4.6 `apiKeyEnv`

La variabile d'ambiente che questo modello preferisce per la sua chiave API. Prima una lettera maiuscola, poi lettere maiuscole, cifre e `_` (da 2 a 80 caratteri).

| provider | Variabile standard |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (abbonamento) / `NAMAZU_API_KEY` (a consumo) |
| `router` | `ROUTER_API_KEY` (le voci scritte dalla finestra lo indicano in `apiKeyEnv`; quelle dei router successivi sono `ROUTER_2_API_KEY` …, e la chiave di un modello di un router viene cercata solo con quel nome: la chiave di un altro router non viene mai usata) |

Le chiavi API inserite in «Chiavi API» nel menu di Akane Chat vengono scritte nel `.env` di IC-Source e di ogni personaggio. Sakana ha due voci: abbonamento (`SAKANA_API_KEY`) e a consumo (`NAMAZU_API_KEY`).

L'**ordine di ricerca** è quello di «Impostare le chiavi API» nella guida utente (solo questi quattro passi): 1. IDpersonaggio_`apiKeyEnv` → 2. `apiKeyEnv` → 3. IDpersonaggio_nome standard → 4. il nome standard (ogni nome una sola volta). Per un personaggio con ID `chara-1` (l'ID viene messo in maiuscolo e `-` diventa `_`):

Quando `apiKeyEnv` è diverso dal nome standard (per esempio `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

Quando `apiKeyEnv` è il nome standard stesso, o è omesso (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**La chiave API a consumo di Sakana è separata**: con `"provider": "sakana"` e `"apiKeyEnv": "NAMAZU_API_KEY"`, anche il nome standard è `NAMAZU_API_KEY`, quindi vengono cercati solo `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY`, e la chiave in abbonamento `SAKANA_API_KEY` non viene **mai** usata (così nulla viene addebitato all'altro contratto). Per qualsiasi altro `apiKeyEnv` di Sakana il nome standard è `SAKANA_API_KEY`.

Solo Sakana può omettere `apiKeyEnv` (`SAKANA_API_KEY`). Ometterlo per un altro fornitore è un errore allo stesso modo nel personaggio, nel «Modello IA predefinito» di Akane Chat, in Heaven's Door e in «Aggiungi personaggio» (il nome non viene dedotto dal fornitore). Un valore vuoto e `PASTE_KEY_HERE` non vengono trattati come chiavi.

Un modello senza una chiave API utilizzabile non invia alcuna richiesta e passa subito al fallback successivo.

### 4.7 `fallback`

I modelli usati al posto del primo quando questo non può essere usato, in ordine di preferenza.

**Il fallback ha un solo livello.** Se il `fallback` di A contiene B e quello di B contiene C, un personaggio che usa A non arriva mai a C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Ogni ID deve esistere in `models`.
- Un ID scritto più volte viene provato tante volte quante è scritto, nell'ordine in cui è scritto (le ripetizioni non vengono unite). Scrivere più volte di seguito un modello che fallisce spesso lo fa provare alcune volte prima di passare oltre (Gemini può fallire tre volte e rispondere al quarto o quinto tentativo).
- Un modello di cui il servizio IA non consente alcun uso gratuito con la tua chiave API passa in fondo all'ordine per circa un'ora. Se è il primo modello e il suo `auxModel` è in `fallback`, viene provato prima l'`auxModel`.
- I modelli con `selectable: false` possono essere destinazioni di fallback.
- I modelli di `disabledProviders` vengono rimossi prima dell'invio.
- Scrivere il primo modello stesso lo fa riprovare all'interno del percorso (in pratica un nuovo tentativo).

I motivi principali per passare oltre:

- nessuna chiave API
- errore di rete; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- il limite di tempo senza dati (`idleTimeoutSeconds`)
- una risposta rotta o vuota (prima si riprova fino a tre volte con lo stesso modello; una volta per Gemini)

Un blocco dovuto alla politica di sicurezza di un fornitore (HTTP 451 e simili) non viene aggirato con un altro modello nella conversazione. Solo l'elaborazione interna che non diventa mai parlato, come la generazione dei ricordi, passa al modello successivo.

### 4.8 `selectable`

Se il modello viene proposto come modello IA di un personaggio («Aggiungi personaggio», Heaven's Door, l'editor di Akane Chat) e come «Modello IA predefinito». Se omesso vale `true`.

I menu a discesa seguono l'ordine di `models` (non i nomi). Il models.json incluso è in ordine (per produttore, dal più recente e più alto), con le voci non proposte accanto ai loro affini. Un modello IA personalizzato creato nelle [Impostazioni avanzate] viene subito dopo quello da cui è stato creato (il primo non personalizzato con gli stessi `provider`, `apiModel` e `apiKeyEnv`), nell'ordine di creazione. Viene proposto anche `fugu-ultra` (Sakana Fugu Ultra).

`false` non disattiva il modello: può ancora essere una destinazione di fallback, un `auxModel` e il modello dei personaggi che già lo usano.

Un modello viene proposto quando valgono tutte queste condizioni:

1. `selectable` non è `false`
2. il suo fornitore non è in `disabledProviders`
3. quel personaggio (o IC-Source) ha una chiave API utilizzabile per esso

### 4.9 `defaultCharacterModel` (nuovo)

Indica il modello IA iniziale dei nuovi personaggi.

- Quando l'impostazione «Modello IA predefinito» di Akane Chat è scelta e utilizzabile, quello è il modello iniziale.
- Altrimenti, tra i modelli utilizzabili viene scelto il fornitore che compare per primo in `models.json`, e il suo primo modello con `defaultCharacterModel: true` (o in mancanza il suo primo modello) è il modello iniziale.

Più modelli possono avere `true` (decide il loro ordine).

I contrassegni inclusi: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), per Sakana Fugu Max (`fugu-max`, abbonamento) e Fugu Max (`fugu-max-payg`, a consumo), XAI Grok 4.7 (`grok-4.7`): uno per chiave API. Aggiungendo un personaggio si sceglie tra i modelli della prima chiave trovata (con la sola chiave a consumo di Sakana: Fugu Max). Un aggiornamento non cambia i contrassegni di un models.json installato.

### 4.10 `maxTokens`

Il numero massimo di token di output di una generazione. Intero 512–131072, predefinito 8192. Per un modello con `contextWindowTokens`, un valore che con altri 1024 raggiunge `contextWindowTokens` viene rifiutato (non resterebbe spazio per l'input).

Non è la finestra di contesto. Un valore superiore al limite reale del fornitore non può superare quel limite.

Valori inclusi (per fornitore, perché i modelli che contano il ragionamento nell'output possono interrompersi a metà risposta con 8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

I valori del tuo `models.json` restano come sono (i dati degli utenti della 0.8 cambiano solo tramite lo strumento di migrazione).

### 4.11 `contextWindowTokens`

La finestra di contesto del modello, usata per decidere quanto input (scheda personaggio, Active Context, Recent Episodic, LongMemory, conoscenze, conversazione) Yaori vi inserisce. Non viene inviata all'API. Intero 2048–2000000.

- Se omesso, per il calcolo del budget si presumono **65536** token.
- Il budget di input è il minore tra «80% del limite» e «limite − limite di output − 1024» del modello più piccolo del percorso.
- Quindi un valore più grande di quello reale può far traboccare l'input su un modello di fallback. Oltre il budget di input il personaggio parla comunque, senza errore: la scheda personaggio, le regole, l'identità acquisita, la persona a cui si parla e l'ultimo messaggio vengono sempre passati per intero, la conversazione e i ricordi finché ci stanno, e un ricordo che non ci sta viene escluso per intero, un record alla volta («Il parlato del personaggio con un LLM locale» nella guida utente). Un valore troppo piccolo lascia meno spazio ai ricordi.

### 4.12 `idleTimeoutSeconds`

Quanti secondi attendere mentre dall'API non arriva nulla. Intero pari o superiore a 1, senza limite superiore, predefinito 900 (un valore più lungo dei 2147483 s di un timer attende per quella durata). Il valore incluso è 900 s (Sakana Fugu Ultra 1800 s). Il costo e l'energia di una chiamata abbandonata vanno sprecati, quindi non renderlo troppo breve.

Si riavvia ogni volta che arrivano dati, quindi è **il limite del silenzio**, non il limite dell'intera richiesta. I modelli che ragionano a lungo vanno facilmente in timeout quando è troppo breve.

Per un modello IA locale (`provider` `local`) il tempo che una richiesta attende nella coda del bilanciatore di carico non viene contato, e un server che si è fermato o non è raggiungibile termina la chiamata senza attendere così a lungo (quando non arriva nulla per 15 s si interroga il server, e tre domande di fila senza risposta entro 5 s la terminano; circa 40 s come minimo). Il limite di 10 minuti del bilanciatore di carico non si applica alla chiamata di un personaggio, quindi un valore più lungo di 600 s viene usato così come impostato.

## 5. `temperature`

```json
"temperature": 1
```

Si può scrivere un numero da 0 a 2, ma **poterlo scrivere e venire inviato sono cose diverse.**

| Fornitore / modello | `temperature` |
|---|---|
| Meta (Muse Spark) | inviato |
| GPT 6 Sol | inviato solo quando il ragionamento è di fatto disattivato (`effort: none`) |
| GPT 6.1 Sol | errore |
| Altri OpenAI | non inviato |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | errore |
| Altri Anthropic | non inviato |
| Grok 4.3, Grok 4.7 | errore |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | errore |
| Sakana | non inviato |
| Gemini | non inviato |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Entrambi sono facoltativi. `"reasoning": {}` equivale a omettere `reasoning` (nulla specificato).

- `enabled`: true / false
- `effort`: uno dei sette valori `none` `minimal` `low` `medium` `high` `xhigh` `max`

**Non tutti i modelli accettano tutti e sette.** Vedi 7.

## 7. Ragionamento per modello

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (non `minimal`)
- `enabled: false` viene inviato come `effort: none`. `enabled: true` senza `effort` vale `medium`. Senza `reasoning` si applica il predefinito del fornitore (medium).
- `{ "enabled": false, "effort": "high" }` e `{ "enabled": true, "effort": "none" }` sono errori.
- `temperature` viene inviato solo con `effort: none`.
- `verbosity` funziona solo per questo modello (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (non `none` né `minimal`)
- `enabled: false` e `temperature` sono errori.

### 7.3 Altri OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) e GPT 6 Astra accettano solo `effort` `low` `medium` `high` `xhigh` `max` (`none` e `minimal` sono errori); `temperature` ed `enabled` sono errori.

Si possono scrivere tutti e sette i valori, ma viene inviato solo `effort`, come `"reasoning": { "effort": "..." }`. `enabled` non viene usato. Se il modello accetta il valore dipende dal modello.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- Il ragionamento è sempre attivo. `enabled: false` e `temperature` sono errori.
- `enabled: true` viene inviato come adaptive thinking di Anthropic, ed `effort` come `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` è un errore.
- Con `enabled: false` si usa il ragionamento `between_tools`, e sono ammessi solo `low` `medium` `high` (`xhigh` e `max` sono errori).

### 7.6 Altri Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` viene inviato come `thinking.type` (true: `adaptive`, false: `disabled`) ed `effort` come `output_config.effort`. Una combinazione che il modello non supporta può essere rifiutata dal fornitore. All'avvio si controlla quanto segue, in base alle specifiche ufficiali:

- Claude Fable 5.2 (incluso), Fable 5.1, Fable 5: l'adaptive thinking è sempre attivo, quindi `enabled: false` è un errore. `effort` è `low` `medium` `high` `xhigh` `max`. `temperature` è un errore.
- Claude Opus 5: `enabled: false` è un errore con `effort` `xhigh` o `max` (l'API restituisce 400 per quella combinazione).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): non è nel `models.json` incluso (il ritiro ufficiale è il 2026-10-15 o dopo). Se lo scrivi nel tuo `models.json`, i controlli sono: un modello a extended thinking manuale (`thinking.type: "enabled"` con `budget_tokens`), non adaptive, e senza `output_config.effort`. Non è implementato alcun budget di ragionamento, quindi `enabled: true` ed `effort` sono errori (`enabled: false` oppure omesso). La sua finestra di contesto è di 200K.
- La voce leggera di Claude Opus 4.8 `claude-opus-4-8-aux` (l'`auxModel` dei Claude 4.x al posto di Claude Haiku 4.5): lo stesso `apiModel` del normale `claude-opus-4-8`, `selectable: false` (non proposto come modello di un personaggio; l'esclusione è `selectable` in `models.json`, non il codice), `maxTokens` 8192 e `"reasoning": { "enabled": false, "effort": "low" }` (ragionamento disattivato, l'impegno più basso). È l'`auxModel` di `claude-opus-4-8` e `claude-opus-4-7` e il primo `fallback` di `claude-haiku-5-5`. Ha il prezzo di Opus 4.8 ($5 / $25 per MTok), quindi il lavoro interno costa più che con Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: solo `high` `xhigh` `max` (ufficiali: `high` e `xhigh`; `max` è accettato e trattato come `xhigh`; ogni Fugu viene controllato allo stesso modo)
- Viene inviato solo `"reasoning": { "effort": "..." }`. Non esiste `enabled`; scriverlo è un errore.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- Il ragionamento è attivo per impostazione predefinita. Si cambia con `enabled` (true / false), inviato come `"chat_template_kwargs": { "thinking": true|false }`. `effort` non è nelle specifiche ufficiali, quindi scriverlo è un errore.
- `max_output_tokens` (`maxTokens`) comprende i token di ragionamento (il predefinito ufficiale è 65.536). Il `maxTokens` incluso è 32768 (4.10).
- La finestra di contesto è di 256K (il `contextWindowTokens` incluso è 256000).
- Conversazioni continuate: le specifiche ufficiali dicono che l'API è senza stato e che l'`output` della risposta precedente (compreso il `namazu_encrypted_content` di una ricerca web eseguita) viene aggiunto invariato all'`input` della richiesta successiva. Per il parlato (il messaggio e la riscrittura della bozza; non SpeechIntent né la generazione dei ricordi), il personaggio conserva in memoria l'ultimo `output` completato della chat e lo mette davanti all'`input` della successiva richiesta di parlato. Si conserva solo l'ultima risposta per chat, solo per lo stesso `apiModel` e solo finché il processo del personaggio è in esecuzione (nulla viene scritto su file; il primo messaggio dopo un riavvio parte senza). Una richiesta fallita scarta l'output conservato, e la richiesta successiva parte pulita. Si conservano al massimo 64 chat (la più vecchia viene scartata per prima) e una voce è al massimo di 2 MiB (oltre viene registrata nel log e non riproposta). Fugu e gli altri fornitori non sono interessati.

### 7.9 Gemini

Viene inviato come `thinkingConfig.thinkingLevel`; i valori accettati dipendono dal modello (i livelli di ragionamento ufficiali):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) non è nel `models.json` incluso (gli elenchi di fallback indicano Gemini 3.5 Flash-Lite; la sua dismissione ufficiale è il 2027-05-07 o dopo). Se lo scrivi nel tuo `models.json`, si applicano i controlli qui sopra.

Qualsiasi altro valore (`none`, `xhigh`, `max`, o `minimal` dove non supportato) è un errore all'avvio. Senza `effort` non viene inviato alcun `thinkingConfig` e si applica il livello predefinito del modello. `enabled` non viene usato.

Non esiste il campo `thinkingLevel` (è un errore). Usa `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Normalmente Chat Completions, con `effort` inviato come `reasoning_effort`.
- Durante la ricerca web, Responses, con `"reasoning": { "effort": "..." }`. In quel caso `none` non è ammesso e `max` solo con Muse Spark 1.3.
- `temperature` viene inviato in entrambi i casi. `enabled` non viene usato.

`medium` è valido, ma Yaori chiama il modello più volte in un turno (SpeechIntent e parlato, ...), quindi le attese si sommano. Se contano le risposte rapide, inizia con `"reasoning": {}` (nulla specificato) e prova `low` e così via quando serve.

### 7.11 xAI (Grok 4.3, Grok 4.7; un nuovo fornitore)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` e `temperature` sono errori.
- Viene inviato solo `"reasoning": { "effort": "..." }`.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (incluso: `low`)
- L'adaptive thinking è attivo per impostazione predefinita. `enabled: false` e `temperature` sono errori.
- Il ragionamento conta nel limite di output, quindi `maxTokens` è 32768.
- È l'`auxModel` di Claude 5 e successivi (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). Quando non può essere usato, il suo `fallback` va a `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: solo `low` `medium` `high` (inviato come `thinkingLevel`)
- L'API ignora `temperature`, quindi scriverlo è un errore. `enabled` non viene usato.
- Incluso con `maxTokens` 32768 (il ragionamento conta nell'output, quindi 8192 potrebbe troncare una risposta complessa).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) è uguale, con `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) è come Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) è uguale, con `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (niente `none`; `max` anche durante la ricerca web)
- Il supporto di `temperature` non è confermato, quindi scriverlo è un errore.
- Incluso con `"reasoning": {}` (lasciato al modello). Costa circa quattro volte Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) è uguale (`effort` da `minimal` a `max`, niente `none`, `temperature` un errore). Senza un effort l'API ragiona a `max`, quindi è incluso con `"effort": "low"`. L'Aux (`auxModel`) dei modelli Meta è Muse Ember (circa un decimo del prezzo di Muse Spark).

### 7.15 Un LLM locale (`provider: local`)

- Il modello del parlato anche su un LLM locale, e la ricerca web anche con un LLM locale. Un server che risponde come le Chat Completions di OpenAI (Ollama, il server di llama.cpp, vLLM e simili) diventa il modello IA di un personaggio.
- `baseUrl`: l'URL /v1 del server (un modello incluso su una sola GPU, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Senza di esso il modello non è registrato e viene saltato senza chiamata (come un modello senza la sua chiave API). «Modifica» di un personaggio e il modello IA predefinito delle impostazioni di Akane Chat lo mostrano con «(URL non impostato)»: sceglilo, poi inserisci l'URL nelle [Impostazioni avanzate].
- `searchUrl`: l'URL di SearXNG per la ricerca web (`http://<address of that PC>:8888`). Un LLM locale riceve lo strumento di ricerca `web_search` quando ha dove cercare; quando lo chiama, il personaggio cerca e restituisce i risultati (per impostazione predefinita fino a 4 ricerche per risposta, che «Ricerche per intervento» in «Cognizione e memoria» del personaggio cambia da 1 a 20; quando altri risultati non entrerebbero più nel contesto del modello (`contextWindowTokens`), le ricerche si fermano lì e risponde con ciò che ha trovato; i primi 5; le fonti dopo la risposta). Dove cerca: il SearXNG di `searchUrl`, oppure, senza di esso, la Brave Search API con la chiave API «Brave Search (ricerca web)» del personaggio (`BRAVE_SEARCH_API_KEY`). Senza nessuno dei due non c'è ricerca. `setup-searxng` installa SearXNG (con il formato json attivo).
- `apiKeyEnv`: facoltativo, solo per un server che chiede una chiave (senza di esso si cerca `LOCAL_LLM_API_KEY`, e viene chiamato anche senza).
- `reasoning`: solo `enabled`. `false` disattiva il ragionamento (vengono inviati `reasoning_effort: "none"` e `chat_template_kwargs.enable_thinking: false`). `effort` è un errore. `temperature` da 0 a 2; `verbosity` è un errore.
- Ne sono inclusi due (entrambi non registrati): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) e `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Ciascuno è il proprio modello Aux, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, e il `fallback` contiene ogni fornitore come gli altri modelli (quello senza la sua chiave viene saltato; rimuovi il fallback nelle [Impostazioni avanzate] per tenerlo fuori dal cloud).
- Due di Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) e il suo Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). Ciascuno riceve il suo URL nelle proprie [Impostazioni avanzate]. Più GPU vengono usate tramite l'unico URL del bilanciatore (quando «Aggiungi modelli IA locali» lo ha configurato su più GPU; `…:11434/v1`), quindi entrambi ricevono lo stesso URL (uno diverso solo quando l'Aux gira su un server proprio).
- Due di Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) e il suo Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). Per una GPU da 11 a 12 GB. Si usano come Gemma 4 12B (con `--multi-gpu`, l'unico URL del bilanciatore per entrambi).
- Per installarlo su questo PC (o su un altro PC della LAN), usa «Aggiungi modelli IA locali» nella pagina delle impostazioni di Yaori: un modello incluso su una sola GPU gira sul llama-server di llama.cpp (porta 8096, lunghezza del contesto 32768); un modello su tutte le GPU e un candidato non incluso girano su Ollama, che mantiene la lunghezza del contesto (porta 11434, `OLLAMA_CONTEXT_LENGTH`, predefinito 32768). Per un altro modello, aggiungi una voce con il nome di quel modello in `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- I modelli di Mistral AI. Sono chiamati su `https://api.mistral.ai/v1/chat/completions`, con la chiave della riga Mistral AI di «Chiavi API» (`MISTRAL_API_KEY`). Mistral è un'azienda francese; la conversazione va ai server di Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (fornito: `medium`). Si invia solo `reasoning_effort`.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (fornito: `none`). Si invia solo `reasoning_effort`.
- `enabled` e `temperature` sono errori.
- Legge le immagini (`vision: true`). Ricerca sul Web solo quando il personaggio ha una chiave dell'API di Brave Search, con lo stesso strumento (`web_search`) di un LLM locale.
- Ne sono forniti due: `mistral-large-4` (il suo modello Aux è `mistral-small-4`, `contextWindowTokens` 1048576) e `mistral-small-4` (`apiModel: mistral-small-2603`; il proprio modello Aux, `contextWindowTokens` 256000); entrambi `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- I modelli di DeepSeek. Sono chiamati su `https://api.deepseek.com/chat/completions`, con la chiave della riga DeepSeek di «Chiavi API» (`DEEPSEEK_API_KEY`). DeepSeek è un'azienda cinese; la conversazione va ai server di DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) e DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (fornito: `high`; `none` non ragiona). Si invia solo `reasoning_effort`.
- `enabled` e `temperature` sono errori.
- Flash legge le immagini (`vision: true`); Pro solo il testo. Ricerca sul Web solo quando il personaggio ha una chiave dell'API di Brave Search, con lo stesso strumento (`web_search`) di un LLM locale.
- Ne sono forniti due: `deepseek-v4-pro` (modello Aux `deepseek-flash`) e `deepseek-flash` (il proprio modello Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- I modelli Kimi di Moonshot AI. Sono chiamati su `https://api.moonshot.ai/v1/chat/completions`, con la chiave della riga Moonshot AI Kimi di «Chiavi API» (`MOONSHOT_API_KEY`). Moonshot AI è un'azienda cinese; la conversazione va ai server di Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) ragiona sempre. `effort`: `low` `high` `max` (fornito: `high`). Si invia solo `reasoning_effort`.
- Anche Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) ragiona sempre. `effort`: `low` `medium` `high` `xhigh` `max` (fornito: `high`). Questo intervallo è scritto nelle `capabilities` della sua voce (7.19).
- `enabled` e `temperature` sono errori.
- Entrambi leggono le immagini (`vision: true`). Ricerca web solo quando il personaggio ha una chiave API di Brave Search, con lo stesso strumento (`web_search`) di un LLM locale.
- Ne sono forniti due: `kimi-k3.1-pro` e `kimi-k3.2-flash` (ciascuno il proprio modello Aux), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 Ciò che la voce di un modello dichiara di accettare (`capabilities`)

- Per un nuovo modello che le tabelle del prodotto (da 7.1 a 7.18) non nominano, la sua voce può dichiarare in `capabilities` ciò che accetta. Per un modello che le dichiara, i Dettagli offrono questi valori al posto della tabella del prodotto, e il controllo all’avvio e le richieste vi si attengono (un valore al di fuori è un errore). Anche il Kimi K3.2 Flash fornito (7.18) scrive così il suo intervallo.
- Si scrive come `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Si scrivono tutti e quattro. `effortsWhenDisabled` e `effortsWhenEnabled` (parte di `efforts`) sono facoltativi: i livelli con il ragionamento disattivato o attivato.
- Si può dichiarare solo ciò che la richiesta del fornitore invia: `reasoningEnabled` per `anthropic` e `sakana`, `temperature: true` per `meta`; `verbosity` è vuoto (`[]`) per ogni fornitore. `efforts` si può dichiarare per tutti. `local` e `router` non ne accettano (un errore).
- Delle `capabilities` di forma diversa (un campo o un livello sconosciuto, un valore scritto due volte, un’impostazione che non si può dichiarare) sono un errore all’avvio.
- Un aggiornamento dà a un modello fornito dal prodotto le `capabilities` del prodotto (rimosse se la voce del prodotto non ne ha, come `pricing`). Un modello che hai aggiunto mantiene le sue.

## 8. `verbosity`

```json
"verbosity": "medium"
```

Uno tra `low` `medium` `high`, **solo per GPT 6 Sol**. Su qualsiasi altro modello è un errore all'avvio. Viene inviato come `"text": { "verbosity": "..." }` della Responses API di OpenAI.

## 9. Modelli di embedding (`embeddingModels` ed `embedding` di ogni modello)

I modelli di embedding usati per richiamare i ricordi a lungo termine e la memoria di ricerca. Sono elencati in `embeddingModels`, e **ogni modello IA indica con `embedding` quelli che usa** (un attributo del modello IA, come il suo modello Aux). Un personaggio usa quelli del suo modello IA, e non li cambia mentre risponde un modello di fallback. Uno indicato (selezionato) viene usato in ogni caso; uno non indicato non viene mai usato (soprattutto per i costi). Non esistono le sezioni `longMemory` e `semanticKnowledge` in `settings.json` (con queste il personaggio non si avvia).

```json
"embeddingModels": [
  { "id": "openai-3-small", "label": "OpenAI text-embedding-3-small", "provider": "openai", "model": "text-embedding-3-small", "size": 1536 },
  { "id": "gemini-1536", "label": "Google gemini-embedding-2", "provider": "google", "model": "gemini-embedding-2", "size": 3072, "dimensions": 1536 },
  { "id": "qwen3-embedding-0.6b", "label": "Qwen3-Embedding 0.6B", "provider": "openai-compatible", "model": "qwen3-embedding:0.6b", "size": 1024, "baseUrl": "http://127.0.0.1:11434/v1" }
],
"models": [
  { "id": "claude-opus-5-5", "...": "...", "embedding": ["gemini-1536", "qwen3-embedding-0.6b"] }
]
```

| Campo | Significato |
|---|---|
| `id` | Obbligatorio. Da 1 a 80 tra lettere, cifre, `.`, `_`, `-`; distinto nell'elenco |
| `label` | Obbligatorio. Il nome mostrato (da 1 a 120 caratteri) |
| `provider` | Obbligatorio. `openai` / `google` / `openai-compatible` (un server compatibile con OpenAI come un LLM locale) / `sparse` (un server di embedding sparsi, la chiave per parole chiave; il server risponde a POST `/embed_sparse`; niente `size` né `dimensions`) / `router` (un modello di embedding del router compatibile con OpenAI: `baseUrl` è l'URL del router, `apiKeyEnv` è `ROUTER_API_KEY`; scritto dalla finestra del router; il personaggio interroga `<baseUrl>/embeddings` come interroga un server compatibile con OpenAI; non è un server locale, quindi il predefinito locale non lo sceglie) |
| `model` | Obbligatorio. Da 1 a 160 caratteri |
| `size` | Facoltativo. Le dimensioni prodotte dal modello (mostrate; intero 1-65536) |
| `dimensions` | Le dimensioni richieste (intero 1-65536). Obbligatorio per Google Gemini; inviato per OpenAI, quelli locali e quelli del router solo quando è scritto |
| `baseUrl` | L'URL fino a `/v1` (http o https). Il predefinito di openai è `https://api.openai.com/v1`. Uno locale è «registrato» (utilizzabile) quando viene scritto. Non per google. Obbligatorio per `router` (l'URL del router) |
| `apiKeyEnv` | Predefinito `OPENAI_API_KEY` per openai, `GEMINI_API_KEY` per google e `ROUTER_API_KEY` per router (la finestra del router scrive il nome della chiave di quel router: `ROUTER_2_API_KEY` …). Facoltativo per quelli locali |
| `pricing` | Facoltativo. Dollari USA per 1M token (`usdPer1MTokens`, output 0; «pricing» più sotto), per il costo nel CSV di utilizzo di AI Model Activity |
| `recallFloor` | Facoltativo. La soglia di richiamo (da 0 a 1): i ricordi e le conoscenze con almeno questa somiglianza secondo questo modello sono i suoi candidati (dalla metà quando nessuno la raggiunge). Quando non è scritto: 0.22 per i densi (`openai`, `google`, `openai-compatible`, `router`), 0 per `sparse` (un punteggio sparso è la somma dei prodotti dei pesi dei token in comune, non una somiglianza, quindi qualsiasi valore sopra 0 è un candidato). I modelli danno le somiglianze in modo diverso, quindi ognuno ha la propria. Si può cambiare anche nella schermata accanto alle dimensioni |
| `dense` | Facoltativo. Solo per un modello `sparse` (un booleano). Quando è `true`, al suo server viene chiesto il vettore denso nella stessa richiesta; viene salvato nella stessa riga dei pesi, e il richiamo unisce per posizione in classifica l'elenco dei pesi e l'elenco dei vettori densi. Una modifica rigenera i ricordi e le conoscenze. `false` resta come scritto (un aggiornamento aggiunge solo ciò che non è scritto). Nella schermata: «Usa anche il vettore denso (dense)» nelle [Impostazioni avanzate] |
| `denseRecallFloor` | Facoltativo. Solo per un modello `sparse` (da 0 a 1). La soglia dell'elenco denso; 0.22 se omesso |
| `vision` | Facoltativo. Solo un modello `google` o `openai-compatible` (true o false). Con `true`, il modello crea anche i vettori delle immagini che il Character ricorda (i PNG incollati nelle sue chat); stanno nello stesso spazio delle parole, quindi un'immagine si può trovare in base a ciò che mostra. Solo parole se omesso |
| `visionLimits` | Facoltativo, solo con `vision` `true`. L'immagine più grande data al modello (scritta come in «visionLimits» più sotto; un modello Google è vincolato solo a `maxBytes`). Un'immagine più grande viene ridotta per intero, mantenendone la forma, prima dell'invio. I due di Google inclusi hanno `maxBytes` 14000000, i due Qwen3-VL-Embedding `patchSide` 32 e `maxPatches` 1800 (l'immagine più grande del modello) |
| `inputFormat` | Facoltativo. Solo un modello `openai-compatible`. `qwen3-vl-embedding`: ogni testo e ogni immagine viene inviato scritto nella forma propria di Qwen3-VL-Embedding (il suo modello di chat con l'istruzione "Represent the user's input."), perché llama-server di llama.cpp passa al modello ciò che riceve così com'è. Un'immagine va come oggetto di parti con il PNG come URL di dati (`{"content": [...]}`), un vettore ciascuna. Senza di esso, un testo viene inviato così com'è |

L'elenco incluso (`embeddingModels`) offre questi modelli tra cui scegliere: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. Prima questi: OpenAI `text-embedding-3-small` (1536) e `text-embedding-3-large` (3072), Google `gemini-embedding-2` con 1536 e 3072 dimensioni, e i locali Qwen3-Embedding 0.6B (1024), 4B (2560) e 8B (4096) (nomi dei modelli di Ollama; non utilizzabili finché non viene scritto `baseUrl`. Per farli girare con Ollama su questo PC, configurali in «Embedding» di «Aggiungi modelli IA locali» nella pagina delle impostazioni (installa Ollama, scarica il modello, verifica l'URL `http://127.0.0.1:11434/v1` e lo imposta). Con Ollama su un altro PC della LAN: «Usalo da Yaori su altri PC (apri alla LAN)» nella finestra di quel PC, [Verifica la connessione] con il suo indirizzo in [Server locale / altro PC] di «Aggiungi modelli IA locali» sul PC di Yaori, e `baseUrl` è `http://<that PC's address>:11434/v1`). Si può aggiungere un numero qualsiasi di LLM locali. Le dimensioni di un modello locale (`dimensions`) si possono inserire anche nella schermata. La soglia (`recallFloor`) è inclusa come 0.22 per tutti questi. Inoltre c'è `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (la chiave per parole chiave; utilizzabile quando viene scritto il `baseUrl` del server che prepari; BGE-M3 in «Embedding» di «Aggiungi modelli IA locali» ne installa uno su questo PC (quella schermata esegue `setup-bge-m3-sparse`); mai un predefinito, usato solo quando è selezionato; è incluso anche con `"dense": true, "denseRecallFloor": 0.22`, usando i pesi sparsi di BGE-M3 e il suo vettore denso dallo stesso calcolo (ColBERT non viene usato); il `recallFloor` di un modello `sparse` è 0 quando non è scritto). Le voci locali Qwen3-VL-Embedding, 2B (`qwen3-vl-embedding-2b`, 2048) e 8B (`qwen3-vl-embedding-8b`, 4096) (soglia 0,22), sono incluse con `"vision": true` e `"inputFormat": "qwen3-vl-embedding"` (immagini e parole in un solo spazio). Funzionano con llama-server di llama.cpp, non con Ollama, e non sono utilizzabili finché non si scrive `baseUrl`: "Embedding delle immagini (Qwen3-VL-Embedding)" in "Embedding" di "Aggiungi modelli di IA locali" ne installa uno su questo PC (scarica llama.cpp (la versione: «Versione per GPU e versione per CPU» nella guida per l'utente) e il GGUF e la parte visiva del modello, circa 2,7 GB per 2B e 9,2 GB per 8B, avvia il server su `http://127.0.0.1:8095/v1`, che da allora avvia start-all, e lo imposta).

**L'`embedding` di ogni modello IA**: un array di ID dell'elenco (ognuno una volta). Con più di uno, ciascuno produce i propri vettori e il richiamo cerca con tutti insieme (trovato da uno qualsiasi, richiamato; tempo e costo crescono con il numero). I risultati dei modelli (ognuno filtrato dalla propria soglia) e quelli della ricerca per parole chiave (BM25) vengono uniti per posizione in classifica (RRF), non per somiglianza. `[]` non ne usa nessuno (solo ricerca testuale). **Senza di esso, il predefinito**:

1. il modello della stessa azienda con 1536 dimensioni (modelli IA OpenAI: `openai-3-small`; modelli IA Google: `gemini-1536`; un modello IA del router: il modello di embedding del router noto per avere 1536 dimensioni (`dimensions`, altrimenti `size`, è 1536; il primo dell'elenco))
2. altrimenti un LLM locale registrato (una voce locale con `baseUrl`; la prima dell'elenco)
3. altrimenti quello da 1536 dimensioni di un'azienda la cui chiave API è registrata (OpenAI, poi Google)

Il predefinito non viene salvato ma deciso al momento dell'uso. Finché non ce n'è nessuno si usa la sola ricerca testuale, e una chiave salvata in seguito viene usata subito. Anthropic, Sakana, xAI e Meta qui non hanno un modello di embedding (il loro predefinito è il 2 o il 3).

I vettori vengono conservati per tipo, modello e dimensioni richieste: un altro modello lascia i vettori precedenti, e tornare indietro non rigenera nulla. Dopo una modifica, i vettori dei nuovi modelli vengono prodotti a turno. Di solito i modelli si scelgono in fondo alle [Impostazioni avanzate] in «Modifica» del personaggio di Akane Chat («Modello di embedding»: «Usa il predefinito», oppure, deselezionato, le caselle di controllo dell'elenco e la registrazione degli LLM locali).

**Errori di embedding**: quando l'embedding fallisce pur essendo impostata una chiave API (chiave non valida, limiti, un disservizio), viene registrato `[ERROR] [Embedding] ...` (solo gli ultimi 4 caratteri della chiave; lo stesso errore al massimo una volta all'ora). Nel frattempo la ricerca nei ricordi continua con la ricerca testuale. Non passa mai a un altro modello. Un modello che non risponde entro 5 minuti viene abbandonato e trattato come un errore.

## 10. Tabella rapida per fornitore

| Fornitore / modello | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | solo quando è disattivato | usato | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | errore | false è un errore | low/medium/high/xhigh/max | errore |
| Altri OpenAI | non inviato | non usato | dipende dall'API | errore |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | errore | false è un errore | low/medium/high/xhigh/max | errore |
| Claude Sonnet 5.5 | errore | usato | low/medium/high/xhigh/max (low/medium/high con false) | errore |
| Claude Fable 5.2, Fable 5.1, Fable 5 | errore | false è un errore | low/medium/high/xhigh/max | errore |
| Claude Opus 5 | errore | false non con xhigh/max | low/medium/high/xhigh/max | errore |
| Claude Haiku 4.5 (non nel models.json incluso) | non inviato | true è un errore | errore (nessun effort) | errore |
| Altri Anthropic | non inviato | inviato come thinking.type | dipende dall'API | errore |
| Fugu (ogni modello) | non inviato | errore | high/xhigh/max | errore |
| Namazu | non inviato | chat_template_kwargs.thinking | errore (nessun effort) | errore |
| Gemini | non inviato (Gemini 4: errore) | errore | per modello (7.9; omesso: il predefinito) | errore |
| Meta (Muse Spark) | inviato | non usato | dipende dall'API (Responses: niente none, max solo 1.3) | errore |
| Grok 4.3 | errore | errore | none/low/medium/high/xhigh | errore |
| Grok 4.7 | errore | errore | low/medium/high/xhigh | errore |
| Mistral Large 4 | errore | errore | low/medium/high | errore |
| Mistral Small 4 | errore | errore | none/high | errore |
| DeepSeek V4 Pro | errore | errore | none/low/high/max | errore |
| DeepSeek V4.1 Flash | errore | errore | none/low/high/max | errore |
| Kimi K3.1 Pro | errore | errore | low/high/max | errore |
| Kimi K3.2 Flash | errore | errore | low/medium/high/xhigh/max | errore |
| Claude Haiku 5.5 | errore | false è un errore | low/medium/high/xhigh/max | errore |
| Gemini 4 Carbon | errore | errore | low/medium/high | errore |
| Muse Wonder, Muse Ember | errore | errore | da minimal a max (niente none) | errore |
| Gemini 4 Hydrogen | errore | errore | low/medium/high/xhigh | errore |
| Gemini 4 Neon | errore | errore | low/medium/high/xhigh | errore |
| Gemini Helium | errore | errore | minimal/low/medium/high/xhigh | errore |

## 11. Modelli di partenza

### 11.1 Un modello di conversazione senza ragionamento

```json
{
  "id": "example-chat",
  "label": "Example Chat Model",
  "provider": "meta",
  "apiModel": "example-model",
  "auxModel": "example-chat",
  "apiKeyEnv": "META_API_KEY",
  "fallback": ["fugu"],
  "selectable": true,
  "maxTokens": 8192,
  "contextWindowTokens": 1048576,
  "idleTimeoutSeconds": 300,
  "temperature": 1,
  "reasoning": {}
}
```

### 11.2 Un modello con ragionamento

```json
{
  "id": "example-reasoning",
  "label": "Example Reasoning Model",
  "provider": "openai",
  "apiModel": "example-api-model",
  "auxModel": "gpt-6-luna",
  "apiKeyEnv": "OPENAI_API_KEY",
  "fallback": ["fugu"],
  "selectable": true,
  "maxTokens": 8192,
  "contextWindowTokens": 1000000,
  "idleTimeoutSeconds": 300,
  "reasoning": { "effort": "high" }
}
```

Usa solo valori di `effort` che il modello accetta.

## 12. Aggiungere un nuovo modello

1. Scegli il fornitore (uno degli otto di 3.).
2. Controlla l'ID ufficiale del modello API nell'elenco dei modelli del fornitore.
3. Scegli un `id` univoco per Yaori.
4. Scrivi l'ID ufficiale dell'API in `apiModel`.
5. Scrivi in `auxModel` il modello Aux, un modello leggero dello stesso fornitore (o il modello stesso).
6. Scegli la variabile della chiave API (con il nome standard viene usata la chiave API inserita in «Chiavi API» di Akane Chat).
7. Imposta `maxTokens` sull'output massimo del modello e `contextWindowTokens` sulla sua finestra di contesto reale.
8. Controlla quali valori di ragionamento accetta. Per la conversazione quotidiana, non alzarlo più del necessario.
9. Elenca esplicitamente i modelli di `fallback`.
10. `selectable: true` solo quando i personaggi devono poterlo scegliere; `defaultCharacterModel: true` per renderlo il modello iniziale dei nuovi personaggi.
11. Metti la stessa definizione nel `config\models.json` dei personaggi che lo usano e di IC-Source.
12. Riavvia quei personaggi e controlla gli errori in `console.txt` e in «Errori recenti».
13. In AI Model Activity, controlla il modello effettivamente usato, i fallback e i tempi di risposta.

## 13. Errori comuni

### 13.1 Pensare che `id` e `apiModel` siano la stessa cosa

Non lo sono. `id` è il nome proprio di Yaori; `apiModel` è il nome ufficiale dell'API.

### 13.2 Scrivere la finestra di contesto in `maxTokens`

No. `maxTokens` è il limite di output; `contextWindowTokens` è il limite di input e output insieme.

### 13.3 Aspettarsi che venga usato il fallback di un fallback

Non viene usato. Il fallback è solo l'unico livello scritto nel primo modello. Anche `auxModel` ha un solo livello.

### 13.4 Scrivere in `auxModel` un modello di un altro fornitore

È un errore. `auxModel` deve essere un modello dello stesso fornitore.

### 13.5 Aspettarsi che `selectable: false` disattivi un modello

Non lo fa. Lo toglie solo dalle scelte; può ancora essere una destinazione di fallback o un `auxModel`. Per fermarlo del tutto, usa `disabledProviders`.

### 13.6 Aspettarsi che tutti e sette i valori di `reasoning.effort` funzionino ovunque

Non è così. I valori comuni sono un sovrainsieme; controlla i limiti di ogni modello in 7.

### 13.7 Aspettarsi che `none` disattivi il ragionamento di Gemini

Non lo fa. `none` non si può scrivere per Gemini: con esso il personaggio non si avvia. Vedi 7.9 per i valori che si possono scrivere.

### 13.8 Modificare solo il `models.json` di IC-Source

I personaggi esistenti non cambiano. Un personaggio usa il `config\models.json` nella propria cartella.

### 13.9 Scrivere `thinkingLevel` o `together`

Nessuno dei due è accettato; entrambi sono errori all'avvio. Lo strumento di aggiornamento non li ripara; rimuovili a mano.

## 14. Che cosa `models.json` non imposta

- il modello IA usato da un personaggio (il `model` della scheda personaggio, scelto in «Aggiungi personaggio», in Heaven's Door o nell'editor di Akane Chat)
- il «Modello IA predefinito» (un'impostazione di Akane Chat, salvata come `defaultModel` in `config\settings.json`; usato al suo posto quando il modello IA proprio di un personaggio non ha la chiave API o ha un fornitore disattivato)
- l'attivazione della ricerca web (un'impostazione della scheda personaggio)
- impostazioni di cognizione come il numero di elementi di Active Context, e umano / protesico / androide (scheda personaggio)
- l'URL dell'API di conversazione, o un fornitore sconosciuto

## 15. Come ragionarci in pratica

`models.json` non è solo un elenco di modelli ma la **tabella di instradamento dei modelli** di ogni personaggio. I sei campi più importanti:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Per un nuovo modello, verifica prima che la conversazione normale funzioni con il ragionamento vuoto, poi alza il ragionamento solo quando serve; così i problemi sono più facili da isolare.

Per la conversazione quotidiana, il ragionamento più alto non è sempre il migliore. Un turno chiama i modelli più volte (SpeechIntent → parlato, ...), quindi il tempo di ragionamento di ogni chiamata si somma nel corso della conversazione. Le attività interne leggere vanno all'`auxModel`, quindi lì un modello veloce è una buona scelta.

## 16. Riferimento dei valori

```text
TOP LEVEL
  version: 1
  disabledProviders: anthropic | google | sakana | openai | meta | xai | mistral | deepseek | moonshot | local
  embeddingModels[]:
    id: [A-Za-z0-9._-]{1,80} (distinct)
    label: 1..120 chars
    provider: openai | openai-compatible | google | sparse | router (sparse: no size or dimensions)
    model: 1..160 chars
    size: integer 1..65536 (shown)
    dimensions: integer 1..65536 (google: required)
    apiKeyEnv: [A-Z][A-Z0-9_]{1,79}
    baseUrl: http(s) URL (google: not allowed; openai-compatible: registered when written; router: required, the router's URL)
    recallFloor: number 0..1 (absent: 0.22 for dense, 0 for sparse)
    dense: boolean (sparse only)
    denseRecallFloor: number 0..1 (sparse only; absent: 0.22)
    vision: boolean (google, openai-compatible)
    visionLimits: { maxSide?, patchSide?, maxPatches?, maxBytes? } (with vision true)
    inputFormat: qwen3-vl-embedding (openai-compatible only)

MODEL
  id: [A-Za-z0-9._-]{1,80}
  label: 1..120 chars
  provider: anthropic | google | sakana | openai | meta | xai | mistral | deepseek | moonshot | local
  apiModel: 1..160 chars
  auxModel: model id, same provider, one level
  deliberationModel: model id, same provider, one level (absent: the model itself)
  apiKeyEnv: [A-Z][A-Z0-9_]{1,79} (required except sakana and local)
  baseUrl: http(s) URL, local only (absent: not registered)
  searchUrl: http(s) URL, local only (absent: the Brave Search API key if any, else no Web search)
  imageModel: imageModels id (absent: the first image model of the same provider; none when it has none)
  custom: true (a custom AI model; its label unique)
  fallback: model ids, one level only
  selectable: true | false (default true)
  defaultCharacterModel: true | false
  maxTokens: integer 512..131072 (default 8192)
  contextWindowTokens: integer 2048..2000000 (absent: 65536 for budgeting)
  idleTimeoutSeconds: integer >= 1 (default 900)
  temperature: number 0..2, provider/model dependent
  reasoning.enabled: true | false, provider/model dependent
  reasoning.effort: none | minimal | low | medium | high | xhigh | max, provider/model dependent
  verbosity: low | medium | high, gpt-6-sol only
  capabilities: { reasoningEnabled[], efforts[], effortsWhenDisabled?, effortsWhenEnabled?, temperature, verbosity[] } (7.19; not local or router)
  embedding: ids of embeddingModels (absent: the default; []: none)
```

## 17. Per finire

In questo manuale, «si può impostare» distingue tre livelli:

1. **Yaori lo accetta in `models.json`?** (il controllo all'avvio)
2. **Yaori lo mette davvero nella richiesta all'API?** (come si invia a ogni fornitore)
3. **Il fornitore / modello accetta il valore?** (le specifiche proprie dell'API)

Quando aggiungi o cambi modelli, tenere distinti questi tre livelli rende più facile isolare gli errori di configurazione.

## 18. Modelli di generazione di immagini (`imageModels`)

I modelli di generazione di immagini a cui un personaggio può chiedere un disegno dall'interno del suo messaggio («Immagini PNG» nella guida utente). Un elenco separato dai modelli di conversazione (`models`), e **facoltativo**. Il models.json incluso ha 23 voci di OpenAI, Google, xAI e Meta (la tabella qui sotto). Un personaggio ne sceglie una come suo «Modello di immagini» nell'editor di Heaven's Door o nella creazione di Gold Experience, nelle [Impostazioni avanzate] del modello IA (la riga dopo il modello di embedding) (l'`imageModel` della scheda; con «(nessuno)» non crea immagini). Il predefinito di un nuovo personaggio è la **prima** voce di questo elenco il cui `provider` è il `provider` del suo modello IA (l'elenco incluso parte dal più recente; quando aggiungi voci, metti per prima quella che vuoi come predefinita). Senza una voce di quel `provider` (Anthropic, Sakana), o se nessuna è proposta per mancanza di una chiave, non viene scelto nulla. Un modello di immagini scelto nelle [Impostazioni avanzate] delle impostazioni di Akane Chat va in `defaultImageModel` del `config/settings.json` di IC-Source, e i nuovi personaggi partono con esso (consegnato anche da «Imposta per tutti i personaggi»). Un ID scelto che non è in questo elenco è un errore all'avvio di quel personaggio.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Campo | Obbligatorio | Tipo / intervallo | Predefinito |
|---|---|---|---|
| `id` | sì | lettere, cifre, `.` `_` `-`, da 1 a 80 caratteri, univoco (uno spazio dei nomi proprio, separato dall'`id` dei modelli di conversazione) | — |
| `label` | sì | da 1 a 120 caratteri (il nome mostrato nella schermata) | — |
| `provider` | sì | `openai` / `google` / `xai` / `meta` / `local` / `router` (un modello di immagini del router compatibile con OpenAI; scritto dalla finestra del router) | — |
| `model` | sì | da 1 a 160 caratteri; il nome del modello inviato al servizio | — |
| `apiKeyEnv` | no | `^[A-Z][A-Z0-9_]{1,79}$`; per local viene inviato come token Bearer solo quando è scritto | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local nessuno |
| `baseUrl` | obbligatorio per local e router, non ammesso per google | l'URL `/v1` compatibile con OpenAI (http o https; una `/` finale viene tolta) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | no | `WIDTHxHEIGHT` (ciascuno 64–2048, es. `1024x1024`; entro l'area di `bestSize` quando è impostato, ciascuno 64–4096) | `1024x1024` |
| `bestSize` | no (solo `local`) | `WIDTHxHEIGHT` (ciascuno 64–4096): la dimensione in cui il suo modello rende al meglio (ciò che il server di immagini dice in `/health`, inserito da «Verifica la connessione» nella schermata delle impostazioni; si può scrivere a mano). La dimensione più grande disegnata; le schermate delle impostazioni non propongono dimensioni maggiori | nessuno (ogni lato fino a 2048) |
| `promptStyle` | no | `danbooru-tags` (legge tag Danbooru in inglese) o `tags-and-text` (tag e frasi); il personaggio scrive così la descrizione del disegno (per i modelli del catalogo del server di immagini lo inserisce «Verifica la connessione») | (nessuno: frasi) |
| `comment` | no | Quando usare il modello («per immagini in stile anime», «per fotografie» e simili). Una riga, al massimo 200 caratteri. Quando un personaggio disegna, sceglie in base a questo tra il modello di immagini e i fallback di immagini del suo modello IA (scritto nelle [Impostazioni avanzate] del modello di immagini) | (nessuno: scelto in base al nome del modello) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | no | intero pari o superiore a 1, senza limite superiore; l'attesa più lunga per un disegno | 1800 (local: 7200) |
| `pricing` | no | dollari USA per 1M token (`usdPer1MTokens`: testo in entrata, immagine in uscita; «pricing» più sotto), per il costo nel CSV di utilizzo di AI Model Activity (nessuno per xAI e Meta, che ha un prezzo per immagine) | nessuno (nessun costo) |
| `referenceStrength` | no (solo `local`) | sopra 0, al massimo 1: quanto un'immagine di riferimento usata come base viene ridisegnata (lo `strength` del server di immagini; non per un modello cloud) | nessuno (lo 0.7 proprio del server di immagini) |
| `drawing` | no (solo `local`) | come disegna (la parte del server di immagini nelle [Impostazioni avanzate] del modello IA): `steps` (1–150), `cfgScale` (0–30), `seed` (un intero, 0 o più; assente: ogni volta un'immagine diversa), `negativePrompt` (di qualsiasi lunghezza). Ognuno facoltativo; assente: quello proprio del server di immagini. [🎨] di una chat li cambia per un'immagine | nessuno |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Etichetta | provider | Nome del modello inviato |
|---|---|---|---|
| `gpt-image-2.6-sunburst` | OpenAI GPT Image 2.6 Sunburst (quality) | openai | `gpt-image-2.6-sunburst` |
| `gpt-image-2.6-sunburst-moderation-low` | OpenAI GPT Image 2.6 Sunburst (quality, moderation low) | openai | `gpt-image-2.6-sunburst` |
| `gpt-image-2.6-flare` | OpenAI GPT Image 2.6 Flare (fast) | openai | `gpt-image-2.6-flare` |
| `gpt-image-2.6-flare-moderation-low` | OpenAI GPT Image 2.6 Flare (fast, moderation low) | openai | `gpt-image-2.6-flare` |
| `gpt-image-2.5-sunburst` | OpenAI GPT Image 2.5 Sunburst | openai | `gpt-image-2.5-sunburst` |
| `gpt-image-2.5-sunburst-moderation-low` | OpenAI GPT Image 2.5 Sunburst (moderation low) | openai | `gpt-image-2.5-sunburst` |
| `gpt-image-2.5-flare` | OpenAI GPT Image 2.5 Flare | openai | `gpt-image-2.5-flare` |
| `gpt-image-2.5-flare-moderation-low` | OpenAI GPT Image 2.5 Flare (moderation low) | openai | `gpt-image-2.5-flare` |
| `gpt-image-2` | OpenAI GPT Image 2 | openai | `gpt-image-2` |
| `gpt-image-2-moderation-low` | OpenAI GPT Image 2 (moderation low) | openai | `gpt-image-2` |
| `gpt-image-1.5` | OpenAI GPT Image 1.5 | openai | `gpt-image-1.5` |
| `gpt-image-1.5-moderation-low` | OpenAI GPT Image 1.5 (moderation low) | openai | `gpt-image-1.5` |
| `gpt-image-1-mini` | OpenAI GPT Image 1 mini (low cost) | openai | `gpt-image-1-mini` |
| `gpt-image-1-mini-moderation-low` | OpenAI GPT Image 1 mini (low cost, moderation low) | openai | `gpt-image-1-mini` |
| `chatgpt-image-latest` | OpenAI ChatGPT Image (latest) | openai | `chatgpt-image-latest` |
| `gemini-nano-banana-3` | Google Nano Banana 3 (newest) | google | `gemini-nano-banana-3` |
| `gemini-nano-banana-2.1` | Google Nano Banana 2.1 | google | `gemini-nano-banana-2.1` |
| `gemini-3.1-flash-image` | Google Nano Banana 2 (Gemini 3.1 Flash Image) | google | `gemini-3.1-flash-image` |
| `gemini-3.1-flash-lite-image` | Google Nano Banana 2 Lite (fastest, cheapest) | google | `gemini-3.1-flash-lite-image` |
| `gemini-3-pro-image` | Google Nano Banana Pro (Gemini 3 Pro Image) | google | `gemini-3-pro-image` |
| `gemini-2.5-flash-image` | Google Nano Banana (Gemini 2.5 Flash Image, legacy) | google | `gemini-2.5-flash-image` |
| `grok-imagine-image-2.0` | xAI Grok Imagine Image 2.0 | xai | `grok-imagine-image-2.0` |
| `muse-image-2.0` | Meta Muse Image 2 | meta | `muse-image-2.0` |

Tutte hanno `size` `1024x1024` e `timeoutSeconds` 1800. Come per i modelli di conversazione, **vengono proposte solo le voci la cui chiave API è in `.env` (o nell'ambiente)** (non un fornitore in `disabledProviders`; uno locale ha bisogno del suo `baseUrl`).

Come viene chiamato (`src/image-generation.ts`):
- `openai` e `local`: `POST {baseUrl}/images/generations` (la forma della Images API di OpenAI: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; uno locale riceve insieme `response_format: "b64_json"`). Il `data[0].b64_json` della risposta viene preso come PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: la Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, intestazione `x-goog-api-key`). L'`output_image.data` della risposta viene preso come PNG. `size` viene inviato come rapporto d'aspetto (il più vicino tra 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 e così via) e una risoluzione (`1K` fino a un lato lungo di 1024, `2K` oltre).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI risponde con un JPEG, che il prodotto decodifica da sé in un PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` di OpenAI (`/images/edits` con immagini di riferimento) al `baseUrl` della voce, l'URL del router, con la chiave di quel router (l'`apiKeyEnv` della voce; per il primo router `ROUTER_API_KEY`). Uno dei modelli di immagini GPT di OpenAI (un nome con `gpt-image` o `chatgpt-image`, anche dopo un prefisso come in `openai/gpt-image-2`) riceve `output_format: "png"`, qualsiasi altro modello `response_format: "b64_json"` (gli si chiede di rispondere in base64; un'immagine restituita come link non viene letta). Niente `bestSize`, `referenceStrength` né `drawing`. Si verifica e si salva nella finestra del router (guida utente, «Router compatibile con OpenAI»).
- Immagini di riferimento (quelle date a un personaggio specializzato nella generazione di immagini e quelle che dà un personaggio; fino a 3, PNG o JPEG): `openai` e `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` con `size` `auto`, `local` senza `size`: il server di immagini disegna nella forma della prima immagine). `google`: dopo il testo di `input`, `{ type: "image", mime_type, data }` per ogni immagine, senza `aspect_ratio` (la forma della prima immagine). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` per una, `images` per più; senza `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- Una risposta che non è né un PNG né un JPEG, un JPEG che non si può leggere, un'attesa oltre `timeoutSeconds` (per un server di immagini locale, quando nulla è avanzato per questo tempo; l'attesa nella sua coda non viene contata e un'immagine i cui passi proseguono non viene interrotta; un server che si è fermato o non è raggiungibile termina la chiamata senza attendere così a lungo) e un errore HTTP sono il fallimento di quell'immagine (il messaggio viene detto senza di essa e il log del processo riceve `image.failed`; non si prova nessun altro modello). La chiave API viene letta da `.env` nello stesso ordine dei modelli di conversazione (`apiKeyEnv`).
- Un PNG generato porta una nota che dice che l'ha creato un modello di immagini (tEXt `Software` e `Comment`).

La preparazione di un server di immagini locale è descritta in «Preparare i server locali» della guida utente («Aggiungi modelli IA locali»). Un server, una volta preparato, viene registrato in Yaori, come gli altri LLM locali, nelle **[Impostazioni avanzate] del modello IA** (le [Impostazioni avanzate] delle impostazioni scrivono questo file di IC-Source; «Modifica» di un personaggio e Heaven's Door scrivono una richiesta applicata al prossimo avvio di quel personaggio). Sotto il modello di embedding, «Server di immagini (locale)»: digita l'URL (`http://<server>:8070/v1`) e premi Verifica la connessione, che inserisce il nome del modello (la dimensione si digita, fino a quella in cui il modello rende al meglio, `bestSize`). Funziona anche scrivere a mano una voce `local` in questo file. L'URL del server di immagini di un PC con il bilanciatore di carico è `http://<server>:11434/yaori-images/v1` (tramite il bilanciatore di carico); [Verifica la connessione] in «Aggiungi modelli IA locali» inserisce quello adatto al PC.

## pricing

`pricing` appartiene al prodotto (l'utente non lo modifica). Un aggiornamento imposta il `pricing` di una voce con lo stesso ID di un models.json installato su quello del prodotto (il resto della voce resta dell'utente). Un listino incluso termina con un periodo con prezzo senza fine (una sola promozione non lascia alcun prezzo una volta finita; un test lo controlla). Un prezzo i cui periodi sono tutti terminati mostra il suo ultimo prezzo nei menu a discesa.

Il prezzo mostrato nei menu a discesa dei modelli IA. Scrivine uno o entrambi (qualsiasi altro nome impedisce l'avvio).

- `usdPer1MTokens`: a consumo, dollari USA per 1M token. Un array di periodi (da 1 a 8). Ogni periodo ha `input` e `output` (numeri pari o superiori a 0; entrambi o nessuno) e `until` (quando il periodo termina; ISO 8601). Solo l'ultimo periodo non ha `until`. Viene mostrato il primo periodo che comprende il momento attuale. Un periodo senza `input` e `output` non mostra alcun prezzo (es. una promozione addebitata al prezzo del modello sottostante).
- `subscriptionUsdPerMonth`: una tariffa fissa (abbonamento), l'intervallo mensile `[least, most]` (dollari USA, least ≤ most).
- `usdPerImage` (un modello di immagini): il prezzo per immagine, `[least, most]` dollari USA (in base alla qualità; es. xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Esempio: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Un menu a discesa mostra «nome - Input $x / Output $y» (a consumo) o «nome - Mensile $a – $b» (tariffa fissa); un modello senza prezzo mostra «nome - Prezzo sconosciuto», quelli di un router e quelli locali solo il nome (i due contratti di Sakana «nome - A consumo», «nome - Abbonamento mensile»). Anche `imageModels` ed `embeddingModels` accettano `pricing` (solo `usdPer1MTokens`): non mostrato nei menu a discesa, usato per `paygCostUsd` nel CSV di utilizzo di AI Model Activity (il modello di una tariffa fissa ha il prezzo del modello a consumo dello stesso produttore e con lo stesso nome).

## visionLimits

L'immagine più grande passata a un modello che vede le immagini (`vision: true`). Un'immagine più grande viene ridotta per intero, mantenendo la forma (mai ritagliata; con la media d'area, così linee sottili e lettere piccole restano). Un'immagine entro questi limiti viene passata con i byte che sono stati inviati. Scrivine uno o più.

- `maxSide`: il lato più lungo (pixel, da 64 a 65535).
- `patchSide` e `maxPatches`: il numero massimo di quadrati di `patchSide` pixel che coprono l'immagine (⌈larghezza/patchSide⌉ × ⌈altezza/patchSide⌉). Scritti insieme (da 1 a 1024, da 1 a 10000000).
- `maxBytes`: il numero massimo di byte del file PNG (da 65536 a 1000000000). Dove un produttore limita il testo base64, scrivi i 3/4 di quel limite.

Valori inclusi (verificati nella documentazione di ogni produttore il 2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 e Sonnet 4.6, a risoluzione standard, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
