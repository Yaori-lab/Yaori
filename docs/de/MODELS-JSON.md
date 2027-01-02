# Handbuch zur Konfiguration von `models.json`

Gilt für: Yaori (Arbeitstitel), ehemals AkaneChat v0.9.104.5

## 0. Vorab: die Bildschirme verwenden

> **Die grundlegenden Einstellungen lassen sich auf den Bildschirmen des Produkts vornehmen (1.1). Wir empfehlen, sie dort einzustellen.**
>
> **Eine falsche Einstellung in `models.json` kann dazu führen, dass das Produkt mit einem Fehler nicht startet (zum Beispiel startet dieser Charakter nicht).**

Dieses Dokument beschreibt, was in `config\models.json` festgelegt werden kann, welche Werte Yaori akzeptiert, welche Parameter für jeden Anbieter und jedes Modell tatsächlich gesendet werden und wie Fallback und API-Schlüssel aufgelöst werden.

> Wichtig: Ein Wert, den `models.json` akzeptiert, wird nicht unbedingt von der API akzeptiert. Die gemeinsamen Einstellungen sind eine Obermenge mehrerer Anbieter; prüfen Sie daher immer die Grenzen des jeweiligen Anbieters und Modells.

## 1. Wo die Datei liegt und wann Änderungen wirksam werden

**Jeder Charakter** hat seine eigene (sie ist keine Einstellung von Akane Chat).

| Datei | Rolle |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | was dieser Charakter tatsächlich verwendet |
| `independent-character-source\config\models.json` (IC-Source) | die Vorlage für neue Charaktere; auch das „Standard-KI-Modell“ von Akane Chat wird daraus gewählt |

- Ein Charakter liest sie beim Start. **Starten Sie den Charakter** nach dem Bearbeiten **neu** (`stop-all.cmd` → `start-all.cmd` geht ebenfalls).
- Um alle Charaktere gleich zu ändern, bearbeiten Sie IC-Source und jeden Charakter.
- Die Datei wird streng geprüft. Ein unbekanntes Feld oder ein Wert außerhalb des Bereichs verhindert den Start dieses Charakters (der Fehler steht in `console.txt` und unter „Letzte Fehler“).
- Das Aktualisierungswerkzeug (deploy) führt die `models.json` der Version zusammen und behält dabei Ihre installierten Werte und die von Ihnen hinzugefügten Modelle.
  - Die Liste `models`: Bei einem Modell, das auch die Version mitliefert, bleiben Ihre Werte und die Schlüssel, die Sie diesem Modell hinzugefügt haben (zum Beispiel `temperature`), unverändert; nur Schlüssel, die in der Version neu sind, werden ergänzt; nichts wird entfernt oder ersetzt. Von Ihnen hinzugefügte Modelle bleiben erhalten. Modelle, die in der Version neu sind, werden hinzugefügt (neue KI-Modelle erscheinen häufig, daher liefert jede Version eine `models.json` mit den neuen Modellen).
  - Alles außer der Liste `models` (`disabledProviders`, die Embeddings usw.): Schlüssel, die die Version nicht mehr hat, werden entfernt, neue Schlüssel werden hinzugefügt. Nach dem Zusammenführen gibt es keine Reparatur und kein Umschreiben geänderter mitgelieferter Werte. Bleiben Anbieter, Felder oder Modelle übrig, die die Version nicht mehr unterstützt, stoppt die Aktualisierung, bevor die Programme ersetzt werden, und zeigt den Grund (nichts wird geändert); korrigieren Sie `models.json` und aktualisieren Sie dann erneut.

### 1.1 Bearbeiten auf einem Bildschirm

Bearbeiten von Hand kann den Start eines Charakters verhindern; deshalb können die Einstellungen von Akane Chat die Datei bearbeiten.

- **Erweiterte Einstellungen** neben „Standard-KI-Modell“: bearbeitet den Eintrag des Standard-KI-Modells in IC-Source (der Vorlage für neue Charaktere). „Für alle Charaktere festlegen“ übergibt diese Einstellungen auch an jeden Charakter, verwendet **ab seinem nächsten Start**.
- Bearbeitbar: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Angeboten werden nur die Werte, die das Modell erlaubt (die Regeln aus 5. bis 8.) und die tatsächlich gesendet werden.** Gespeichert wird nur, wenn die ganze Datei dieselbe Prüfung besteht wie beim Start eines Charakters (sonst wird der Grund angezeigt und die Datei nicht geändert).
- **Erweiterte Einstellungen** in „Bearbeiten“ eines Charakters in Akane Chat: bearbeitet den Eintrag des gewählten Modells in der eigenen `models.json` dieses Charakters. Der Charakter speichert ihn selbst, verwendet **ab seinem nächsten Start** (während er läuft, schreibt er `models.json` nicht; die Einstellungen warten in `character-pending-model-entry.json` in seinem Ordner – mehrere Modelle können warten, sie werden beim nächsten Start gemeinsam geprüft und angewendet).
- **Erweiterte Einstellungen des Aux-Modells**: Die Schaltfläche rechts neben dem Aux-Modell im Dialog bearbeitet auch den Eintrag dieses Aux-Modells. Modelle, die nicht KI-Modell eines Charakters sein können (`selectable: false`), können als Aux-Modell gewählt werden. „Für alle Charaktere festlegen“ beim Standard-KI-Modell verteilt die Einstellungen des Aux-Modells mit.
- **Erweiterte Einstellungen** im Editor von Heaven's Door: wie bei „Bearbeiten“ eines Charakters in Akane Chat (bei einem Charakter, der in ein Buch verwandelt wurde, geht das Speichern in die Anforderung, die bei seinem nächsten Start angewendet wird; Heaven's Door schreibt `models.json` nicht).
- **Erweiterte Einstellungen** in „Charakter hinzufügen“: beginnt mit den Einstellungen der Vorlage (IC-Source); gespeicherte Einstellungen hält der Bildschirm fest, und sie gehen mit der Erstellung mit (als Anforderung des neuen Charakters abgelegt, angewendet bei seinem ersten Start). Die `models.json` der Vorlage ändert sich nicht.

## 2. Gesamtstruktur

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

| Feld | Typ | Bedeutung |
|---|---|---|
| `version` | number | nur `1` |
| `disabledProviders` | string[] | insgesamt abgeschaltete Anbieter (optional) |
| `embeddingModels` | object[] | die Liste der Embedding-Modelle (erforderlich; → 9.) |
| `imageModels` | object[] | die Liste der Bildgenerierungsmodelle (optional; → 18.) |
| `models` | object[] | die für Unterhaltungen verwendeten Modelle |

## 3. `disabledProviders`

Diese elf Werte werden akzeptiert (`local` ist das lokale LLM, `router` der OpenAI-kompatible Router).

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

Beispiel:

```json
"disabledProviders": ["sakana", "xai"]
```

Die Modelle eines deaktivierten Anbieters:

- werden nicht als KI-Modell eines Charakters oder als „Standard-KI-Modell“ von Akane Chat angeboten;
- werden aus dem Fallback der Unterhaltung und aus der internen Kognition (SpeechIntent, Active Context, Recent Episodic, LongMemory, …) herausgenommen;
- werden vor jeder Anfrage übersprungen, sodass es keine Wartezeit gibt.

Die Modelldefinitionen selbst bleiben erhalten.

## 4. Modellfelder

Nur diese 25 Felder werden akzeptiert. Jedes andere Feld (einschließlich `thinkingLevel`) ist ein Fehler.

| Feld | Erforderlich | Typ / Bereich | Standard |
|---|---|---|---|
| `id` | ja | 1–80 Buchstaben, Ziffern, `.` `_` `-`; eindeutig | — |
| `label` | ja | 1–120 Zeichen | — |
| `provider` | ja | einer der acht aus 3. | — |
| `apiModel` | ja | 1–160 Zeichen | — |
| `auxModel` | ja | die `id` eines Modells desselben Anbieters | — |
| `deliberationModel` | nein | die `id` eines Modells desselben Anbieters (das Modell, das nach dem inneren Rat die Antwort schreibt; nur eine Ebene; → 4.5; die mitgelieferten KI-Modelle von OpenAI, Anthropic, Meta, xAI und DeepSeek nennen das Spitzenmodell ihres Herstellers) | das KI-Modell selbst |
| `apiKeyEnv` | ja, außer bei Sakana und local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (wird auch ohne aufgerufen) |
| `fallback` | ja | Array von Modell-`id`s (darf leer sein) | — |
| `selectable` | nein | true / false | true |
| `defaultCharacterModel` | nein | true / false | keiner |
| `maxTokens` | nein | ganze Zahl 512–131072 | 8192 |
| `contextWindowTokens` | nein | ganze Zahl 2048–2000000 | 65536 für die Budgetierung |
| `vision` | nein | nur `true`. Das Modell sieht Bilder: Die neuesten PNGs des USER werden ihm übergeben (für ein Modell jedes Anbieters; Sie prüfen, ob das Modell Bilder verarbeitet, und tragen es ein; eingeschaltet bei den mitgelieferten Modellen, die Bilder lesen (alle Sakana-Modelle sowie Muse Spark 1.2 und 1.3 eingeschlossen), umgeschaltet mit „Bilder sehen“ in den Erweiterten Einstellungen) | keiner (es sieht nicht) |
| `visionLimits` | nein | das größte übergebene Bild („visionLimits“ unten); unbenutzt, solange `vision` aus ist | keiner (das Bild geht unverändert; auch der Decoder hat keine Grenze) |
| `idleTimeoutSeconds` | nein | ganze Zahl ab 1, ohne Obergrenze | 900 |
| `temperature` | nein | Zahl 0–2 | keiner |
| `reasoning` | nein | `{ "enabled": bool, "effort": … }` | keiner |
| `verbosity` | nein | low / medium / high (nur GPT 6 Sol) | keiner |
| `embedding` | nein | Array von `id`s aus `embeddingModels` (→ 9.; die mitgelieferten KI-Modelle von OpenAI und Google AI nennen neben `auxModel` das 1536er-Modell ihres Herstellers; bei den übrigen fehlt es, ihr Standard hängt von den Schlüsseln und den registrierten lokalen Servern ab) | der Standard (9.) |
| `baseUrl` | nur local, nein | die /v1-URL eines OpenAI-kompatiblen Servers (→ 7.15) | keiner (nicht registriert) |
| `searchUrl` | nur local, nein | die SearXNG-URL für die Websuche (→ 7.15) | keiner (mit dem API-Schlüssel „Brave Search“ wird damit gesucht, sonst keine Suche) |
| `imageModel` | nein | eine `id` aus `imageModels` (das Bildmodell des Satzes dieses KI-Modells; die mitgelieferten KI-Modelle von OpenAI, Google und xAI nennen neben `auxModel` das erste ihres Herstellers) | das erste aus `imageModels` mit demselben `provider` (local: der erste lokale Bildserver; keiner: es zeichnet nicht) |
| `pricing` | nein | der in den Auswahlmenüs angezeigte Preis („pricing“ unten). Ohne ihn steht dort „Preis unbekannt“ |
| `capabilities` | nein | was das Modell annimmt (Denkstufen, Denken an oder aus, `temperature`, `verbosity`); wenn angegeben, wird es statt der eigenen Tabelle des Produkts verwendet (→ 7.19) | keine (die Tabelle des Produkts) |
| `imageFallback` | nein | ein Array von `id`s aus `imageModels` (die Bildmodelle, die von oben nach unten versucht werden, wenn das Bildmodell nicht zeichnen kann; jede `id` einmal; ein leeres Array bedeutet kein Fallback; ein Cloud-Modell ohne API-Schlüssel und ein lokales ohne URL werden übergangen; ein entfernter lokaler Bildserver verlässt das Array) | die Standardreihenfolge: alle lokalen Bildserver (in der Reihenfolge von `imageModels`), dann das erste (neueste) aus `imageModels` von OpenAI, Google, xAI und Meta |
| `custom` | nein | `true` (sonst nichts). Ein benutzerdefiniertes KI-Modell, in den Erweiterten Einstellungen unter einem anderen Namen gespeichert; sein `label` gehört keinem anderen KI-Modell; es kann gelöscht werden | keiner |

### 4.1 `id`

Die eigene Modell-ID von Yaori. Sie wird von `model` der Charakterkarte, von `fallback`, `auxModel`, dem „Standard-KI-Modell“, den Logs und AI Model Activity verwendet.

`id` ist nicht der an die API gesendete Modellname: `"id": "namazu"` mit `"apiModel": "sakana-namazu"` ist in Ordnung. Dasselbe `apiModel` kann unter mehreren `id`s registriert sein (zum Beispiel dasselbe Fugu als `fugu` für den Abonnement-API-Schlüssel und als `fugu-payg` für den nutzungsabhängigen API-Schlüssel).

Wenn Sie eine `id` ändern, ändern Sie auch `model` der Charakterkarten sowie `fallback` und `auxModel` der anderen Modelle, die darauf verweisen.

### 4.2 `label`

Der Name, der auf Bildschirmen und in Logs angezeigt wird. Er wirkt sich nicht auf die API aus. Mehrere Modelle dürfen dasselbe Label haben.

### 4.3 `provider`

Welcher API-Mechanismus verwendet wird. Es ist nicht nur eine Bezeichnung: Es bestimmt den Endpunkt, das Anfrageformat, den Standardnamen des API-Schlüssels, wie Reasoning gesendet wird und wie die Websuche funktioniert.

Daher kann `models.json` allein keinen unbekannten Anbieter und keinen beliebigen Endpunkt (URL) hinzufügen.

| provider | Endpunkt |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` bei der Websuche) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (ein lokales LLM; die URL ist die `baseUrl` des Eintrags; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (ein OpenAI-kompatibler Router; die URL ist die `baseUrl` des Eintrags (die des Routers), der Schlüssel der dieses Routers (der erste `ROUTER_API_KEY`, der zweite `ROUTER_2_API_KEY` …: das `apiKeyEnv` des Eintrags); das Fenster „OpenAI-kompatibler Router“ von „API-Schlüssel / lokale LLM-Einstellungen“ schreibt für jedes markierte Modell ein benutzerdefiniertes KI-Modell; kein `searchUrl`) |

### 4.4 `apiModel`

Die Modell-ID, die tatsächlich an die API des Anbieters gesendet wird.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

Eine falsche offizielle Modell-ID ergibt `404 Model not found` oder Ähnliches, auch mit korrektem API-Schlüssel. Prüfen Sie beim Hinzufügen eines Modells die echte API-Modell-ID in der Modellliste des Anbieters.

### 4.5 `auxModel`

Die `id` des Aux-Modells für leichte interne Kognition. Diese Aufgaben verwenden das `auxModel`, nicht das KI-Modell:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- Es muss ein Modell **desselben Anbieters** sein (sonst ein Fehler). Ein Modell darf sich selbst nennen.
- Nur eine Ebene wird verfolgt (das `auxModel` eines `auxModel` wird nicht verwendet).
- Die Route des Aux-Modells ist das eigene `fallback` des Aux-Modells.

### 4.6 `apiKeyEnv`

Die Umgebungsvariable, die dieses Modell für seinen API-Schlüssel bevorzugt. Zuerst ein Großbuchstabe, dann Großbuchstaben, Ziffern und `_` (2–80 Zeichen).

| provider | Standardvariable |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (Abonnement) / `NAMAZU_API_KEY` (nutzungsabhängig) |
| `router` | `ROUTER_API_KEY` (die Einträge, die das Fenster schreibt, nennen ihn in `apiKeyEnv`; die der weiteren Router sind `ROUTER_2_API_KEY` …, und der Schlüssel des Modells eines Routers wird nur unter diesem Namen gesucht: der Schlüssel eines anderen Routers wird nie verwendet) |

API-Schlüssel, die unter „API-Schlüssel“ im Menü von Akane Chat eingegeben werden, werden in die `.env` von IC-Source und jedes Charakters geschrieben. Sakana hat zwei Einträge: Abonnement (`SAKANA_API_KEY`) und nutzungsabhängig (`NAMAZU_API_KEY`).

Die **Suchreihenfolge** ist die aus „API-Schlüssel festlegen“ im Benutzerhandbuch (nur diese vier Schritte): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_Standardname → 4. Standardname (jeder Name einmal). Für einen Charakter mit der ID `chara-1` (die ID wird in Großbuchstaben umgewandelt und `-` wird zu `_`):

Wenn sich `apiKeyEnv` vom Standardnamen unterscheidet (zum Beispiel `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

Wenn `apiKeyEnv` selbst der Standardname ist oder weggelassen wird (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Der nutzungsabhängige API-Schlüssel von Sakana ist getrennt**: Mit `"provider": "sakana"` und `"apiKeyEnv": "NAMAZU_API_KEY"` ist auch der Standardname `NAMAZU_API_KEY`, daher werden nur `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` gesucht, und der Abonnement-Schlüssel `SAKANA_API_KEY` wird **nie** verwendet (so wird nichts über den anderen Vertrag abgerechnet). Für jedes andere `apiKeyEnv` bei Sakana ist der Standardname `SAKANA_API_KEY`.

Nur bei Sakana darf `apiKeyEnv` fehlen (`SAKANA_API_KEY`). Bei einem anderen Anbieter ist das Weglassen ein Fehler – im Charakter, im „Standard-KI-Modell“ von Akane Chat, in Heaven's Door und in „Charakter hinzufügen“ gleichermaßen (der Name wird nicht aus dem Anbieter erraten). Ein leerer Wert und `PASTE_KEY_HERE` gelten nicht als Schlüssel.

Ein Modell ohne verwendbaren API-Schlüssel sendet keine Anfrage und geht sofort zum nächsten Fallback über.

### 4.7 `fallback`

Die Modelle, die stattdessen verwendet werden, wenn das erste nicht verwendet werden kann, in der Reihenfolge der Präferenz.

**Fallback hat nur eine Ebene.** Wenn das `fallback` von A das Modell B enthält und das von B das Modell C, erreicht ein Charakter, der A verwendet, nie C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Jede ID muss in `models` existieren.
- Eine mehrfach geschriebene ID wird so oft versucht, wie sie geschrieben ist, in der geschriebenen Reihenfolge (Wiederholungen werden nicht zusammengefasst). Ein Modell, das oft fehlschlägt, mehrmals hintereinander zu schreiben, versucht es einige Male, bevor es weitergeht (Gemini kann dreimal fehlschlagen und beim vierten oder fünften Versuch antworten).
- Ein Modell, das der KI-Dienst mit Ihrem API-Schlüssel gar nicht kostenlos nutzen lässt, rückt für etwa eine Stunde ans Ende der Reihenfolge. Ist es das erste Modell und steht sein `auxModel` in `fallback`, wird das `auxModel` zuerst versucht.
- Modelle mit `selectable: false` können Fallback-Ziele sein.
- Modelle aus `disabledProviders` werden vor dem Senden entfernt.
- Das erste Modell selbst zu schreiben, versucht es innerhalb der Route erneut (im Grunde eine Wiederholung).

Die wichtigsten Gründe weiterzugehen:

- kein API-Schlüssel
- Netzwerkfehler; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- das Zeitlimit ohne Daten (`idleTimeoutSeconds`)
- eine fehlerhafte oder leere Antwort (zuerst bis zu dreimal mit demselben Modell wiederholt; bei Gemini einmal)

Eine Blockierung durch die Sicherheitsrichtlinie eines Anbieters (HTTP 451 und Ähnliches) wird in der Unterhaltung nicht mit einem anderen Modell umgangen. Nur interne Verarbeitung, die nie zu einer Äußerung wird, wie die Erzeugung von Erinnerungen, geht zum nächsten Modell über.

### 4.8 `selectable`

Ob das Modell als KI-Modell eines Charakters („Charakter hinzufügen“, Heaven's Door, Editor von Akane Chat) und als „Standard-KI-Modell“ angeboten wird. Weggelassen bedeutet `true`.

Die Auswahlmenüs folgen der Reihenfolge von `models` (nicht den Namen). Die mitgelieferte models.json ist in der Liste (nach Hersteller, neueste und höchste zuerst), die nicht angebotenen Einträge neben ihren Verwandten. Ein in den Erweiterten Einstellungen erstelltes benutzerdefiniertes KI-Modell steht direkt nach dem Modell, aus dem es erstellt wurde (dem ersten nicht benutzerdefinierten mit demselben `provider`, `apiModel` und `apiKeyEnv`), in der Reihenfolge der Erstellung. `fugu-ultra` (Sakana Fugu Ultra) wird ebenfalls angeboten.

`false` deaktiviert das Modell nicht: Es kann weiterhin Fallback-Ziel, `auxModel` und das Modell von Charakteren sein, die es bereits verwenden.

Ein Modell wird angeboten, wenn alle diese Bedingungen gelten:

1. `selectable` ist nicht `false`
2. sein Anbieter steht nicht in `disabledProviders`
3. dieser Charakter (oder IC-Source) hat einen verwendbaren API-Schlüssel dafür

### 4.9 `defaultCharacterModel` (neu)

Kennzeichnet das anfängliche KI-Modell neuer Charaktere.

- Wenn die Einstellung „Standard-KI-Modell“ von Akane Chat gewählt und verwendbar ist, ist dieses das anfängliche Modell.
- Andernfalls wird unter den verwendbaren Modellen der Anbieter gewählt, der in `models.json` zuerst kommt, und sein erstes Modell mit `defaultCharacterModel: true` (sonst sein erstes Modell) ist das anfängliche Modell.

Mehrere Modelle dürfen `true` haben (ihre Reihenfolge entscheidet).

Die mitgelieferten Kennzeichnungen: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), für Sakana Fugu Max (`fugu-max`, Abonnement) und Fugu Max (`fugu-max-payg`, nutzungsabhängig), XAI Grok 4.7 (`grok-4.7`): eines pro API-Schlüssel. Beim Hinzufügen eines Charakters wird unter den Modellen des ersten gefundenen Schlüssels gewählt (nur mit dem nutzungsabhängigen Schlüssel von Sakana: Fugu Max). Eine Aktualisierung ändert die Kennzeichnungen einer installierten models.json nicht.

### 4.10 `maxTokens`

Die maximalen Ausgabetokens einer Generierung. Ganze Zahl 512–131072, Standard 8192. Bei einem Modell mit `contextWindowTokens` wird ein Wert abgelehnt, der zusammen mit 1024 weiteren `contextWindowTokens` erreicht (es bliebe kein Platz für die Eingabe).

Dies ist nicht das Kontextfenster. Ein Wert über der tatsächlichen Grenze des Anbieters kann diese Grenze nicht überschreiten.

Mitgelieferte Werte (pro Anbieter, weil Modelle, die das Denken zur Ausgabe zählen, bei 8192 mitten in der Antwort abgeschnitten werden können):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

Die Werte in Ihrer eigenen `models.json` bleiben unverändert (die Daten der Nutzer von 0.8 ändern sich nur über das Migrationswerkzeug).

### 4.11 `contextWindowTokens`

Das Kontextfenster des Modells, mit dem entschieden wird, wie viel Eingabe (Charakterkarte, Active Context, Recent Episodic, LongMemory, Wissen, Unterhaltung) Yaori hineinpackt. Es wird nicht an die API gesendet. Ganze Zahl 2048–2000000.

- Weggelassen werden für die Budgetierung **65536** Tokens angenommen.
- Das Eingabebudget ist der kleinere Wert aus „80 % der Grenze“ und „Grenze − Ausgabegrenze − 1024“ des kleinsten Modells in der Route.
- Ein Wert größer als der tatsächliche kann daher die Eingabe bei einem Fallback-Modell überlaufen lassen. Über dem Eingabebudget spricht der Charakter trotzdem, ohne Fehler: Charakterkarte, Regeln, Acquired Identity, die angesprochene Person und die neueste Nachricht werden immer vollständig übergeben, die Unterhaltung und die Erinnerungen so weit, wie sie passen, und eine Erinnerung, die nicht passt, wird ganz weggelassen, ein Eintrag nach dem anderen („Äußerungen eines Charakters mit einem lokalen LLM“ im Benutzerhandbuch). Ein zu kleiner Wert lässt weniger Platz für die Erinnerungen.

### 4.12 `idleTimeoutSeconds`

Wie viele Sekunden gewartet wird, solange nichts von der API ankommt. Ganze Zahl ab 1, ohne Obergrenze, Standard 900 (ein Wert länger als die 2147483 s eines Timers wartet so lange). Der mitgelieferte Wert ist 900 s (Sakana Fugu Ultra 1800 s). Geld und Strom eines abgebrochenen Aufrufs sind verschwendet; machen Sie ihn also nicht zu kurz.

Er beginnt bei jedem Eintreffen von Daten neu; es ist also **die Grenze der Stille**, nicht die Grenze der ganzen Anfrage. Modelle, die lange denken, laufen leicht in das Zeitlimit, wenn es zu kurz ist.

Bei einem lokalen KI-Modell (`provider` `local`) wird die Zeit, die eine Anfrage in der Warteschlange des Load Balancers wartet, nicht gezählt, und ein Server, der angehalten hat oder nicht erreichbar ist, beendet den Aufruf, ohne so lange zu warten (wenn 15 s lang nichts ankommt, wird der Server gefragt, und drei Fragen hintereinander ohne Antwort innerhalb von 5 s beenden ihn; mindestens etwa 40 s). Die eigene Grenze des Load Balancers von 10 Minuten gilt nicht für den Aufruf eines Charakters, sodass ein Wert über 600 s wie eingestellt verwendet wird.

## 5. `temperature`

```json
"temperature": 1
```

Eine Zahl von 0 bis 2 kann geschrieben werden, aber **geschrieben werden können und gesendet werden sind zwei verschiedene Dinge.**

| Anbieter / Modell | `temperature` |
|---|---|
| Meta (Muse Spark) | gesendet |
| GPT 6 Sol | nur gesendet, wenn Reasoning effektiv aus ist (`effort: none`) |
| GPT 6.1 Sol | Fehler |
| Andere OpenAI | nicht gesendet |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | Fehler |
| Andere Anthropic | nicht gesendet |
| Grok 4.3, Grok 4.7 | Fehler |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | Fehler |
| Sakana | nicht gesendet |
| Gemini | nicht gesendet |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Beide sind optional. `"reasoning": {}` ist dasselbe wie das Weglassen von `reasoning` (nichts angegeben).

- `enabled`: true / false
- `effort`: einer der sieben Werte `none` `minimal` `low` `medium` `high` `xhigh` `max`

**Nicht jedes Modell akzeptiert alle sieben.** Siehe 7.

## 7. Reasoning pro Modell

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (nicht `minimal`)
- `enabled: false` wird als `effort: none` gesendet. `enabled: true` ohne `effort` ist `medium`. Ohne `reasoning` gilt der Standard des Anbieters (medium).
- `{ "enabled": false, "effort": "high" }` und `{ "enabled": true, "effort": "none" }` sind Fehler.
- `temperature` wird nur mit `effort: none` gesendet.
- `verbosity` funktioniert nur bei diesem Modell (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (nicht `none` oder `minimal`)
- `enabled: false` und `temperature` sind Fehler.

### 7.3 Andere OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) und GPT 6 Astra nehmen nur `effort` `low` `medium` `high` `xhigh` `max` (`none` und `minimal` sind Fehler); `temperature` und `enabled` sind Fehler.

Alle sieben Werte können geschrieben werden, aber nur `effort` wird gesendet, als `"reasoning": { "effort": "..." }`. `enabled` wird nicht verwendet. Ob das Modell den Wert akzeptiert, hängt vom Modell ab.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- Denken ist immer an. `enabled: false` und `temperature` sind Fehler.
- `enabled: true` wird als Adaptive Thinking von Anthropic gesendet und `effort` als `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` ist ein Fehler.
- Mit `enabled: false` wird `between_tools`-Denken verwendet, und nur `low` `medium` `high` sind erlaubt (`xhigh` und `max` sind Fehler).

### 7.6 Andere Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` wird als `thinking.type` gesendet (true: `adaptive`, false: `disabled`) und `effort` als `output_config.effort`. Eine Kombination, die das Modell nicht unterstützt, kann vom Anbieter abgelehnt werden. Folgendes wird beim Start gemäß den offiziellen Spezifikationen geprüft:

- Claude Fable 5.2 (mitgeliefert), Fable 5.1, Fable 5: Adaptive Thinking ist immer an, daher ist `enabled: false` ein Fehler. `effort` ist `low` `medium` `high` `xhigh` `max`. `temperature` ist ein Fehler.
- Claude Opus 5: `enabled: false` ist mit `effort` `xhigh` oder `max` ein Fehler (die API gibt für diese Kombination 400 zurück).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): nicht in der mitgelieferten `models.json` (seine offizielle Einstellung erfolgt am oder nach dem 2026-10-15). Wenn Sie es in Ihre eigene `models.json` schreiben, gelten diese Prüfungen: ein Modell mit manuellem Extended Thinking (`thinking.type: "enabled"` mit `budget_tokens`), nicht adaptiv und ohne `output_config.effort`. Ein Denkbudget ist nicht implementiert, daher sind `enabled: true` und `effort` Fehler (`enabled: false` oder weggelassen). Sein Kontextfenster beträgt 200K.
- Der leichte Eintrag von Claude Opus 4.8 `claude-opus-4-8-aux` (das `auxModel` von Claude 4.x anstelle von Claude Haiku 4.5): dasselbe `apiModel` wie das gewöhnliche `claude-opus-4-8`, `selectable: false` (nicht als Modell eines Charakters angeboten; der Ausschluss ist `selectable` in `models.json`, nicht Code), `maxTokens` 8192 und `"reasoning": { "enabled": false, "effort": "low" }` (Denken aus, niedrigster Aufwand). Es ist das `auxModel` von `claude-opus-4-8` und `claude-opus-4-7` und das erste `fallback` von `claude-haiku-5-5`. Es kostet so viel wie Opus 4.8 ($5 / $25 pro MTok), sodass interne Arbeit mehr kostet als mit Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: nur `high` `xhigh` `max` (offiziell: `high` und `xhigh`; `max` wird akzeptiert und als `xhigh` behandelt; jedes Fugu wird gleich geprüft)
- Nur `"reasoning": { "effort": "..." }` wird gesendet. Es gibt kein `enabled`; es zu schreiben, ist ein Fehler.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- Denken ist standardmäßig an. Es wird mit `enabled` (true / false) umgeschaltet, gesendet als `"chat_template_kwargs": { "thinking": true|false }`. `effort` ist nicht in der offiziellen Spezifikation, daher ist es ein Fehler, es zu schreiben.
- `max_output_tokens` (`maxTokens`) enthält die Denk-Tokens (der offizielle Standard ist 65.536). Das mitgelieferte `maxTokens` ist 32768 (4.10).
- Das Kontextfenster beträgt 256K (das mitgelieferte `contextWindowTokens` ist 256000).
- Fortgesetzte Unterhaltungen: Laut offizieller Spezifikation ist die API zustandslos, und der `output` der vorherigen Antwort (einschließlich des `namazu_encrypted_content` einer ausgeführten Websuche) wird unverändert an den `input` der nächsten Anfrage angehängt. Für Äußerungen (die Äußerung und das Umschreiben des Entwurfs; nicht SpeechIntent oder die Erzeugung von Erinnerungen) behält der Charakter den letzten abgeschlossenen `output` des Chats im Speicher und setzt ihn vor den `input` der nächsten Äußerungsanfrage. Nur die neueste Antwort pro Chat wird behalten, nur für dasselbe `apiModel` und nur, solange der Prozess des Charakters läuft (nichts wird in eine Datei geschrieben; die erste Äußerung nach einem Neustart beginnt ohne sie). Eine fehlgeschlagene Anfrage verwirft die behaltene Ausgabe, und die nächste Anfrage beginnt sauber. Höchstens 64 Chats werden behalten (der älteste wird zuerst verworfen), und ein Eintrag ist höchstens 2 MiB groß (darüber wird es protokolliert und nicht erneut gesendet). Fugu und die anderen Anbieter sind nicht betroffen.

### 7.9 Gemini

Es wird als `thinkingConfig.thinkingLevel` gesendet; die akzeptierten Werte gelten pro Modell (die offiziellen Denkstufen):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) ist nicht in der mitgelieferten `models.json` (die Fallback-Listen nennen Gemini 3.5 Flash-Lite; seine offizielle Abschaltung erfolgt am oder nach dem 2027-05-07). Wenn Sie es in Ihre eigene `models.json` schreiben, gelten die obigen Prüfungen.

Alles andere (`none`, `xhigh`, `max` oder `minimal`, wo nicht unterstützt) ist ein Startfehler. Ohne `effort` wird kein `thinkingConfig` gesendet, und die Standardstufe des Modells gilt. `enabled` wird nicht verwendet.

Es gibt kein Feld `thinkingLevel` (es ist ein Fehler). Verwenden Sie `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Normalerweise Chat Completions, wobei `effort` als `reasoning_effort` gesendet wird.
- Bei der Websuche Responses, mit `"reasoning": { "effort": "..." }`. Dann ist `none` nicht erlaubt und `max` nur mit Muse Spark 1.3.
- `temperature` wird in beiden Fällen gesendet. `enabled` wird nicht verwendet.

`medium` ist gültig, aber Yaori ruft das Modell in einem Zug mehrmals auf (SpeechIntent und Äußerung, …), sodass sich die Wartezeit summiert. Wenn schnelle Antworten wichtig sind, beginnen Sie mit `"reasoning": {}` (nichts angegeben) und probieren Sie bei Bedarf `low` usw.

### 7.11 xAI (Grok 4.3, Grok 4.7; ein neuer Anbieter)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` und `temperature` sind Fehler.
- Nur `"reasoning": { "effort": "..." }` wird gesendet.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (mitgeliefert: `low`)
- Adaptive Thinking ist standardmäßig an. `enabled: false` und `temperature` sind Fehler.
- Denken zählt zur Ausgabegrenze, daher ist `maxTokens` 32768.
- Es ist das `auxModel` von Claude 5 und später (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). Wenn es nicht verwendet werden kann, geht sein eigenes `fallback` zu `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: nur `low` `medium` `high` (gesendet als `thinkingLevel`)
- Die API ignoriert `temperature`, daher ist es ein Fehler, es zu schreiben. `enabled` wird nicht verwendet.
- Mitgeliefert mit `maxTokens` 32768 (Denken zählt zur Ausgabe, daher könnte 8192 eine komplexe Antwort abschneiden).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) ist gleich, mit `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) ist wie Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) ist gleich, mit `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (kein `none`; `max` auch bei der Websuche)
- Seine Unterstützung von `temperature` ist nicht bestätigt, daher ist es ein Fehler, es zu schreiben.
- Mitgeliefert mit `"reasoning": {}` (dem Modell überlassen). Es kostet etwa das Vierfache von Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) ist gleich (`effort` `minimal` bis `max`, kein `none`, `temperature` ein Fehler). Ohne Aufwandsangabe denkt die API mit `max`, daher wird es mit `"effort": "low"` mitgeliefert. Das Aux (`auxModel`) der Meta-Modelle ist Muse Ember (etwa ein Zehntel des Preises von Muse Spark).

### 7.15 Ein lokales LLM (`provider: local`)

- das Äußerungsmodell auch auf einem lokalen LLM und die Websuche auch mit einem lokalen LLM. Ein Server, der wie Chat Completions von OpenAI antwortet (Ollama, der Server von llama.cpp, vLLM und Ähnliche), wird zum KI-Modell eines Charakters.
- `baseUrl`: die /v1-URL des Servers (ein mitgeliefertes Modell auf einer GPU, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Ohne sie wird das Modell nicht registriert und ohne Aufruf übersprungen (wie ein Modell ohne API-Schlüssel). „Bearbeiten“ eines Charakters und das Standard-KI-Modell der Einstellungen von Akane Chat zeigen es mit „(URL nicht festgelegt)“: Wählen Sie es und geben Sie dann die URL in [Erweiterte Einstellungen] ein.
- `searchUrl`: die URL von SearXNG für die Websuche (`http://<address of that PC>:8888`). Ein lokales LLM erhält das Suchwerkzeug `web_search`, wenn es eine Suchmöglichkeit hat; ruft es dieses auf, sucht der Charakter und gibt die Ergebnisse zurück (standardmäßig bis zu 4 Suchen pro Antwort, was „Suchen pro Äußerung“ unter „Kognition / Gedächtnis“ des Charakters auf 1 bis 20 ändert; passen weitere Ergebnisse nicht mehr in den Kontext des Modells (`contextWindowTokens`), endet die Suche dort und er antwortet mit dem Gefundenen; die obersten 5; die Quellen nach der Antwort). Wo gesucht wird: im SearXNG von `searchUrl` oder ohne diese über die Brave Search API mit dem API-Schlüssel „Brave Search (Websuche)“ des Charakters (`BRAVE_SEARCH_API_KEY`). Ohne beides gibt es keine Suche. `setup-searxng` installiert SearXNG (mit eingeschaltetem json-Format).
- `apiKeyEnv`: optional, nur für einen Server, der einen Schlüssel verlangt (ohne ihn wird nach `LOCAL_LLM_API_KEY` gesucht, und er wird auch ohne aufgerufen).
- `reasoning`: nur `enabled`. `false` schaltet das Denken ab (`reasoning_effort: "none"` und `chat_template_kwargs.enable_thinking: false` werden gesendet). `effort` ist ein Fehler. `temperature` 0 bis 2; `verbosity` ist ein Fehler.
- Zwei werden mitgeliefert (beide nicht registriert): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) und `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Jedes ist sein eigenes Aux-Modell, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, und `fallback` enthält jeden Anbieter wie die anderen Modelle (eines ohne Schlüssel wird übersprungen; entfernen Sie das Fallback in [Erweiterte Einstellungen], um es von der Cloud fernzuhalten).
- Zwei von Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) und sein Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). Jedes erhält seine URL in [Erweiterte Einstellungen]. Mehrere GPUs werden über die eine URL des Load Balancers genutzt (wenn „Lokale KI-Modelle hinzufügen“ ihn auf mehreren GPUs eingerichtet hat; `…:11434/v1`), daher erhalten beide dieselbe URL (eine andere nur, wenn das Aux auf einem eigenen Server läuft).
- Zwei von Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) und sein Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). Für eine GPU mit 11 bis 12 GB. Verwendet wie Gemma 4 12B (mit `--multi-gpu` die eine URL des Load Balancers für beide).
- Um es auf diesem PC (oder einem anderen PC im LAN) zu installieren, verwenden Sie „Lokale KI-Modelle hinzufügen“ auf der Einstellungsseite von Yaori: Ein mitgeliefertes Modell auf einer GPU läuft auf dem llama-server von llama.cpp (Port 8096, Kontextlänge 32768); ein Modell auf allen GPUs und ein nicht mitgeliefertes Kandidatenmodell laufen auf Ollama, das die Kontextlänge beibehält (Port 11434, `OLLAMA_CONTEXT_LENGTH`, Standard 32768). Für ein anderes Modell fügen Sie einen Eintrag mit dem Namen dieses Modells in `apiModel` hinzu.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Die Modelle von Mistral AI. Sie werden unter `https://api.mistral.ai/v1/chat/completions` aufgerufen, mit dem Schlüssel der Zeile Mistral AI in „API-Schlüssel“ (`MISTRAL_API_KEY`). Mistral ist ein französisches Unternehmen; das Gespräch geht an die Server von Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (mitgeliefert: `medium`). Gesendet wird nur `reasoning_effort`.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (mitgeliefert: `none`). Gesendet wird nur `reasoning_effort`.
- `enabled` und `temperature` sind Fehler.
- Es liest Bilder (`vision: true`). Websuche nur, wenn der Charakter einen Brave-Search-API-Schlüssel hat, mit demselben Werkzeug (`web_search`) wie ein lokales LLM.
- Mitgeliefert werden zwei: `mistral-large-4` (sein Aux-Modell ist `mistral-small-4`, `contextWindowTokens` 1048576) und `mistral-small-4` (`apiModel: mistral-small-2603`; sein eigenes Aux-Modell, `contextWindowTokens` 256000); beide `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- Die Modelle von DeepSeek. Sie werden unter `https://api.deepseek.com/chat/completions` aufgerufen, mit dem Schlüssel der Zeile DeepSeek in „API-Schlüssel“ (`DEEPSEEK_API_KEY`). DeepSeek ist ein chinesisches Unternehmen; das Gespräch geht an die Server von DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) und DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (mitgeliefert: `high`; `none` denkt nicht). Gesendet wird nur `reasoning_effort`.
- `enabled` und `temperature` sind Fehler.
- Flash liest Bilder (`vision: true`), Pro nur Text. Websuche nur, wenn der Charakter einen Brave-Search-API-Schlüssel hat, mit demselben Werkzeug (`web_search`) wie ein lokales LLM.
- Mitgeliefert werden zwei: `deepseek-v4-pro` (Aux-Modell `deepseek-flash`) und `deepseek-flash` (sein eigenes Aux-Modell), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Die Kimi-Modelle von Moonshot AI. Sie werden unter `https://api.moonshot.ai/v1/chat/completions` aufgerufen, mit dem Schlüssel der Zeile Moonshot AI Kimi in „API-Schlüssel“ (`MOONSHOT_API_KEY`). Moonshot AI ist ein chinesisches Unternehmen; das Gespräch geht an die Server von Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) denkt immer. `effort`: `low` `high` `max` (mitgeliefert: `high`). Gesendet wird nur `reasoning_effort`.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) denkt ebenfalls immer. `effort`: `low` `medium` `high` `xhigh` `max` (mitgeliefert: `high`). Dieser Bereich steht in den `capabilities` seines Eintrags (7.19).
- `enabled` und `temperature` sind Fehler.
- Beide lesen Bilder (`vision: true`). Websuche nur, wenn der Charakter einen Brave-Search-API-Schlüssel hat, mit demselben Werkzeug (`web_search`) wie ein lokales LLM.
- Zwei werden mitgeliefert: `kimi-k3.1-pro` und `kimi-k3.2-flash` (jedes sein eigenes Aux-Modell), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 Was der Eintrag eines Modells als annehmbar angibt (`capabilities`)

- Für ein neues Modell, das die Tabellen des Produkts (7.1 bis 7.18) nicht nennen, kann sein Eintrag in `capabilities` angeben, was es annimmt. Für ein solches Modell bieten die Details diese Werte statt der Tabelle des Produkts an, und die Startprüfung und die Anfragen halten sich an sie (ein Wert außerhalb ist ein Fehler). Auch das mitgelieferte Kimi K3.2 Flash (7.18) gibt seinen Bereich so an.
- Geschrieben als `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Alle vier werden geschrieben. `effortsWhenDisabled` und `effortsWhenEnabled` (ein Teil von `efforts`) sind optional: die Stufen bei ausgeschaltetem oder eingeschaltetem Denken.
- Angeben lässt sich nur, was die Anfrage des Anbieters sendet: `reasoningEnabled` für `anthropic` und `sakana`, `temperature: true` für `meta`; `verbosity` ist bei jedem Anbieter leer (`[]`). `efforts` lässt sich für jeden Anbieter angeben. `local` und `router` nehmen keine an (ein Fehler).
- `capabilities` in anderer Form (ein unbekanntes Feld oder eine unbekannte Stufe, ein doppelt geschriebener Wert, eine Einstellung, die sich nicht angeben lässt) ist ein Startfehler.
- Ein Update gibt einem mitgelieferten Modell die `capabilities` des Produkts (entfernt, wenn der Eintrag des Produkts keine hat, wie bei `pricing`). Ein von Ihnen hinzugefügtes Modell behält seine eigenen.

## 8. `verbosity`

```json
"verbosity": "medium"
```

Einer von `low` `medium` `high`, **nur für GPT 6 Sol**. Bei jedem anderen Modell ist es ein Startfehler. Es wird als `"text": { "verbosity": "..." }` der OpenAI Responses API gesendet.

## 9. Embedding-Modelle (`embeddingModels` und `embedding` jedes Modells)

Die Embedding-Modelle, mit denen Langzeiterinnerungen und das Forschungsgedächtnis abgerufen werden. Sie werden in `embeddingModels` aufgeführt, und **jedes KI-Modell nennt die von ihm verwendeten mit `embedding`** (ein Attribut des KI-Modells, wie sein Aux-Modell). Ein Charakter verwendet die seines KI-Modells und ändert sie nicht, während ein Fallback-Modell antwortet. Ein genanntes (markiertes) wird in jedem Fall verwendet; ein nicht genanntes wird nie verwendet (hauptsächlich wegen der Abrechnung). Es gibt keine Abschnitte `longMemory` und `semanticKnowledge` in `settings.json` (mit ihnen startet der Charakter nicht).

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

| Feld | Bedeutung |
|---|---|
| `id` | Erforderlich. 1–80 Buchstaben, Ziffern, `.`, `_`, `-`; in der Liste eindeutig |
| `label` | Erforderlich. Der angezeigte Name (1–120 Zeichen) |
| `provider` | Erforderlich. `openai` / `google` / `openai-compatible` (ein OpenAI-kompatibler Server wie ein lokales LLM) / `sparse` (ein Server für Sparse-Embeddings, der Schlüsselwort-Schlüssel; der Server beantwortet POST `/embed_sparse`; kein `size` oder `dimensions`) / `router` (ein Embedding-Modell des OpenAI-kompatiblen Routers: `baseUrl` ist die URL des Routers, `apiKeyEnv` ist `ROUTER_API_KEY`; vom Fenster des Routers geschrieben; der Charakter fragt `<baseUrl>/embeddings` so ab wie einen OpenAI-kompatiblen Server; es ist kein lokaler Server, daher wählt der lokale Standard es nicht) |
| `model` | Erforderlich. 1–160 Zeichen |
| `size` | Optional. Die Dimensionen, die das Modell erzeugt (angezeigt; ganze Zahl 1–65536) |
| `dimensions` | Die angeforderten Dimensionen (ganze Zahl 1–65536). Erforderlich für Google Gemini; bei OpenAI, lokalen und Router-Modellen nur gesendet, wenn geschrieben |
| `baseUrl` | Die URL bis `/v1` (http oder https). Der Standard von openai ist `https://api.openai.com/v1`. Ein lokales Modell ist „registriert“ (verwendbar), sobald sie geschrieben ist. Nicht für google. Erforderlich für `router` (die URL des Routers) |
| `apiKeyEnv` | Standard `OPENAI_API_KEY` für openai, `GEMINI_API_KEY` für google und `ROUTER_API_KEY` für router (das Fenster des Routers schreibt den Namen des Schlüssels dieses Routers: `ROUTER_2_API_KEY` …). Optional für lokale |
| `pricing` | Optional. US-Dollar pro 1 Mio. Tokens (`usdPer1MTokens`, Ausgabe 0; „pricing“ unten), für die Kosten in der Nutzungs-CSV von AI Model Activity |
| `recallFloor` | Optional. Die Abruf-Untergrenze (0 bis 1): Erinnerungen und Wissen mit mindestens dieser Ähnlichkeit bei diesem Modell sind seine Kandidaten (ab der Hälfte davon, wenn keines sie erreicht). Wenn nicht geschrieben: 0,22 für dense (`openai`, `google`, `openai-compatible`, `router`), 0 für `sparse` (ein Sparse-Wert ist die Summe der Produkte der Gewichte der gemeinsamen Tokens, keine Ähnlichkeit, daher ist alles über 0 ein Kandidat). Modelle liefern Ähnlichkeiten unterschiedlich, daher hat jedes seine eigene. Sie kann auch auf dem Bildschirm neben den Dimensionen geändert werden |
| `dense` | Optional. Nur ein `sparse`-Modell (ein boolescher Wert). Bei `true` wird sein Server in derselben Anfrage nach dem dichten Vektor gefragt; er wird in derselben Zeile wie die Gewichte gespeichert, und der Abruf führt die Liste der Gewichte und die Liste der dichten Vektoren nach Rang zusammen. Eine Änderung erzeugt die Erinnerungen und das Wissen neu. `false` bleibt wie geschrieben (eine Aktualisierung ergänzt nur, was nicht geschrieben ist). Auf dem Bildschirm: „Auch den dichten Vektor (dense) verwenden“ in den Erweiterten Einstellungen |
| `denseRecallFloor` | Optional. Nur ein `sparse`-Modell (0 bis 1). Die Untergrenze der dichten Liste; 0,22, wenn weggelassen |
| `vision` | Optional. Nur ein `google`- oder `openai-compatible`-Modell (true oder false). Bei `true` erzeugt das Modell auch Vektoren der Bilder, an die sich der Character erinnert (die in seinen Chats eingefügten PNGs); sie liegen im selben Raum wie Wörter, sodass ein Bild über das gefunden werden kann, was es zeigt. Ohne Angabe nur Wörter |
| `visionLimits` | Optional, nur mit `vision` `true`. Das größte Bild, das das Modell erhält (geschrieben wie unter „visionLimits“ unten; ein Google-Modell wird nur an `maxBytes` gehalten). Ein größeres Bild wird vor dem Senden als Ganzes unter Beibehaltung seiner Form verkleinert. Die beiden mitgelieferten von Google haben `maxBytes` 14000000, die beiden Qwen3-VL-Embedding `patchSide` 32 und `maxPatches` 1800 (das größte Bild des Modells) |
| `inputFormat` | Optional. Nur ein `openai-compatible`-Modell. `qwen3-vl-embedding`: Jeder Text und jedes Bild wird in der eigenen Form von Qwen3-VL-Embedding gesendet (seine Chat-Vorlage mit der Anweisung "Represent the user's input."), weil llama-server von llama.cpp dem Modell das Gesendete unverändert gibt. Ein Bild geht als Objekt aus Teilen mit dem PNG als Data-URL (`{"content": [...]}`), je ein Vektor. Ohne es wird ein Text unverändert gesendet |

Die mitgelieferte Liste (`embeddingModels`) bietet diese Modelle zur Auswahl: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. Zuerst diese: OpenAI `text-embedding-3-small` (1536) und `text-embedding-3-large` (3072), Google `gemini-embedding-2` mit 1536 und 3072 Dimensionen sowie die lokalen Qwen3-Embedding 0.6B (1024), 4B (2560) und 8B (4096) (Modellnamen von Ollama; nicht verwendbar, bevor `baseUrl` geschrieben ist. Um sie mit Ollama auf diesem PC auszuführen, richten Sie sie unter „Embedding“ in „Lokale KI-Modelle hinzufügen“ auf der Einstellungsseite ein (es installiert Ollama, lädt das Modell herunter, prüft die URL `http://127.0.0.1:11434/v1` und setzt sie). Mit Ollama auf einem anderen PC im LAN: „Von anderen PCs im LAN verwenden.“ im Fenster dieses PCs, [Verbindung prüfen] mit seiner Adresse unter [Lokaler Server / anderer PC] in „Lokale KI-Modelle hinzufügen“ auf dem PC mit Yaori, und `baseUrl` ist `http://<that PC's address>:11434/v1`). Beliebig viele lokale LLMs können hinzugefügt werden. Die Dimensionen eines lokalen Modells (`dimensions`) können auch auf dem Bildschirm eingegeben werden. Die Untergrenze (`recallFloor`) wird für alle diese mit 0,22 mitgeliefert. Dazu kommt `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (der Schlüsselwort-Schlüssel; verwendbar, sobald die `baseUrl` des von Ihnen vorbereiteten Servers geschrieben ist; BGE-M3 unter „Embedding“ in „Lokale KI-Modelle hinzufügen“ installiert einen auf diesem PC (dieser Bildschirm führt `setup-bge-m3-sparse` aus); nie ein Standard, nur verwendet, wenn markiert; es wird auch mit `"dense": true, "denseRecallFloor": 0.22` mitgeliefert und verwendet die Sparse-Gewichte von BGE-M3 und seinen dichten Vektor aus derselben Berechnung (ColBERT wird nicht verwendet); der `recallFloor` eines `sparse`-Modells ist 0, wenn nicht geschrieben). Die lokalen Qwen3-VL-Embedding-Einträge, 2B (`qwen3-vl-embedding-2b`, 2048) und 8B (`qwen3-vl-embedding-8b`, 4096) (Untergrenze 0,22), werden mit `"vision": true` und `"inputFormat": "qwen3-vl-embedding"` ausgeliefert (Bilder und Wörter in einem Raum). Sie laufen auf llama-server von llama.cpp, nicht auf Ollama, und sind erst nutzbar, wenn `baseUrl` geschrieben ist: "Embedding von Bildern (Qwen3-VL-Embedding)" unter "Embedding" in "Lokale KI-Modelle hinzufügen" richtet eines auf diesem PC ein (es lädt llama.cpp herunter (den Build: „GPU-Build und CPU-Build“ in der Bedienungsanleitung) sowie GGUF und Bildteil des Modells herunter, etwa 2,7 GB für 2B und 9,2 GB für 8B, startet den Server unter `http://127.0.0.1:8095/v1`, den danach start-all startet, und trägt ihn ein).

**`embedding` jedes KI-Modells**: ein Array von IDs der Liste (jede einmal). Bei mehreren erzeugt jedes seine eigenen Vektoren, und der Abruf sucht mit allen gleichzeitig (von einem gefunden, abgerufen; Zeit und Kosten wachsen mit der Anzahl). Die Ergebnisse der Modelle (jedes durch seine eigene Untergrenze beschnitten) und die der Schlüsselwortsuche (BM25) werden nach Rang (RRF) zusammengeführt, nicht nach Ähnlichkeit. `[]` verwendet keines (nur Textsuche). **Ohne es gilt der Standard**:

1. das Modell desselben Unternehmens mit 1536 Dimensionen (KI-Modelle von OpenAI: `openai-3-small`; KI-Modelle von Google: `gemini-1536`; ein KI-Modell des Routers: das Embedding-Modell des Routers, von dem bekannt ist, dass es 1536 Dimensionen hat (`dimensions`, sonst `size`, ist 1536; das erste der Liste))
2. sonst ein registriertes lokales LLM (ein lokaler Eintrag mit `baseUrl`; das erste der Liste)
3. sonst das 1536-dimensionale Modell eines Unternehmens, dessen API-Schlüssel registriert ist (OpenAI, dann Google)

Der Standard wird nicht gespeichert, sondern bei der Verwendung bestimmt. Solange es keinen gibt, wird nur die Textsuche verwendet, und ein später gespeicherter Schlüssel wird sofort verwendet. Anthropic, Sakana, xAI und Meta haben hier kein Embedding-Modell (ihr Standard ist 2 oder 3).

Vektoren werden pro Art, Modell und angeforderten Dimensionen gespeichert: Ein anderes Modell lässt die früheren Vektoren bestehen, und beim Zurückwechseln wird nichts neu erzeugt. Nach einer Änderung werden die Vektoren der neuen Modelle nacheinander erzeugt. Üblicherweise werden die Modelle unten in den Erweiterten Einstellungen in „Bearbeiten“ eines Charakters in Akane Chat gewählt („Embedding-Modell“: „Standard verwenden“ oder, ohne Markierung, die Kontrollkästchen der Liste und die Registrierung lokaler LLMs).

**Embedding-Fehler**: Wenn das Embedding fehlschlägt, obwohl ein API-Schlüssel gesetzt ist (ungültiger Schlüssel, Limits, ein Ausfall des Dienstes), wird `[ERROR] [Embedding] ...` protokolliert (nur die letzten 4 Zeichen des Schlüssels; derselbe Fehler höchstens einmal pro Stunde). In der Zwischenzeit läuft die Suche in den Erinnerungen mit der Textsuche weiter. Es wird nie zu einem anderen Modell gewechselt. Ein Modell, das nicht innerhalb von 5 Minuten antwortet, wird aufgegeben und als Fehler behandelt.

## 10. Kurzübersicht nach Anbieter

| Anbieter / Modell | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | nur wenn aus | verwendet | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | Fehler | false ist ein Fehler | low/medium/high/xhigh/max | Fehler |
| Andere OpenAI | nicht gesendet | nicht verwendet | hängt von der API ab | Fehler |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | Fehler | false ist ein Fehler | low/medium/high/xhigh/max | Fehler |
| Claude Sonnet 5.5 | Fehler | verwendet | low/medium/high/xhigh/max (low/medium/high bei false) | Fehler |
| Claude Fable 5.2, Fable 5.1, Fable 5 | Fehler | false ist ein Fehler | low/medium/high/xhigh/max | Fehler |
| Claude Opus 5 | Fehler | false nicht mit xhigh/max | low/medium/high/xhigh/max | Fehler |
| Claude Haiku 4.5 (nicht in der mitgelieferten models.json) | nicht gesendet | true ist ein Fehler | Fehler (kein effort) | Fehler |
| Andere Anthropic | nicht gesendet | gesendet als thinking.type | hängt von der API ab | Fehler |
| Fugu (jedes Modell) | nicht gesendet | Fehler | high/xhigh/max | Fehler |
| Namazu | nicht gesendet | chat_template_kwargs.thinking | Fehler (kein effort) | Fehler |
| Gemini | nicht gesendet (Gemini 4: Fehler) | Fehler | pro Modell (7.9; weggelassen: der Standard) | Fehler |
| Meta (Muse Spark) | gesendet | nicht verwendet | hängt von der API ab (Responses: kein none, max nur 1.3) | Fehler |
| Grok 4.3 | Fehler | Fehler | none/low/medium/high/xhigh | Fehler |
| Grok 4.7 | Fehler | Fehler | low/medium/high/xhigh | Fehler |
| Mistral Large 4 | Fehler | Fehler | low/medium/high | Fehler |
| Mistral Small 4 | Fehler | Fehler | none/high | Fehler |
| DeepSeek V4 Pro | Fehler | Fehler | none/low/high/max | Fehler |
| DeepSeek V4.1 Flash | Fehler | Fehler | none/low/high/max | Fehler |
| Kimi K3.1 Pro | Fehler | Fehler | low/high/max | Fehler |
| Kimi K3.2 Flash | Fehler | Fehler | low/medium/high/xhigh/max | Fehler |
| Claude Haiku 5.5 | Fehler | false ist ein Fehler | low/medium/high/xhigh/max | Fehler |
| Gemini 4 Carbon | Fehler | Fehler | low/medium/high | Fehler |
| Muse Wonder, Muse Ember | Fehler | Fehler | minimal bis max (kein none) | Fehler |
| Gemini 4 Hydrogen | Fehler | Fehler | low/medium/high/xhigh | Fehler |
| Gemini 4 Neon | Fehler | Fehler | low/medium/high/xhigh | Fehler |
| Gemini Helium | Fehler | Fehler | minimal/low/medium/high/xhigh | Fehler |

## 11. Vorlagen

### 11.1 Ein Unterhaltungsmodell ohne Reasoning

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

### 11.2 Ein Modell mit Reasoning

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

Verwenden Sie nur `effort`-Werte, die das Modell akzeptiert.

## 12. Ein neues Modell hinzufügen

1. Wählen Sie den Anbieter (einen der acht aus 3.).
2. Prüfen Sie die offizielle API-Modell-ID in der Modellliste des Anbieters.
3. Wählen Sie eine eindeutige `id` für Yaori.
4. Schreiben Sie die offizielle ID der API in `apiModel`.
5. Schreiben Sie das Aux-Modell, ein leichtes Modell desselben Anbieters (oder das Modell selbst), in `auxModel`.
6. Wählen Sie die Variable für den API-Schlüssel (mit dem Standardnamen wird der unter „API-Schlüssel“ in Akane Chat eingegebene API-Schlüssel verwendet).
7. Setzen Sie `maxTokens` auf die maximale Ausgabe des Modells und `contextWindowTokens` auf sein tatsächliches Kontextfenster.
8. Prüfen Sie, welche Reasoning-Werte es akzeptiert. Für die alltägliche Unterhaltung erhöhen Sie es nicht mehr als nötig.
9. Führen Sie die `fallback`-Modelle ausdrücklich auf.
10. `selectable: true` nur, wenn Charaktere es wählen können sollen; `defaultCharacterModel: true`, um es zum anfänglichen Modell neuer Charaktere zu machen.
11. Übernehmen Sie dieselbe Definition in die `config\models.json` der Charaktere, die es verwenden, und von IC-Source.
12. Starten Sie diese Charaktere neu und prüfen Sie `console.txt` und „Letzte Fehler“ auf Fehler.
13. Prüfen Sie in AI Model Activity das tatsächlich verwendete Modell, die Fallbacks und die Antwortzeiten.

## 13. Häufige Fehler

### 13.1 Annehmen, dass `id` und `apiModel` dasselbe sind

Das sind sie nicht. `id` ist der eigene Name von Yaori; `apiModel` ist der offizielle Name der API.

### 13.2 Das Kontextfenster in `maxTokens` schreiben

Nein. `maxTokens` ist die Ausgabegrenze; `contextWindowTokens` ist die Grenze für Eingabe und Ausgabe zusammen.

### 13.3 Erwarten, dass das Fallback eines Fallbacks verwendet wird

Das wird es nicht. Fallback ist nur die eine Ebene, die im ersten Modell geschrieben steht. Auch `auxModel` hat nur eine Ebene.

### 13.4 Ein Modell eines anderen Anbieters in `auxModel` schreiben

Das ist ein Fehler. `auxModel` muss ein Modell desselben Anbieters sein.

### 13.5 Erwarten, dass `selectable: false` ein Modell deaktiviert

Das tut es nicht. Es nimmt es nur aus der Auswahl; es kann weiterhin Fallback-Ziel oder `auxModel` sein. Um es vollständig zu stoppen, verwenden Sie `disabledProviders`.

### 13.6 Erwarten, dass alle sieben Werte von `reasoning.effort` überall funktionieren

Das tun sie nicht. Die gemeinsamen Werte sind eine Obermenge; prüfen Sie die Grenzen jedes Modells in 7.

### 13.7 Erwarten, dass `none` das Denken von Gemini abschaltet

Das tut es nicht. `none` kann für Gemini nicht geschrieben werden: Der Charakter startet damit nicht. Die schreibbaren Werte finden Sie in 7.9.

### 13.8 Nur die `models.json` von IC-Source bearbeiten

Bestehende Charaktere ändern sich nicht. Ein Charakter verwendet die `config\models.json` in seinem eigenen Ordner.

### 13.9 `thinkingLevel` oder `together` schreiben

Keines von beiden wird akzeptiert; beide sind Startfehler. Das Aktualisierungswerkzeug repariert sie nicht; entfernen Sie sie von Hand.

## 14. Was `models.json` nicht festlegt

- das KI-Modell, das ein Charakter verwendet (`model` der Charakterkarte, gewählt in „Charakter hinzufügen“, in Heaven's Door oder im Editor von Akane Chat)
- das „Standard-KI-Modell“ (eine Einstellung von Akane Chat, gespeichert als `defaultModel` in `config\settings.json`; stattdessen verwendet, wenn das eigene KI-Modell eines Charakters keinen API-Schlüssel hat oder zu einem deaktivierten Anbieter gehört)
- Websuche an/aus (eine Einstellung der Charakterkarte)
- Kognitionseinstellungen wie die Anzahl der Active-Context-Einträge sowie Mensch / Prothese / Android (Charakterkarte)
- die URL der Unterhaltungs-API oder einen unbekannten Anbieter

## 15. Wie man in der Praxis darüber denkt

`models.json` ist nicht nur eine Liste von Modellen, sondern die **Modell-Routing-Tabelle** jedes Charakters. Die sechs wichtigsten Felder:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Prüfen Sie bei einem neuen Modell zuerst, dass die gewöhnliche Unterhaltung mit leerem Reasoning funktioniert, und erhöhen Sie Reasoning erst bei Bedarf; so lassen sich Probleme leichter eingrenzen.

Für die alltägliche Unterhaltung ist das höchste Reasoning nicht immer das beste. Ein Zug ruft Modelle mehrmals auf (SpeechIntent → Äußerung, …), sodass sich die Denkzeit jedes Aufrufs über die Unterhaltung summiert. Leichte interne Aufgaben gehen an das `auxModel`, daher ist dort ein schnelles Modell eine gute Wahl.

## 16. Wertereferenz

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

## 17. Zum Schluss

„Kann festgelegt werden“ unterscheidet in diesem Handbuch drei Ebenen:

1. **Akzeptiert Yaori es in `models.json`** (die Prüfung beim Start)
2. **Übernimmt Yaori es tatsächlich in die API-Anfrage** (wie an jeden Anbieter gesendet wird)
3. **Akzeptiert der Anbieter / das Modell den Wert** (die eigene Spezifikation der API)

Wenn Sie beim Hinzufügen oder Ändern von Modellen diese drei auseinanderhalten, lassen sich Konfigurationsfehler leichter eingrenzen.

## 18. Bildgenerierungsmodelle (`imageModels`)

Die Bildgenerierungsmodelle, bei denen ein Charakter aus seiner Äußerung heraus ein Bild anfordern kann („PNG-Bilder“ im Benutzerhandbuch). Eine von den Unterhaltungsmodellen (`models`) getrennte Liste, und **optional**. Die mitgelieferte models.json hat 23 Einträge von OpenAI, Google, xAI und Meta (die Tabelle unten). Ein Charakter wählt eines davon als sein „Bildmodell“ im Editor von Heaven's Door oder bei der Erstellung in Gold Experience, in den Erweiterten Einstellungen des KI-Modells (die Zeile nach dem Embedding-Modell) (`imageModel` der Karte; mit „(keines)“ erzeugt er keine Bilder). Der Standard eines neuen Charakters ist der **erste** Eintrag dieser Liste, dessen `provider` der `provider` seines KI-Modells ist (die mitgelieferte Liste ist neueste zuerst; wenn Sie Einträge hinzufügen, setzen Sie den gewünschten Standard an den Anfang). Ohne Eintrag dieses `provider` (Anthropic, Sakana) oder wenn mangels Schlüssel keiner angeboten wird, wird nichts gewählt. Ein in den Erweiterten Einstellungen der Einstellungen von Akane Chat gewähltes Bildmodell geht in `defaultImageModel` von `config/settings.json` in IC-Source, und neue Charaktere beginnen damit (auch durch „Für alle festlegen“ verteilt). Eine gewählte ID, die nicht in dieser Liste steht, ist ein Startfehler dieses Charakters.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Feld | Erforderlich | Typ / Bereich | Standard |
|---|---|---|---|
| `id` | ja | Buchstaben, Ziffern, `.` `_` `-`, 1–80 Zeichen, eindeutig (ein eigener Namensraum, getrennt von der `id` der Unterhaltungsmodelle) | — |
| `label` | ja | 1–120 Zeichen (der auf dem Bildschirm angezeigte Name) | — |
| `provider` | ja | `openai` / `google` / `xai` / `meta` / `local` / `router` (ein Bildmodell des OpenAI-kompatiblen Routers; vom Fenster des Routers geschrieben) | — |
| `model` | ja | 1–160 Zeichen; der an den Dienst gesendete Modellname | — |
| `apiKeyEnv` | nein | `^[A-Z][A-Z0-9_]{1,79}$`; bei local nur dann als Bearer-Token gesendet, wenn geschrieben | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local keiner |
| `baseUrl` | erforderlich für local und router, nicht erlaubt für google | die OpenAI-kompatible `/v1`-URL (http oder https; ein abschließendes `/` wird entfernt) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | nein | `WIDTHxHEIGHT` (jeweils 64–2048, z. B. `1024x1024`; innerhalb der Fläche von `bestSize`, wenn gesetzt, jeweils 64–4096) | `1024x1024` |
| `bestSize` | nein (nur `local`) | `WIDTHxHEIGHT` (jeweils 64–4096): die Größe, die sein Modell am besten beherrscht (was der Bildserver in `/health` meldet, ausgefüllt durch „Verbindung prüfen“ auf dem Einstellungsbildschirm; sie kann von Hand geschrieben werden). Die größte gezeichnete Größe; die Einstellungsbildschirme bieten keine größere an | keiner (jede Seite bis 2048) |
| `promptStyle` | nein | `danbooru-tags` (es liest englische Danbooru-Tags) oder `tags-and-text` (Tags und Sätze); der Charakter schreibt die Beschreibung des Bildes entsprechend (bei den Katalogmodellen des Bildservers füllt „Verbindung prüfen“ es aus) | (keiner: Sätze) |
| `comment` | nein | Wann das Modell verwendet wird („für Bilder im Anime-Stil“, „für Fotos“ und Ähnliches). Eine Zeile, höchstens 200 Zeichen. Wenn ein Charakter zeichnet, wählt er danach unter dem Bildmodell und den Bild-Fallbacks seines KI-Modells (geschrieben in [Erweiterte Einstellungen] des Bildmodells) | (keiner: nach dem Namen des Modells gewählt) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | nein | ganze Zahl ab 1, ohne Obergrenze; die längste Wartezeit für ein Bild | 1800 (local: 7200) |
| `pricing` | nein | US-Dollar pro 1 Mio. Tokens (`usdPer1MTokens`: Text hinein, Bild heraus; „pricing“ unten), für die Kosten in der Nutzungs-CSV von AI Model Activity (keiner bei xAI und Meta, die pro Bild abrechnen) | keiner (keine Kosten) |
| `referenceStrength` | nein (nur `local`) | über 0, höchstens 1: wie stark ein übermaltes Referenzbild neu gezeichnet wird (`strength` des Bildservers; nicht für ein Cloud-Modell) | keiner (der eigene Wert 0,7 des Bildservers) |
| `drawing` | nein (nur `local`) | wie gezeichnet wird (der Teil des Bildservers in [Erweiterte Einstellungen] des KI-Modells): `steps` (1–150), `cfgScale` (0–30), `seed` (eine ganze Zahl ab 0; fehlt er: jedes Mal ein anderes Bild), `negativePrompt` (beliebige Länge). Jeweils optional; fehlt es: die eigenen Werte des Bildservers. [🎨] eines Chats ändert sie für ein Bild | keiner |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Label | provider | Gesendeter Modellname |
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

Alle haben `size` `1024x1024` und `timeoutSeconds` 1800. Wie bei den Unterhaltungsmodellen **werden nur die Einträge angeboten, deren API-Schlüssel in `.env` (oder in der Umgebung) steht** (ein Anbieter in `disabledProviders` nicht; ein lokaler braucht seine `baseUrl`).

Wie aufgerufen wird (`src/image-generation.ts`):
- `openai` und `local`: `POST {baseUrl}/images/generations` (die Form der Images API von OpenAI: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; ein lokaler erhält zusätzlich `response_format: "b64_json"`). `data[0].b64_json` der Antwort wird als PNG übernommen.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: die Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, Header `x-goog-api-key`). `output_image.data` der Antwort wird als PNG übernommen. `size` wird als Seitenverhältnis (das nächstliegende von 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 usw.) und als Auflösung gesendet (`1K` bis zu einer langen Seite von 1024, darüber `2K`).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI antwortet mit einem JPEG, das das Produkt selbst in ein PNG dekodiert (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` von OpenAI (`/images/edits` mit Referenzbildern) an der `baseUrl` des Eintrags, der URL des Routers, mit dem Schlüssel dieses Routers (dem `apiKeyEnv` des Eintrags; beim ersten Router `ROUTER_API_KEY`). Eines der GPT-Bildmodelle von OpenAI (ein Name mit `gpt-image` oder `chatgpt-image`, auch nach einem Präfix wie in `openai/gpt-image-2`) erhält `output_format: "png"`, jedes andere Modell `response_format: "b64_json"` (zur Antwort in base64 aufgefordert; ein als Link beantwortetes Bild wird nicht gelesen). Kein `bestSize`, `referenceStrength` oder `drawing`. Geprüft und gespeichert im Fenster des Routers (Benutzerhandbuch, „OpenAI-kompatibler Router“).
- Referenzbilder (die einem Charakter nur für Bildgenerierung übergebenen und die, die ein Charakter übergibt; bis zu 3, PNG oder JPEG): `openai` und `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` mit `size` `auto`, `local` ohne `size`: der Bildserver zeichnet in der Form des ersten Bildes). `google`: nach dem Text von `input` je Bild `{ type: "image", mime_type, data }`, kein `aspect_ratio` (die Form des ersten Bildes). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` für eines, `images` für mehrere; kein `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- Eine Antwort, die weder PNG noch JPEG ist, ein JPEG, das nicht gelesen werden kann, eine Wartezeit über `timeoutSeconds` (bei einem lokalen Bildserver, wenn so lange nichts vorangekommen ist; die Wartezeit in seiner Warteschlange wird nicht gezählt, und ein Bild, dessen Schritte weiterlaufen, wird nicht abgebrochen; ein Server, der angehalten hat oder nicht erreichbar ist, beendet den Aufruf, ohne so lange zu warten) und ein HTTP-Fehler sind ein Fehlschlag dieses Bildes (die Äußerung erfolgt ohne es, und das Prozesslog erhält `image.failed`; kein anderes Modell wird versucht). Der API-Schlüssel wird aus `.env` in derselben Reihenfolge gelesen wie bei den Unterhaltungsmodellen (`apiKeyEnv`).
- Ein erzeugtes PNG trägt einen Vermerk, dass ein Bildmodell es erstellt hat (tEXt `Software` und `Comment`).

Die Einrichtung eines lokalen Bildservers ist unter „Lokale Server vorbereiten“ im Benutzerhandbuch beschrieben („Lokale KI-Modelle hinzufügen“). Ein einmal eingerichteter Server wird wie die anderen lokalen LLMs in Yaori registriert, in **den Erweiterten Einstellungen des KI-Modells** (die Erweiterten Einstellungen der Einstellungen schreiben diese Datei von IC-Source; „Bearbeiten“ eines Charakters und Heaven's Door schreiben eine Anforderung, die beim nächsten Start dieses Charakters angewendet wird). Unter dem Embedding-Modell, „Bildserver (lokal)“: Geben Sie die URL ein (`http://<server>:8070/v1`) und drücken Sie „Verbindung prüfen“, was den Modellnamen ausfüllt (die Größe wird eingegeben, bis zu der Größe, die das Modell am besten beherrscht, `bestSize`). Einen `local`-Eintrag von Hand in diese Datei zu schreiben, funktioniert ebenfalls. Die URL des Bildservers eines PCs mit Load Balancer ist `http://<server>:11434/yaori-images/v1` (über den Load Balancer); [Verbindung prüfen] in „Lokale KI-Modelle hinzufügen“ trägt die zum PC passende ein.

## pricing

`pricing` gehört zum Produkt (der Benutzer bearbeitet es nicht). Eine Aktualisierung setzt `pricing` eines Eintrags mit derselben ID in einer installierten models.json auf das des Produkts (der Rest des Eintrags bleibt der des Benutzers). Eine mitgelieferte Preisliste endet mit einem bepreisten Zeitraum ohne Ende (eine Aktion allein ließe nach ihrem Ende keinen Preis übrig; ein Test überwacht das). Ein Preis, dessen Zeiträume alle abgelaufen sind, zeigt in den Auswahlmenüs seinen letzten Preis.

Der in den Auswahlmenüs der KI-Modelle angezeigte Preis. Schreiben Sie einen oder beide (jeder andere Name verhindert den Start).

- `usdPer1MTokens`: nutzungsabhängig, US-Dollar pro 1 Mio. Tokens. Ein Array von Zeiträumen (1 bis 8). Jeder Zeitraum hat `input` und `output` (Zahlen ab 0; beide oder keiner) und `until` (wann der Zeitraum endet; ISO 8601). Nur der letzte Zeitraum hat kein `until`. Angezeigt wird der erste Zeitraum, der den aktuellen Zeitpunkt enthält. Ein Zeitraum ohne `input` und `output` zeigt keinen Preis (z. B. eine Aktion, die zum Preis des zugrunde liegenden Modells abgerechnet wird).
- `subscriptionUsdPerMonth`: ein Pauschaltarif (Abonnement), die monatliche Spanne `[least, most]` (US-Dollar, least ≤ most).
- `usdPerImage` (ein Bildmodell): der Preis pro Bild, `[least, most]` US-Dollar (je nach Qualität; z. B. xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Beispiel: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Ein Auswahlmenü zeigt „Name - In $x / Out $y“ (nutzungsabhängig) oder „Name - Monatlich $a – $b“ (ein Pauschaltarif); ein Modell ohne Preis zeigt „Name - Preis unbekannt“, Router- und lokale Modelle nur den Namen (die beiden Verträge von Sakana „Name - Nutzungsabhängig“, „Name - Abonnement“). `imageModels` und `embeddingModels` nehmen ebenfalls `pricing` (nur `usdPer1MTokens`): nicht in den Auswahlmenüs angezeigt, verwendet für `paygCostUsd` in der Nutzungs-CSV von AI Model Activity (das Modell eines Pauschaltarifs wird wie das nutzungsabhängige Modell desselben Herstellers und Namens bepreist).

## visionLimits

Das größte Bild, das einem Modell übergeben wird, das Bilder sieht (`vision: true`). Ein größeres Bild wird als Ganzes verkleinert, unter Beibehaltung seiner Form (nie beschnitten; per Flächenmittelung, sodass dünne Linien und kleine Buchstaben erhalten bleiben). Ein Bild innerhalb der Grenzen wird mit den gesendeten Bytes übergeben. Schreiben Sie eine oder mehrere.

- `maxSide`: die längste Seite (Pixel, 64 bis 65535).
- `patchSide` und `maxPatches`: die meisten Quadrate von `patchSide` Pixeln, die das Bild bedecken (⌈Breite/patchSide⌉ × ⌈Höhe/patchSide⌉). Zusammen geschrieben (1 bis 1024, 1 bis 10000000).
- `maxBytes`: die meisten Bytes der PNG-Datei (65536 bis 1000000000). Wo ein Hersteller den base64-Text begrenzt, schreiben Sie 3/4 davon.

Mitgelieferte Werte (am 2026-11-14 in der Dokumentation jedes Herstellers geprüft): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 und Sonnet 4.6, mit Standardauflösung, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
