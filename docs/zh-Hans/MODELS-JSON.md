# `models.json` 设置手册

适用版本：Yaori（暂定名），旧称 AkaneChat，v0.9.104.4

## 0. 开始之前：请使用界面

> **基本设置可以在产品的界面上完成（1.1）。建议在界面上设置。**
>
> **在 `models.json` 中设置错误，可能导致产品因错误而无法启动（例如，该角色无法启动）。**

本文档说明 `config\models.json` 中可以设置什么、Yaori 接受哪些值、对每个服务商和模型实际发送哪些参数，以及备用和 API 密钥如何确定。

> 重要：`models.json` 接受的值，不一定是 API 接受的值。通用设置是多个服务商的并集，因此请务必确认各服务商和各模型的限制。

## 1. 文件位置与更改的生效方式

**每个角色**各有一份（不是 Akane Chat 的设置）。

| 文件 | 作用 |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | 该角色实际使用的设置 |
| `independent-character-source\config\models.json`（IC-Source） | 新角色的模板；Akane Chat 的“默认 AI 模型”也从这里选择 |

- 角色在启动时读取它。编辑后，请**重新启动该角色**（`stop-all.cmd` → `start-all.cmd` 也可以）。
- 要让所有角色同样更改，请编辑 IC-Source 和每个角色的文件。
- 文件会被严格检查。未知的字段或超出范围的值会使该角色无法启动（错误记录在 `console.txt` 和“最近的错误”中）。
- 更新工具（deploy）会合并发行版的 `models.json`，同时保留已安装的值和您添加的模型。
  - `models` 列表：对于发行版也附带的模型，您的值以及您给该模型添加的键（例如 `temperature`）保持原样，只添加发行版中新增的键；不会删除或替换任何内容。您添加的模型会保留。发行版中新增的模型会被添加（新的 AI 模型经常出现，因此每个发行版都会附带包含新模型的 `models.json`）。
  - `models` 列表以外的部分（`disabledProviders`、Embedding 等）：发行版中已没有的键会被删除，新的键会被添加。合并后不做修复，也不改写已更改的附带值。如果残留了发行版已不支持的服务商、字段或模型，更新会在替换程序之前停止并显示原因（不做任何更改）；请修正 `models.json` 后再更新。

### 1.1 在界面上编辑

手动编辑可能导致角色无法启动，因此可以在 Akane Chat 的设置中编辑。

- “默认 AI 模型”旁的**高级设置**：编辑 IC-Source（新角色的模板）中默认 AI 模型的条目。“应用到所有角色”还会把这些设置分发给每个角色，**从其下次启动起**使用。
- 可编辑：`reasoning`（`enabled`、`effort`）、`temperature`、`verbosity`、`maxTokens`、`idleTimeoutSeconds`、`contextWindowTokens`、`auxModel`、`fallback`。
- **只提供该模型允许（第 5. 至 8. 节的规则）且实际会发送的值。** 只有整个文件通过与角色启动时相同的检查时才会保存（否则显示原因，文件不被更改）。
- Akane Chat 中角色“编辑”里的**高级设置**：编辑该角色自己的 `models.json` 中所选模型的条目。由角色自己保存，**从其下次启动起**使用（运行中不写入 `models.json`；设置在其文件夹中的 `character-pending-model-entry.json` 里等待——可以有多个模型在等待，在下次启动时一起检查并应用）。
- **Aux 模型的高级设置**：对话框中 Aux 模型右侧的按钮也可以编辑该 Aux 模型的条目。不能作为角色 AI 模型的模型（`selectable: false`）可以被选为 Aux 模型。默认 AI 模型的“应用到所有角色”会同时分发 Aux 模型的设置。
- Heaven's Door 编辑界面中的**高级设置**：与 Akane Chat 中角色的“编辑”相同（对于已成为书的角色，保存会进入在其下次启动时应用的请求；Heaven's Door 不写入 `models.json`）。
- “添加角色”中的**高级设置**：从模板（IC-Source）的设置开始；保存的设置由界面保留，并随创建一起提交（作为新角色的请求放置，在其首次启动时应用）。模板的 `models.json` 不变。

## 2. 整体结构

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

| 字段 | 类型 | 含义 |
|---|---|---|
| `version` | number | 只能是 `1` |
| `disabledProviders` | string[] | 整体关闭的服务商（可选） |
| `embeddingModels` | object[] | Embedding 模型的列表（必需；→ 9.） |
| `imageModels` | object[] | 图像生成模型的列表（可选；→ 18.） |
| `models` | object[] | 用于对话的模型 |

## 3. `disabledProviders`

接受以下十一个值（`local` 是本地 LLM，`router` 是 OpenAI 兼容路由器）。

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

示例：

```json
"disabledProviders": ["sakana", "xai"]
```

已关闭服务商的模型：

- 不会作为角色的 AI 模型或 Akane Chat 的“默认 AI 模型”出现在选项中；
- 被排除在对话的备用和内部认知（SpeechIntent、Active Context、Recent Episodic、LongMemory 等）之外；
- 在发出任何请求之前就被跳过，因此不会等待。

模型定义本身仍然保留。

## 4. 模型的字段

只接受以下 25 个字段。其他任何字段（包括 `thinkingLevel`）都是错误。

| 字段 | 必需 | 类型／范围 | 默认值 |
|---|---|---|---|
| `id` | 是 | 1–80 个字母、数字、`.` `_` `-`；唯一 | — |
| `label` | 是 | 1–120 个字符 | — |
| `provider` | 是 | 第 3. 节的八个之一 | — |
| `apiModel` | 是 | 1–160 个字符 | — |
| `auxModel` | 是 | 同一服务商的某个模型的 `id` | — |
| `deliberationModel` | 否 | 同一服务商的某个模型的 `id`（脑内会议之后写回复的深思模型。只有一层。→ 4.5。随附的 OpenAI、Anthropic、Meta、xAI、DeepSeek 的 AI 模型写的是本公司的最高级模型） | 该 AI 模型自身 |
| `apiKeyEnv` | Sakana 和 local 以外必需 | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana：`SAKANA_API_KEY`；local：`LOCAL_LLM_API_KEY`（没有也会调用） |
| `fallback` | 是 | 模型 `id` 的数组（可以为空） | — |
| `selectable` | 否 | true / false | true |
| `defaultCharacterModel` | 否 | true / false | 无 |
| `maxTokens` | 否 | 整数 512–131072 | 8192 |
| `contextWindowTokens` | 否 | 整数 2048–2000000 | 预算计算时按 65536 |
| `vision` | 否 | 只能是 `true`。模型查看图像：USER 最新的 PNG 会交给它（任何服务商的模型均可；由您确认该模型是否能处理图像后写入；附带的能读图的模型（包括所有 Sakana 模型以及 Muse Spark 1.2 和 1.3）为开启，可在高级设置的“查看图像”中切换） | 无（不查看） |
| `visionLimits` | 否 | 交给模型的图像的上限（见下文“visionLimits”）；`vision` 关闭时不使用 | 无（图像原样发送；解码器也没有限制） |
| `idleTimeoutSeconds` | 否 | 1 以上的整数，无上限 | 900 |
| `temperature` | 否 | 数值 0–2 | 无 |
| `reasoning` | 否 | `{ "enabled": bool, "effort": … }` | 无 |
| `verbosity` | 否 | low / medium / high（仅 GPT 6 Sol） | 无 |
| `embedding` | 否 | `embeddingModels` 的 `id` 数组（→ 9.；附带的 OpenAI 和 Google 的 AI 模型在 `auxModel` 旁写明了本公司的 1536 维模型；其他模型省略，其默认值取决于 API 密钥和已登记的本地服务器） | 默认值（9.） |
| `baseUrl` | 仅 local，否 | OpenAI 兼容服务器的 /v1 URL（→ 7.15） | 无（未登记） |
| `searchUrl` | 仅 local，否 | 用于网页搜索的 SearXNG 的 URL（→ 7.15） | 无（有 API 密钥“Brave Search”时用它搜索，否则不搜索） |
| `imageModel` | 否 | `imageModels` 的某个 `id`（此 AI 模型这一套中的图像模型；附带的 OpenAI、Google 和 xAI 的 AI 模型在 `auxModel` 旁写明了本公司的第一个） | `imageModels` 中 `provider` 相同的第一个（local：第一个本地图像服务器；没有时：不绘图） |
| `pricing` | 否 | 在下拉菜单中显示的价格（见下文“pricing”）。没有时显示“价格未知” |
| `capabilities` | 否 | 模型接受的设置（思考级别、思考开或关、`temperature`、`verbosity`）；写了就用它代替产品自己的表（→ 7.19） | 无（产品的表） |
| `imageFallback` | 否 | `imageModels` 的 `id` 数组（图像模型无法绘制时从上到下尝试的图像模型；每个 `id` 一次；空数组表示无备用；没有 API 密钥的云端模型、没有 URL 的本地模型会被跳过；删除的本地图像服务器会从数组中移除） | 默认顺序：所有本地图像服务器（按 `imageModels` 的顺序），然后是 OpenAI、Google、xAI 和 Meta 各自在 `imageModels` 中的第一个（最新的） |
| `custom` | 否 | `true`（不能是其他值）。在高级设置中以其他名称保存的自定义 AI 模型；其 `label` 不与其他 AI 模型重复；可以删除 | 无 |

### 4.1 `id`

Yaori 自己的模型 ID。用于角色卡的 `model`、`fallback`、`auxModel`、“默认 AI 模型”、日志以及 AI Model Activity。

`id` 不是发送给 API 的模型名称：`"id": "namazu"` 配 `"apiModel": "sakana-namazu"` 没有问题。同一个 `apiModel` 可以用多个 `id` 登记（例如同一个 Fugu，用订阅 API 密钥的 `fugu` 和用按量付费 API 密钥的 `fugu-payg`）。

更改 `id` 时，也要更改引用它的角色卡的 `model` 以及其他模型的 `fallback` 和 `auxModel`。

### 4.2 `label`

在界面和日志中显示的名称。不影响 API。多个模型可以使用同一个名称。

### 4.3 `provider`

使用哪种 API 机制。它不只是一个标签：它决定端点、请求格式、标准 API 密钥名称、推理的发送方式以及网页搜索的工作方式。

因此，仅靠 `models.json` 无法添加未知的服务商或任意端点（URL）。

| provider | 端点 |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions`（网页搜索时为 `/v1/responses`） |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions`（本地 LLM；URL 是条目的 `baseUrl`；→ 7.15） |
| `router` | `{baseUrl}/chat/completions`（OpenAI 兼容路由器；URL 是条目的 `baseUrl`（路由器的 URL），密钥是该路由器的密钥（第一个为 `ROUTER_API_KEY`，第二个为 `ROUTER_2_API_KEY` …：条目的 `apiKeyEnv`）；“API 密钥／本地 LLM 设置”的“OpenAI 兼容路由器”窗口为每个勾选的模型写入一个自定义 AI 模型；没有 `searchUrl`） |

### 4.4 `apiModel`

实际发送给服务商 API 的模型 ID。

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

官方模型 ID 写错时，即使 API 密钥正确，也会出现 `404 Model not found` 之类的错误。添加模型时，请在服务商的模型列表中确认真实的 API 模型 ID。

### 4.5 `auxModel`

用于轻量内部认知的 Aux 模型的 `id`。以下任务使用 `auxModel`，而不是 AI 模型：

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- 必须是**同一服务商**的模型（否则为错误）。模型可以指定自己。
- 只追溯一层（`auxModel` 自己的 `auxModel` 不会被使用）。
- Aux 模型的路线是 Aux 模型自己的 `fallback`。

### 4.6 `apiKeyEnv`

此模型优先用于 API 密钥的环境变量。以大写字母开头，之后是大写字母、数字和 `_`（2–80 个字符）。

| provider | 标准变量 |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY`（订阅）/ `NAMAZU_API_KEY`（按量付费） |
| `router` | `ROUTER_API_KEY`（窗口写入的条目在 `apiKeyEnv` 中写明它；之后的路由器为 `ROUTER_2_API_KEY` …，路由器模型的密钥只按这个名称查找：绝不使用其他路由器的密钥） |

在 Akane Chat 菜单的“API 密钥”中输入的 API 密钥，会写入 IC-Source 和每个角色的 `.env`。Sakana 有两个条目：订阅（`SAKANA_API_KEY`）和按量付费（`NAMAZU_API_KEY`）。

**查找顺序**与使用指南的“设置 API 密钥”相同（只有这四步）：1. 角色ID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. 角色ID_标准名称 → 4. 标准名称（每个名称一次）。对于 ID 为 `chara-1` 的角色（ID 转为大写，`-` 变为 `_`）：

当 `apiKeyEnv` 与标准名称不同时（例如 `MY_OPENAI_KEY`）：

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

当 `apiKeyEnv` 就是标准名称，或省略时（Sakana）：

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana 的按量付费 API 密钥是独立的**：使用 `"provider": "sakana"` 和 `"apiKeyEnv": "NAMAZU_API_KEY"` 时，标准名称也是 `NAMAZU_API_KEY`，因此只查找 `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY`，订阅的 `SAKANA_API_KEY` **绝不会**被使用（因此不会向另一份合同计费）。对于其他任何 Sakana 的 `apiKeyEnv`，标准名称是 `SAKANA_API_KEY`。

只有 Sakana 可以省略 `apiKeyEnv`（`SAKANA_API_KEY`）。其他服务商省略它时，在角色、Akane Chat 的“默认 AI 模型”、Heaven's Door 和添加角色中同样都是错误（不会从服务商推测名称）。空值和 `PASTE_KEY_HERE` 不被视为密钥。

没有可用 API 密钥的模型不发送请求，立即转到下一个备用。

### 4.7 `fallback`

第一个模型无法使用时代替使用的模型，按优先顺序排列。

**备用只有一层。** 如果 A 的 `fallback` 中有 B，B 的中有 C，使用 A 的角色永远不会到达 C。

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- 每个 ID 都必须存在于 `models` 中。
- 写了多次的 ID 会按写的次数、按写的顺序尝试（重复不会合并）。把经常失败的模型连续写几次，会在转向下一个之前尝试几次（Gemini 可能失败三次，在第四或第五次时回答）。
- AI 服务表示您的 API 密钥在免费层级完全不能使用的模型，会在约一小时内排到顺序的最后。如果它是第一个模型，且其 `auxModel` 在 `fallback` 中，则先尝试 `auxModel`。
- `selectable: false` 的模型可以作为备用目标。
- `disabledProviders` 的模型在发送前被移除。
- 写入第一个模型本身，会在路线中再次尝试它（实际上是重试）。

转向下一个的主要原因：

- 没有 API 密钥
- 网络故障；HTTP 401、402、403、408、409、425、429、5xx
- 无数据的时间限制（`idleTimeoutSeconds`）
- 损坏或空的回答（先用同一模型最多重试三次；Gemini 为一次）

在对话中，服务商的安全策略阻止（HTTP 451 等）不会用其他模型绕过。只有不会成为发言的内部处理（如记忆生成）才会转到下一个模型。

### 4.8 `selectable`

是否把该模型作为角色的 AI 模型（“添加角色”、Heaven's Door、Akane Chat 的编辑界面）和“默认 AI 模型”的选项。省略时为 `true`。

下拉菜单按 `models` 的顺序排列（不按名称）。附带的 models.json 就是这个列表（按厂商分组，从新的、高端的开始），不作为选项的条目放在同类旁边。在高级设置中创建的自定义 AI 模型紧跟在其来源模型（`provider`、`apiModel` 和 `apiKeyEnv` 相同的第一个非自定义模型）之后，按创建顺序排列。`fugu-ultra`（Sakana Fugu Ultra）也会出现在选项中。

`false` 并不会停用该模型：它仍然可以作为备用目标、`auxModel`，以及已在使用它的角色的模型。

满足以下所有条件时，模型会出现在选项中：

1. `selectable` 不是 `false`
2. 其服务商不在 `disabledProviders` 中
3. 该角色（或 IC-Source）有可用于它的 API 密钥

### 4.9 `defaultCharacterModel`（新）

标记新角色的初始 AI 模型。

- 当选择了 Akane Chat 的“默认 AI 模型”设置且可用时，它就是初始模型。
- 否则，在可用的模型中选择在 `models.json` 中最先出现的服务商，其第一个 `defaultCharacterModel: true` 的模型（或者，没有时其第一个模型）为初始模型。

多个模型可以为 `true`（按顺序决定）。

附带的标记：ChatGPT 5.6 Sol（`gpt-5.6-sol`）、Claude Sonnet 5.5（`claude-sonnet-5-5`）、Gemini 4 Neon（`gemini-4-neon`）、Muse Spark 1.2（`muse-spark-1.2`）、Sakana 的 Fugu Max（`fugu-max`，订阅）和 Fugu Max（`fugu-max-payg`，按量付费）、XAI Grok 4.7（`grok-4.7`）：每个 API 密钥一个。添加角色时，从最先找到的密钥的模型中选择（只有 Sakana 的按量付费密钥时：Fugu Max）。更新不会更改已安装的 models.json 中的标记。

### 4.10 `maxTokens`

一次生成的最大输出 token 数。整数 512–131072，默认 8192。对于有 `contextWindowTokens` 的模型，加上 1024 后达到 `contextWindowTokens` 的值会被拒绝（将没有留给输入的空间）。

这不是上下文窗口。超过服务商真实限制的值，也无法超过该限制。

附带的值（按服务商；因为把思考计入输出的模型在 8192 时可能在回答中途被截断）：

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

您自己的 `models.json` 中的值保持不变（0.8 用户的数据只通过迁移工具更改）。

### 4.11 `contextWindowTokens`

模型的上下文窗口，用于决定 Yaori 放入多少输入（角色卡、Active Context、Recent Episodic、LongMemory、知识、对话）。它不发送给 API。整数 2048–2000000。

- 省略时，预算计算按 **65536** token 处理。
- 输入预算取路线中最小模型的“上限的 80%”和“上限 − 输出上限 − 1024”中较小的一个。
- 因此，比真实值大的值可能会使备用模型的输入溢出。超过输入预算时角色仍然会发言，不会报错：角色卡、规则、Acquired Identity、说话对象和最新消息始终完整给出，对话和记忆在能放下的范围内给出，放不下的记忆会以一条记录为单位整条省略（使用指南中的“用本地 LLM 生成角色的发言”）。值太小则留给记忆的空间更少。

### 4.12 `idleTimeoutSeconds`

API 没有任何数据到达时等待的秒数。1 以上的整数，无上限，默认 900（比计时器的 2147483 秒更长的值也会等待那么久）。附带的值为 900 秒（Sakana Fugu Ultra 为 1800 秒）。放弃的调用所花的费用和电力会被浪费，因此不要设得太短。

每当有数据到达时都会重新计时，因此它是**沉默的上限**，而不是整个请求的上限。设得太短时，长时间思考的模型容易超时。

对于本地 AI 模型（`provider` `local`），请求在负载均衡器队列中等待的时间不计入；已停止或无法连接的服务器会结束调用，而不会等待这么久（15 秒内没有任何数据到达时会询问服务器，连续三次在 5 秒内没有回答就结束；最短约 40 秒）。负载均衡器自身 10 分钟的限制不适用于角色的调用，因此超过 600 秒的值会按设置使用。

## 5. `temperature`

```json
"temperature": 1
```

可以写入 0 到 2 的数值，但**可以写入和会被发送是两回事。**

| 服务商／模型 | `temperature` |
|---|---|
| Meta（Muse Spark） | 发送 |
| GPT 6 Sol | 仅在推理实际关闭时（`effort: none`）发送 |
| GPT 6.1 Sol | 错误 |
| 其他 OpenAI | 不发送 |
| Claude Opus 5.6、Opus 5.5、Sonnet 5.6、Sonnet 5.5 | 错误 |
| 其他 Anthropic | 不发送 |
| Grok 4.3、Grok 4.7 | 错误 |
| Claude Haiku 5.5、Gemini 4 Carbon、Muse Wonder | 错误 |
| Sakana | 不发送 |
| Gemini | 不发送 |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

两者都是可选的。`"reasoning": {}` 与省略 `reasoning` 相同（未指定）。

- `enabled`：true / false
- `effort`：`none` `minimal` `low` `medium` `high` `xhigh` `max` 七个值之一

**并非每个模型都接受全部七个值。** 见第 7. 节。

## 7. 各模型的推理

### 7.1 GPT 6 Sol（`apiModel: gpt-6-sol`）

- `effort`：`none` `low` `medium` `high` `xhigh` `max`（不能用 `minimal`）
- `enabled: false` 作为 `effort: none` 发送。没有 `effort` 的 `enabled: true` 为 `medium`。没有 `reasoning` 时，适用服务商的默认值（medium）。
- `{ "enabled": false, "effort": "high" }` 和 `{ "enabled": true, "effort": "none" }` 是错误。
- `temperature` 仅在 `effort: none` 时发送。
- `verbosity` 只对此模型有效（8.）。

### 7.2 GPT 6.1 Sol（`apiModel: gpt-6.1-sol`）

- `effort`：`low` `medium` `high` `xhigh` `max`（不能用 `none` 或 `minimal`）
- `enabled: false` 和 `temperature` 是错误。

### 7.3 其他 OpenAI（GPT 6.2 Astra、6.2 Sol、6 Astra、Terra、Luna、GPT 5.x 等）

GPT 6.3 Astra（`gpt-6.3-astra`）、GPT 6.2 Astra、6.2 Sol（`gpt-6.2-astra`、`gpt-6.2-sol`）和 GPT 6 Astra 的 `effort` 只接受 `low` `medium` `high` `xhigh` `max`（`none` 和 `minimal` 是错误）；`temperature` 和 `enabled` 是错误。

七个值都可以写入，但只发送 `effort`，形式为 `"reasoning": { "effort": "..." }`。`enabled` 不使用。模型是否接受该值取决于模型。

### 7.4 Claude Opus 5.6、Sonnet 5.6、Opus 5.5（`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`）

- `effort`：`low` `medium` `high` `xhigh` `max`
- 思考始终开启。`enabled: false` 和 `temperature` 是错误。
- `enabled: true` 作为 Anthropic 的自适应思考（adaptive thinking）发送，`effort` 作为 `output_config.effort` 发送。

### 7.5 Claude Sonnet 5.5（`apiModel: claude-sonnet-5-5`）

- `effort`：`low` `medium` `high` `xhigh` `max`
- `temperature` 是错误。
- 使用 `enabled: false` 时，采用 `between_tools` 思考，只允许 `low` `medium` `high`（`xhigh` 和 `max` 是错误）。

### 7.6 其他 Anthropic（Claude Fable 5.2、Fable 5.1、Fable 5、Opus 5、Opus 4.x 等）

`enabled` 作为 `thinking.type` 发送（true：`adaptive`，false：`disabled`），`effort` 作为 `output_config.effort` 发送。模型不支持的组合可能会被服务商拒绝。以下内容依据官方规格在启动时检查：

- Claude Fable 5.2（附带）、Fable 5.1、Fable 5：自适应思考始终开启，因此 `enabled: false` 是错误。`effort` 为 `low` `medium` `high` `xhigh` `max`。`temperature` 是错误。
- Claude Opus 5：`enabled: false` 与 `effort` `xhigh` 或 `max` 组合时是错误（对这种组合 API 返回 400）。
- Claude Haiku 4.5（`apiModel: claude-haiku-4-5`）：不在附带的 `models.json` 中（其官方退役时间为 2026-10-15 或之后）。如果在您自己的 `models.json` 中写入它，检查如下：手动扩展思考的模型（`thinking.type: "enabled"` 加 `budget_tokens`），不是自适应的，也没有 `output_config.effort`。没有实现思考预算，因此 `enabled: true` 和 `effort` 是错误（`enabled: false` 或省略）。其上下文窗口为 200K。
- Claude Opus 4.8 的轻量条目 `claude-opus-4-8-aux`（代替 Claude Haiku 4.5 的 Claude 4.x 的 `auxModel`）：`apiModel` 与普通的 `claude-opus-4-8` 相同，`selectable: false`（不作为角色的模型出现在选项中；排除依靠 `models.json` 中的 `selectable`，而不是代码），`maxTokens` 8192，`"reasoning": { "enabled": false, "effort": "low" }`（思考关闭，最低强度）。它是 `claude-opus-4-8` 和 `claude-opus-4-7` 的 `auxModel`，也是 `claude-haiku-5-5` 的第一个 `fallback`。它按 Opus 4.8 计价（每 MTok $5 / $25），因此内部处理的费用比 Haiku 4.5（$1 / $5）高。

### 7.7 Sakana Fugu（`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`）

- `effort`：只能是 `high` `xhigh` `max`（官方：`high` 和 `xhigh`；`max` 被接受并按 `xhigh` 处理；所有 Fugu 都以相同方式检查）
- 只发送 `"reasoning": { "effort": "..." }`。没有 `enabled`；写入它是错误。

### 7.8 Sakana Namazu（`apiModel: sakana-namazu`）

- 思考默认开启。用 `enabled`（true / false）切换，作为 `"chat_template_kwargs": { "thinking": true|false }` 发送。`effort` 不在官方规格中，因此写入它是错误。
- `max_output_tokens`（`maxTokens`）包括思考 token（官方默认值为 65,536）。附带的 `maxTokens` 为 32768（4.10）。
- 上下文窗口为 256K（附带的 `contextWindowTokens` 为 256000）。
- 连续对话：官方规格说明该 API 是无状态的，上一个响应的 `output`（包括已执行的网页搜索的 `namazu_encrypted_content`）原样追加到下一个请求的 `input` 中。对于发言（发言本身和草稿改写；不包括 SpeechIntent 和记忆生成），角色在内存中保留该聊天最后完成的 `output`，并把它放在下一个发言请求的 `input` 前面。每个聊天只保留最新的响应，仅限同一个 `apiModel`，并且只在角色进程运行期间保留（不写入文件；重新启动后的第一次发言不带它）。请求失败会丢弃保留的输出，下一个请求从头开始。最多保留 64 个聊天（最旧的先被丢弃），一个条目最多 2 MiB（超过时记录日志且不重放）。Fugu 和其他服务商不受影响。

### 7.9 Gemini

作为 `thinkingConfig.thinkingLevel` 发送；接受的值因模型而异（官方的思考级别）：

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite（`gemini-3.1-flash-lite`）不在附带的 `models.json` 中（备用列表中写的是 Gemini 3.5 Flash-Lite；其官方停止时间为 2027-05-07 或之后）。如果在您自己的 `models.json` 中写入它，适用上述检查。

其他任何值（`none`、`xhigh`、`max`，或不支持时的 `minimal`）都是启动错误。没有 `effort` 时不发送 `thinkingConfig`，适用模型的默认级别。`enabled` 不使用。

没有 `thinkingLevel` 字段（它是错误）。请使用 `reasoning.effort`。

### 7.10 Meta（Muse Spark 1.3、1.2）

- 通常使用 Chat Completions，`effort` 作为 `reasoning_effort` 发送。
- 网页搜索时使用 Responses，形式为 `"reasoning": { "effort": "..." }`。此时不允许 `none`，`max` 只能用于 Muse Spark 1.3。
- 两种情况都发送 `temperature`。`enabled` 不使用。

`medium` 是有效的，但 Yaori 在一个回合中会多次调用模型（SpeechIntent 和发言等），因此等待时间会累加。如果重视快速回答，请从 `"reasoning": {}`（未指定）开始，需要时再尝试 `low` 等。

### 7.11 xAI（Grok 4.3、Grok 4.7；新的服务商）

- Grok 4.3（`apiModel: grok-4.3`）`effort`：`none` `low` `medium` `high` `xhigh`
- Grok 4.7（`apiModel: grok-4.7`）`effort`：`low` `medium` `high` `xhigh`
- `enabled` 和 `temperature` 是错误。
- 只发送 `"reasoning": { "effort": "..." }`。

### 7.12 Claude Haiku 5.5（`apiModel: claude-haiku-5-5`）

- `effort`：`low` `medium` `high` `xhigh` `max`（附带：`low`）
- 自适应思考默认开启。`enabled: false` 和 `temperature` 是错误。
- 思考计入输出上限，因此 `maxTokens` 为 32768。
- 它是 Claude 5 及之后（Fable 5.2、Fable 5.1、Fable 5、Opus 5.6、Opus 5.5、Sonnet 5.6、Sonnet 5.5、Opus 5）的 `auxModel`。无法使用时，它自己的 `fallback` 转到 `claude-opus-4-8-aux`（7.6）。

### 7.13 Gemini 4 Carbon（`apiModel: gemini-4-carbon`）

- `effort`：只能是 `low` `medium` `high`（作为 `thinkingLevel` 发送）
- API 会忽略 `temperature`，因此写入它是错误。`enabled` 不使用。
- 附带的 `maxTokens` 为 32768（思考计入输出，因此 8192 可能会截断复杂的回答）。
- **Gemini 4 Hydrogen**（`apiModel: gemini-4-hydrogen`）相同，`effort` 为 `low` `medium` `high` `xhigh`。
- **Gemini 4 Neon**（`apiModel: gemini-4-neon`）与 Hydrogen 相同。
- **Gemini Helium**（`apiModel: gemini-helium`）相同，`effort` 为 `minimal` `low` `medium` `high` `xhigh`。

### 7.14 Muse Wonder（`apiModel: muse-wonder-1.0`）

- `effort`：`minimal` `low` `medium` `high` `xhigh` `max`（没有 `none`；网页搜索时也可用 `max`）
- 尚未确认其是否支持 `temperature`，因此写入它是错误。
- 附带的是 `"reasoning": {}`（交给模型）。费用约为 Muse Spark 1.3 的四倍。
- **Muse Ember**（`apiModel: muse-ember-1.0`）相同（`effort` 为 `minimal` 到 `max`，没有 `none`，`temperature` 是错误）。不指定强度时 API 以 `max` 思考，因此附带 `"effort": "low"`。Meta 模型的 Aux（`auxModel`）是 Muse Ember（约为 Muse Spark 价格的十分之一）。

### 7.15 本地 LLM（`provider: local`）

- 发言模型也可以使用本地 LLM，网页搜索也可以用本地 LLM。以 OpenAI 的 Chat Completions 形式回答的服务器（Ollama、llama.cpp 的服务器、vLLM 等）可以成为角色的 AI 模型。
- `baseUrl`：服务器的 /v1 URL（单个 GPU 上的随附模型为 llama-server：`http://<address of that PC>:8096/v1`；Ollama：`http://<address of that PC>:11434/v1`）。没有它时，该模型未登记，不调用就被跳过（与没有 API 密钥的模型相同）。角色的“编辑”和 Akane Chat 设置中的默认 AI 模型会以“（未设置 URL）”显示它：选择它，然后在［高级设置］中输入 URL。
- `searchUrl`：用于网页搜索的 SearXNG 的 URL（`http://<address of that PC>:8888`）。本地 LLM 有可搜索的地方时会获得搜索工具 `web_search`；它调用该工具时，角色进行搜索并返回结果（默认每个回答最多 4 次搜索，可在角色的“认知·记忆”的“每次发言的搜索次数”中改为 1 到 20 次；更多结果放不进模型的上下文（`contextWindowTokens`）时，就在此停止搜索，用已找到的内容回答；取前 5 条；来源附在回答之后）。搜索的地方：`searchUrl` 的 SearXNG，没有时为使用角色的 API 密钥“Brave Search（网页搜索）”（`BRAVE_SEARCH_API_KEY`）的 Brave Search API。两者都没有时不搜索。`setup-searxng` 会安装 SearXNG（开启 json 格式）。
- `apiKeyEnv`：可选，只用于要求密钥的服务器（没有它时查找 `LOCAL_LLM_API_KEY`，没有也会调用）。
- `reasoning`：只能用 `enabled`。`false` 关闭思考（发送 `reasoning_effort: "none"` 和 `chat_template_kwargs.enable_thinking: false`）。`effort` 是错误。`temperature` 为 0 到 2；`verbosity` 是错误。
- 附带两个（都未登记）：`local-qwen3.5-35b-a3b`（Qwen3.5 35B-A3B (local)，`qwen3.5:35b-a3b`）和 `local-qwen3.5-27b`（Qwen3.5 27B (local)，`qwen3.5:27b`）。各自是自己的 Aux 模型，`maxTokens` 8192，`contextWindowTokens` 32768，`idleTimeoutSeconds` 300，`reasoning.enabled` false，`fallback` 与其他模型一样包含所有服务商（没有密钥的会被跳过；要避免使用云端，请在［高级设置］中删除备用）。
- Gemma 4 12B 的两个：`local-gemma4-12b`（Gemma 4 12B (local)，`gemma4:12b`）和其 Aux `local-gemma4-12b-aux`（Gemma 4 12B (local, aux)，`selectable: false`）。在各自的［高级设置］中设置 URL。多个 GPU 通过负载均衡器的一个 URL 使用（“添加本地 AI 模型”在多个 GPU 上安装设置时；`…:11434/v1`），因此两者设置相同的 URL（只有 Aux 在单独的服务器上运行时才设置不同的 URL）。
- Qwen3.5 9B 的两个：`local-qwen3.5-9b`（Qwen3.5 9B (local)，`qwen3.5:9b`）和其 Aux `local-qwen3.5-9b-aux`（Qwen3.5 9B (local, aux)，`selectable: false`）。适用于 11 到 12 GB 的 GPU。用法与 Gemma 4 12B 相同（使用 `--multi-gpu` 时，两者都用负载均衡器的一个 URL）。
- 要安装到此 PC（或局域网内的其他 PC），请使用 Yaori 设置页面上的“添加本地 AI 模型”：单个 GPU 上的随附模型由 llama.cpp 的 llama-server 运行（端口 8096，上下文长度 32768）；装到每个 GPU 上的模型和非随附的候选由 Ollama 运行，并保持上下文长度（端口 11434，`OLLAMA_CONTEXT_LENGTH`，默认 32768）。使用其他模型时，添加一个在 `apiModel` 中写入该模型名称的条目。

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Mistral AI 的模型。在 `https://api.mistral.ai/v1/chat/completions` 调用，使用“API 密钥”中 Mistral AI 一行的密钥（`MISTRAL_API_KEY`）。Mistral 是法国公司；对话发送到 Mistral 的服务器。
- Mistral Large 4（`apiModel: mistral-large-4`）`effort`：`low` `medium` `high`（附带：`medium`）。只发送 `reasoning_effort`。
- Mistral Small 4（`apiModel: mistral-small-2603`）`effort`：`none` `high`（附带：`none`）。只发送 `reasoning_effort`。
- `enabled` 和 `temperature` 是错误。
- 能读取图片（`vision: true`）。只有当角色有 Brave Search API 密钥时才进行网页搜索，使用与本地 LLM 相同的工具（`web_search`）。
- 附带两个：`mistral-large-4`（Aux 模型是 `mistral-small-4`，`contextWindowTokens` 1048576）和 `mistral-small-4`（`apiModel: mistral-small-2603`；自己的 Aux 模型就是它自己，`contextWindowTokens` 256000）；两者的 `maxTokens` 都是 16384。

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- DeepSeek 的模型。在 `https://api.deepseek.com/chat/completions` 调用，使用“API 密钥”中 DeepSeek 一行的密钥（`DEEPSEEK_API_KEY`）。DeepSeek 是中国公司；对话发送到 DeepSeek 的服务器。
- DeepSeek V4 Pro（`apiModel: deepseek-v4-pro`）和 DeepSeek V4.1 Flash（`apiModel: deepseek-flash`）的 `effort`：`none` `low` `high` `max`（附带：`high`；`none` 不思考）。只发送 `reasoning_effort`。
- `enabled` 和 `temperature` 是错误。
- Flash 能读取图片（`vision: true`）；Pro 只读文字。只有当角色有 Brave Search API 密钥时才进行网页搜索，使用与本地 LLM 相同的工具（`web_search`）。
- 附带两个：`deepseek-v4-pro`（Aux 模型是 `deepseek-flash`）和 `deepseek-flash`（自己的 Aux 模型就是它自己），`maxTokens` 16384，`contextWindowTokens` 1048576。

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Moonshot AI 的 Kimi 模型。在 `https://api.moonshot.ai/v1/chat/completions` 调用，使用“API 密钥”中 Moonshot AI Kimi 一行的密钥（`MOONSHOT_API_KEY`）。Moonshot AI 是中国公司；对话发送到 Moonshot AI 的服务器。
- Kimi K3.1 Pro（`apiModel: kimi-k3.1-pro`）总是思考。`effort`：`low` `high` `max`（附带：`high`）。只发送 `reasoning_effort`。
- Kimi K3.2 Flash（`apiModel: kimi-k3.2-flash`）也总是思考。`effort`：`low` `medium` `high` `xhigh` `max`（附带：`high`）。这一范围写在该模型条目的 `capabilities`（7.19）中。
- 写入 `enabled` 和 `temperature` 会报错。
- 两者都可读取图像（`vision: true`）。仅当角色有 Brave Search 的 API 密钥时，用与本地 LLM 相同的工具（`web_search`）进行网页搜索。
- 附带两个：`kimi-k3.1-pro` 和 `kimi-k3.2-flash`（Aux 均为自身），`maxTokens` 16384，`contextWindowTokens` 1048576。

### 7.19 模型条目声明的可接受设置（`capabilities`）

- 对于产品的表（7.1～7.18）没有列出的新模型，可以在该模型条目的 `capabilities` 中写出它接受的设置。写了的模型，“详细设置”用这些值代替产品的表提供选项，启动检查和发送的请求也按这些值检查（超出的值为错误）。附带的 Kimi K3.2 Flash（7.18）也用这种形式写出其范围。
- 写法：`{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`。四项都要写。`effortsWhenDisabled`、`effortsWhenEnabled`（`efforts` 的一部分）可选，是关闭或开启思考时的级别。
- 只能写该公司请求会发送的设置：`reasoningEnabled` 用于 `anthropic`、`sakana`，`temperature: true` 用于 `meta`；`verbosity` 对所有公司都为空（`[]`）。`efforts` 所有公司都可写。`local` 和 `router` 不能写（错误）。
- 形式不对的 `capabilities`（未知字段、未知级别、重复的值、不能写的设置）是启动错误。
- 更新（update）会把产品附带模型的 `capabilities` 设为产品的值（产品条目没有则删除，与 `pricing` 相同）。您添加的模型保留自己的 `capabilities`。

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high` 之一，**仅用于 GPT 6 Sol**。在其他任何模型上都是启动错误。作为 OpenAI Responses API 的 `"text": { "verbosity": "..." }` 发送。

## 9. Embedding 模型（`embeddingModels` 和各模型的 `embedding`）

用于回想长期记忆和研究记忆的 Embedding 模型。它们列在 `embeddingModels` 中，**每个 AI 模型用 `embedding` 指定自己使用的模型**（与 Aux 模型一样，是 AI 模型的属性）。角色使用其 AI 模型的这些模型，备用模型回答期间也不会更改。指定的（勾选的）模型无论如何都会使用；未指定的绝不会使用（主要是为了计费）。`settings.json` 中没有 `longMemory` 和 `semanticKnowledge` 部分（有它们时角色无法启动）。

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

| 字段 | 含义 |
|---|---|
| `id` | 必需。1-80 个字母、数字、`.`、`_`、`-`；在列表中不重复 |
| `label` | 必需。显示的名称（1-120 个字符） |
| `provider` | 必需。`openai` / `google` / `openai-compatible`（本地 LLM 等 OpenAI 兼容服务器）/ `sparse`（稀疏嵌入的服务器，关键词的键；服务器响应 POST `/embed_sparse`；没有 `size` 和 `dimensions`）/ `router`（OpenAI 兼容路由器的 Embedding 模型：`baseUrl` 是路由器的 URL，`apiKeyEnv` 是 `ROUTER_API_KEY`；由路由器的窗口写入；角色像询问 OpenAI 兼容服务器一样询问 `<baseUrl>/embeddings`；它不是本地服务器，因此本地的默认值不会选择它） |
| `model` | 必需。1-160 个字符 |
| `size` | 可选。模型生成的维数（显示用；整数 1-65536） |
| `dimensions` | 请求的维数（整数 1-65536）。Google Gemini 必需；OpenAI、本地和路由器的模型只在写入时发送 |
| `baseUrl` | 到 `/v1` 为止的 URL（http 或 https）。openai 的默认值为 `https://api.openai.com/v1`。本地模型写入后即为“已登记”（可用）。google 不可用。`router` 必需（路由器的 URL） |
| `apiKeyEnv` | 默认值：openai 为 `OPENAI_API_KEY`，google 为 `GEMINI_API_KEY`，router 为 `ROUTER_API_KEY`（路由器的窗口写入该路由器密钥的名称：`ROUTER_2_API_KEY` …）。本地模型可选 |
| `pricing` | 可选。每 1M token 的美元价格（`usdPer1MTokens`，输出为 0；见下文“pricing”），用于 AI Model Activity 使用量 CSV 中的费用 |
| `recallFloor` | 可选。回想的下限（0 到 1）：此模型给出的相似度达到此值的记忆和知识成为其候选（没有达到的时，从其一半开始）。未写入时：dense（`openai`、`google`、`openai-compatible`、`router`）为 0.22，`sparse` 为 0（稀疏分数是共有 token 权重乘积之和，而不是相似度，因此大于 0 的都是候选）。各模型给出相似度的方式不同，因此各有各的值。也可以在界面上维数旁边更改 |
| `dense` | 可选。仅限 `sparse` 模型（布尔值）。为 `true` 时，在同一个请求中向其服务器请求稠密向量；它与权重存储在同一行中，回想时按排名合并权重的列表和稠密向量的列表。更改后会重新生成记忆和知识。`false` 按写入的保留（更新只添加未写入的内容）。界面上：高级设置中的“也使用稠密向量（dense）” |
| `denseRecallFloor` | 可选。仅限 `sparse` 模型（0 到 1）。稠密列表的下限；省略时为 0.22 |
| `vision` | 可选。仅限 `google` 或 `openai-compatible` 模型（true 或 false）。为 `true` 时，该模型还会为 Character 记住的图片（在其聊天中粘贴的 PNG）生成向量；它们与文字处于同一空间，因此可以按图片所显示的内容找到图片。省略时仅限文字 |
| `visionLimits` | 可选，仅在 `vision` 为 `true` 时。交给模型的最大图片（写法同下文“visionLimits”；Google 模型只受 `maxBytes` 限制）。更大的图片在发送前会保持比例整体缩小。随附的两个 Google 模型的 `maxBytes` 为 14000000，两个 Qwen3-VL-Embedding 模型为 `patchSide` 32、`maxPatches` 1800（该模型的最大图片） |
| `inputFormat` | 可选。仅限 `openai-compatible` 模型。`qwen3-vl-embedding`：每段文字和每张图片都按 Qwen3-VL-Embedding 自己的格式（带指令 "Represent the user's input." 的聊天模板）写好后发送，因为 llama.cpp 的 llama-server 会把收到的内容原样交给模型。图片以部件组成的对象发送，PNG 为 data URL（`{"content": [...]}`），每张一个向量。省略时文字原样发送 |

随附的列表（`embeddingModels`）中可选的模型如下：OpenAI text-embedding-3-small、OpenAI text-embedding-3-large、Google gemini-embedding-2、Qwen3-Embedding 0.6B、Qwen3-Embedding 4B、Qwen3-Embedding 8B、BGE-M3 sparse、Qwen3-VL-Embedding 2B、Qwen3-VL-Embedding 8B。首先是这些：OpenAI 的 `text-embedding-3-small`（1536）和 `text-embedding-3-large`（3072），Google 的 `gemini-embedding-2` 的 1536 维和 3072 维，以及本地的 Qwen3-Embedding 0.6B（1024）、4B（2560）和 8B（4096）（Ollama 的模型名称；写入 `baseUrl` 前不可用。要在此 PC 上用 Ollama 运行，请在设置页面的“添加本地 AI 模型”的“Embedding”中安装设置（它会安装 Ollama、下载模型、确认 URL `http://127.0.0.1:11434/v1` 并设置）。在局域网内的其他 PC 上运行 Ollama 时：在那台 PC 的窗口中勾选“供局域网内的其他 PC 使用。”，在 Yaori 所在 PC 的“添加本地 AI 模型”的［本地服务器／其他 PC］中输入其地址并点击［确认连接］，`baseUrl` 为 `http://<that PC's address>:11434/v1`）。可以添加任意数量的本地 LLM。本地模型的维数（`dimensions`）也可以在界面上输入。下限（`recallFloor`）这些附带的都是 0.22。另外还有 `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}`（关键词的键；写入您准备的服务器的 `baseUrl` 后即可使用；“添加本地 AI 模型”的“Embedding”中的 BGE-M3 会在此 PC 上安装一个（该界面运行 `setup-bge-m3-sparse`）；永远不会成为默认，只在勾选时使用；附带时还带有 `"dense": true, "denseRecallFloor": 0.22`，使用 BGE-M3 同一次计算得到的稀疏权重和稠密向量（不使用 ColBERT）；`sparse` 模型的 `recallFloor` 未写入时为 0）。本地 Qwen3-VL-Embedding 条目 2B（`qwen3-vl-embedding-2b`，2048）和 8B（`qwen3-vl-embedding-8b`，4096）（下限 0.22），随附 `"vision": true` 和 `"inputFormat": "qwen3-vl-embedding"`（图片和文字在同一空间）。它们运行在 llama.cpp 的 llama-server 上，而不是 Ollama，在写入 `baseUrl` 之前不能使用：“添加本地 AI 模型”的“Embedding”中的“图片 Embedding（Qwen3-VL-Embedding）”会在本机安装其中一个（下载 llama.cpp（版本：使用指南的“GPU 版与 CPU 版”），以及模型的 GGUF 和图像部分，2B 约 2.7 GB、8B 约 9.2 GB，在 `http://127.0.0.1:8095/v1` 启动服务器，之后由 start-all 启动，并完成设置）。

**各 AI 模型的 `embedding`**：列表中 ID 的数组（每个一次）。有多个时，各自生成自己的向量，回想时同时用全部搜索（任何一个找到即回想；时间和费用随数量增加）。各模型的结果（各自按自己的下限截取）与关键词搜索（BM25）的结果按排名（RRF）合并，而不是按相似度。`[]` 表示不使用任何模型（只用文本搜索）。**没有它时，使用默认值**：

1. 同一公司的 1536 维模型（OpenAI 的 AI 模型：`openai-3-small`；Google 的 AI 模型：`gemini-1536`；路由器的 AI 模型：已知为 1536 维的路由器 Embedding 模型（`dimensions`，没有时 `size`，为 1536；列表中的第一个））
2. 否则为已登记的本地 LLM（有 `baseUrl` 的本地条目；列表中的第一个）
3. 否则为已登记 API 密钥的公司的 1536 维模型（OpenAI，然后 Google）

默认值不保存，而是在使用时决定。没有可用模型期间只使用文本搜索，之后保存的密钥会立即被使用。Anthropic、Sakana、xAI 和 Meta 在这里没有 Embedding 模型（它们的默认值为 2 或 3）。

向量按种类、模型和请求的维数分别保存：换用其他模型时，之前的向量会保留，改回时不会重新生成。更改后，会依次生成新模型的向量。通常在 Akane Chat 中角色“编辑”的高级设置底部选择模型（“Embedding 模型”：“使用默认”，或取消勾选后，使用列表的复选框和本地 LLM 的登记）。

**Embedding 的失败**：设置了 API 密钥但嵌入失败时（无效的密钥、限制、服务故障），会记录 `[ERROR] [Embedding] ...`（只显示密钥的最后 4 个字符；相同的失败每小时最多一次）。在此期间，记忆搜索继续使用文本搜索。绝不会切换到其他模型。5 分钟内没有回答的模型会被放弃并视为失败。

## 10. 按服务商的速查表

| 服务商／模型 | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | 仅在关闭时 | 使用 | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | 错误 | false 是错误 | low/medium/high/xhigh/max | 错误 |
| 其他 OpenAI | 不发送 | 不使用 | 取决于 API | 错误 |
| Claude Opus 5.6、Sonnet 5.6、Opus 5.5 | 错误 | false 是错误 | low/medium/high/xhigh/max | 错误 |
| Claude Sonnet 5.5 | 错误 | 使用 | low/medium/high/xhigh/max（false 时 low/medium/high） | 错误 |
| Claude Fable 5.2、Fable 5.1、Fable 5 | 错误 | false 是错误 | low/medium/high/xhigh/max | 错误 |
| Claude Opus 5 | 错误 | false 不能与 xhigh/max 一起 | low/medium/high/xhigh/max | 错误 |
| Claude Haiku 4.5（不在附带的 models.json 中） | 不发送 | true 是错误 | 错误（没有 effort） | 错误 |
| 其他 Anthropic | 不发送 | 作为 thinking.type 发送 | 取决于 API | 错误 |
| Fugu（所有模型） | 不发送 | 错误 | high/xhigh/max | 错误 |
| Namazu | 不发送 | chat_template_kwargs.thinking | 错误（没有 effort） | 错误 |
| Gemini | 不发送（Gemini 4：错误） | 错误 | 因模型而异（7.9；省略：默认） | 错误 |
| Meta（Muse Spark） | 发送 | 不使用 | 取决于 API（Responses：没有 none，max 仅 1.3） | 错误 |
| Grok 4.3 | 错误 | 错误 | none/low/medium/high/xhigh | 错误 |
| Grok 4.7 | 错误 | 错误 | low/medium/high/xhigh | 错误 |
| Mistral Large 4 | 错误 | 错误 | low/medium/high | 错误 |
| Mistral Small 4 | 错误 | 错误 | none/high | 错误 |
| DeepSeek V4 Pro | 错误 | 错误 | none/low/high/max | 错误 |
| DeepSeek V4.1 Flash | 错误 | 错误 | none/low/high/max | 错误 |
| Kimi K3.1 Pro | 错误 | 错误 | low/high/max | 错误 |
| Kimi K3.2 Flash | 错误 | 错误 | low/medium/high/xhigh/max | 错误 |
| Claude Haiku 5.5 | 错误 | false 是错误 | low/medium/high/xhigh/max | 错误 |
| Gemini 4 Carbon | 错误 | 错误 | low/medium/high | 错误 |
| Muse Wonder、Muse Ember | 错误 | 错误 | minimal 到 max（没有 none） | 错误 |
| Gemini 4 Hydrogen | 错误 | 错误 | low/medium/high/xhigh | 错误 |
| Gemini 4 Neon | 错误 | 错误 | low/medium/high/xhigh | 错误 |
| Gemini Helium | 错误 | 错误 | minimal/low/medium/high/xhigh | 错误 |

## 11. 模板

### 11.1 不使用推理的对话模型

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

## 12. 添加新模型

1. 选择服务商（第 3. 节的八个之一）。
2. 在服务商的模型列表中确认官方的 API 模型 ID。
3. 为 Yaori 选择一个唯一的 `id`。
4. 在 `apiModel` 中写入 API 的官方 ID。
5. 在 `auxModel` 中写入 Aux 模型，即同一服务商的轻量模型（或模型本身）。
6. 选择 API 密钥的变量（使用标准名称时，会使用在 Akane Chat 的“API 密钥”中输入的 API 密钥）。
7. 把 `maxTokens` 设为模型的最大输出，把 `contextWindowTokens` 设为其真实的上下文窗口。
8. 确认它接受哪些推理的值。用于日常对话时，不要提高到超过需要。
9. 明确列出 `fallback` 的模型。
10. 只在希望角色可以选择它时设为 `selectable: true`；要让它成为新角色的初始模型，设为 `defaultCharacterModel: true`。
11. 把相同的定义放入使用它的角色和 IC-Source 的 `config\models.json` 中。
12. 重新启动这些角色，在 `console.txt` 和“最近的错误”中确认有没有错误。
13. 在 AI Model Activity 中确认实际使用的模型、备用和响应时间。

## 13. 常见错误

### 13.1 以为 `id` 和 `apiModel` 相同

它们不同。`id` 是 Yaori 自己的名称；`apiModel` 是 API 的官方名称。

### 13.2 把上下文窗口写进 `maxTokens`

不对。`maxTokens` 是输出上限；`contextWindowTokens` 是输入和输出合计的上限。

### 13.3 以为备用的备用会被使用

不会。备用只是写在第一个模型中的那一层。`auxModel` 也只有一层。

### 13.4 在 `auxModel` 中写入其他服务商的模型

这是错误。`auxModel` 必须是同一服务商的模型。

### 13.5 以为 `selectable: false` 会停用模型

不会。它只是从选项中去掉；它仍然可以作为备用目标或 `auxModel`。要完全停止，请使用 `disabledProviders`。

### 13.6 以为 `reasoning.effort` 的七个值在任何地方都有效

并非如此。通用的值是并集；请在第 7. 节确认各模型的限制。

### 13.7 以为 `none` 会关闭 Gemini 的思考

不会。Gemini 不能写 `none`：写了角色就无法启动。可以写入的值见 7.9。

### 13.8 只编辑 IC-Source 的 `models.json`

已有的角色不会改变。角色使用其自己文件夹中的 `config\models.json`。

### 13.9 写入 `thinkingLevel` 或 `together`

两者都不被接受；都是启动错误。更新工具不会修复它们；请手动删除。

## 14. `models.json` 不设置的内容

- 角色使用的 AI 模型（角色卡的 `model`，在“添加角色”、Heaven's Door 或 Akane Chat 的编辑界面中选择）
- “默认 AI 模型”（Akane Chat 的设置，作为 `defaultModel` 保存在 `config\settings.json` 中；当角色自己的 AI 模型没有 API 密钥或属于已关闭的服务商时代替使用）
- 网页搜索的开／关（角色卡的设置）
- Active Context 的条数等认知设置，以及人类／义体／仿生人（角色卡）
- 对话 API 的 URL，或未知的服务商

## 15. 实际使用时的思路

`models.json` 不只是模型的列表，而是每个角色的**模型路由表**。最重要的六个字段：

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

对于新模型，先在 reasoning 为空的状态下确认普通对话可以进行，然后只在需要时提高 reasoning；这样更容易区分问题。

对于日常对话，最高的推理并不总是最好。一个回合会多次调用模型（SpeechIntent → 发言等），因此每次调用的思考时间会在对话中累加。轻量的内部任务交给 `auxModel`，因此那里选择快速的模型比较好。

## 16. 值的参考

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

## 17. 最后

本手册中的“可以设置”区分三个层次：

1. **Yaori 是否在 `models.json` 中接受它**（启动时的检查）
2. **Yaori 是否实际把它放进 API 请求**（对各服务商的发送方式）
3. **服务商／模型是否接受该值**（API 自身的规格）

添加或更改模型时，把这三者分开考虑，更容易区分设置上的错误。

## 18. 图像生成模型（`imageModels`）

角色可以在发言中请求作画的图像生成模型（使用指南中的“PNG 图像”）。这是与对话模型（`models`）分开的列表，**可选**。附带的 models.json 中有 OpenAI、Google、xAI 和 Meta 的 23 个条目（见下表）。角色在 Heaven's Door 的编辑界面或 Gold Experience 的创建界面中，在 AI 模型的高级设置（Embedding 模型的下一行）中选择其中一个作为“图像模型”（角色卡的 `imageModel`；选择“（无）”时不作画）。新角色的默认值是此列表中 `provider` 与其 AI 模型的 `provider` 相同的**第一个**条目（附带的列表从新到旧排列；添加条目时，请把想作为默认的放在最前面）。没有该 `provider` 的条目时（Anthropic、Sakana），或因缺少密钥而没有可选条目时，不选择任何模型。在 Akane Chat 设置的高级设置中选择的图像模型会写入 IC-Source 的 `config/settings.json` 的 `defaultImageModel`，新角色以它开始（“应用到所有角色”也会分发）。所选 ID 不在此列表中时，是该角色的启动错误。

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| 字段 | 必需 | 类型／范围 | 默认值 |
|---|---|---|---|
| `id` | 是 | 字母、数字、`.` `_` `-`，1–80 个字符，唯一（独立的命名空间，与对话模型的 `id` 分开） | — |
| `label` | 是 | 1–120 个字符（界面上显示的名称） | — |
| `provider` | 是 | `openai` / `google` / `xai` / `meta` / `local` / `router`（OpenAI 兼容路由器的图像模型；由路由器的窗口写入） | — |
| `model` | 是 | 1–160 个字符；发送给服务的模型名称 | — |
| `apiKeyEnv` | 否 | `^[A-Z][A-Z0-9_]{1,79}$`；local 只在写入时作为 Bearer 令牌发送 | openai `OPENAI_API_KEY`、google `GEMINI_API_KEY`、xai `XAI_API_KEY`, meta `META_API_KEY`、router `ROUTER_API_KEY`、local 无 |
| `baseUrl` | local 和 router 必需，google 不可用 | OpenAI 兼容的 `/v1` URL（http 或 https；末尾的 `/` 会被去掉） | openai `https://api.openai.com/v1`、xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | 否 | `WIDTHxHEIGHT`（各 64–2048，例如 `1024x1024`；设置了 `bestSize` 时在其面积内，各 64–4096） | `1024x1024` |
| `bestSize` | 否（仅 `local`） | `WIDTHxHEIGHT`（各 64–4096）：该模型最擅长的尺寸（图像服务器在 `/health` 中告知的值，由设置界面的“确认连接”填入；也可以手动写入）。作画的最大尺寸；设置界面不提供更大的尺寸 | 无（每边最多 2048） |
| `promptStyle` | 否 | `danbooru-tags`（读取英文的 Danbooru 标签）或 `tags-and-text`（标签和句子）；角色按此方式书写画面的描述（对于图像服务器目录中的模型，由“确认连接”填入） | （无：句子） |
| `comment` | 否 | 何时使用该模型（“用于动漫风格的图”“用于照片”等）。一行，最多 200 个字符。角色作画时，据此在其 AI 模型的图像模型和图像模型的备用中选择（在图像模型的［高级设置］中写入） | （无：按模型名称选择） |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | 否 | 1 以上的整数，无上限；等待一张图的最长时间 | 1800（local：7200） |
| `pricing` | 否 | 每 1M token 的美元价格（`usdPer1MTokens`：文本输入，图像输出；见下文“pricing”），用于 AI Model Activity 使用量 CSV 中的费用（xAI 和 Meta 按张计价，没有） | 无（无费用） |
| `referenceStrength` | 否（仅 `local`） | 大于 0，最大 1：在参考图像上重画的程度（图像服务器的 `strength`；云端模型不可用） | 无（图像服务器自己的 0.7） |
| `drawing` | 否（仅 `local`） | 作画方式（AI 模型［高级设置］中的图像服务器部分）：`steps`（1–150）、`cfgScale`（0–30）、`seed`（0 以上的整数；没有时每次画不同的图）、`negativePrompt`（任意长度）。各项可选；没有时：图像服务器自己的设置。聊天的［🎨］可以只对一张图更改它们 | 无 |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | 名称 | provider | 发送的模型名称 |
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

所有条目的 `size` 都是 `1024x1024`，`timeoutSeconds` 都是 1800。与对话模型一样，**只有 API 密钥在 `.env`（或环境变量）中的条目才会出现在选项中**（`disabledProviders` 中的服务商不会；本地模型需要其 `baseUrl`）。

调用方式（`src/image-generation.ts`）：
- `openai` 和 `local`：`POST {baseUrl}/images/generations`（OpenAI Images API 的形式：`model`、`prompt`、`n: 1`、`size`；`output_format: "png"`；本地模型同时带有 `response_format: "b64_json"`）。回答中的 `data[0].b64_json` 被当作 PNG。
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`：Interactions API（`POST https://generativelanguage.googleapis.com/v1beta/interactions`，`response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`，头部 `x-goog-api-key`）。回答中的 `output_image.data` 被当作 PNG。`size` 作为宽高比（1:1、3:2、2:3、16:9、9:16、4:3、3:4 等中最接近的）和分辨率（长边 1024 以内为 `1K`，超过为 `2K`）发送。
- `xai`：`POST {baseUrl}/images/generations`（`model`、`prompt`、`n: 1`、`aspect_ratio`、`resolution`（`1k`/`2k`）、`response_format: "b64_json"`）。xAI 回答 JPEG，产品自己将其解码为 PNG（`src/jpeg-image.ts`）。
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`：在条目的 `baseUrl`（路由器的 URL）上使用 OpenAI 的 `POST {baseUrl}/images/generations`（有参考图像时为 `/images/edits`），使用该路由器的密钥（条目的 `apiKeyEnv`；第一个路由器为 `ROUTER_API_KEY`）。OpenAI 的 GPT 图像模型（名称中有 `gpt-image` 或 `chatgpt-image`，像 `openai/gpt-image-2` 那样带前缀也算）带 `output_format: "png"`，其他模型带 `response_format: "b64_json"`（要求以 base64 回答；以链接回答的图不会被读取）。没有 `bestSize`、`referenceStrength` 和 `drawing`。在路由器的窗口中确认并保存（使用指南，“OpenAI 兼容路由器”）。
- 参考图像（给图像生成专用角色的，以及角色给出的；最多 3 张，PNG 或 JPEG）：`openai` 和 `local` 为 `POST {baseUrl}/images/edits`（JSON，`images: [{ image_url: <data URL> }]`；`openai` 带 `size` `auto`，`local` 不带 `size`：图像服务器按第一张图的形状作画）。`google`：在 `input` 的文本之后，每张图一个 `{ type: "image", mime_type, data }`，没有 `aspect_ratio`（按第一张图的形状）。`xai`：`POST {baseUrl}/images/edits`（一张时为 `image: { type: "image_url", url }`，多张时为 `images`；没有 `aspect_ratio`）。 `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- 既不是 PNG 也不是 JPEG 的回答、无法读取的 JPEG、超过 `timeoutSeconds` 的等待（对于本地图像服务器，是在这么长的时间内没有任何进展时；在其队列中的等待不计入，步骤仍在进行的图不会被中断；已停止或无法连接的服务器会结束调用，而不会等待这么久）以及 HTTP 错误，都是该张图的失败（发言在没有图的情况下进行，进程日志中记录 `image.failed`；不会尝试其他模型）。API 密钥按与对话模型相同的顺序从 `.env` 读取（`apiKeyEnv`）。
- 生成的 PNG 带有由图像模型生成的注记（tEXt 的 `Software` 和 `Comment`）。

本地图像服务器的安装设置在使用指南的“本地服务器的准备”（“添加本地 AI 模型”）中说明。安装设置好的服务器与其他本地 LLM 一样，在 **AI 模型的高级设置**中登记到 Yaori（设置的高级设置写入 IC-Source 的此文件；角色的“编辑”和 Heaven's Door 写入在该角色下次启动时应用的请求）。在 Embedding 模型下方的“图像服务器（本地）”中：输入 URL（`http://<server>:8070/v1`）并点击确认连接，模型名称会被填入（尺寸需要输入，最大为该模型最擅长的尺寸 `bestSize`）。手动把 `local` 条目写入此文件也可以。有负载均衡器的 PC 的图像服务器 URL 为 `http://<server>:11434/yaori-images/v1`（经由负载均衡器）；“添加本地 AI 模型”中的［确认连接］会输入适合该 PC 的 URL。

## pricing

`pricing` 属于产品（用户不编辑它）。更新会把已安装的 models.json 中相同 ID 条目的 `pricing` 设为产品的值（条目的其余部分仍是用户的）。附带的价格列表以一个没有结束时间的计价期间结尾（只有促销的话，促销结束后就没有价格了；有测试监视这一点）。所有期间都已结束的价格，在下拉菜单中显示其最后的价格。

在 AI 模型下拉菜单中显示的价格。写入其中一个或两个（其他名称会使启动停止）。

- `usdPer1MTokens`：按量付费，每 1M token 的美元价格。期间的数组（1 到 8 个）。每个期间有 `input` 和 `output`（0 以上的数值；两者都有或都没有）以及 `until`（期间结束的时间；ISO 8601）。只有最后一个期间没有 `until`。显示包含当前时间的第一个期间。没有 `input` 和 `output` 的期间不显示价格（例如按底层模型价格计费的促销）。
- `subscriptionUsdPerMonth`：固定费用（订阅），每月的范围 `[least, most]`（美元，least ≤ most）。
- `usdPerImage`（图像模型）：每张图的价格，`[least, most]` 美元（因质量而异；例如 xAI Grok Imagine Image 2.0：`[0.04, 0.06]`）。

示例：`"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

下拉菜单显示“名称 - 输入 $x / 输出 $y”（按量付费）或“名称 - 月费 $a ～ $b”（固定费用）；没有价格的模型显示“名称 - 价格未知”，路由器和本地模型只显示名称（Sakana 的两种合同为“名称 - 按量付费”“名称 - 包月订阅”）。`imageModels` 和 `embeddingModels` 也接受 `pricing`（只有 `usdPer1MTokens`）：不在下拉菜单中显示，用于 AI Model Activity 使用量 CSV 中的 `paygCostUsd`（固定费用的模型按同一厂商、同名的按量付费模型计价）。

## visionLimits

交给能查看图像的模型（`vision: true`）的图像的上限。更大的图像会保持形状整体缩小（绝不裁剪；按面积平均缩小，因此细线和小字会保留）。在上限以内的图像按发送时的字节原样交给模型。写入一个或多个。

- `maxSide`：最长边（像素，64 到 65535）。
- `patchSide` 和 `maxPatches`：覆盖图像的 `patchSide` 像素正方形的最大数量（⌈宽/patchSide⌉ × ⌈高/patchSide⌉）。两者一起写入（1 到 1024，1 到 10000000）。
- `maxBytes`：PNG 文件的最大字节数（65536 到 1000000000）。厂商限制的是 base64 文本时，写入其 3/4。

附带的值（于 2026-11-14 在各厂商的文档中确认）：Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}`（Claude Opus 4.6、Opus 4.5 和 Sonnet 4.6 为标准分辨率，`{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`），OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}`（GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`），Google `{maxSide: 3072, maxBytes: 14000000}`，xAI `{maxBytes: 20971520}`，local `{maxSide: 2048}`。
