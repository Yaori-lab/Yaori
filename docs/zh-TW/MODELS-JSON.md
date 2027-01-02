# `models.json` 設定手冊

適用版本：Yaori（暫定名），AkaneChat（舊名）v0.9.104.7

## 0. 開始之前：請使用畫面

> **基本設定可以在產品的畫面上完成（1.1）。建議在畫面上設定。**
>
> **在 `models.json` 中設定錯誤，可能讓產品因錯誤而無法啟動（例如，該角色無法啟動）。**

本文件說明 `config\models.json` 中可以設定什麼、Yaori 接受哪些值、對每個供應商與模型實際傳送哪些參數，以及備援與 API 金鑰如何決定。

> 重要：`models.json` 接受的值，不一定是 API 接受的值。共通設定是多個供應商的聯集，因此請務必確認各供應商與各模型的限制。

## 1. 檔案位置與變更的生效方式

**每個角色**各有一份（不是 Akane Chat 的設定）。

| 檔案 | 作用 |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | 該角色實際使用的設定 |
| `independent-character-source\config\models.json`（IC-Source） | 新角色的範本；Akane Chat 的「預設的 AI 模型」也從這裡選擇 |

- 角色在啟動時讀取它。編輯後，請**重新啟動該角色**（`stop-all.cmd` → `start-all.cmd` 也可以）。
- 要讓所有角色同樣變更，請編輯 IC-Source 與每個角色的檔案。
- 檔案會被嚴格檢查。未知的欄位或超出範圍的值會讓該角色無法啟動（錯誤記錄在 `console.txt` 與「最近的錯誤」中）。
- 更新工具（deploy）會合併發行版的 `models.json`，同時保留已安裝的值與您新增的模型。
  - `models` 列表：對於發行版也附帶的模型，您的值以及您為該模型新增的鍵（例如 `temperature`）維持原樣，只新增發行版中新的鍵；不會刪除或替換任何內容。您新增的模型會保留。發行版中新的模型會被新增（新的 AI 模型經常出現，因此每個發行版都會附帶包含新模型的 `models.json`）。
  - `models` 列表以外的部分（`disabledProviders`、Embedding 等）：發行版中已沒有的鍵會被刪除，新的鍵會被新增。合併後不做修復，也不改寫已變更的附帶值。如果殘留了發行版已不支援的供應商、欄位或模型，更新會在替換程式之前停止並顯示原因（不做任何變更）；請修正 `models.json` 後再更新。

### 1.1 在畫面上編輯

手動編輯可能讓角色無法啟動，因此可以在 Akane Chat 的設定中編輯。

- 「預設的 AI 模型」旁的**進階設定**：編輯 IC-Source（新角色的範本）中預設 AI 模型的項目。「套用到所有角色」還會把這些設定分發給每個角色，**從其下次啟動起**使用。
- 可編輯：`reasoning`（`enabled`、`effort`）、`temperature`、`verbosity`、`maxTokens`、`idleTimeoutSeconds`、`contextWindowTokens`、`auxModel`、`fallback`。
- **只提供該模型允許（第 5. 至 8. 節的規則）且實際會傳送的值。** 只有整個檔案通過與角色啟動時相同的檢查時才會儲存（否則顯示原因，檔案不會變更）。
- Akane Chat 中角色「編輯」裡的**進階設定**：編輯該角色自己的 `models.json` 中所選模型的項目。由角色自己儲存，**從其下次啟動起**使用（執行中不寫入 `models.json`；設定在其資料夾中的 `character-pending-model-entry.json` 裡等待——可以有多個模型在等待，在下次啟動時一起檢查並套用）。
- **Aux 模型的進階設定**：對話框中 Aux 模型右側的按鈕也可以編輯該 Aux 模型的項目。不能作為角色 AI 模型的模型（`selectable: false`）可以被選為 Aux 模型。預設 AI 模型的「套用到所有角色」會同時分發 Aux 模型的設定。
- Heaven's Door 編輯畫面中的**進階設定**：與 Akane Chat 中角色的「編輯」相同（對於已成為書的角色，儲存會進入在其下次啟動時套用的請求；Heaven's Door 不寫入 `models.json`）。
- 「新增角色」中的**進階設定**：從範本（IC-Source）的設定開始；儲存的設定由畫面保留，並隨建立一起提交（作為新角色的請求放置，在其第一次啟動時套用）。範本的 `models.json` 不會變更。

## 2. 整體結構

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

| 欄位 | 型別 | 意義 |
|---|---|---|
| `version` | number | 只能是 `1` |
| `disabledProviders` | string[] | 整體關閉的供應商（選填） |
| `embeddingModels` | object[] | Embedding 模型的列表（必填；→ 9.） |
| `imageModels` | object[] | 圖片生成模型的列表（選填；→ 18.） |
| `models` | object[] | 用於對話的模型 |

## 3. `disabledProviders`

接受以下十一個值（`local` 是本機 LLM，`router` 是 OpenAI 相容路由器）。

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

範例：

```json
"disabledProviders": ["sakana", "xai"]
```

已關閉供應商的模型：

- 不會作為角色的 AI 模型或 Akane Chat 的「預設的 AI 模型」出現在選項中；
- 會被排除在對話的備援與內部認知（SpeechIntent、Active Context、Recent Episodic、LongMemory 等）之外；
- 在發出任何請求之前就被略過，因此不會等待。

模型定義本身仍會保留。

## 4. 模型的欄位

只接受以下 25 個欄位。其他任何欄位（包括 `thinkingLevel`）都是錯誤。

| 欄位 | 必填 | 型別／範圍 | 預設值 |
|---|---|---|---|
| `id` | 是 | 1–80 個字母、數字、`.` `_` `-`；不可重複 | — |
| `label` | 是 | 1–120 個字元 | — |
| `provider` | 是 | 第 3. 節的八個之一 | — |
| `apiModel` | 是 | 1–160 個字元 | — |
| `auxModel` | 是 | 同一供應商的某個模型的 `id` | — |
| `deliberationModel` | 否 | 同一供應商的某個模型的 `id`（腦內會議之後寫回覆的深思模型。只有一層。→ 4.5。隨附的 OpenAI、Anthropic、Meta、xAI、DeepSeek 的 AI 模型寫的是本公司的最高級模型） | 該 AI 模型本身 |
| `apiKeyEnv` | Sakana 與 local 以外必填 | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana：`SAKANA_API_KEY`；local：`LOCAL_LLM_API_KEY`（沒有也會呼叫） |
| `fallback` | 是 | 模型 `id` 的陣列（可以為空） | — |
| `selectable` | 否 | true / false | true |
| `defaultCharacterModel` | 否 | true / false | 無 |
| `maxTokens` | 否 | 整數 512–131072 | 8192 |
| `contextWindowTokens` | 否 | 整數 2048–2000000 | 預算計算時以 65536 計 |
| `vision` | 否 | 只能是 `true`。模型會看圖片：USER 最新的 PNG 會交給它（任何供應商的模型皆可；由您確認該模型能否處理圖片後寫入；附帶的能讀圖的模型（包括所有 Sakana 模型與 Muse Spark 1.2 和 1.3）為開啟，可在進階設定的「看圖片」中切換） | 無（不看） |
| `visionLimits` | 否 | 交給模型的圖片上限（見下文「visionLimits」）；`vision` 關閉時不使用 | 無（圖片原樣傳送；解碼器也沒有限制） |
| `idleTimeoutSeconds` | 否 | 1 以上的整數，沒有上限 | 900 |
| `temperature` | 否 | 數值 0–2 | 無 |
| `reasoning` | 否 | `{ "enabled": bool, "effort": … }` | 無 |
| `verbosity` | 否 | low / medium / high（僅 GPT 6 Sol） | 無 |
| `embedding` | 否 | `embeddingModels` 的 `id` 陣列（→ 9.；附帶的 OpenAI 與 Google 的 AI 模型在 `auxModel` 旁寫明了自家公司的 1536 維模型；其他模型省略，其預設取決於 API 金鑰與已登錄的本機伺服器） | 預設（9.） |
| `baseUrl` | 僅 local，否 | OpenAI 相容伺服器的 /v1 URL（→ 7.15） | 無（未登錄） |
| `searchUrl` | 僅 local，否 | 用於網頁搜尋的 SearXNG 的 URL（→ 7.15） | 無（有 API 金鑰「Brave Search」時用它搜尋，否則不搜尋） |
| `imageModel` | 否 | `imageModels` 的某個 `id`（這個 AI 模型這一組中的圖片模型；附帶的 OpenAI、Google 與 xAI 的 AI 模型在 `auxModel` 旁寫明了自家公司的第一個） | `imageModels` 中 `provider` 相同的第一個（local：第一個本機圖片伺服器；沒有時：不畫圖） |
| `pricing` | 否 | 在下拉選單中顯示的價格（見下文「pricing」）。沒有時顯示「價格未知」 |
| `capabilities` | 否 | 模型接受的設定（思考層級、思考開或關、`temperature`、`verbosity`）；寫了就用它代替產品自己的表（→ 7.19） | 無（產品的表） |
| `imageFallback` | 否 | `imageModels` 的 `id` 陣列（圖片模型無法畫圖時由上而下嘗試的圖片模型；每個 `id` 一次；空陣列表示沒有備援；沒有 API 金鑰的雲端模型、沒有 URL 的本機模型會被略過；刪除的本機圖片伺服器會從陣列中移除） | 預設的順序：所有本機圖片伺服器（依 `imageModels` 的順序），接著是 OpenAI、Google、xAI 與 Meta 各自在 `imageModels` 中的第一個（最新的） |
| `custom` | 否 | `true`（不能是其他值）。在進階設定中以其他名稱儲存的自訂 AI 模型；其 `label` 不與其他 AI 模型重複；可以刪除 | 無 |

### 4.1 `id`

Yaori 自己的模型 ID。用於角色卡的 `model`、`fallback`、`auxModel`、「預設的 AI 模型」、日誌以及 AI Model Activity。

`id` 不是傳送給 API 的模型名稱：`"id": "namazu"` 搭配 `"apiModel": "sakana-namazu"` 沒有問題。同一個 `apiModel` 可以用多個 `id` 登錄（例如同一個 Fugu，用月費制 API 金鑰的 `fugu` 與用按量計費 API 金鑰的 `fugu-payg`）。

變更 `id` 時，也要變更參照它的角色卡的 `model`，以及其他模型的 `fallback` 與 `auxModel`。

### 4.2 `label`

在畫面與日誌中顯示的名稱。不影響 API。多個模型可以使用同一個名稱。

### 4.3 `provider`

使用哪一種 API 機制。它不只是一個標籤：它決定端點、請求格式、標準 API 金鑰名稱、推理的傳送方式以及網頁搜尋的運作方式。

因此，只靠 `models.json` 無法新增未知的供應商或任意端點（URL）。

| provider | 端點 |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions`（網頁搜尋時為 `/v1/responses`） |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions`（本機 LLM；URL 是項目的 `baseUrl`；→ 7.15） |
| `router` | `{baseUrl}/chat/completions`（OpenAI 相容路由器；URL 是項目的 `baseUrl`（路由器的 URL），金鑰是該路由器的金鑰（第一個為 `ROUTER_API_KEY`，第二個為 `ROUTER_2_API_KEY` …：項目的 `apiKeyEnv`）；「API 金鑰／本機 LLM 設定」的「OpenAI 相容路由器」視窗會為每個勾選的模型寫入一個自訂 AI 模型；沒有 `searchUrl`） |

### 4.4 `apiModel`

實際傳送給供應商 API 的模型 ID。

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

官方模型 ID 寫錯時，即使 API 金鑰正確，也會出現 `404 Model not found` 之類的錯誤。新增模型時，請在供應商的模型列表中確認真正的 API 模型 ID。

### 4.5 `auxModel`

用於輕量內部認知的 Aux 模型的 `id`。以下工作使用 `auxModel`，而不是 AI 模型：

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- 必須是**同一供應商**的模型（否則為錯誤）。模型可以指定自己。
- 只追溯一層（`auxModel` 自己的 `auxModel` 不會被使用）。
- Aux 模型的路線是 Aux 模型自己的 `fallback`。

### 4.6 `apiKeyEnv`

這個模型優先用於 API 金鑰的環境變數。以大寫字母開頭，之後是大寫字母、數字與 `_`（2–80 個字元）。

| provider | 標準變數 |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY`（月費制）/ `NAMAZU_API_KEY`（按量計費） |
| `router` | `ROUTER_API_KEY`（視窗寫入的項目在 `apiKeyEnv` 中寫明它；之後的路由器為 `ROUTER_2_API_KEY` …，路由器模型的金鑰只依這個名稱尋找：絕不使用其他路由器的金鑰） |

在 Akane Chat 選單的「API 金鑰」中輸入的 API 金鑰，會寫入 IC-Source 與每個角色的 `.env`。Sakana 有兩個項目：月費制（`SAKANA_API_KEY`）與按量計費（`NAMAZU_API_KEY`）。

**尋找順序**與使用指南的「設定 API 金鑰」相同（只有這四個步驟）：1. 角色ID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. 角色ID_標準名稱 → 4. 標準名稱（每個名稱一次）。對於 ID 為 `chara-1` 的角色（ID 轉為大寫，`-` 變成 `_`）：

當 `apiKeyEnv` 與標準名稱不同時（例如 `MY_OPENAI_KEY`）：

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

當 `apiKeyEnv` 就是標準名稱，或省略時（Sakana）：

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana 的按量計費 API 金鑰是獨立的**：使用 `"provider": "sakana"` 與 `"apiKeyEnv": "NAMAZU_API_KEY"` 時，標準名稱也是 `NAMAZU_API_KEY`，因此只尋找 `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY`，月費制的 `SAKANA_API_KEY` **絕不會**被使用（因此不會向另一份合約計費）。對於其他任何 Sakana 的 `apiKeyEnv`，標準名稱是 `SAKANA_API_KEY`。

只有 Sakana 可以省略 `apiKeyEnv`（`SAKANA_API_KEY`）。其他供應商省略它時，在角色、Akane Chat 的「預設的 AI 模型」、Heaven's Door 與新增角色中同樣都是錯誤（不會從供應商推測名稱）。空值與 `PASTE_KEY_HERE` 不會被當作金鑰。

沒有可用 API 金鑰的模型不傳送請求，立即轉到下一個備援。

### 4.7 `fallback`

第一個模型無法使用時改用的模型，依優先順序排列。

**備援只有一層。** 如果 A 的 `fallback` 中有 B，B 的中有 C，使用 A 的角色永遠不會到達 C。

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- 每個 ID 都必須存在於 `models` 中。
- 寫了多次的 ID 會依寫的次數、依寫的順序嘗試（重複不會合併）。把經常失敗的模型連續寫幾次，會在轉向下一個之前嘗試幾次（Gemini 可能失敗三次，在第四或第五次時回答）。
- AI 服務表示您的 API 金鑰在免費層級完全無法使用的模型，會在約一小時內排到順序的最後。如果它是第一個模型，且其 `auxModel` 在 `fallback` 中，則先嘗試 `auxModel`。
- `selectable: false` 的模型可以作為備援目標。
- `disabledProviders` 的模型在傳送前會被移除。
- 寫入第一個模型本身，會在路線中再次嘗試它（實際上就是重試）。

轉向下一個的主要原因：

- 沒有 API 金鑰
- 網路故障；HTTP 401、402、403、408、409、425、429、5xx
- 沒有資料的時間限制（`idleTimeoutSeconds`）
- 損壞或空的回答（先以同一模型最多重試三次；Gemini 為一次）

在對話中，供應商的安全政策阻擋（HTTP 451 等）不會用其他模型繞過。只有不會成為發話的內部處理（如記憶生成）才會轉到下一個模型。

### 4.8 `selectable`

是否把該模型作為角色的 AI 模型（「新增角色」、Heaven's Door、Akane Chat 的編輯畫面）與「預設的 AI 模型」的選項。省略時為 `true`。

下拉選單依 `models` 的順序排列（不依名稱）。附帶的 models.json 就是這個列表（依廠商分組，從新的、高階的開始），不作為選項的項目放在同類旁邊。在進階設定中建立的自訂 AI 模型緊接在其來源模型（`provider`、`apiModel` 與 `apiKeyEnv` 相同的第一個非自訂模型）之後，依建立順序排列。`fugu-ultra`（Sakana Fugu Ultra）也會出現在選項中。

`false` 並不會停用該模型：它仍然可以作為備援目標、`auxModel`，以及已在使用它的角色的模型。

符合以下所有條件時，模型會出現在選項中：

1. `selectable` 不是 `false`
2. 其供應商不在 `disabledProviders` 中
3. 該角色（或 IC-Source）有可用於它的 API 金鑰

### 4.9 `defaultCharacterModel`（新）

標記新角色的初始 AI 模型。

- 當選擇了 Akane Chat 的「預設的 AI 模型」設定且可以使用時，它就是初始模型。
- 否則，在可用的模型中選擇在 `models.json` 中最先出現的供應商，其第一個 `defaultCharacterModel: true` 的模型（沒有時為其第一個模型）就是初始模型。

多個模型可以為 `true`（依順序決定）。

附帶的標記：ChatGPT 5.6 Sol（`gpt-5.6-sol`）、Claude Sonnet 5.5（`claude-sonnet-5-5`）、Gemini 4 Neon（`gemini-4-neon`）、Muse Spark 1.2（`muse-spark-1.2`）、Sakana 的 Fugu Max（`fugu-max`，月費制）與 Fugu Max（`fugu-max-payg`，按量計費）、XAI Grok 4.7（`grok-4.7`）：每個 API 金鑰一個。新增角色時，從最先找到的金鑰的模型中選擇（只有 Sakana 的按量計費金鑰時：Fugu Max）。更新不會變更已安裝的 models.json 中的標記。

### 4.10 `maxTokens`

一次生成的最大輸出 token 數。整數 512–131072，預設 8192。對於有 `contextWindowTokens` 的模型，加上 1024 後達到 `contextWindowTokens` 的值會被拒絕（將沒有留給輸入的空間）。

這不是上下文視窗。超過供應商實際限制的值，也無法超過該限制。

附帶的值（依供應商；因為把思考計入輸出的模型在 8192 時可能在回答途中被截斷）：

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

您自己的 `models.json` 中的值維持原樣（0.8 使用者的資料只透過移轉工具變更）。

### 4.11 `contextWindowTokens`

模型的上下文視窗，用來決定 Yaori 放入多少輸入（角色卡、Active Context、Recent Episodic、LongMemory、知識、對話）。它不會傳送給 API。整數 2048–2000000。

- 省略時，預算計算以 **65536** token 計。
- 輸入預算取路線中最小模型的「上限的 80%」與「上限 − 輸出上限 − 1024」中較小的一個。
- 因此，比實際值大的值可能讓備援模型的輸入溢出。超過輸入預算時角色仍然會發話，不會出錯：角色卡、規則、Acquired Identity、說話對象與最新訊息一律完整提供，對話與記憶在放得下的範圍內提供，放不下的記憶會以一筆記錄為單位整筆省略（使用指南中的「用本機 LLM 進行角色的發話」）。值太小則留給記憶的空間較少。

### 4.12 `idleTimeoutSeconds`

API 沒有任何資料送達時等待的秒數。1 以上的整數，沒有上限，預設 900（比計時器的 2147483 秒更長的值也會等那麼久）。附帶的值為 900 秒（Sakana Fugu Ultra 為 1800 秒）。放棄的呼叫所花的費用與電力會浪費掉，因此不要設得太短。

每當有資料送達時都會重新計時，因此它是**沉默的上限**，而不是整個請求的上限。設得太短時，長時間思考的模型容易逾時。

對於本機 AI 模型（`provider` `local`），請求在負載平衡器佇列中等待的時間不計入；已停止或無法連線的伺服器會結束呼叫，而不會等這麼久（15 秒內沒有任何資料送達時會詢問伺服器，連續三次在 5 秒內沒有回答就結束；最短約 40 秒）。負載平衡器本身 10 分鐘的限制不適用於角色的呼叫，因此超過 600 秒的值會依設定使用。

## 5. `temperature`

```json
"temperature": 1
```

可以寫入 0 到 2 的數值，但**可以寫入與會被傳送是兩回事。**

| 供應商／模型 | `temperature` |
|---|---|
| Meta（Muse Spark） | 傳送 |
| GPT 6 Sol | 僅在推理實際關閉時（`effort: none`）傳送 |
| GPT 6.1 Sol | 錯誤 |
| 其他 OpenAI | 不傳送 |
| Claude Opus 5.6、Opus 5.5、Sonnet 5.6、Sonnet 5.5 | 錯誤 |
| 其他 Anthropic | 不傳送 |
| Grok 4.3、Grok 4.7 | 錯誤 |
| Claude Haiku 5.5、Gemini 4 Carbon、Muse Wonder | 錯誤 |
| Sakana | 不傳送 |
| Gemini | 不傳送 |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

兩者都是選填。`"reasoning": {}` 與省略 `reasoning` 相同（未指定）。

- `enabled`：true / false
- `effort`：`none` `minimal` `low` `medium` `high` `xhigh` `max` 七個值之一

**並非每個模型都接受全部七個值。** 見第 7. 節。

## 7. 各模型的推理

### 7.1 GPT 6 Sol（`apiModel: gpt-6-sol`）

- `effort`：`none` `low` `medium` `high` `xhigh` `max`（不能用 `minimal`）
- `enabled: false` 以 `effort: none` 傳送。沒有 `effort` 的 `enabled: true` 為 `medium`。沒有 `reasoning` 時，套用供應商的預設值（medium）。
- `{ "enabled": false, "effort": "high" }` 與 `{ "enabled": true, "effort": "none" }` 是錯誤。
- `temperature` 僅在 `effort: none` 時傳送。
- `verbosity` 只對這個模型有效（8.）。

### 7.2 GPT 6.1 Sol（`apiModel: gpt-6.1-sol`）

- `effort`：`low` `medium` `high` `xhigh` `max`（不能用 `none` 或 `minimal`）
- `enabled: false` 與 `temperature` 是錯誤。

### 7.3 其他 OpenAI（GPT 6.2 Astra、6.2 Sol、6 Astra、Terra、Luna、GPT 5.x 等）

GPT 6.3 Astra（`gpt-6.3-astra`）、GPT 6.2 Astra、6.2 Sol（`gpt-6.2-astra`、`gpt-6.2-sol`）與 GPT 6 Astra 的 `effort` 只接受 `low` `medium` `high` `xhigh` `max`（`none` 與 `minimal` 是錯誤）；`temperature` 與 `enabled` 是錯誤。

七個值都可以寫入，但只傳送 `effort`，形式為 `"reasoning": { "effort": "..." }`。`enabled` 不使用。模型是否接受該值取決於模型。

### 7.4 Claude Opus 5.6、Sonnet 5.6、Opus 5.5（`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`）

- `effort`：`low` `medium` `high` `xhigh` `max`
- 思考一律開啟。`enabled: false` 與 `temperature` 是錯誤。
- `enabled: true` 以 Anthropic 的自適應思考（adaptive thinking）傳送，`effort` 以 `output_config.effort` 傳送。

### 7.5 Claude Sonnet 5.5（`apiModel: claude-sonnet-5-5`）

- `effort`：`low` `medium` `high` `xhigh` `max`
- `temperature` 是錯誤。
- 使用 `enabled: false` 時，採用 `between_tools` 思考，只允許 `low` `medium` `high`（`xhigh` 與 `max` 是錯誤）。

### 7.6 其他 Anthropic（Claude Fable 5.2、Fable 5.1、Fable 5、Opus 5、Opus 4.x 等）

`enabled` 以 `thinking.type` 傳送（true：`adaptive`，false：`disabled`），`effort` 以 `output_config.effort` 傳送。模型不支援的組合可能會被供應商拒絕。以下內容依官方規格在啟動時檢查：

- Claude Fable 5.2（附帶）、Fable 5.1、Fable 5：自適應思考一律開啟，因此 `enabled: false` 是錯誤。`effort` 為 `low` `medium` `high` `xhigh` `max`。`temperature` 是錯誤。
- Claude Opus 5：`enabled: false` 與 `effort` `xhigh` 或 `max` 組合時是錯誤（對這種組合 API 會回傳 400）。
- Claude Haiku 4.5（`apiModel: claude-haiku-4-5`）：不在附帶的 `models.json` 中（其官方停用時間為 2026-10-15 或之後）。如果在您自己的 `models.json` 中寫入它，檢查如下：手動延伸思考的模型（`thinking.type: "enabled"` 加 `budget_tokens`），不是自適應的，也沒有 `output_config.effort`。沒有實作思考預算，因此 `enabled: true` 與 `effort` 是錯誤（`enabled: false` 或省略）。其上下文視窗為 200K。
- Claude Opus 4.8 的輕量項目 `claude-opus-4-8-aux`（取代 Claude Haiku 4.5 的 Claude 4.x 的 `auxModel`）：`apiModel` 與一般的 `claude-opus-4-8` 相同，`selectable: false`（不作為角色的模型出現在選項中；排除是靠 `models.json` 中的 `selectable`，而不是程式碼），`maxTokens` 8192，`"reasoning": { "enabled": false, "effort": "low" }`（思考關閉，最低強度）。它是 `claude-opus-4-8` 與 `claude-opus-4-7` 的 `auxModel`，也是 `claude-haiku-5-5` 的第一個 `fallback`。它以 Opus 4.8 計價（每 MTok $5 / $25），因此內部處理的費用比 Haiku 4.5（$1 / $5）高。

### 7.7 Sakana Fugu（`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`）

- `effort`：只能是 `high` `xhigh` `max`（官方：`high` 與 `xhigh`；`max` 會被接受並當作 `xhigh` 處理；所有 Fugu 都以相同方式檢查）
- 只傳送 `"reasoning": { "effort": "..." }`。沒有 `enabled`；寫入它是錯誤。

### 7.8 Sakana Namazu（`apiModel: sakana-namazu`）

- 思考預設開啟。以 `enabled`（true / false）切換，以 `"chat_template_kwargs": { "thinking": true|false }` 傳送。`effort` 不在官方規格中，因此寫入它是錯誤。
- `max_output_tokens`（`maxTokens`）包括思考 token（官方預設值為 65,536）。附帶的 `maxTokens` 為 32768（4.10）。
- 上下文視窗為 256K（附帶的 `contextWindowTokens` 為 256000）。
- 連續對話：官方規格說明該 API 是無狀態的，上一個回應的 `output`（包括已執行的網頁搜尋的 `namazu_encrypted_content`）原樣附加到下一個請求的 `input` 中。對於發話（發話本身與草稿改寫；不包括 SpeechIntent 與記憶生成），角色在記憶體中保留該聊天最後完成的 `output`，並把它放在下一個發話請求的 `input` 前面。每個聊天只保留最新的回應，僅限同一個 `apiModel`，並且只在角色的處理程序執行期間保留（不寫入檔案；重新啟動後的第一次發話不帶它）。請求失敗會丟棄保留的輸出，下一個請求從頭開始。最多保留 64 個聊天（最舊的先被丟棄），一個項目最多 2 MiB（超過時記錄日誌且不重播）。Fugu 與其他供應商不受影響。

### 7.9 Gemini

以 `thinkingConfig.thinkingLevel` 傳送；接受的值依模型而異（官方的思考等級）：

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite（`gemini-3.1-flash-lite`）不在附帶的 `models.json` 中（備援列表中寫的是 Gemini 3.5 Flash-Lite；其官方停止時間為 2027-05-07 或之後）。如果在您自己的 `models.json` 中寫入它，適用上述檢查。

其他任何值（`none`、`xhigh`、`max`，或不支援時的 `minimal`）都是啟動錯誤。沒有 `effort` 時不傳送 `thinkingConfig`，套用模型的預設等級。`enabled` 不使用。

沒有 `thinkingLevel` 欄位（它是錯誤）。請使用 `reasoning.effort`。

### 7.10 Meta（Muse Spark 1.3、1.2）

- 通常使用 Chat Completions，`effort` 以 `reasoning_effort` 傳送。
- 網頁搜尋時使用 Responses，形式為 `"reasoning": { "effort": "..." }`。此時不允許 `none`，`max` 只能用於 Muse Spark 1.3。
- 兩種情況都會傳送 `temperature`。`enabled` 不使用。

`medium` 是有效的，但 Yaori 在一個回合中會多次呼叫模型（SpeechIntent 與發話等），因此等待時間會累加。如果重視快速回答，請從 `"reasoning": {}`（未指定）開始，需要時再嘗試 `low` 等。

### 7.11 xAI（Grok 4.3、Grok 4.7；新的供應商）

- Grok 4.3（`apiModel: grok-4.3`）`effort`：`none` `low` `medium` `high` `xhigh`
- Grok 4.7（`apiModel: grok-4.7`）`effort`：`low` `medium` `high` `xhigh`
- `enabled` 與 `temperature` 是錯誤。
- 只傳送 `"reasoning": { "effort": "..." }`。

### 7.12 Claude Haiku 5.5（`apiModel: claude-haiku-5-5`）

- `effort`：`low` `medium` `high` `xhigh` `max`（附帶：`low`）
- 自適應思考預設開啟。`enabled: false` 與 `temperature` 是錯誤。
- 思考計入輸出上限，因此 `maxTokens` 為 32768。
- 它是 Claude 5 及之後（Fable 5.2、Fable 5.1、Fable 5、Opus 5.6、Opus 5.5、Sonnet 5.6、Sonnet 5.5、Opus 5）的 `auxModel`。無法使用時，它自己的 `fallback` 會轉到 `claude-opus-4-8-aux`（7.6）。

### 7.13 Gemini 4 Carbon（`apiModel: gemini-4-carbon`）

- `effort`：只能是 `low` `medium` `high`（以 `thinkingLevel` 傳送）
- API 會忽略 `temperature`，因此寫入它是錯誤。`enabled` 不使用。
- 附帶的 `maxTokens` 為 32768（思考計入輸出，因此 8192 可能會截斷複雜的回答）。
- **Gemini 4 Hydrogen**（`apiModel: gemini-4-hydrogen`）相同，`effort` 為 `low` `medium` `high` `xhigh`。
- **Gemini 4 Neon**（`apiModel: gemini-4-neon`）與 Hydrogen 相同。
- **Gemini Helium**（`apiModel: gemini-helium`）相同，`effort` 為 `minimal` `low` `medium` `high` `xhigh`。

### 7.14 Muse Wonder（`apiModel: muse-wonder-1.0`）

- `effort`：`minimal` `low` `medium` `high` `xhigh` `max`（沒有 `none`；網頁搜尋時也可用 `max`）
- 尚未確認其是否支援 `temperature`，因此寫入它是錯誤。
- 附帶的是 `"reasoning": {}`（交給模型）。費用約為 Muse Spark 1.3 的四倍。
- **Muse Ember**（`apiModel: muse-ember-1.0`）相同（`effort` 為 `minimal` 到 `max`，沒有 `none`，`temperature` 是錯誤）。不指定強度時 API 會以 `max` 思考，因此附帶 `"effort": "low"`。Meta 模型的 Aux（`auxModel`）是 Muse Ember（約為 Muse Spark 價格的十分之一）。

### 7.15 本機 LLM（`provider: local`）

- 發話模型也可以使用本機 LLM，網頁搜尋也可以用本機 LLM。以 OpenAI 的 Chat Completions 形式回答的伺服器（Ollama、llama.cpp 的伺服器、vLLM 等）可以成為角色的 AI 模型。
- `baseUrl`：伺服器的 /v1 URL（單一 GPU 上的隨附模型為 llama-server：`http://<address of that PC>:8096/v1`；Ollama：`http://<address of that PC>:11434/v1`）。沒有它時，該模型未登錄，不呼叫就被略過（與沒有 API 金鑰的模型相同）。角色的「編輯」與 Akane Chat 設定中的預設 AI 模型會以「（未設定 URL）」顯示它：選擇它，然後在［進階設定］中輸入 URL。
- `searchUrl`：用於網頁搜尋的 SearXNG 的 URL（`http://<address of that PC>:8888`）。本機 LLM 有可搜尋的地方時會獲得搜尋工具 `web_search`；它呼叫該工具時，角色會進行搜尋並傳回結果（預設每個回答最多搜尋 4 次，可在角色的「認知與記憶」的「每次發言的搜尋次數」中改為 1 到 20 次；更多結果放不進模型的上下文（`contextWindowTokens`）時，就在此停止搜尋，以已找到的內容回答；取前 5 筆；來源附在回答之後）。搜尋的地方：`searchUrl` 的 SearXNG，沒有時為使用角色的 API 金鑰「Brave Search（網頁搜尋）」（`BRAVE_SEARCH_API_KEY`）的 Brave Search API。兩者都沒有時不搜尋。`setup-searxng` 會安裝 SearXNG（開啟 json 格式）。
- `apiKeyEnv`：選填，只用於要求金鑰的伺服器（沒有它時尋找 `LOCAL_LLM_API_KEY`，沒有也會呼叫）。
- `reasoning`：只能用 `enabled`。`false` 會關閉思考（傳送 `reasoning_effort: "none"` 與 `chat_template_kwargs.enable_thinking: false`）。`effort` 是錯誤。`temperature` 為 0 到 2；`verbosity` 是錯誤。
- 附帶兩個（都未登錄）：`local-qwen3.5-35b-a3b`（Qwen3.5 35B-A3B (local)，`qwen3.5:35b-a3b`）與 `local-qwen3.5-27b`（Qwen3.5 27B (local)，`qwen3.5:27b`）。各自是自己的 Aux 模型，`maxTokens` 8192，`contextWindowTokens` 32768，`idleTimeoutSeconds` 300，`reasoning.enabled` false，`fallback` 與其他模型一樣包含所有供應商（沒有金鑰的會被略過；要避免使用雲端，請在［進階設定］中刪除備援）。
- Gemma 4 12B 的兩個：`local-gemma4-12b`（Gemma 4 12B (local)，`gemma4:12b`）與其 Aux `local-gemma4-12b-aux`（Gemma 4 12B (local, aux)，`selectable: false`）。在各自的［進階設定］中設定 URL。多個 GPU 透過負載平衡器的一個 URL 使用（「新增本機 AI 模型」在多個 GPU 上安裝設定時；`…:11434/v1`），因此兩者設定相同的 URL（只有 Aux 在獨立的伺服器上執行時才設定不同的 URL）。
- Qwen3.5 9B 的兩個：`local-qwen3.5-9b`（Qwen3.5 9B (local)，`qwen3.5:9b`）與其 Aux `local-qwen3.5-9b-aux`（Qwen3.5 9B (local, aux)，`selectable: false`）。適用於 11 到 12 GB 的 GPU。用法與 Gemma 4 12B 相同（使用 `--multi-gpu` 時，兩者都用負載平衡器的一個 URL）。
- 要安裝到這台 PC（或 LAN 內的其他 PC），請使用 Yaori 設定頁面上的「新增本機 AI 模型」：單一 GPU 上的隨附模型由 llama.cpp 的 llama-server 執行（連接埠 8096，上下文長度 32768）；裝到每個 GPU 上的模型與非隨附的候選由 Ollama 執行，並保持上下文長度（連接埠 11434，`OLLAMA_CONTEXT_LENGTH`，預設 32768）。使用其他模型時，新增一個在 `apiModel` 中寫入該模型名稱的項目。

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Mistral AI 的模型。在 `https://api.mistral.ai/v1/chat/completions` 呼叫，使用「API 金鑰」中 Mistral AI 一列的金鑰（`MISTRAL_API_KEY`）。Mistral 是法國公司；對話會傳送到 Mistral 的伺服器。
- Mistral Large 4（`apiModel: mistral-large-4`）`effort`：`low` `medium` `high`（附帶：`medium`）。只傳送 `reasoning_effort`。
- Mistral Small 4（`apiModel: mistral-small-2603`）`effort`：`none` `high`（附帶：`none`）。只傳送 `reasoning_effort`。
- `enabled` 與 `temperature` 是錯誤。
- 能讀取圖片（`vision: true`）。只有角色有 Brave Search API 金鑰時才進行網頁搜尋，使用與本機 LLM 相同的工具（`web_search`）。
- 附帶兩個：`mistral-large-4`（Aux 模型是 `mistral-small-4`，`contextWindowTokens` 1048576）和 `mistral-small-4`（`apiModel: mistral-small-2603`；自己的 Aux 模型就是它自己，`contextWindowTokens` 256000）；兩者的 `maxTokens` 都是 16384。

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- DeepSeek 的模型。在 `https://api.deepseek.com/chat/completions` 呼叫，使用「API 金鑰」中 DeepSeek 一列的金鑰（`DEEPSEEK_API_KEY`）。DeepSeek 是中國公司；對話會傳送到 DeepSeek 的伺服器。
- DeepSeek V4 Pro（`apiModel: deepseek-v4-pro`）與 DeepSeek V4.1 Flash（`apiModel: deepseek-flash`）的 `effort`：`none` `low` `high` `max`（附帶：`high`；`none` 不思考）。只傳送 `reasoning_effort`。
- `enabled` 與 `temperature` 是錯誤。
- Flash 能讀取圖片（`vision: true`）；Pro 只讀文字。只有角色有 Brave Search API 金鑰時才進行網頁搜尋，使用與本機 LLM 相同的工具（`web_search`）。
- 附帶兩個：`deepseek-v4-pro`（Aux 模型是 `deepseek-flash`）與 `deepseek-flash`（自己的 Aux 模型就是它自己），`maxTokens` 16384，`contextWindowTokens` 1048576。

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Moonshot AI 的 Kimi 模型。在 `https://api.moonshot.ai/v1/chat/completions` 呼叫，使用「API 金鑰」中 Moonshot AI Kimi 一列的金鑰（`MOONSHOT_API_KEY`）。Moonshot AI 是中國公司；對話會傳送到 Moonshot AI 的伺服器。
- Kimi K3.1 Pro（`apiModel: kimi-k3.1-pro`）總是思考。`effort`：`low` `high` `max`（附帶：`high`）。只傳送 `reasoning_effort`。
- Kimi K3.2 Flash（`apiModel: kimi-k3.2-flash`）也總是思考。`effort`：`low` `medium` `high` `xhigh` `max`（附帶：`high`）。這一範圍寫在該模型項目的 `capabilities`（7.19）中。
- 寫入 `enabled` 與 `temperature` 會出錯。
- 兩者都可讀取圖像（`vision: true`）。僅當角色有 Brave Search 的 API 金鑰時，以與本機 LLM 相同的工具（`web_search`）進行網頁搜尋。
- 附帶兩個：`kimi-k3.1-pro` 與 `kimi-k3.2-flash`（Aux 皆為自身），`maxTokens` 16384，`contextWindowTokens` 1048576。

### 7.19 模型項目宣告的可接受設定（`capabilities`）

- 對於產品的表（7.1～7.18）沒有列出的新模型，可以在該模型項目的 `capabilities` 中寫出它接受的設定。寫了的模型，「詳細設定」用這些值代替產品的表提供選項，啟動檢查與送出的請求也依這些值檢查（超出的值為錯誤）。附帶的 Kimi K3.2 Flash（7.18）也以這種形式寫出其範圍。
- 寫法：`{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`。四項都要寫。`effortsWhenDisabled`、`effortsWhenEnabled`（`efforts` 的一部分）為選填，是關閉或開啟思考時的層級。
- 只能寫該公司請求會送出的設定：`reasoningEnabled` 用於 `anthropic`、`sakana`，`temperature: true` 用於 `meta`；`verbosity` 對所有公司都為空（`[]`）。`efforts` 所有公司都可寫。`local` 與 `router` 不能寫（錯誤）。
- 形式不對的 `capabilities`（未知欄位、未知層級、重複的值、不能寫的設定）是啟動錯誤。
- 更新（update）會把產品附帶模型的 `capabilities` 設為產品的值（產品項目沒有則刪除，與 `pricing` 相同）。您新增的模型保留自己的 `capabilities`。

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high` 之一，**僅用於 GPT 6 Sol**。在其他任何模型上都是啟動錯誤。以 OpenAI Responses API 的 `"text": { "verbosity": "..." }` 傳送。

## 9. Embedding 模型（`embeddingModels` 與各模型的 `embedding`）

用於想起長期記憶與研究記憶的 Embedding 模型。它們列在 `embeddingModels` 中，**每個 AI 模型以 `embedding` 指定自己使用的模型**（與 Aux 模型一樣，是 AI 模型的屬性）。角色使用其 AI 模型的這些模型，備援模型回答期間也不會變更。指定的（勾選的）模型無論如何都會使用；未指定的絕不會使用（主要是為了計費）。`settings.json` 中沒有 `longMemory` 與 `semanticKnowledge` 區段（有它們時角色無法啟動）。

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

| 欄位 | 意義 |
|---|---|
| `id` | 必填。1-80 個字母、數字、`.`、`_`、`-`；在列表中不重複 |
| `label` | 必填。顯示的名稱（1-120 個字元） |
| `provider` | 必填。`openai` / `google` / `openai-compatible`（本機 LLM 等 OpenAI 相容伺服器）/ `sparse`（稀疏嵌入的伺服器，關鍵字的鍵；伺服器回應 POST `/embed_sparse`；沒有 `size` 與 `dimensions`）/ `router`（OpenAI 相容路由器的 Embedding 模型：`baseUrl` 是路由器的 URL，`apiKeyEnv` 是 `ROUTER_API_KEY`；由路由器的視窗寫入；角色像詢問 OpenAI 相容伺服器一樣詢問 `<baseUrl>/embeddings`；它不是本機伺服器，因此本機的預設不會選擇它） |
| `model` | 必填。1-160 個字元 |
| `size` | 選填。模型產生的維數（顯示用；整數 1-65536） |
| `dimensions` | 要求的維數（整數 1-65536）。Google Gemini 必填；OpenAI、本機與路由器的模型只在寫入時傳送 |
| `baseUrl` | 到 `/v1` 為止的 URL（http 或 https）。openai 的預設為 `https://api.openai.com/v1`。本機模型寫入後即為「已登錄」（可使用）。google 不可用。`router` 必填（路由器的 URL） |
| `apiKeyEnv` | 預設：openai 為 `OPENAI_API_KEY`，google 為 `GEMINI_API_KEY`，router 為 `ROUTER_API_KEY`（路由器的視窗會寫入該路由器金鑰的名稱：`ROUTER_2_API_KEY` …）。本機模型選填 |
| `pricing` | 選填。每 1M token 的美元價格（`usdPer1MTokens`，輸出為 0；見下文「pricing」），用於 AI Model Activity 使用量 CSV 中的費用 |
| `recallFloor` | 選填。想起的下限（0 到 1）：這個模型給出的相似度達到此值的記憶與知識成為其候選（沒有達到的時，從其一半開始）。未寫入時：dense（`openai`、`google`、`openai-compatible`、`router`）為 0.22，`sparse` 為 0（稀疏分數是共有 token 權重乘積的總和，而不是相似度，因此大於 0 的都是候選）。各模型給出相似度的方式不同，因此各有各的值。也可以在畫面上維數旁邊變更 |
| `dense` | 選填。僅限 `sparse` 模型（布林值）。為 `true` 時，在同一個請求中向其伺服器要求密集向量；它與權重儲存在同一列中，想起時依排名合併權重的列表與密集向量的列表。變更後會重新建立記憶與知識。`false` 依寫入的保留（更新只新增未寫入的內容）。畫面上：進階設定中的「也使用密集向量（dense）」 |
| `denseRecallFloor` | 選填。僅限 `sparse` 模型（0 到 1）。密集列表的下限；省略時為 0.22 |
| `vision` | 選填。僅限 `google` 或 `openai-compatible` 模型（true 或 false）。為 `true` 時，該模型也會為 Character 記住的圖片（在其聊天中貼上的 PNG）產生向量；它們與文字位於同一空間，因此可依圖片所顯示的內容找到圖片。省略時僅限文字 |
| `visionLimits` | 選填，僅在 `vision` 為 `true` 時。交給模型的最大圖片（寫法同下文「visionLimits」；Google 模型只受 `maxBytes` 限制）。較大的圖片在傳送前會保持比例整體縮小。隨附的兩個 Google 模型的 `maxBytes` 為 14000000，兩個 Qwen3-VL-Embedding 模型為 `patchSide` 32、`maxPatches` 1800（該模型的最大圖片） |
| `inputFormat` | 選填。僅限 `openai-compatible` 模型。`qwen3-vl-embedding`：每段文字與每張圖片都依 Qwen3-VL-Embedding 自己的格式（帶指令 "Represent the user's input." 的聊天範本）寫好後傳送，因為 llama.cpp 的 llama-server 會把收到的內容原樣交給模型。圖片以部件組成的物件傳送，PNG 為 data URL（`{"content": [...]}`），每張一個向量。省略時文字原樣傳送 |

隨附的清單（`embeddingModels`）中可選的模型如下：OpenAI text-embedding-3-small、OpenAI text-embedding-3-large、Google gemini-embedding-2、Qwen3-Embedding 0.6B、Qwen3-Embedding 4B、Qwen3-Embedding 8B、BGE-M3 sparse、Qwen3-VL-Embedding 2B、Qwen3-VL-Embedding 8B。首先是這些：OpenAI 的 `text-embedding-3-small`（1536）與 `text-embedding-3-large`（3072），Google 的 `gemini-embedding-2` 的 1536 維與 3072 維，以及本機的 Qwen3-Embedding 0.6B（1024）、4B（2560）與 8B（4096）（Ollama 的模型名稱；寫入 `baseUrl` 前無法使用。要在這台 PC 上用 Ollama 執行，請在設定頁面「新增本機 AI 模型」的「Embedding」中安裝設定（它會安裝 Ollama、下載模型、確認 URL `http://127.0.0.1:11434/v1` 並設定）。在 LAN 內的其他 PC 上執行 Ollama 時：在那台 PC 的視窗中勾選「從 LAN 內的其他 PC 使用。」，在 Yaori 所在 PC 的「新增本機 AI 模型」的［本機伺服器／其他 PC］中輸入其位址並按［確認連線］，`baseUrl` 為 `http://<that PC's address>:11434/v1`）。可以新增任意數量的本機 LLM。本機模型的維數（`dimensions`）也可以在畫面上輸入。下限（`recallFloor`）這些附帶的都是 0.22。另外還有 `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}`（關鍵字的鍵；寫入您準備的伺服器的 `baseUrl` 後即可使用；「新增本機 AI 模型」的「Embedding」中的 BGE-M3 會在這台 PC 上安裝一個（該畫面會執行 `setup-bge-m3-sparse`）；永遠不會成為預設，只在勾選時使用；附帶時還帶有 `"dense": true, "denseRecallFloor": 0.22`，使用 BGE-M3 同一次計算得到的稀疏權重與密集向量（不使用 ColBERT）；`sparse` 模型的 `recallFloor` 未寫入時為 0）。本機 Qwen3-VL-Embedding 項目 2B（`qwen3-vl-embedding-2b`，2048）與 8B（`qwen3-vl-embedding-8b`，4096）（下限 0.22），隨附 `"vision": true` 與 `"inputFormat": "qwen3-vl-embedding"`（圖片與文字在同一空間）。它們在 llama.cpp 的 llama-server 上執行，而不是 Ollama，寫入 `baseUrl` 之前無法使用：「新增本機 AI 模型」的「Embedding」中的「圖片 Embedding（Qwen3-VL-Embedding）」會在本機安裝其中一個（下載 llama.cpp（版本：使用指南的「GPU 版與 CPU 版」），以及模型的 GGUF 與影像部分，2B 約 2.7 GB、8B 約 9.2 GB，在 `http://127.0.0.1:8095/v1` 啟動伺服器，之後由 start-all 啟動，並完成設定）。

**各 AI 模型的 `embedding`**：列表中 ID 的陣列（每個一次）。有多個時，各自產生自己的向量，想起時同時用全部搜尋（任何一個找到就想起；時間與費用隨數量增加）。各模型的結果（各自依自己的下限截取）與關鍵字搜尋（BM25）的結果依排名（RRF）合併，而不是依相似度。`[]` 表示不使用任何模型（只用文字搜尋）。**沒有它時，使用預設**：

1. 同一家公司的 1536 維模型（OpenAI 的 AI 模型：`openai-3-small`；Google 的 AI 模型：`gemini-1536`；路由器的 AI 模型：已知為 1536 維的路由器 Embedding 模型（`dimensions`，沒有時 `size`，為 1536；列表中的第一個））
2. 否則為已登錄的本機 LLM（有 `baseUrl` 的本機項目；列表中的第一個）
3. 否則為已登錄 API 金鑰的公司的 1536 維模型（OpenAI，接著 Google）

預設不會儲存，而是在使用時決定。沒有可用模型的期間只使用文字搜尋，之後儲存的金鑰會立即被使用。Anthropic、Sakana、xAI 與 Meta 在這裡沒有 Embedding 模型（它們的預設為 2 或 3）。

向量依種類、模型與要求的維數分別保存：換用其他模型時，之前的向量會保留，改回時不會重新建立。變更後，會依序建立新模型的向量。通常在 Akane Chat 中角色「編輯」的進階設定底部選擇模型（「Embedding 模型」：「使用預設」，或取消勾選後，使用列表的核取方塊與本機 LLM 的登錄）。

**Embedding 的失敗**：設定了 API 金鑰卻嵌入失敗時（無效的金鑰、限制、服務故障），會記錄 `[ERROR] [Embedding] ...`（只顯示金鑰的最後 4 個字元；相同的失敗每小時最多一次）。在此期間，記憶搜尋繼續使用文字搜尋。絕不會切換到其他模型。5 分鐘內沒有回答的模型會被放棄並視為失敗。

## 10. 依供應商的速查表

| 供應商／模型 | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | 僅在關閉時 | 使用 | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | 錯誤 | false 是錯誤 | low/medium/high/xhigh/max | 錯誤 |
| 其他 OpenAI | 不傳送 | 不使用 | 取決於 API | 錯誤 |
| Claude Opus 5.6、Sonnet 5.6、Opus 5.5 | 錯誤 | false 是錯誤 | low/medium/high/xhigh/max | 錯誤 |
| Claude Sonnet 5.5 | 錯誤 | 使用 | low/medium/high/xhigh/max（false 時 low/medium/high） | 錯誤 |
| Claude Fable 5.2、Fable 5.1、Fable 5 | 錯誤 | false 是錯誤 | low/medium/high/xhigh/max | 錯誤 |
| Claude Opus 5 | 錯誤 | false 不能與 xhigh/max 一起 | low/medium/high/xhigh/max | 錯誤 |
| Claude Haiku 4.5（不在附帶的 models.json 中） | 不傳送 | true 是錯誤 | 錯誤（沒有 effort） | 錯誤 |
| 其他 Anthropic | 不傳送 | 以 thinking.type 傳送 | 取決於 API | 錯誤 |
| Fugu（所有模型） | 不傳送 | 錯誤 | high/xhigh/max | 錯誤 |
| Namazu | 不傳送 | chat_template_kwargs.thinking | 錯誤（沒有 effort） | 錯誤 |
| Gemini | 不傳送（Gemini 4：錯誤） | 錯誤 | 依模型而異（7.9；省略：預設） | 錯誤 |
| Meta（Muse Spark） | 傳送 | 不使用 | 取決於 API（Responses：沒有 none，max 僅 1.3） | 錯誤 |
| Grok 4.3 | 錯誤 | 錯誤 | none/low/medium/high/xhigh | 錯誤 |
| Grok 4.7 | 錯誤 | 錯誤 | low/medium/high/xhigh | 錯誤 |
| Mistral Large 4 | 錯誤 | 錯誤 | low/medium/high | 錯誤 |
| Mistral Small 4 | 錯誤 | 錯誤 | none/high | 錯誤 |
| DeepSeek V4 Pro | 錯誤 | 錯誤 | none/low/high/max | 錯誤 |
| DeepSeek V4.1 Flash | 錯誤 | 錯誤 | none/low/high/max | 錯誤 |
| Kimi K3.1 Pro | 錯誤 | 錯誤 | low/high/max | 錯誤 |
| Kimi K3.2 Flash | 錯誤 | 錯誤 | low/medium/high/xhigh/max | 錯誤 |
| Claude Haiku 5.5 | 錯誤 | false 是錯誤 | low/medium/high/xhigh/max | 錯誤 |
| Gemini 4 Carbon | 錯誤 | 錯誤 | low/medium/high | 錯誤 |
| Muse Wonder、Muse Ember | 錯誤 | 錯誤 | minimal 到 max（沒有 none） | 錯誤 |
| Gemini 4 Hydrogen | 錯誤 | 錯誤 | low/medium/high/xhigh | 錯誤 |
| Gemini 4 Neon | 錯誤 | 錯誤 | low/medium/high/xhigh | 錯誤 |
| Gemini Helium | 錯誤 | 錯誤 | minimal/low/medium/high/xhigh | 錯誤 |

## 11. 範本

### 11.1 不使用推理的對話模型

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

### 11.2 使用推理的模型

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

只使用模型接受的 `effort` 值。

## 12. 新增模型

1. 選擇供應商（第 3. 節的八個之一）。
2. 在供應商的模型列表中確認官方的 API 模型 ID。
3. 為 Yaori 選擇一個不重複的 `id`。
4. 在 `apiModel` 中寫入 API 的官方 ID。
5. 在 `auxModel` 中寫入 Aux 模型，也就是同一供應商的輕量模型（或模型本身）。
6. 選擇 API 金鑰的變數（使用標準名稱時，會使用在 Akane Chat 的「API 金鑰」中輸入的 API 金鑰）。
7. 把 `maxTokens` 設為模型的最大輸出，把 `contextWindowTokens` 設為其實際的上下文視窗。
8. 確認它接受哪些推理的值。用於日常對話時，不要提高到超過需要。
9. 明確列出 `fallback` 的模型。
10. 只在希望角色可以選擇它時設為 `selectable: true`；要讓它成為新角色的初始模型，設為 `defaultCharacterModel: true`。
11. 把相同的定義放入使用它的角色與 IC-Source 的 `config\models.json` 中。
12. 重新啟動這些角色，在 `console.txt` 與「最近的錯誤」中確認有沒有錯誤。
13. 在 AI Model Activity 中確認實際使用的模型、備援與回應時間。

## 13. 常見的錯誤

### 13.1 以為 `id` 與 `apiModel` 相同

兩者不同。`id` 是 Yaori 自己的名稱；`apiModel` 是 API 的官方名稱。

### 13.2 把上下文視窗寫進 `maxTokens`

不對。`maxTokens` 是輸出上限；`contextWindowTokens` 是輸入與輸出合計的上限。

### 13.3 以為備援的備援會被使用

不會。備援只是寫在第一個模型中的那一層。`auxModel` 也只有一層。

### 13.4 在 `auxModel` 中寫入其他供應商的模型

這是錯誤。`auxModel` 必須是同一供應商的模型。

### 13.5 以為 `selectable: false` 會停用模型

不會。它只是從選項中拿掉；它仍然可以作為備援目標或 `auxModel`。要完全停止，請使用 `disabledProviders`。

### 13.6 以為 `reasoning.effort` 的七個值在任何地方都有效

並非如此。共通的值是聯集；請在第 7. 節確認各模型的限制。

### 13.7 以為 `none` 會關閉 Gemini 的思考

不會。Gemini 不能寫 `none`：寫了角色就無法啟動。可以寫入的值見 7.9。

### 13.8 只編輯 IC-Source 的 `models.json`

既有的角色不會改變。角色使用其自己資料夾中的 `config\models.json`。

### 13.9 寫入 `thinkingLevel` 或 `together`

兩者都不被接受；都是啟動錯誤。更新工具不會修復它們；請手動刪除。

## 14. `models.json` 不設定的內容

- 角色使用的 AI 模型（角色卡的 `model`，在「新增角色」、Heaven's Door 或 Akane Chat 的編輯畫面中選擇）
- 「預設的 AI 模型」（Akane Chat 的設定，以 `defaultModel` 儲存在 `config\settings.json` 中；當角色自己的 AI 模型沒有 API 金鑰或屬於已關閉的供應商時改用）
- 網頁搜尋的開／關（角色卡的設定）
- Active Context 的筆數等認知設定，以及人類／義體／仿生人（角色卡）
- 對話 API 的 URL，或未知的供應商

## 15. 實際使用時的想法

`models.json` 不只是模型的列表，而是每個角色的**模型路由表**。最重要的六個欄位：

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

對於新模型，先在 reasoning 為空的狀態下確認一般對話可以進行，然後只在需要時提高 reasoning；這樣比較容易區分問題。

對於日常對話，最高的推理並不一定最好。一個回合會多次呼叫模型（SpeechIntent → 發話等），因此每次呼叫的思考時間會在對話中累加。輕量的內部工作交給 `auxModel`，因此那裡選擇快速的模型比較好。

## 16. 值的參考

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

## 17. 最後

本手冊中的「可以設定」區分三個層次：

1. **Yaori 是否在 `models.json` 中接受它**（啟動時的檢查）
2. **Yaori 是否實際把它放進 API 請求**（對各供應商的傳送方式）
3. **供應商／模型是否接受該值**（API 本身的規格）

新增或變更模型時，把這三者分開來想，比較容易區分設定上的錯誤。

## 18. 圖片生成模型（`imageModels`）

角色可以在發話中請求畫圖的圖片生成模型（使用指南中的「PNG 圖片」）。這是與對話模型（`models`）分開的列表，**選填**。附帶的 models.json 中有 OpenAI、Google、xAI 與 Meta 的 23 個項目（見下表）。角色在 Heaven's Door 的編輯畫面或 Gold Experience 的建立畫面中，在 AI 模型的進階設定（Embedding 模型的下一列）中選擇其中一個作為「圖片模型」（角色卡的 `imageModel`；選擇「（無）」時不畫圖）。新角色的預設是這個列表中 `provider` 與其 AI 模型的 `provider` 相同的**第一個**項目（附帶的列表從新到舊排列；新增項目時，請把想作為預設的放在最前面）。沒有該 `provider` 的項目時（Anthropic、Sakana），或因缺少金鑰而沒有可選的項目時，不會選擇任何模型。在 Akane Chat 設定的進階設定中選擇的圖片模型會寫入 IC-Source 的 `config/settings.json` 的 `defaultImageModel`，新角色以它開始（「套用到所有角色」也會分發）。所選 ID 不在這個列表中時，是該角色的啟動錯誤。

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| 欄位 | 必填 | 型別／範圍 | 預設值 |
|---|---|---|---|
| `id` | 是 | 字母、數字、`.` `_` `-`，1–80 個字元，不可重複（獨立的命名空間，與對話模型的 `id` 分開） | — |
| `label` | 是 | 1–120 個字元（畫面上顯示的名稱） | — |
| `provider` | 是 | `openai` / `google` / `xai` / `meta` / `local` / `router`（OpenAI 相容路由器的圖片模型；由路由器的視窗寫入） | — |
| `model` | 是 | 1–160 個字元；傳送給服務的模型名稱 | — |
| `apiKeyEnv` | 否 | `^[A-Z][A-Z0-9_]{1,79}$`；local 只在寫入時以 Bearer 權杖傳送 | openai `OPENAI_API_KEY`、google `GEMINI_API_KEY`、xai `XAI_API_KEY`, meta `META_API_KEY`、router `ROUTER_API_KEY`、local 無 |
| `baseUrl` | local 與 router 必填，google 不可用 | OpenAI 相容的 `/v1` URL（http 或 https；結尾的 `/` 會被去掉） | openai `https://api.openai.com/v1`、xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | 否 | `WIDTHxHEIGHT`（各 64–2048，例如 `1024x1024`；設定了 `bestSize` 時在其面積內，各 64–4096） | `1024x1024` |
| `bestSize` | 否（僅 `local`） | `WIDTHxHEIGHT`（各 64–4096）：該模型最擅長的尺寸（圖片伺服器在 `/health` 中告知的值，由設定畫面的「確認連線」填入；也可以手動寫入）。畫圖的最大尺寸；設定畫面不提供更大的尺寸 | 無（每邊最多 2048） |
| `promptStyle` | 否 | `danbooru-tags`（讀取英文的 Danbooru 標籤）或 `tags-and-text`（標籤與句子）；角色依此方式撰寫畫面的描述（對於圖片伺服器目錄中的模型，由「確認連線」填入） | （無：句子） |
| `comment` | 否 | 何時使用該模型（「用於動漫風格的圖」「用於照片」等）。一行，最多 200 個字元。角色畫圖時，據此在其 AI 模型的圖片模型與圖片模型的備援中選擇（在圖片模型的［進階設定］中寫入） | （無：依模型名稱選擇） |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | 否 | 1 以上的整數，沒有上限；等待一張圖的最長時間 | 1800（local：7200） |
| `pricing` | 否 | 每 1M token 的美元價格（`usdPer1MTokens`：文字輸入，圖片輸出；見下文「pricing」），用於 AI Model Activity 使用量 CSV 中的費用（xAI 與 Meta 依張數計價，沒有） | 無（無費用） |
| `referenceStrength` | 否（僅 `local`） | 大於 0，最大 1：在參考圖片上重畫的程度（圖片伺服器的 `strength`；雲端模型不可用） | 無（圖片伺服器本身的 0.7） |
| `drawing` | 否（僅 `local`） | 畫圖方式（AI 模型［進階設定］中的圖片伺服器部分）：`steps`（1–150）、`cfgScale`（0–30）、`seed`（0 以上的整數；沒有時每次畫不同的圖）、`negativePrompt`（任意長度）。各項選填；沒有時：圖片伺服器本身的設定。聊天的［🎨］可以只對一張圖變更它們 | 無 |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | 名稱 | provider | 傳送的模型名稱 |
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

所有項目的 `size` 都是 `1024x1024`，`timeoutSeconds` 都是 1800。與對話模型一樣，**只有 API 金鑰在 `.env`（或環境變數）中的項目才會出現在選項中**（`disabledProviders` 中的供應商不會；本機模型需要其 `baseUrl`）。

呼叫方式（`src/image-generation.ts`）：
- `openai` 與 `local`：`POST {baseUrl}/images/generations`（OpenAI Images API 的形式：`model`、`prompt`、`n: 1`、`size`；`output_format: "png"`；本機模型同時帶有 `response_format: "b64_json"`）。回答中的 `data[0].b64_json` 會被當作 PNG。
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`：Interactions API（`POST https://generativelanguage.googleapis.com/v1beta/interactions`，`response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`，標頭 `x-goog-api-key`）。回答中的 `output_image.data` 會被當作 PNG。`size` 以長寬比（1:1、3:2、2:3、16:9、9:16、4:3、3:4 等中最接近的）與解析度（長邊 1024 以內為 `1K`，超過為 `2K`）傳送。
- `xai`：`POST {baseUrl}/images/generations`（`model`、`prompt`、`n: 1`、`aspect_ratio`、`resolution`（`1k`/`2k`）、`response_format: "b64_json"`）。xAI 回答 JPEG，產品自己將其解碼為 PNG（`src/jpeg-image.ts`）。
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`：在項目的 `baseUrl`（路由器的 URL）上使用 OpenAI 的 `POST {baseUrl}/images/generations`（有參考圖片時為 `/images/edits`），使用該路由器的金鑰（項目的 `apiKeyEnv`；第一個路由器為 `ROUTER_API_KEY`）。OpenAI 的 GPT 圖片模型（名稱中有 `gpt-image` 或 `chatgpt-image`，像 `openai/gpt-image-2` 那樣帶前綴也算）帶 `output_format: "png"`，其他模型帶 `response_format: "b64_json"`（要求以 base64 回答；以連結回答的圖不會被讀取）。沒有 `bestSize`、`referenceStrength` 與 `drawing`。在路由器的視窗中確認並儲存（使用指南，「OpenAI 相容路由器」）。
- 參考圖片（給圖片生成專門角色的，以及角色給出的；最多 3 張，PNG 或 JPEG）：`openai` 與 `local` 為 `POST {baseUrl}/images/edits`（JSON，`images: [{ image_url: <data URL> }]`；`openai` 帶 `size` `auto`，`local` 不帶 `size`：圖片伺服器依第一張圖的形狀畫圖）。`google`：在 `input` 的文字之後，每張圖一個 `{ type: "image", mime_type, data }`，沒有 `aspect_ratio`（依第一張圖的形狀）。`xai`：`POST {baseUrl}/images/edits`（一張時為 `image: { type: "image_url", url }`，多張時為 `images`；沒有 `aspect_ratio`）。 `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- 既不是 PNG 也不是 JPEG 的回答、無法讀取的 JPEG、超過 `timeoutSeconds` 的等待（對於本機圖片伺服器，是在這麼長的時間內沒有任何進展時；在其佇列中的等待不計入，步驟仍在進行的圖不會被中斷；已停止或無法連線的伺服器會結束呼叫，而不會等這麼久）以及 HTTP 錯誤，都是該張圖的失敗（發話在沒有圖的情況下進行，處理程序的日誌中記錄 `image.failed`；不會嘗試其他模型）。API 金鑰依與對話模型相同的順序從 `.env` 讀取（`apiKeyEnv`）。
- 生成的 PNG 帶有由圖片模型生成的註記（tEXt 的 `Software` 與 `Comment`）。

本機圖片伺服器的安裝設定在使用指南的「本機伺服器的準備」（「新增本機 AI 模型」）中說明。安裝設定好的伺服器與其他本機 LLM 一樣，在 **AI 模型的進階設定**中登錄到 Yaori（設定的進階設定會寫入 IC-Source 的這個檔案；角色的「編輯」與 Heaven's Door 會寫入在該角色下次啟動時套用的請求）。在 Embedding 模型下方的「圖片伺服器（本機）」中：輸入 URL（`http://<server>:8070/v1`）並按確認連線，模型名稱會被填入（尺寸需要輸入，最大為該模型最擅長的尺寸 `bestSize`）。手動把 `local` 項目寫入這個檔案也可以。有負載平衡器的 PC 的圖片伺服器 URL 為 `http://<server>:11434/yaori-images/v1`（經由負載平衡器）；「新增本機 AI 模型」中的［確認連線］會輸入適合該 PC 的 URL。

## pricing

`pricing` 屬於產品（使用者不編輯它）。更新會把已安裝的 models.json 中相同 ID 項目的 `pricing` 設為產品的值（項目的其餘部分仍是使用者的）。附帶的價格列表以一個沒有結束時間的計價期間結尾（只有促銷的話，促銷結束後就沒有價格了；有測試在監視這一點）。所有期間都已結束的價格，在下拉選單中顯示其最後的價格。

在 AI 模型下拉選單中顯示的價格。寫入其中一個或兩個（其他名稱會讓啟動停止）。

- `usdPer1MTokens`：按量計費，每 1M token 的美元價格。期間的陣列（1 到 8 個）。每個期間有 `input` 與 `output`（0 以上的數值；兩者都有或都沒有）以及 `until`（期間結束的時間；ISO 8601）。只有最後一個期間沒有 `until`。顯示包含現在時間的第一個期間。沒有 `input` 與 `output` 的期間不顯示價格（例如以底層模型價格計費的促銷）。
- `subscriptionUsdPerMonth`：固定費用（月費制），每月的範圍 `[least, most]`（美元，least ≤ most）。
- `usdPerImage`（圖片模型）：每張圖的價格，`[least, most]` 美元（依品質而異；例如 xAI Grok Imagine Image 2.0：`[0.04, 0.06]`）。

範例：`"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

下拉選單顯示「名稱 - 輸入 $x / 輸出 $y」（按量計費）或「名稱 - 月費 $a ～ $b」（固定費用）；沒有價格的模型顯示「名稱 - 價格未知」，路由器與本機模型只顯示名稱（Sakana 的兩種合約為「名稱 - 按量計費」「名稱 - 月費制」）。`imageModels` 與 `embeddingModels` 也接受 `pricing`（只有 `usdPer1MTokens`）：不在下拉選單中顯示，用於 AI Model Activity 使用量 CSV 中的 `paygCostUsd`（固定費用的模型以同一廠商、同名的按量計費模型計價）。

## visionLimits

交給會看圖片的模型（`vision: true`）的圖片上限。更大的圖片會維持形狀整體縮小（絕不裁切；以面積平均縮小，因此細線與小字會保留）。在上限以內的圖片會以傳送時的位元組原樣交給模型。寫入一個或多個。

- `maxSide`：最長邊（像素，64 到 65535）。
- `patchSide` 與 `maxPatches`：覆蓋圖片的 `patchSide` 像素正方形的最大數量（⌈寬/patchSide⌉ × ⌈高/patchSide⌉）。兩者一起寫入（1 到 1024，1 到 10000000）。
- `maxBytes`：PNG 檔案的最大位元組數（65536 到 1000000000）。廠商限制的是 base64 文字時，寫入其 3/4。

附帶的值（於 2026-11-14 在各廠商的文件中確認）：Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}`（Claude Opus 4.6、Opus 4.5 與 Sonnet 4.6 為標準解析度，`{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`），OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}`（GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`），Google `{maxSide: 3072, maxBytes: 14000000}`，xAI `{maxBytes: 20971520}`，local `{maxSide: 2048}`。
