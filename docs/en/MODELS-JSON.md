# `models.json` configuration manual

Applies to: Yaori (working title), formerly AkaneChat v0.9.104.1

## 0. Before you start: use the screens

> **The basic settings can be made on the product's screens (1.1). We recommend making settings there.**
>
> **A wrong setting in `models.json` can stop the product from starting with an error (for example, that Character does not start).**

This document describes what can be set in `config\models.json`, which values Yaori accepts, which parameters are actually sent for each provider and model, and how fallback and API keys are resolved.

> Important: a value `models.json` accepts is not necessarily a value the API accepts. The common settings are a superset of several providers, so always check the limits of each provider and model.

## 1. Where the file is and how changes take effect

**Each Character** has its own (it is not a setting of Akane Chat).

| File | Role |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | what that Character actually uses |
| `independent-character-source\config\models.json` (IC-Source) | the template for new Characters; Akane Chat's "Default AI model" is also chosen from it |

- A Character reads it when it starts. After editing, **restart that Character** (`stop-all.cmd` → `start-all.cmd` also works).
- To change every Character alike, edit IC-Source and every Character.
- The file is checked strictly. An unknown field or a value out of range keeps that Character from starting (the error is in `console.txt` and in "Recent errors").
- The update tool (deploy) merges the release's `models.json` while keeping your installed values and the models you added.
  - The `models` list: for a model the release also ships, your values and the keys you added to that model (for example `temperature`) are kept as they are, and only keys new in the release are added; nothing is removed or replaced. Models you added are kept. Models new in the release are added (new AI models appear often, so each release ships a `models.json` with the new models).
  - Everything except the `models` list (`disabledProviders`, the embeddings and so on): keys the release no longer has are removed, new keys are added. There is no repair after the merge and no rewriting of changed shipped values. If providers, fields or models the release no longer supports remain, the update stops before the programs are replaced and shows the reason (nothing is changed); fix `models.json`, then update again.

### 1.1 Editing on a screen

Editing by hand can stop a Character from starting, so Akane Chat's settings can edit it.

- **Details** next to "Default AI model": edits the default AI model's entry in IC-Source (the template for new Characters). "Set for all Characters" also hands these settings to every Character, used **from its next start**.
- Editable: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Only the values the model allows (the rules of 5. to 8.) that are actually sent are offered.** A save is made only when the whole file passes the same check as a Character's start (otherwise the reason is shown and the file is not changed).
- **Details** in Akane Chat's character "Edit": edits the selected model's entry in that Character's own `models.json`. The Character saves it itself, used **from its next start** (while running it does not write `models.json`; the settings wait in `character-pending-model-entry.json` in its folder — several models may wait, checked and applied together at the next start).
- **Details of the Aux model**: the button on the right of the dialog's Aux model edits that Aux model's entry too. Models that cannot be a Character's AI model (`selectable: false`) can be chosen as Aux model. "Set for all Characters" of the default AI model hands out the Aux model's settings with it.
- **Details** in Heaven's Door's editor: the same as Akane Chat's character "Edit" (for a Character turned into a book, a save goes into the request applied at its next start; Heaven's Door does not write `models.json`).
- **Details** in Add character: starts from the template's (IC-Source's) settings; saved settings are kept by the screen and go with the creation (placed as the new Character's request, applied at its first start). The template's `models.json` does not change.

## 2. Overall structure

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

| Field | Type | Meaning |
|---|---|---|
| `version` | number | `1` only |
| `disabledProviders` | string[] | providers turned off as a whole (optional) |
| `embeddingModels` | object[] | the list of Embedding models (required; → 9.) |
| `imageModels` | object[] | the list of image-generation models (optional; → 18.) |
| `models` | object[] | the models used for conversation |

## 3. `disabledProviders`

These eleven values are accepted (`local` is the local LLM, `router` the OpenAI-compatible router).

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

Example:

```json
"disabledProviders": ["sakana", "xai"]
```

The models of a disabled provider:

- are not offered as a Character's AI model or as Akane Chat's "Default AI model";
- are left out of conversation fallback and of internal cognition (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...);
- are skipped before any request, so there is no waiting.

The model definitions themselves remain.

## 4. Model fields

Only these 25 fields are accepted. Any other field (including `thinkingLevel`) is an error.

| Field | Required | Type / range | Default |
|---|---|---|---|
| `id` | yes | 1–80 letters, digits, `.` `_` `-`; unique | — |
| `label` | yes | 1–120 characters | — |
| `provider` | yes | one of the eight in 3. | — |
| `apiModel` | yes | 1–160 characters | — |
| `auxModel` | yes | the `id` of a model of the same provider | — |
| `deliberationModel` | no | the `id` of a model of the same provider (the deliberation model that writes the reply after the inner council; one level; → 4.5; the shipped OpenAI, Anthropic, Meta, xAI and DeepSeek AI models name their maker's top model) | the AI model itself |
| `apiKeyEnv` | yes except Sakana and local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (called without one too) |
| `fallback` | yes | array of model `id`s (may be empty) | — |
| `selectable` | no | true / false | true |
| `defaultCharacterModel` | no | true / false | none |
| `maxTokens` | no | integer 512–131072 | 8192 |
| `contextWindowTokens` | no | integer 2048–2000000 | 65536 for budgeting |
| `vision` | no | `true` only. The model sees images: the USER's newest PNGs are given to it (for a model of any provider; you check whether the model handles images and write it; on for the bundled models that read images (every Sakana model and Muse Spark 1.2 and 1.3 included), switched by "Sees images" in the Details) | none (it does not see) |
| `visionLimits` | no | the largest image given ("visionLimits" below); unused while `vision` is off | none (the image goes as it is; the decoder has no limit either) |
| `idleTimeoutSeconds` | no | integer of 1 or more, no upper bound | 900 |
| `temperature` | no | number 0–2 | none |
| `reasoning` | no | `{ "enabled": bool, "effort": … }` | none |
| `verbosity` | no | low / medium / high (GPT 6 Sol only) | none |
| `embedding` | no | array of `id`s of `embeddingModels` (→ 9.; the shipped OpenAI and Google AI models name their maker's 1536 one next to `auxModel`; the others are left out, their default depending on the keys and the registered local servers) | the default (9.) |
| `baseUrl` | local only, no | the /v1 URL of an OpenAI-compatible server (→ 7.15) | none (not registered) |
| `searchUrl` | local only, no | the SearXNG URL for Web search (→ 7.15) | none (with the API key "Brave Search" it searches with that, else no search) |
| `imageModel` | no | an `id` of `imageModels` (the image model of this AI model's set; the shipped OpenAI, Google and xAI AI models name their maker's first, next to `auxModel`) | the first of `imageModels` with the same `provider` (local: the first local image server; none: it does not draw) |
| `pricing` | no | the price shown in the pull-downs ("pricing" below). Without it "Price unknown" is shown |
| `capabilities` | no | what the model takes (thinking levels, thinking on or off, `temperature`, `verbosity`); written, it is used in place of the product's own table (→ 7.19) | none (the product's own table) |
| `imageFallback` | no | an array of `id`s of `imageModels` (the image models tried from the top when the image model cannot draw; each `id` once; an empty array is no fallback; a cloud one without its API key, a local one without its URL, is passed over; a local image server removed leaves the array) | the default order: every local image server (in the order of `imageModels`), then the first (newest) of `imageModels` of OpenAI, Google, xAI and Meta |
| `custom` | no | `true` (nothing else). A custom AI model saved under another name in Details; its `label` is not another AI model's; it can be deleted | none |

### 4.1 `id`

Yaori's own model ID. It is used by the Character Card's `model`, `fallback`, `auxModel`, the "Default AI model", the logs and AI Model Activity.

`id` is not the model name sent to the API: `"id": "namazu"` with `"apiModel": "sakana-namazu"` is fine. The same `apiModel` may be registered under several `id`s (the same Fugu as `fugu` for the subscription API key and `fugu-payg` for the pay-as-you-go API key, for example).

When you change an `id`, also change the Character Cards' `model` and the other models' `fallback` and `auxModel` that refer to it.

### 4.2 `label`

The name shown on screens and in logs. It does not affect the API. Several models may share a label.

### 4.3 `provider`

Which API mechanism is used. It is not just a label: it decides the endpoint, the request format, the standard API key name, how reasoning is sent and how web search works.

So `models.json` alone cannot add an unknown provider or an arbitrary endpoint (URL).

| provider | Endpoint |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` when searching the web) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (a local LLM; the URL is the entry's `baseUrl`; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (an OpenAI-compatible router; the URL is the entry's `baseUrl` (the router's), the key that router's (the first `ROUTER_API_KEY`, the second `ROUTER_2_API_KEY` …: the entry's `apiKeyEnv`); the window "OpenAI-compatible router" of "API keys / local LLM settings" writes one custom AI model for each model checked; no `searchUrl`) |

### 4.4 `apiModel`

The model ID actually sent to the provider's API.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

A wrong official model ID gives `404 Model not found` or similar even with a correct API key. When adding a model, check the real API model ID in the provider's model list.

### 4.5 `auxModel`

The `id` of the Aux model for light internal cognition. These tasks use the `auxModel`, not the AI model:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- It must be a model of **the same provider** (otherwise an error). A model may name itself.
- Only one level is followed (an `auxModel`'s own `auxModel` is not used).
- The Aux model's route is the Aux model's own `fallback`.
- In a 1:1 chat the Aux model reads the reply's own prompt first and chooses how to answer: say nothing, answer as everyday talk (the Aux model writes the reply in that one call), answer with care (the AI model writes it with the same prompt), or think it over first (after the inner council, the `deliberationModel` writes it). When the `auxModel` is the model itself, the AI model answers in one call.
- In a group chat it chooses how to answer in the same way: Speech Intent chooses it when it decides to speak (everyday talk: the Aux model writes the utterance), and a group answered directly (`groupDirectReply`) chooses in one call, as in the 1:1 chat.

`deliberationModel` (optional) is the `id` of the model that writes a reply after the Character talked it over in its own mind (the inner council). The same rules as `auxModel`: a model of **the same provider**, one level. Without it, the AI model itself writes that reply (deliberating stays a choice: the shipped Google and Sakana AI models, for example). The shipped OpenAI, Anthropic, Meta, xAI and DeepSeek AI models name their maker's top model (GPT 6.3 Astra, Claude Fable 5.2, Muse Wonder, Grok 4.7, DeepSeek V4 Pro); the top model itself and the light `claude-opus-4-8-aux` have none.

### 4.6 `apiKeyEnv`

The environment variable this model prefers for its API key. Upper-case letter first, then upper-case letters, digits and `_` (2–80 characters).

| provider | Standard variable |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (subscription) / `NAMAZU_API_KEY` (pay-as-you-go) |
| `router` | `ROUTER_API_KEY` (the entries the window writes name it in `apiKeyEnv`; the next routers' are `ROUTER_2_API_KEY` …, and a router's model's key is looked up by that name only: another router's key is never used) |

API keys entered under "API keys" in Akane Chat's menu are written into the `.env` of IC-Source and of every Character. Sakana has two entries: subscription (`SAKANA_API_KEY`) and pay-as-you-go (`NAMAZU_API_KEY`).

The **search order** is the one in the User Guide's "Setting API keys" (only these four steps): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_the standard name → 4. the standard name (each name once). For a Character with the ID `chara-1` (the ID is upper-cased and `-` becomes `_`):

When `apiKeyEnv` differs from the standard name (for example `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

When `apiKeyEnv` is the standard name itself, or omitted (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana's pay-as-you-go API key is separate**: with `"provider": "sakana"` and `"apiKeyEnv": "NAMAZU_API_KEY"`, the standard name is `NAMAZU_API_KEY` too, so only `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` are searched, and the subscription `SAKANA_API_KEY` is **never** used (so nothing is billed to the other contract). For any other Sakana `apiKeyEnv` the standard name is `SAKANA_API_KEY`.

Only Sakana may leave `apiKeyEnv` out (`SAKANA_API_KEY`). Leaving it out for another provider is an error in the Character, Akane Chat's "Default AI model", Heaven's Door and Add character alike (the name is not guessed from the provider). An empty value and `PASTE_KEY_HERE` are not treated as keys.

A model with no usable API key sends no request and moves on to the next fallback at once.

### 4.7 `fallback`

The models used instead when the first one cannot be used, in order of preference.

**Fallback is one level only.** If A's `fallback` has B and B's has C, a Character using A never reaches C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Every ID must exist in `models`.
- An ID written more than once is tried as many times as it is written, in the written order (repeats are not merged). Writing a model that fails often several times in a row tries it a few times before moving on (Gemini can fail three times and answer on the fourth or fifth try).
- A model the AI service gives your API key no free use of at all goes to the end of the order for about an hour. When it is the first model and its `auxModel` is in `fallback`, the `auxModel` is tried first.
- Models with `selectable: false` can be fallback targets.
- Models of `disabledProviders` are removed before sending.
- Writing the first model itself tries it again within the route (in effect a retry).

The main reasons to move on:

- no API key
- network failure; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- the no-data time limit (`idleTimeoutSeconds`)
- a broken or empty answer (retried up to three times with the same model first; once for Gemini)

A provider's safety policy block (HTTP 451 and the like) is not worked around with another model in conversation. Only internal processing that never becomes speech, such as memory generation, moves on to the next model.

### 4.8 `selectable`

Whether the model is offered as a Character's AI model (“Add character”, Heaven's Door, Akane Chat's editor) and as the "Default AI model". Omitted means `true`.

The pull-downs follow the order of `models` (not the names). The shipped models.json is in the list (by maker, newest and highest first), the entries not offered next to their kin. A custom AI model made in Details comes right after the one it was made from (the first not custom with the same `provider`, `apiModel` and `apiKeyEnv`), in the order made. `fugu-ultra` (Sakana Fugu Ultra) is offered too.

`false` does not disable the model: it can still be a fallback target, an `auxModel`, and the model of Characters already using it.

`selectable` is the product's (the user does not edit it). An update sets the `selectable` of an installed models.json entry of the same ID to the product's (taken away when the product's entry has none, so the model is offered).

A model is offered when all of these hold:

1. `selectable` is not `false`
2. its provider is not in `disabledProviders`
3. that Character (or IC-Source) has a usable API key for it

### 4.9 `defaultCharacterModel` (new)

Marks the initial AI model of new Characters.

- When Akane Chat's "Default AI model" setting is chosen and usable, that is the initial model.
- Otherwise, among usable models the provider that comes first in `models.json` is chosen, and its first model with `defaultCharacterModel: true` (or else its first model) is the initial model.

Several models may have `true` (their order decides).

The shipped marks: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), for Sakana Fugu Max (`fugu-max`, subscription) and Fugu Max (`fugu-max-payg`, pay-as-you-go), XAI Grok 4.7 (`grok-4.7`): one per API key. Adding a Character chooses among the models of the first key found (with Sakana's pay-as-you-go key alone: Fugu Max). An update does not change the marks of an installed models.json.

### 4.10 `maxTokens`

The maximum output tokens of one generation. Integer 512–131072, default 8192. For a model with `contextWindowTokens`, a value that with 1024 more reaches `contextWindowTokens` is refused (no room would be left for the input).

This is not the context window. A value above the provider's real limit cannot exceed that limit.

Shipped values (per provider, because models that count thinking toward the output can be cut off mid-answer at 8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

The values in your own `models.json` stay as they are (the data of 0.8 users changes only through the migration tool).

### 4.11 `contextWindowTokens`

The model's context window, used to decide how much input (Character Card, Active Context, Recent Episodic, LongMemory, knowledge, conversation) Yaori packs in. It is not sent to the API. Integer 2048–2000000.

- Omitted, **65536** tokens are assumed for budgeting.
- The input budget is the smaller of "80% of the limit" and "limit − output limit − 1024" of the smallest model in the route.
- So a value larger than the real one can overflow the input on a fallback model. Over the input budget the Character still speaks, without an error: the Character Card, the rules, the Acquired Identity, the person spoken to and the latest message are always given whole, the conversation and the memories as far as they fit, and a memory that does not fit is left out whole, one record at a time ("A Character's speech with a local LLM" in the user guide). A value too small leaves less room for the memories.

### 4.12 `idleTimeoutSeconds`

How many seconds to wait while nothing arrives from the API. Integer of 1 or more, no upper bound, default 900 (a value longer than a timer's 2147483 s waits that long). The shipped value is 900 s (Sakana Fugu Ultra 1800 s). The money and power of a call given up are wasted, so do not make it too short.

It restarts whenever data arrives, so it is **the limit of silence**, not the limit of the whole request. Models that think for a long time time out easily when it is too short.

For a local AI model (`provider` `local`) the time a request waits in the load balancer's queue is not counted, and a server that has stopped or cannot be reached ends the call without waiting this long (when nothing arrives for 15 s the server is asked, and three questions in a row without an answer within 5 s end it; about 40 s at the least). The load balancer's own limit of 10 minutes does not apply to a Character's call, so a value longer than 600 s is used as set.

## 5. `temperature`

```json
"temperature": 1
```

A number from 0 to 2 can be written, but **being writable and being sent are different things.**

| Provider / model | `temperature` |
|---|---|
| Meta (Muse Spark) | sent |
| GPT 6 Sol | sent only when reasoning is effectively off (`effort: none`) |
| GPT 6.1 Sol | error |
| Other OpenAI | not sent |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | error |
| Other Anthropic | not sent |
| Grok 4.3, Grok 4.7 | error |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | error |
| Sakana | not sent |
| Gemini | not sent |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Both are optional. `"reasoning": {}` is the same as leaving `reasoning` out (nothing specified).

- `enabled`: true / false
- `effort`: one of the seven values `none` `minimal` `low` `medium` `high` `xhigh` `max`

**Not every model accepts all seven.** See 7.

## 7. Reasoning per model

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (not `minimal`)
- `enabled: false` is sent as `effort: none`. `enabled: true` without `effort` is `medium`. Without `reasoning`, the provider default (medium) applies.
- `{ "enabled": false, "effort": "high" }` and `{ "enabled": true, "effort": "none" }` are errors.
- `temperature` is sent only with `effort: none`.
- `verbosity` works only for this model (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (not `none` or `minimal`)
- `enabled: false` and `temperature` are errors.

### 7.3 Other OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) and GPT 6 Astra take `effort` `low` `medium` `high` `xhigh` `max` only (`none` and `minimal` are errors); `temperature` and `enabled` are errors.

All seven values can be written, but only `effort` is sent, as `"reasoning": { "effort": "..." }`. `enabled` is not used. Whether the model accepts the value depends on the model.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- Thinking is always on. `enabled: false` and `temperature` are errors.
- `enabled: true` is sent as Anthropic's adaptive thinking, and `effort` as `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` is an error.
- With `enabled: false`, `between_tools` thinking is used, and only `low` `medium` `high` are allowed (`xhigh` and `max` are errors).

### 7.6 Other Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` is sent as `thinking.type` (true: `adaptive`, false: `disabled`) and `effort` as `output_config.effort`. A combination the model does not support may be refused by the provider. The following is checked at startup, after the official specifications:

- Claude Fable 5.2 (shipped), Fable 5.1, Fable 5: adaptive thinking is always on, so `enabled: false` is an error. `effort` is `low` `medium` `high` `xhigh` `max`. `temperature` is an error.
- Claude Opus 5: `enabled: false` is an error with `effort` `xhigh` or `max` (the API returns 400 for that combination).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): not in the shipped `models.json` (its official retirement is on or after 2026-10-15). If you write it in your own `models.json`, the checks are: a manual extended-thinking model (`thinking.type: "enabled"` with `budget_tokens`), not adaptive, and without `output_config.effort`. No thinking budget is implemented, so `enabled: true` and `effort` are errors (`enabled: false` or omitted). Its context window is 200K.
- The light Claude Opus 4.8 entry `claude-opus-4-8-aux` (the Claude 4.x `auxModel` in place of Claude Haiku 4.5): the same `apiModel` as the ordinary `claude-opus-4-8`, `selectable: false` (not offered as a Character's model; the exclusion is `selectable` in `models.json`, not code), `maxTokens` 8192 and `"reasoning": { "enabled": false, "effort": "low" }` (thinking off, the lowest effort). It is the `auxModel` of `claude-opus-4-8` and `claude-opus-4-7` and the first `fallback` of `claude-haiku-5-5`. It is priced as Opus 4.8 ($5 / $25 per MTok), so internal work costs more than on Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: `high` `xhigh` `max` only (official: `high` and `xhigh`; `max` is accepted and treated as `xhigh`; every Fugu is checked the same way)
- Only `"reasoning": { "effort": "..." }` is sent. There is no `enabled`; writing it is an error.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- Thinking is on by default. It is switched with `enabled` (true / false), sent as `"chat_template_kwargs": { "thinking": true|false }`. `effort` is not in the official specification, so writing it is an error.
- `max_output_tokens` (`maxTokens`) includes the thinking tokens (the official default is 65,536). The shipped `maxTokens` is 32768 (4.10).
- The context window is 256K (the shipped `contextWindowTokens` is 256000).
- Continued conversations: the official specification says the API is stateless and the previous response's `output` (including the `namazu_encrypted_content` of an executed web search) is appended unchanged to the next request's `input`. For speech (the utterance and the draft rewrite; not SpeechIntent or memory generation), the Character keeps the chat's last completed `output` in memory and puts it in front of the `input` of the next speech request. Only the latest response per chat is kept, only for the same `apiModel`, and only while the Character's process runs (nothing is written to a file; the first utterance after a restart starts without it). A failed request drops the kept output, and the next request starts clean. At most 64 chats are kept (the oldest is dropped first) and one entry is at most 2 MiB (above that it is logged and not replayed). Fugu and the other providers are not affected.

### 7.9 Gemini

It is sent as `thinkingConfig.thinkingLevel`; the accepted values are per model (the official thinking levels):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) is not in the shipped `models.json` (the fallback lists name Gemini 3.5 Flash-Lite; its official shutdown is on or after 2027-05-07). If you write it in your own `models.json`, the checks above apply.

Anything else (`none`, `xhigh`, `max`, or `minimal` where unsupported) is a startup error. Without `effort`, no `thinkingConfig` is sent and the model's default level applies. `enabled` is not used.

There is no field `thinkingLevel` (it is an error). Use `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Normally Chat Completions, with `effort` sent as `reasoning_effort`.
- When searching the web, Responses, with `"reasoning": { "effort": "..." }`. Then `none` is not allowed and `max` only with Muse Spark 1.3.
- `temperature` is sent in both. `enabled` is not used.

`medium` is valid, but Yaori calls the model several times in one turn (SpeechIntent and speech, ...), so the waiting adds up. If quick answers matter, start with `"reasoning": {}` (nothing specified) and try `low` and so on when needed.

### 7.11 xAI (Grok 4.3, Grok 4.7; a new provider)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` and `temperature` are errors.
- Only `"reasoning": { "effort": "..." }` is sent.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (shipped: `low`)
- Adaptive thinking is on by default. `enabled: false` and `temperature` are errors.
- Thinking counts toward the output limit, so `maxTokens` is 32768.
- It is the `auxModel` of Claude 5 and later (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). When it cannot be used, its own `fallback` goes to `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: `low` `medium` `high` only (sent as `thinkingLevel`)
- The API ignores `temperature`, so writing it is an error. `enabled` is not used.
- Shipped with `maxTokens` 32768 (thinking counts toward the output, so 8192 could cut a complex answer short).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) is the same, with `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) is as Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) is the same, with `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (no `none`; `max` also when searching the web)
- Its `temperature` support is not confirmed, so writing it is an error.
- Shipped with `"reasoning": {}` (left to the model). It costs about four times Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) is the same (`effort` `minimal` to `max`, no `none`, `temperature` an error). Without an effort the API thinks at `max`, so it ships with `"effort": "low"`. The Aux (`auxModel`) of the Meta models is Muse Ember (about a tenth of Muse Spark's price).

### 7.15 A local LLM (`provider: local`)

- the speech model on a local LLM too, and Web search with a local LLM too. A server answering as OpenAI's Chat Completions (Ollama, llama.cpp's server, vLLM and the like) becomes a Character's AI model.
- `baseUrl`: the server's /v1 URL (a shipped model on one GPU, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Without it the model is not registered and is skipped without a call (as a model without its API key). A Character's "Edit" and the default AI model of Akane Chat's settings show it with "(URL not set)": choose it, then enter the URL in [Details].
- `searchUrl`: the URL of the SearXNG for Web search (`http://<address of that PC>:8888`). A local LLM gets the search tool `web_search` when it has somewhere to search; when it calls it, the Character searches and returns the results (up to 4 searches per answer by default, which the Character's "Searches per utterance" in "Cognition / Memory" changes to 1 to 20; when more results would not fit in the model's context (`contextWindowTokens`), the searches stop there and it answers with what it has found; the top 5; the sources after the answer). Where it searches: the SearXNG of `searchUrl`, or without it the Brave Search API with the Character's API key "Brave Search (Web search)" (`BRAVE_SEARCH_API_KEY`). With neither there is no search. `setup-searxng` installs SearXNG (with the json format on).
- `apiKeyEnv`: optional, only for a server that asks for a key (without it `LOCAL_LLM_API_KEY` is looked for, and it is called without one too).
- `reasoning`: `enabled` only. `false` switches thinking off (`reasoning_effort: "none"` and `chat_template_kwargs.enable_thinking: false` are sent). `effort` is an error. `temperature` 0 to 2; `verbosity` is an error.
- Two are shipped (both not registered): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) and `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Each is its own Aux model, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, and `fallback` has every provider as the other models (one without its key is skipped; remove the fallback in [Details] to keep it off the cloud).
- Two of Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) and its Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). Each [Details] gets its URL. Several GPUs are used through the one URL of the balancer (when "Add local AI models" set it up on several GPUs; `…:11434/v1`), so both get the same URL (a different one only when the Aux runs on a server of its own).
- Two of Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) and its Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). For a GPU of 11 to 12 GB. Used as Gemma 4 12B is (with `--multi-gpu`, the balancer's one URL for both).
- To install it on this PC (or another PC of the LAN), use "Add local AI models" on Yaori's Settings page: a shipped model on one GPU runs on llama.cpp's llama-server (port 8096, context length 32768); a model on every GPU and a candidate that is not shipped run on Ollama, which keeps the context length (port 11434, `OLLAMA_CONTEXT_LENGTH`, default 32768). For another model, add an entry with that model's name in `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Mistral AI's models. They are called at `https://api.mistral.ai/v1/chat/completions`, with the key of the Mistral AI row of "API keys" (`MISTRAL_API_KEY`). Mistral is a French company; the conversation goes to Mistral's servers.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (shipped: `medium`). Only `reasoning_effort` is sent.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (shipped: `none`). Only `reasoning_effort` is sent.
- `enabled` and `temperature` are errors.
- It reads images (`vision: true`). Web search only when the Character has a Brave Search API key, with the same tool (`web_search`) as a local LLM.
- Two are shipped: `mistral-large-4` (its Aux model is `mistral-small-4`, `contextWindowTokens` 1048576) and `mistral-small-4` (`apiModel: mistral-small-2603`; its own Aux model, `contextWindowTokens` 256000); both `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- DeepSeek's models. They are called at `https://api.deepseek.com/chat/completions`, with the key of the DeepSeek row of "API keys" (`DEEPSEEK_API_KEY`). DeepSeek is a Chinese company; the conversation goes to DeepSeek's servers.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) and DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (shipped: `high`; `none` does not think). Only `reasoning_effort` is sent.
- `enabled` and `temperature` are errors.
- Flash reads images (`vision: true`); Pro reads text only. Web search only when the Character has a Brave Search API key, with the same tool (`web_search`) as a local LLM.
- Two are shipped: `deepseek-v4-pro` (its Aux model `deepseek-flash`) and `deepseek-flash` (its own Aux model), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Moonshot AI's Kimi models. They are called at `https://api.moonshot.ai/v1/chat/completions`, with the key of the Moonshot AI Kimi row of "API keys" (`MOONSHOT_API_KEY`). Moonshot AI is a Chinese company; the conversation goes to Moonshot AI's servers.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) always thinks. `effort`: `low` `high` `max` (shipped: `high`). Only `reasoning_effort` is sent.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) also always thinks. `effort`: `low` `medium` `high` `xhigh` `max` (shipped: `high`). This range is written in its entry's `capabilities` (7.19).
- `enabled` and `temperature` are errors.
- Both read images (`vision: true`). Web search only when the Character has a Brave Search API key, with the same tool (`web_search`) as a local LLM.
- Two are shipped: `kimi-k3.1-pro` and `kimi-k3.2-flash` (each its own Aux model), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 What a model's entry states it takes (`capabilities`)

- For a new model the product's tables (7.1 to 7.18) do not name, its entry can state in `capabilities` what it takes. For a model that states them, Details offers these values in place of the product's table, and the startup check and the requests are held to them (a value outside them is an error). The shipped Kimi K3.2 Flash (7.18) states its range this way too.
- Written as `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. All four are written. `effortsWhenDisabled` and `effortsWhenEnabled` (some of `efforts`) are optional: the levels with thinking off or on.
- Only what the provider's request sends can be stated: `reasoningEnabled` for `anthropic` and `sakana`, `temperature: true` for `meta`; `verbosity` is empty (`[]`) for every provider. `efforts` can be stated for every provider. `local` and `router` take none (an error).
- `capabilities` of another shape (an unknown field or level, a value written twice, a setting that cannot be stated) is a startup error.
- An update gives a model the product ships the product's `capabilities` (taken away when the product's entry has none, as `pricing`). A model you added keeps its own.

## 8. `verbosity`

```json
"verbosity": "medium"
```

One of `low` `medium` `high`, **for GPT 6 Sol only**. On any other model it is an error at startup. It is sent as `"text": { "verbosity": "..." }` of the OpenAI Responses API.

## 9. Embedding models (`embeddingModels` and each model's `embedding`)

The Embedding models used to recall long-term memories and the research memory. They are listed in `embeddingModels`, and **each AI model names the ones it uses with `embedding`** (an attribute of the AI model, like its Aux model). A Character uses those of its AI model, and does not change them while a fallback model answers. A named (checked) one is used whatever happens; one not named is never used (mainly for billing). There are no sections `longMemory` and `semanticKnowledge` in `settings.json` (with them the Character does not start).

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

| Field | Meaning |
|---|---|
| `id` | Required. 1-80 letters, digits, `.`, `_`, `-`; distinct in the list |
| `label` | Required. The name shown (1-120 characters) |
| `provider` | Required. `openai` / `google` / `openai-compatible` (an OpenAI-compatible server such as a local LLM) / `sparse` (a server of sparse embeddings, the keyword key; the server answers POST `/embed_sparse`; no `size` or `dimensions`) / `router` (an Embedding model of the OpenAI-compatible router: `baseUrl` is the router's URL, `apiKeyEnv` is `ROUTER_API_KEY`; written by the router's window; the Character asks `<baseUrl>/embeddings` as it asks an OpenAI-compatible server; it is not a local server, so the local default does not choose it) |
| `model` | Required. 1-160 characters |
| `size` | Optional. The dimensions the model makes (shown; integer 1-65536) |
| `dimensions` | The dimensions asked for (integer 1-65536). Required for Google Gemini; sent for OpenAI, local and router ones only when written |
| `baseUrl` | The URL up to `/v1` (http or https). openai's default is `https://api.openai.com/v1`. A local one is "registered" (usable) once it is written. Not for google. Required for `router` (the router's URL) |
| `apiKeyEnv` | Default `OPENAI_API_KEY` for openai, `GEMINI_API_KEY` for google and `ROUTER_API_KEY` for router (the router's window writes that router's key's name: `ROUTER_2_API_KEY` …). Optional for local ones |
| `pricing` | Optional. US dollars per 1M tokens (`usdPer1MTokens`, output 0; "pricing" below), for the cost in AI Model Activity's usage CSV |
| `recallFloor` | Optional. The recall floor (0 to 1): memories and knowledge with at least this similarity by this model are its candidates (from half of it when none reaches it). When not written: 0.22 for dense (`openai`, `google`, `openai-compatible`, `router`), 0 for `sparse` (a sparse score is the sum of the products of the shared tokens' weights, not a similarity, so anything above 0 is a candidate). Models give similarities differently, so each has its own. It can also be changed on the screen beside the dimensions |
| `dense` | Optional. A `sparse` model only (a boolean). When `true`, its server is asked for the dense vector in the same request; it is stored in the same row as the weights, and recall puts the list of the weights and the list of the dense vectors together by rank. A change makes the memories and knowledge again. `false` stays as written (an update adds only what is not written). On the screen: "Use its dense vector too" in Details |
| `denseRecallFloor` | Optional. A `sparse` model only (0 to 1). The dense list's floor; 0.22 when omitted |
| `vision` | Optional. A `google` or `openai-compatible` model only (true or false). When `true`, the model also makes vectors of the pictures the Character remembers (the PNGs pasted in its chats); they are in the same space as words, so a picture can be found by what it shows. Words only when omitted |
| `visionLimits` | Optional, only with `vision` `true`. The largest picture the model is given (written as under "visionLimits" below; a Google model is held to `maxBytes` only). A larger picture is scaled down whole, keeping its shape, before it is sent. The two Google ones shipped have `maxBytes` 14000000, the two Qwen3-VL-Embedding ones `patchSide` 32 and `maxPatches` 1800 (the model's largest picture) |
| `inputFormat` | Optional. An `openai-compatible` model only. `qwen3-vl-embedding`: each text and each picture is sent written in Qwen3-VL-Embedding's own form (its chat template with the instruction "Represent the user's input."), because llama.cpp's llama-server gives the model what it is sent as it is. A picture goes as an object of parts with the PNG as a data URL (`{"content": [...]}`), one vector each. Without it, a text is sent as it is |

The shipped list (`embeddingModels`) offers these models: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B (BGE-M3 sparse is for keywords; the others are vectors of the meaning of words or pictures). First these: OpenAI `text-embedding-3-small` (1536) and `text-embedding-3-large` (3072), Google `gemini-embedding-2` with 1536 and 3072 dimensions, and the local Qwen3-Embedding 0.6B (1024), 4B (2560) and 8B (4096) (Ollama's model names; not usable until `baseUrl` is written. To run them with Ollama on this PC, set them up under "Embedding" in "Add local AI models" on the Settings page (it installs Ollama, downloads the model, checks the URL `http://127.0.0.1:11434/v1` and sets it). With Ollama on another PC of the LAN: "Let Yaori on other PCs use these servers" in that PC's window, [Check the connection] with its address under [Local server / other PC] of "Add local AI models" on the Yaori PC, and `baseUrl` is `http://<that PC's address>:11434/v1`). Any number of local LLMs can be added. A local model's dimensions (`dimensions`) can also be entered on the screen. The floor (`recallFloor`) of all of these is shipped as 0.22. BGE-M3 sparse is `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (the keyword key; usable once the `baseUrl` of the server you prepare is written; BGE-M3 under "Embedding" in "Add local AI models" installs one on this PC (that screen runs `setup-bge-m3-sparse`); never a default, used only when checked; it ships with `"dense": true, "denseRecallFloor": 0.22` too, using BGE-M3's sparse weights and its dense vector from the same computation (ColBERT is not used); a `sparse` model's `recallFloor` is 0 when not written). The Google `gemini-embedding-2` entries (either dimension) ship with `"vision": true` (the model takes pictures too). The local Qwen3-VL-Embedding entries, 2B (`qwen3-vl-embedding-2b`, 2048) and 8B (`qwen3-vl-embedding-8b`, 4096) (floor 0.22), ship with `"vision": true` and `"inputFormat": "qwen3-vl-embedding"` (pictures and words in one space). They run on llama.cpp's llama-server, not on Ollama, and are not usable until `baseUrl` is written: "Embedding of pictures (Qwen3-VL-Embedding)" under "Embedding" in "Add local AI models" sets one up on this PC (it downloads llama.cpp (its build: "GPU build and CPU build" in the user guide) and the model's GGUF and vision part, about 2.7 GB for 2B and 9.2 GB for 8B, starts the server at `http://127.0.0.1:8095/v1`, which start-all starts from then on, and sets it).

**Each AI model's `embedding`**: an array of IDs of the list (each once). With several, each makes its own vectors and recalling searches with all at once (found by any, recalled; time and cost grow with the number). The models' results (each cut by its own floor) and keyword search's (BM25) are put together by rank (RRF), not by similarity. `[]` uses none (text search only). **Without it, the default**:

1. the same company's model with 1536 dimensions (OpenAI AI models: `openai-3-small`; Google AI models: `gemini-1536`; an AI model of the router: the router's Embedding model known to have 1536 dimensions (`dimensions`, else `size`, is 1536; the first of the list))
2. else a registered local LLM (a local entry with `baseUrl`; the first of the list)
3. else the 1536-dimension one of a company whose API key is registered (OpenAI, then Google)

The default is not saved but decided when used. While there is none, text search alone is used, and a key saved later is used at once. Anthropic, Sakana, xAI and Meta have no Embedding model here (their default is 2 or 3).

Vectors are kept per kind, model and dimensions asked for: another model leaves the former vectors, and going back makes nothing again. After a change, the vectors of the new models are made in turn. Usually the models are chosen at the bottom of Details in Akane Chat's character "Edit" ("Embedding model": "Use the default", or, unchecked, the list's check boxes and the registration of local LLMs).

**Embedding failures**: when embedding fails although an API key is set (invalid key, limits, an outage of the service), `[ERROR] [Embedding] ...` is logged (only the last 4 characters of the key; the same failure at most once an hour). Meanwhile memory search continues with text search. It never switches to another model. A model that does not answer in 5 minutes is given up and treated as a failure.

## 10. Quick table by provider

| Provider / model | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | only when off | used | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | error | false is an error | low/medium/high/xhigh/max | error |
| Other OpenAI | not sent | not used | depends on the API | error |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | error | false is an error | low/medium/high/xhigh/max | error |
| Claude Sonnet 5.5 | error | used | low/medium/high/xhigh/max (low/medium/high when false) | error |
| Claude Fable 5.2, Fable 5.1, Fable 5 | error | false is an error | low/medium/high/xhigh/max | error |
| Claude Opus 5 | error | false not with xhigh/max | low/medium/high/xhigh/max | error |
| Claude Haiku 4.5 (not in the shipped models.json) | not sent | true is an error | error (no effort) | error |
| Other Anthropic | not sent | sent as thinking.type | depends on the API | error |
| Fugu (every model) | not sent | error | high/xhigh/max | error |
| Namazu | not sent | chat_template_kwargs.thinking | error (no effort) | error |
| Gemini | not sent (Gemini 4: error) | error | per model (7.9; omitted: the default) | error |
| Meta (Muse Spark) | sent | not used | depends on the API (Responses: no none, max only 1.3) | error |
| Grok 4.3 | error | error | none/low/medium/high/xhigh | error |
| Grok 4.7 | error | error | low/medium/high/xhigh | error |
| Mistral Large 4 | error | error | low/medium/high | error |
| Mistral Small 4 | error | error | none/high | error |
| DeepSeek V4 Pro | error | error | none/low/high/max | error |
| DeepSeek V4.1 Flash | error | error | none/low/high/max | error |
| Kimi K3.1 Pro | error | error | low/high/max | error |
| Kimi K3.2 Flash | error | error | low/medium/high/xhigh/max | error |
| Claude Haiku 5.5 | error | false is an error | low/medium/high/xhigh/max | error |
| Gemini 4 Carbon | error | error | low/medium/high | error |
| Muse Wonder, Muse Ember | error | error | minimal to max (no none) | error |
| Gemini 4 Hydrogen | error | error | low/medium/high/xhigh | error |
| Gemini 4 Neon | error | error | low/medium/high/xhigh | error |
| Gemini Helium | error | error | minimal/low/medium/high/xhigh | error |

## 11. Templates

### 11.1 A conversation model without reasoning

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

### 11.2 A model with reasoning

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

Use only `effort` values the model accepts.

## 12. Adding a new model

1. Choose the provider (one of the eight in 3.).
2. Check the official API model ID in the provider's model list.
3. Choose a unique `id` for Yaori.
4. Write the API's official ID in `apiModel`.
5. Write the Aux model, a light model of the same provider (or the model itself), in `auxModel`.
6. Choose the API key variable (with the standard name, the API key entered under "API keys" in Akane Chat is used).
7. Set `maxTokens` to the model's maximum output and `contextWindowTokens` to its real context window.
8. Check which reasoning values it accepts. For everyday conversation, do not raise it more than needed.
9. List the `fallback` models explicitly.
10. `selectable: true` only when Characters should be able to choose it; `defaultCharacterModel: true` to make it the initial model of new Characters.
11. Put the same definition into the `config\models.json` of the Characters that use it and of IC-Source.
12. Restart those Characters and check `console.txt` and "Recent errors" for errors.
13. In AI Model Activity, check the model actually used, the fallbacks and the response times.

## 13. Common mistakes

### 13.1 Thinking `id` and `apiModel` are the same

They are not. `id` is Yaori's own name; `apiModel` is the API's official name.

### 13.2 Writing the context window in `maxTokens`

No. `maxTokens` is the output limit; `contextWindowTokens` is the limit of input and output together.

### 13.3 Expecting a fallback's fallback to be used

It is not. Fallback is only the one level written in the first model. `auxModel` is one level too.

### 13.4 Writing a model of another provider in `auxModel`

That is an error. `auxModel` must be a model of the same provider.

### 13.5 Expecting `selectable: false` to disable a model

It does not. It only leaves the choices; it can still be a fallback target or an `auxModel`. To stop it completely, use `disabledProviders`.

### 13.6 Expecting all seven `reasoning.effort` values to work everywhere

They do not. The common values are a superset; check each model's limits in 7.

### 13.7 Expecting `none` to turn Gemini's thinking off

It does not. `none` cannot be written for Gemini: the Character does not start with it. See 7.9 for the values that can be written.

### 13.8 Editing only IC-Source's `models.json`

Existing Characters do not change. A Character uses the `config\models.json` in its own folder.

### 13.9 Writing `thinkingLevel` or `together`

Neither is accepted; both are errors at startup. The update tool does not repair them; remove them by hand.

## 14. What `models.json` does not set

- the AI model a Character uses (the Character Card's `model`, chosen in “Add character”, Heaven's Door or Akane Chat's editor)
- the "Default AI model" (an Akane Chat setting, stored as `defaultModel` in `config\settings.json`; used instead when a Character's own AI model has no API key or a disabled provider)
- web search on/off (a Character Card setting)
- cognition settings such as the number of Active Context items, and human / prosthetic / android (Character Card)
- the URL of the conversation API, or an unknown provider

## 15. How to think about it in practice

`models.json` is not just a list of models but each Character's **model routing table**. The six fields that matter most:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

For a new model, first check that ordinary conversation works with reasoning empty, then raise reasoning only when needed; problems are easier to isolate that way.

For everyday conversation, the highest reasoning is not always the best. One turn calls models several times (SpeechIntent → speech, ...), so each call's thinking time adds up over the conversation. Light internal tasks go to the `auxModel`, so a fast model is a good choice there.

## 16. Value reference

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

## 17. Finally

"Can be set" in this manual distinguishes three levels:

1. **Does Yaori accept it in `models.json`** (the check at startup)
2. **Does Yaori actually put it into the API request** (how each provider is sent to)
3. **Does the provider / model accept the value** (the API's own specification)

When adding or changing models, keeping these three apart makes configuration mistakes easier to isolate.

## 18. Image-generation models (`imageModels`)

The image-generation models a Character can ask for a picture from within its utterance (the User Guide's "PNG images"). A list separate from the conversation models (`models`), and **optional**. The shipped models.json has 23 entries of OpenAI, Google, xAI and Meta (the table below). A Character picks one of them as its "Image model" in Heaven's Door's editor or Gold Experience's creation, in the AI model's Details (the row after the Embedding model) (the card's `imageModel`; with "(none)" it makes no pictures). A new Character's default is the **first** entry of this list whose `provider` is its AI model's `provider` (the shipped list is newest first; when you add entries, put the one you want as the default first). With no entry of that `provider` (Anthropic, Sakana), or none offered for want of a key, nothing is chosen. An image model chosen in Akane Chat's settings' Details goes into IC-Source's `config/settings.json` `defaultImageModel`, and new Characters start with it (handed out by "set for all" too). A chosen ID that is not in this list is a startup error of that Character.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Field | Required | Type / range | Default |
|---|---|---|---|
| `id` | yes | letters, digits, `.` `_` `-`, 1–80 characters, unique (its own namespace, apart from the conversation models' `id`) | — |
| `label` | yes | 1–120 characters (the name shown on screen) | — |
| `provider` | yes | `openai` / `google` / `xai` / `meta` / `local` / `router` (an image model of the OpenAI-compatible router; written by the router's window) | — |
| `model` | yes | 1–160 characters; the model name sent to the service | — |
| `apiKeyEnv` | no | `^[A-Z][A-Z0-9_]{1,79}$`; for local it is sent as a Bearer token only when written | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local none |
| `baseUrl` | required for local and router, not allowed for google | the OpenAI-compatible `/v1` URL (http or https; a trailing `/` is dropped) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | no | `WIDTHxHEIGHT` (each 64–2048, e.g. `1024x1024`; within `bestSize`'s area when set, each 64–4096) | `1024x1024` |
| `bestSize` | no (`local` only) | `WIDTHxHEIGHT` (each 64–4096): the size its model is best at (what the image server says in `/health`, filled in by "Check connection" on the settings screen; it may be written by hand). The largest size drawn; the settings screens do not offer larger | none (each side up to 2048) |
| `promptStyle` | no | `danbooru-tags` (it reads English Danbooru tags) or `tags-and-text` (tags and sentences); the Character writes the picture's description so (for the image server's catalogue models "Check connection" fills it in) | (none: sentences) |
| `comment` | no | When to use the model ("for anime-style pictures", "for photographs" and the like). One line, at most 200 characters. When a Character draws, it chooses among its AI model's image model and image fallbacks by this (written in the image model's [Detailed settings]) | (none: chosen by the model's name) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | no | integer of 1 or more, no upper bound; the longest wait for one picture | 1800 (local: 7200) |
| `pricing` | no | US dollars per 1M tokens (`usdPer1MTokens`: text in, picture out; "pricing" below), for the cost in AI Model Activity's usage CSV (none for xAI and Meta, priced per picture) | none (no cost) |
| `referenceStrength` | no (`local` only) | above 0, at most 1: how much a reference image drawn over is drawn again (the image server's `strength`; not for a cloud model) | none (the image server's own 0.7) |
| `drawing` | no (`local` only) | how it draws (the image server's part of the AI model's [Details]): `steps` (1–150), `cfgScale` (0–30), `seed` (a whole number, 0 or more; absent: a different picture each time), `negativePrompt` (of any length). Each optional; absent: the image server's own. [🎨] of a chat changes them for one picture | none |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Label | provider | Model name sent |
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

All have `size` `1024x1024` and `timeoutSeconds` 1800. As for the conversation models, **only the entries whose API key is in `.env` (or the environment) are offered** (a provider in `disabledProviders` is not; a local one needs its `baseUrl`).

How it is called (`src/image-generation.ts`):
- `openai` and `local`: `POST {baseUrl}/images/generations` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; a local one gets `response_format: "b64_json"` with it). The answer's `data[0].b64_json` is taken as the PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: the Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, header `x-goog-api-key`). The answer's `output_image.data` is taken as the PNG. `size` is sent as an aspect ratio (the nearest of 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 and so on) and a resolution (`1K` up to a long side of 1024, `2K` above).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI answers a JPEG, which the product decodes itself into a PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: OpenAI's `POST {baseUrl}/images/generations` (`/images/edits` with reference images) at the entry's `baseUrl`, the router's URL, with that router's key (the entry's `apiKeyEnv`; the first router's `ROUTER_API_KEY`). One of OpenAI's GPT image models (a name with `gpt-image` or `chatgpt-image`, also after a prefix as in `openai/gpt-image-2`) gets `output_format: "png"`, any other model `response_format: "b64_json"` (asked to answer base64; a picture answered as a link is not read). No `bestSize`, `referenceStrength` or `drawing`. Checked and saved in the router's window (User Guide, "OpenAI-compatible router").
- Reference images (those given to an image-generation Character, and those a Character gives; up to 3, PNG or JPEG): `openai` and `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` with `size` `auto`, `local` with no `size`: the image server draws in the first picture's shape). `google`: after the text of `input`, `{ type: "image", mime_type, data }` per picture, no `aspect_ratio` (the first picture's shape). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` for one, `images` for more; no `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- An answer that is neither a PNG nor a JPEG, a JPEG that cannot be read, a wait beyond `timeoutSeconds` (for a local image server, when nothing has progressed for this long; the wait in its queue is not counted and a picture whose steps go on is not cut; a server that has stopped or cannot be reached ends the call without waiting this long) and an HTTP error are that picture's failure (the utterance is said without it and the process log gets `image.failed`; no other model is tried). The API key is read from `.env` in the same order as for the conversation models (`apiKeyEnv`).
- A generated PNG carries a note that an image model made it (tEXt `Software` and `Comment`).

Setting up a local image server is described in the User Guide's "Setting up the local servers" ("Add local AI models"). A server once set up is registered in Yaori, as the other local LLMs are, in **the AI model's Details** (the settings' Details write this file of IC-Source; a Character's "Edit" and Heaven's Door write a request applied on that Character's next start). Under the Embedding model, "Image server (local)": type the URL (`http://<server>:8070/v1`) and press Check connection, which fills in the model name (the size is typed, up to the size the model is best at, `bestSize`). Writing a `local` entry into this file by hand works as well. The URL of the image server of a PC with the load balancer is `http://<server>:11434/yaori-images/v1` (through the load balancer); [Check the connection] in "Add local AI models" enters the one that fits the PC.

## pricing

`pricing` is the product's (the user does not edit it). An update sets the `pricing` of an installed models.json entry of the same ID to the product's (taken away when the product's entry has none; `selectable` likewise, 4.8; the rest of the entry stays the user's). A shipped price list ends with a priced period without an end (a promotion alone leaves no price once it ends; a test watches it). A price whose periods have all ended shows its last price in the pull-downs.

The price shown in the AI model pull-downs. Write one or both (any other name stops the start).

- `usdPer1MTokens`: pay-as-you-go, US dollars per 1M tokens. An array of periods (1 to 8). Each period has `input` and `output` (numbers of 0 or more; both or neither) and `until` (when the period ends; ISO 8601). A period with `input` may also have `cacheRead` and `cacheWrite` (the prices of the input tokens the AI service read from its prompt cache and of those it wrote to the cache; without them that part is counted at `input`) and, for a model priced by the length of the prompt, `longPrompt` (`overTokens`: it applies to a call whose input is over this count; `input` and `output` required, `cacheRead` and `cacheWrite` optional). These three are not shown in the pull-downs; only `paygCostUsd` in AI Model Activity's usage CSV uses them. Only the last period has no `until`. The first period that includes now is shown. A period without `input` and `output` shows no price (e.g. a promotion charged at the underlying model's price).
- `subscriptionUsdPerMonth`: a flat rate (subscription), the monthly range `[least, most]` (US dollars, least ≤ most).
- `usdPerImage` (an image model): the price per picture, `[least, most]` US dollars (by quality; e.g. xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Example: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Example (cache read and write prices, and the prices of a long prompt): `"pricing": { "usdPer1MTokens": [{ "input": 0.1, "output": 0.5, "cacheRead": 0.01, "cacheWrite": 0.125, "longPrompt": { "overTokens": 100000, "input": 0.5, "output": 2.5, "cacheRead": 0.05, "cacheWrite": 0.625 } }] }`

A pull-down shows "name - In $x / Out $y" (pay-as-you-go) or "name - Monthly $a – $b" (a flat rate); a model without a price shows "name - Price unknown", a router's and a local model the name alone (Sakana's two contracts "name - Pay-as-you-go", "name - Subscription"). `imageModels` and `embeddingModels` take `pricing` too (`usdPer1MTokens` only): not shown in the pull-downs, used for `paygCostUsd` in AI Model Activity's usage CSV (a flat rate's model is priced as the pay-as-you-go model of the same maker and name).

## visionLimits

The largest image given to a model that sees images (`vision: true`). A larger image is scaled down whole, keeping its shape (never cropped; by the area average, so thin lines and small letters remain). An image within them is given as the bytes that were sent. Write one or more.

- `maxSide`: the longest side (pixels, 64 to 65535).
- `patchSide` and `maxPatches`: the most `patchSide`-pixel squares covering the image (⌈width/patchSide⌉ × ⌈height/patchSide⌉). Written together (1 to 1024, 1 to 10000000).
- `maxBytes`: the most bytes of the PNG file (65536 to 1000000000). Where a maker limits the base64 text, write 3/4 of it.

Bundled values (checked in each maker's documentation on 2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 and Sonnet 4.6, of the standard resolution, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
