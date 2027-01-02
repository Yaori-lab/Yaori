# `models.json` 설정 매뉴얼

대상 버전: Yaori(가칭), 옛 이름 AkaneChat v0.9.104.7

## 0. 시작하기 전에: 화면에서 설정하기

> **기본 설정은 제품의 화면에서 할 수 있습니다(1.1). 화면에서 설정하기를 권장합니다.**
>
> **`models.json`에 잘못된 설정을 하면 제품이 오류로 시작하지 못할 수 있습니다(예: 그 캐릭터가 시작하지 않습니다).**

이 문서는 `config\models.json`에서 무엇을 설정할 수 있는지, Yaori가 어떤 값을 받아들이는지, 프로바이더와 모델마다 실제로 어떤 파라미터가 전송되는지, 그리고 폴백과 API 키가 어떻게 정해지는지를 설명합니다.

> 중요: `models.json`이 받아들이는 값이 반드시 API가 받아들이는 값은 아닙니다. 공통 설정은 여러 프로바이더를 합친 상위 집합이므로, 프로바이더와 모델마다의 제한을 반드시 확인하세요.

## 1. 파일 위치와 변경이 반영되는 시점

**캐릭터마다** 따로 있습니다(Akane Chat의 설정이 아닙니다).

| 파일 | 역할 |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | 그 캐릭터가 실제로 사용하는 것 |
| `independent-character-source\config\models.json` (IC-Source) | 새 캐릭터의 원형. Akane Chat의 "기본 AI 모델"도 여기에서 고릅니다 |

- 캐릭터는 시작할 때 이 파일을 읽습니다. 편집한 뒤에는 **그 캐릭터를 다시 시작**하세요(`stop-all.cmd` → `start-all.cmd`도 됩니다).
- 모든 캐릭터를 똑같이 바꾸려면 IC-Source와 모든 캐릭터를 편집하세요.
- 파일은 엄격하게 검사됩니다. 알 수 없는 필드나 범위를 벗어난 값이 있으면 그 캐릭터는 시작하지 않습니다(오류는 `console.txt`와 "최근 오류"에 나옵니다).
- 업데이트 도구(deploy)는 설치된 값과 사용자가 추가한 모델을 유지하면서 릴리스의 `models.json`을 병합합니다.
  - `models` 목록: 릴리스에도 들어 있는 모델은 사용자의 값과 사용자가 그 모델에 추가한 키(예: `temperature`)를 그대로 두고, 릴리스에서 새로 생긴 키만 추가합니다. 아무것도 지우거나 바꾸지 않습니다. 사용자가 추가한 모델은 유지됩니다. 릴리스에서 새로 생긴 모델은 추가됩니다(새 AI 모델은 자주 나오므로, 릴리스마다 새 모델이 들어간 `models.json`을 함께 제공합니다).
  - `models` 목록 이외의 모든 것(`disabledProviders`, Embedding 등): 릴리스에 더 이상 없는 키는 지우고, 새 키는 추가합니다. 병합 뒤의 복구나, 바뀐 동봉 값의 재작성은 없습니다. 릴리스가 더 이상 지원하지 않는 프로바이더·필드·모델이 남아 있으면 업데이트는 프로그램을 바꾸기 전에 멈추고 이유를 표시합니다(아무것도 바꾸지 않습니다). `models.json`을 고친 뒤 다시 업데이트하세요.

### 1.1 화면에서 편집하기

손으로 편집하면 캐릭터가 시작하지 못할 수 있으므로, Akane Chat의 설정에서 편집할 수 있습니다.

- "기본 AI 모델" 옆의 **[고급 설정]**: IC-Source(새 캐릭터의 원형)에 있는 기본 AI 모델의 항목을 편집합니다. "모든 캐릭터에 설정"은 이 설정을 모든 캐릭터에도 넘기며, **다음 시작부터** 사용됩니다.
- 편집할 수 있는 것: `reasoning`(`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **모델이 허용하는 값(5.~8.의 규칙) 중 실제로 전송되는 것만 선택지로 나옵니다.** 파일 전체가 캐릭터 시작 때와 같은 검사를 통과할 때만 저장됩니다(통과하지 못하면 이유를 표시하고 파일은 바뀌지 않습니다).
- Akane Chat 캐릭터 "편집"의 **[고급 설정]**: 그 캐릭터 자신의 `models.json`에서 선택한 모델의 항목을 편집합니다. 캐릭터가 직접 저장하며, **다음 시작부터** 사용됩니다(실행 중에는 `models.json`을 쓰지 않고, 설정은 그 폴더의 `character-pending-model-entry.json`에서 기다립니다. 여러 모델이 기다릴 수 있으며, 다음 시작 때 함께 검사되어 적용됩니다).
- **Aux 모델의 [고급 설정]**: 대화상자의 Aux 모델 오른쪽 버튼으로 그 Aux 모델의 항목도 편집합니다. 캐릭터의 AI 모델이 될 수 없는 모델(`selectable: false`)도 Aux 모델로 고를 수 있습니다. 기본 AI 모델의 "모든 캐릭터에 설정"은 Aux 모델의 설정도 함께 넘깁니다.
- Heaven's Door 편집 화면의 **[고급 설정]**: Akane Chat 캐릭터 "편집"과 같습니다(책으로 만든 캐릭터는 다음 시작 때 적용되는 요청에 저장됩니다. Heaven's Door는 `models.json`을 쓰지 않습니다).
- 캐릭터 추가의 **[고급 설정]**: 원형(IC-Source)의 설정에서 시작합니다. 저장한 설정은 화면이 보관하고 생성과 함께 넘어갑니다(새 캐릭터의 요청으로 놓이며, 첫 시작 때 적용됩니다). 원형의 `models.json`은 바뀌지 않습니다.

## 2. 전체 구조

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

| 필드 | 형식 | 의미 |
|---|---|---|
| `version` | 숫자 | `1`만 |
| `disabledProviders` | string[] | 통째로 끈 프로바이더(선택) |
| `embeddingModels` | object[] | Embedding 모델 목록(필수. → 9.) |
| `imageModels` | object[] | 이미지 생성 모델 목록(선택. → 18.) |
| `models` | object[] | 대화에 쓰는 모델 |

## 3. `disabledProviders`

다음 11개 값을 받아들입니다(`local`은 로컬 LLM, `router`는 OpenAI 호환 라우터).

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

예:

```json
"disabledProviders": ["sakana", "xai"]
```

끈 프로바이더의 모델은:

- 캐릭터의 AI 모델이나 Akane Chat의 "기본 AI 모델"로 선택지에 나오지 않습니다.
- 대화의 폴백과 내부 인지(SpeechIntent, Active Context, Recent Episodic, LongMemory, ...)에서 빠집니다.
- 요청하기 전에 건너뛰므로 기다리지 않습니다.

모델 정의 자체는 남습니다.

## 4. 모델의 필드

다음 25개 필드만 받아들입니다. 그 밖의 필드(`thinkingLevel` 포함)는 오류입니다.

| 필드 | 필수 | 형식 / 범위 | 기본값 |
|---|---|---|---|
| `id` | 예 | 영문자·숫자·`.` `_` `-` 1~80자. 중복 불가 | — |
| `label` | 예 | 1~120자 | — |
| `provider` | 예 | 3.의 8개 중 하나 | — |
| `apiModel` | 예 | 1~160자 | — |
| `auxModel` | 예 | 같은 프로바이더 모델의 `id` | — |
| `deliberationModel` | 아니요 | 같은 프로바이더 모델의 `id`(마음속 회의 뒤에 답을 쓰는 숙고 모델. 1단계만. → 4.5. 동봉된 OpenAI·Anthropic·Meta·xAI·DeepSeek의 AI 모델에는 자사의 최상위 모델을 적는다) | 그 AI 모델 자신 |
| `apiKeyEnv` | Sakana와 local 외에는 예 | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`. local: `LOCAL_LLM_API_KEY`(없어도 호출합니다) |
| `fallback` | 예 | 모델 `id`의 배열(비어 있어도 됨) | — |
| `selectable` | 아니요 | true / false | true |
| `defaultCharacterModel` | 아니요 | true / false | 없음 |
| `maxTokens` | 아니요 | 정수 512~131072 | 8192 |
| `contextWindowTokens` | 아니요 | 정수 2048~2000000 | 예산 계산에는 65536 |
| `vision` | 아니요 | `true`만. 모델이 이미지를 봅니다: USER의 최신 PNG를 넘깁니다(어느 프로바이더의 모델이든. 모델이 이미지를 다룰 수 있는지는 사용자가 확인하고 적습니다. 이미지를 읽는 동봉 모델(모든 Sakana 모델과 Muse Spark 1.2·1.3 포함)은 켜져 있으며, [고급 설정]의 "이미지 보기(vision)"로 전환합니다) | 없음(보지 않음) |
| `visionLimits` | 아니요 | 넘기는 이미지의 최대 크기(아래 "visionLimits"). `vision`이 꺼져 있는 동안은 사용하지 않음 | 없음(이미지를 그대로 넘깁니다. 디코더에도 상한이 없습니다) |
| `idleTimeoutSeconds` | 아니요 | 1 이상의 정수. 상한 없음 | 900 |
| `temperature` | 아니요 | 숫자 0~2 | 없음 |
| `reasoning` | 아니요 | `{ "enabled": bool, "effort": … }` | 없음 |
| `verbosity` | 아니요 | low / medium / high(GPT 6 Sol만) | 없음 |
| `embedding` | 아니요 | `embeddingModels`의 `id` 배열(→ 9. 동봉된 OpenAI·Google AI 모델은 `auxModel` 옆에 자기 회사의 1536차원 모델을 적어 둡니다. 다른 모델은 생략되어 있으며, 기본값은 키와 등록된 로컬 서버에 따라 정해집니다) | 기본값(9.) |
| `baseUrl` | local만, 아니요 | OpenAI 호환 서버의 /v1 URL(→ 7.15) | 없음(미등록) |
| `searchUrl` | local만, 아니요 | 웹 검색용 SearXNG의 URL(→ 7.15) | 없음("Brave Search" API 키가 있으면 그것으로 검색, 없으면 검색하지 않음) |
| `imageModel` | 아니요 | `imageModels`의 `id`(이 AI 모델 세트의 이미지 모델. 동봉된 OpenAI·Google·xAI AI 모델은 `auxModel` 옆에 자기 회사의 첫 번째 모델을 적어 둡니다) | `provider`가 같은 `imageModels`의 첫 번째(local: 첫 번째 로컬 이미지 서버. 없으면 그리지 않음) |
| `pricing` | 아니요 | 드롭다운에 표시하는 요금(아래 "pricing"). 없으면 "요금 알 수 없음"으로 표시 |
| `capabilities` | 아니요 | 모델이 받는 설정(사고 단계, 사고 켜기·끄기, `temperature`, `verbosity`). 쓰면 제품 자체의 표 대신 이 값을 사용(→ 7.19) | 없음(제품의 표) |
| `imageFallback` | 아니요 | `imageModels`의 `id` 배열(이미지 모델로 그리지 못했을 때 위에서부터 시도하는 이미지 모델. 각 `id`는 한 번씩. 빈 배열은 폴백 없음. API 키가 없는 클라우드 모델, URL이 없는 로컬 모델은 건너뜀. 제거한 로컬 이미지 서버는 배열에서 빠짐) | 기본 순서: 모든 로컬 이미지 서버(`imageModels`의 순서대로), 그다음 OpenAI·Google·xAI·Meta의 `imageModels` 중 첫 번째(최신) |
| `custom` | 아니요 | `true`(그 밖의 값은 없음). [고급 설정]에서 다른 이름으로 저장한 사용자 지정 AI 모델. `label`은 다른 AI 모델과 겹치지 않음. 삭제할 수 있음 | 없음 |

### 4.1 `id`

Yaori 자체의 모델 ID입니다. 캐릭터 카드의 `model`, `fallback`, `auxModel`, "기본 AI 모델", 로그, AI Model Activity에서 사용합니다.

`id`는 API에 보내는 모델 이름이 아닙니다. `"id": "namazu"`에 `"apiModel": "sakana-namazu"`도 괜찮습니다. 같은 `apiModel`을 여러 `id`로 등록할 수 있습니다(예: 같은 Fugu를 구독 API 키용 `fugu`와 종량제 API 키용 `fugu-payg`로).

`id`를 바꿀 때는 그것을 참조하는 캐릭터 카드의 `model`과 다른 모델의 `fallback`, `auxModel`도 바꾸세요.

### 4.2 `label`

화면과 로그에 표시되는 이름입니다. API에는 영향을 주지 않습니다. 여러 모델이 같은 라벨을 써도 됩니다.

### 4.3 `provider`

어떤 API 방식을 쓸지입니다. 단순한 라벨이 아니라 엔드포인트, 요청 형식, API 키의 표준 이름, reasoning을 보내는 방법, 웹 검색 방식을 정합니다.

따라서 `models.json`만으로는 알 수 없는 프로바이더나 임의의 엔드포인트(URL)를 추가할 수 없습니다.

| provider | 엔드포인트 |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions`(웹 검색할 때는 `/v1/responses`) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions`(로컬 LLM. URL은 항목의 `baseUrl`. → 7.15) |
| `router` | `{baseUrl}/chat/completions`(OpenAI 호환 라우터. URL은 항목의 `baseUrl`(라우터의 URL), 키는 그 라우터의 키(첫 번째 `ROUTER_API_KEY`, 두 번째 `ROUTER_2_API_KEY` …: 항목의 `apiKeyEnv`). "API 키/로컬 LLM 설정"의 "OpenAI 호환 라우터" 창이 선택한 모델마다 사용자 지정 AI 모델을 하나씩 씁니다. `searchUrl` 없음) |

### 4.4 `apiModel`

프로바이더의 API에 실제로 보내는 모델 ID입니다.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

공식 모델 ID가 틀리면 API 키가 올발라도 `404 Model not found` 등이 됩니다. 모델을 추가할 때는 프로바이더의 모델 목록에서 실제 API 모델 ID를 확인하세요.

### 4.5 `auxModel`

가벼운 내부 인지에 쓰는 Aux 모델의 `id`입니다. 다음 작업은 AI 모델이 아니라 `auxModel`을 사용합니다:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- **같은 프로바이더**의 모델이어야 합니다(그렇지 않으면 오류). 모델이 자기 자신을 지정해도 됩니다.
- 한 단계만 따라갑니다(`auxModel`의 `auxModel`은 사용하지 않습니다).
- Aux 모델의 경로는 Aux 모델 자신의 `fallback`입니다.

### 4.6 `apiKeyEnv`

이 모델이 API 키로 우선 사용하는 환경 변수입니다. 첫 글자는 영어 대문자, 그다음은 영어 대문자·숫자·`_`(2~80자).

| provider | 표준 변수 |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY`(구독) / `NAMAZU_API_KEY`(종량제) |
| `router` | `ROUTER_API_KEY`(창이 쓰는 항목은 `apiKeyEnv`에 이것을 적습니다. 다음 라우터들은 `ROUTER_2_API_KEY` …이며, 라우터 모델의 키는 그 이름으로만 찾습니다. 다른 라우터의 키는 절대 사용하지 않습니다) |

Akane Chat 메뉴의 "API 키"에 입력한 API 키는 IC-Source와 모든 캐릭터의 `.env`에 쓰입니다. Sakana는 구독(`SAKANA_API_KEY`)과 종량제(`NAMAZU_API_KEY`)의 두 항목이 있습니다.

**찾는 순서**는 이용 가이드의 "API 키 설정"과 같습니다(이 네 단계뿐): 1. 캐릭터ID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. 캐릭터ID_표준 이름 → 4. 표준 이름(각 이름은 한 번씩). ID가 `chara-1`인 캐릭터의 경우(ID는 대문자로 바뀌고 `-`는 `_`가 됩니다):

`apiKeyEnv`가 표준 이름과 다를 때(예: `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

`apiKeyEnv`가 표준 이름 그 자체이거나 생략되었을 때(Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana의 종량제 API 키는 별개입니다**: `"provider": "sakana"`에 `"apiKeyEnv": "NAMAZU_API_KEY"`이면 표준 이름도 `NAMAZU_API_KEY`이므로 `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY`만 찾고, 구독의 `SAKANA_API_KEY`는 **절대** 사용하지 않습니다(그래서 다른 계약으로 요금이 청구되지 않습니다). 그 밖의 Sakana `apiKeyEnv`에서는 표준 이름이 `SAKANA_API_KEY`입니다.

`apiKeyEnv`를 생략할 수 있는 것은 Sakana뿐입니다(`SAKANA_API_KEY`). 다른 프로바이더에서 생략하면 캐릭터, Akane Chat의 "기본 AI 모델", Heaven's Door, 캐릭터 추가 모두에서 똑같이 오류입니다(프로바이더에서 이름을 추측하지 않습니다). 빈 값과 `PASTE_KEY_HERE`는 키로 취급하지 않습니다.

사용할 수 있는 API 키가 없는 모델은 요청을 보내지 않고 바로 다음 폴백으로 넘어갑니다.

### 4.7 `fallback`

처음 모델을 사용할 수 없을 때 대신 사용하는 모델들이며, 우선순위 순서입니다.

**폴백은 한 단계뿐입니다.** A의 `fallback`에 B가 있고 B의 `fallback`에 C가 있어도, A를 쓰는 캐릭터는 C까지 가지 않습니다.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- 모든 ID는 `models`에 있어야 합니다.
- 여러 번 적은 ID는 적은 횟수만큼, 적은 순서대로 시도합니다(반복을 하나로 합치지 않습니다). 자주 실패하는 모델을 연달아 여러 번 적으면 다음으로 넘어가기 전에 몇 번 시도합니다(Gemini는 세 번 실패하고 네 번째나 다섯 번째에 답하는 일이 있습니다).
- AI 서비스가 사용 중인 API 키의 무료 등급으로는 한 번도 쓸 수 없다고 답한 모델은 약 1시간 동안 순서의 맨 뒤로 갑니다. 그것이 처음 모델이고 그 `auxModel`이 `fallback`에 있으면 `auxModel`을 먼저 시도합니다.
- `selectable: false`인 모델도 폴백 대상이 될 수 있습니다.
- `disabledProviders`의 모델은 보내기 전에 제거됩니다.
- 처음 모델 자신을 적으면 경로 안에서 다시 시도합니다(사실상 재시도).

다음으로 넘어가는 주된 이유:

- API 키 없음
- 네트워크 장애. HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- 데이터 없음의 시간 제한(`idleTimeoutSeconds`)
- 깨지거나 빈 응답(먼저 같은 모델로 최대 세 번 재시도. Gemini는 한 번)

프로바이더의 안전 정책에 의한 차단(HTTP 451 등)은 대화에서 다른 모델로 우회하지 않습니다. 기억 생성처럼 발화가 되지 않는 내부 처리만 다음 모델로 넘어갑니다.

### 4.8 `selectable`

모델을 캐릭터의 AI 모델("캐릭터 추가", Heaven's Door, Akane Chat의 편집 화면)과 "기본 AI 모델"의 선택지로 내놓을지입니다. 생략하면 `true`입니다.

드롭다운은 `models`의 순서를 따릅니다(이름 순이 아님). 동봉된 models.json은 정렬되어 있고(제조사별, 최신·상위 순), 선택지에 나오지 않는 항목은 같은 계열 옆에 있습니다. [고급 설정]에서 만든 사용자 지정 AI 모델은 원래 모델(`provider`, `apiModel`, `apiKeyEnv`가 같은 첫 번째 비사용자 지정 모델) 바로 뒤에 만든 순서대로 옵니다. `fugu-ultra`(Sakana Fugu Ultra)도 선택지에 나옵니다.

`false`는 모델을 끄지 않습니다. 여전히 폴백 대상, `auxModel`, 이미 그 모델을 쓰는 캐릭터의 모델이 될 수 있습니다.

다음을 모두 만족하면 선택지에 나옵니다:

1. `selectable`이 `false`가 아님
2. 프로바이더가 `disabledProviders`에 없음
3. 그 캐릭터(또는 IC-Source)에 사용할 수 있는 API 키가 있음

### 4.9 `defaultCharacterModel`(신규)

새 캐릭터의 초기 AI 모델을 표시합니다.

- Akane Chat의 "기본 AI 모델" 설정이 선택되어 있고 사용할 수 있으면 그것이 초기 모델입니다.
- 그렇지 않으면 사용할 수 있는 모델 중 `models.json`에서 먼저 나오는 프로바이더를 고르고, 그 프로바이더에서 `defaultCharacterModel: true`인 첫 번째 모델(없으면 첫 번째 모델)이 초기 모델입니다.

여러 모델이 `true`여도 됩니다(순서로 정해집니다).

동봉된 표시: ChatGPT 5.6 Sol(`gpt-5.6-sol`), Claude Sonnet 5.5(`claude-sonnet-5-5`), Gemini 4 Neon(`gemini-4-neon`), Muse Spark 1.2(`muse-spark-1.2`), Sakana는 Fugu Max(`fugu-max`, 구독)와 Fugu Max(`fugu-max-payg`, 종량제), XAI Grok 4.7(`grok-4.7`): API 키마다 하나입니다. 캐릭터를 추가할 때는 처음 찾은 키의 모델 중에서 고릅니다(Sakana 종량제 키만 있으면 Fugu Max). 업데이트는 설치된 models.json의 표시를 바꾸지 않습니다.

### 4.10 `maxTokens`

한 번 생성할 때의 최대 출력 토큰 수입니다. 정수 512~131072, 기본값 8192. `contextWindowTokens`가 있는 모델에서는 1024를 더해 `contextWindowTokens`에 이르는 값은 거부됩니다(입력할 여지가 남지 않습니다).

컨텍스트 윈도가 아닙니다. 프로바이더의 실제 상한보다 큰 값을 적어도 그 상한을 넘을 수는 없습니다.

동봉된 값(프로바이더별. 사고를 출력에 포함해 세는 모델은 8192에서 답 도중에 끊길 수 있기 때문입니다):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

사용자 자신의 `models.json`에 있는 값은 그대로입니다(0.8 사용자의 데이터는 이전 도구로만 바뀝니다).

### 4.11 `contextWindowTokens`

모델의 컨텍스트 윈도이며, Yaori가 입력(캐릭터 카드, Active Context, Recent Episodic, LongMemory, 지식, 대화)을 얼마나 넣을지 정하는 데 씁니다. API에는 보내지 않습니다. 정수 2048~2000000.

- 생략하면 예산 계산에 **65536** 토큰을 가정합니다.
- 입력 예산은 경로에서 가장 작은 모델의 "상한의 80%"와 "상한 − 출력 상한 − 1024" 중 작은 쪽입니다.
- 따라서 실제보다 큰 값은 폴백 모델에서 입력이 넘칠 수 있습니다. 입력 예산을 넘어도 캐릭터는 오류 없이 말합니다. 캐릭터 카드, 규칙, 획득 자기인식, 말을 건 상대, 최신 메시지는 항상 통째로 넘기고, 대화와 기억은 들어가는 만큼 넘기며, 들어가지 않는 기억은 한 건씩 통째로 뺍니다(이용 가이드의 "캐릭터의 발화를 로컬 LLM으로"). 값이 너무 작으면 기억이 들어갈 자리가 줄어듭니다.

### 4.12 `idleTimeoutSeconds`

API에서 아무것도 오지 않는 상태를 몇 초까지 기다릴지입니다. 1 이상의 정수, 상한 없음, 기본값 900(타이머의 최장인 2147483초를 넘는 값은 그 길이까지 기다립니다). 동봉된 값은 900초(Sakana Fugu Ultra는 1800초)입니다. 중단한 호출의 요금과 전력은 낭비되므로 너무 짧게 하지 마세요.

데이터가 올 때마다 다시 시작되므로, 요청 전체의 제한이 아니라 **침묵의 제한**입니다. 오래 생각하는 모델은 너무 짧으면 쉽게 타임아웃됩니다.

로컬 AI 모델(`provider` `local`)에서는 요청이 로드 밸런서의 대기열에서 기다리는 시간은 세지 않고, 멈췄거나 연결되지 않는 서버는 이만큼 기다리지 않고 호출을 끝냅니다(15초 동안 아무것도 오지 않으면 서버에 묻고, 5초 안에 답이 없는 질문이 세 번 이어지면 끝냅니다. 최소 약 40초). 로드 밸런서 자체의 10분 제한은 캐릭터의 호출에는 적용되지 않으므로, 600초보다 긴 값도 설정한 대로 사용됩니다.

## 5. `temperature`

```json
"temperature": 1
```

0부터 2까지의 숫자를 적을 수 있지만, **적을 수 있는 것과 전송되는 것은 다릅니다.**

| 프로바이더 / 모델 | `temperature` |
|---|---|
| Meta (Muse Spark) | 전송 |
| GPT 6 Sol | reasoning이 사실상 꺼져 있을 때(`effort: none`)만 전송 |
| GPT 6.1 Sol | 오류 |
| 그 밖의 OpenAI | 전송하지 않음 |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | 오류 |
| 그 밖의 Anthropic | 전송하지 않음 |
| Grok 4.3, Grok 4.7 | 오류 |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | 오류 |
| Sakana | 전송하지 않음 |
| Gemini | 전송하지 않음 |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

둘 다 선택입니다. `"reasoning": {}`는 `reasoning`을 생략한 것(지정 없음)과 같습니다.

- `enabled`: true / false
- `effort`: `none` `minimal` `low` `medium` `high` `xhigh` `max`의 7개 값 중 하나

**모든 모델이 7개 모두를 받아들이지는 않습니다.** 7.을 보세요.

## 7. 모델별 reasoning

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max`(`minimal`은 불가)
- `enabled: false`는 `effort: none`으로 전송합니다. `effort` 없는 `enabled: true`는 `medium`입니다. `reasoning`이 없으면 프로바이더의 기본값(medium)이 적용됩니다.
- `{ "enabled": false, "effort": "high" }`와 `{ "enabled": true, "effort": "none" }`은 오류입니다.
- `temperature`는 `effort: none`일 때만 전송합니다.
- `verbosity`는 이 모델에서만 동작합니다(8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max`(`none`, `minimal`은 불가)
- `enabled: false`와 `temperature`는 오류입니다.

### 7.3 그 밖의 OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra(`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol(`gpt-6.2-astra`, `gpt-6.2-sol`), GPT 6 Astra는 `effort` `low` `medium` `high` `xhigh` `max`만 받아들입니다(`none`과 `minimal`은 오류). `temperature`와 `enabled`는 오류입니다.

7개 값 모두 적을 수 있지만, 전송하는 것은 `effort`뿐이며 `"reasoning": { "effort": "..." }`로 보냅니다. `enabled`는 사용하지 않습니다. 모델이 그 값을 받아들일지는 모델에 따라 다릅니다.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- 사고는 항상 켜져 있습니다. `enabled: false`와 `temperature`는 오류입니다.
- `enabled: true`는 Anthropic의 adaptive thinking으로, `effort`는 `output_config.effort`로 전송합니다.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature`는 오류입니다.
- `enabled: false`이면 `between_tools` 사고를 사용하며, `low` `medium` `high`만 허용됩니다(`xhigh`와 `max`는 오류).

### 7.6 그 밖의 Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled`는 `thinking.type`(true: `adaptive`, false: `disabled`)으로, `effort`는 `output_config.effort`로 전송합니다. 모델이 지원하지 않는 조합은 프로바이더가 거부할 수 있습니다. 시작할 때 공식 사양에 따라 다음을 검사합니다:

- Claude Fable 5.2(동봉), Fable 5.1, Fable 5: adaptive thinking이 항상 켜져 있으므로 `enabled: false`는 오류입니다. `effort`는 `low` `medium` `high` `xhigh` `max`. `temperature`는 오류입니다.
- Claude Opus 5: `effort`가 `xhigh` 또는 `max`일 때 `enabled: false`는 오류입니다(그 조합에 API가 400을 반환합니다).
- Claude Haiku 4.5(`apiModel: claude-haiku-4-5`): 동봉된 `models.json`에는 없습니다(공식 은퇴는 2026-10-15 이후). 자신의 `models.json`에 적으면 검사는 다음과 같습니다: 수동 extended thinking 모델(`budget_tokens`와 함께 `thinking.type: "enabled"`)이며 adaptive가 아니고 `output_config.effort`도 없습니다. 사고 예산은 구현되어 있지 않으므로 `enabled: true`와 `effort`는 오류입니다(`enabled: false` 또는 생략). 컨텍스트 윈도는 200K입니다.
- Claude Opus 4.8의 가벼운 항목 `claude-opus-4-8-aux`(Claude Haiku 4.5 대신 쓰는 Claude 4.x의 `auxModel`): 일반 `claude-opus-4-8`과 같은 `apiModel`, `selectable: false`(캐릭터의 모델로 선택지에 나오지 않음. 제외하는 것은 코드가 아니라 `models.json`의 `selectable`), `maxTokens` 8192, `"reasoning": { "enabled": false, "effort": "low" }`(사고 끔, 가장 낮은 강도). `claude-opus-4-8`과 `claude-opus-4-7`의 `auxModel`이며 `claude-haiku-5-5`의 첫 번째 `fallback`입니다. 요금은 Opus 4.8($5 / $25 per MTok)이므로 내부 작업은 Haiku 4.5($1 / $5)보다 비쌉니다.

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: `high` `xhigh` `max`만(공식은 `high`와 `xhigh`. `max`는 받아들여 `xhigh`로 취급합니다. 모든 Fugu를 같은 방식으로 검사합니다)
- `"reasoning": { "effort": "..." }`만 전송합니다. `enabled`는 없으며, 적으면 오류입니다.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- 사고는 기본으로 켜져 있습니다. `enabled`(true / false)로 전환하며, `"chat_template_kwargs": { "thinking": true|false }`로 전송합니다. `effort`는 공식 사양에 없으므로 적으면 오류입니다.
- `max_output_tokens`(`maxTokens`)에는 사고 토큰이 포함됩니다(공식 기본값은 65,536). 동봉된 `maxTokens`는 32768입니다(4.10).
- 컨텍스트 윈도는 256K입니다(동봉된 `contextWindowTokens`는 256000).
- 이어지는 대화: 공식 사양에 따르면 API는 상태를 갖지 않으며, 이전 응답의 `output`(실행한 웹 검색의 `namazu_encrypted_content` 포함)을 그대로 다음 요청의 `input`에 덧붙입니다. 발화(발언과 초안 다시 쓰기. SpeechIntent나 기억 생성은 제외)에서는 캐릭터가 채팅의 마지막으로 완료된 `output`을 메모리에 두고 다음 발화 요청의 `input` 앞에 넣습니다. 채팅마다 최신 응답 하나만, 같은 `apiModel`일 때만, 캐릭터의 프로세스가 실행되는 동안에만 보관합니다(파일에는 아무것도 쓰지 않습니다. 다시 시작한 뒤의 첫 발언은 그것 없이 시작합니다). 실패한 요청은 보관한 출력을 버리고, 다음 요청은 깨끗한 상태로 시작합니다. 최대 64개 채팅을 보관하며(가장 오래된 것부터 버림), 한 항목은 최대 2 MiB입니다(넘으면 로그에 남기고 다시 넣지 않습니다). Fugu와 다른 프로바이더에는 영향이 없습니다.

### 7.9 Gemini

`thinkingConfig.thinkingLevel`로 전송하며, 받아들이는 값은 모델마다 다릅니다(공식 thinking level):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite(`gemini-3.1-flash-lite`)는 동봉된 `models.json`에 없습니다(폴백 목록에는 Gemini 3.5 Flash-Lite를 적어 둡니다. 공식 종료는 2027-05-07 이후). 자신의 `models.json`에 적으면 위의 검사가 적용됩니다.

그 밖의 값(`none`, `xhigh`, `max`, 또는 지원하지 않는 모델의 `minimal`)은 시작 오류입니다. `effort`가 없으면 `thinkingConfig`를 보내지 않으며 모델의 기본 레벨이 적용됩니다. `enabled`는 사용하지 않습니다.

`thinkingLevel`이라는 필드는 없습니다(오류입니다). `reasoning.effort`를 사용하세요.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- 평소에는 Chat Completions이며, `effort`를 `reasoning_effort`로 전송합니다.
- 웹 검색할 때는 Responses이며, `"reasoning": { "effort": "..." }`로 보냅니다. 이때 `none`은 허용되지 않고, `max`는 Muse Spark 1.3에서만 됩니다.
- `temperature`는 양쪽 모두에서 전송합니다. `enabled`는 사용하지 않습니다.

`medium`도 유효하지만, Yaori는 한 턴에 모델을 여러 번 호출하므로(SpeechIntent와 발화, ...) 기다리는 시간이 쌓입니다. 빠른 응답이 중요하면 `"reasoning": {}`(지정 없음)로 시작하고, 필요할 때 `low` 등을 시험해 보세요.

### 7.11 xAI (Grok 4.3, Grok 4.7. 새 프로바이더)

- Grok 4.3(`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7(`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled`와 `temperature`는 오류입니다.
- `"reasoning": { "effort": "..." }`만 전송합니다.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`(동봉: `low`)
- adaptive thinking이 기본으로 켜져 있습니다. `enabled: false`와 `temperature`는 오류입니다.
- 사고가 출력 상한에 포함되므로 `maxTokens`는 32768입니다.
- Claude 5 이후(Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5)의 `auxModel`입니다. 사용할 수 없을 때는 자신의 `fallback`으로 `claude-opus-4-8-aux`(7.6)에 갑니다.

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: `low` `medium` `high`만(`thinkingLevel`로 전송)
- API가 `temperature`를 무시하므로 적으면 오류입니다. `enabled`는 사용하지 않습니다.
- `maxTokens` 32768로 동봉합니다(사고가 출력에 포함되므로 8192에서는 복잡한 답이 잘릴 수 있습니다).
- **Gemini 4 Hydrogen**(`apiModel: gemini-4-hydrogen`)도 같으며, `effort`는 `low` `medium` `high` `xhigh`입니다.
- **Gemini 4 Neon**(`apiModel: gemini-4-neon`)은 Hydrogen과 같습니다.
- **Gemini Helium**(`apiModel: gemini-helium`)도 같으며, `effort`는 `minimal` `low` `medium` `high` `xhigh`입니다.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max`(`none` 없음. 웹 검색할 때도 `max`)
- `temperature` 지원이 확인되지 않았으므로 적으면 오류입니다.
- `"reasoning": {}`(모델에 맡김)로 동봉합니다. 요금은 Muse Spark 1.3의 약 4배입니다.
- **Muse Ember**(`apiModel: muse-ember-1.0`)도 같습니다(`effort`는 `minimal`~`max`, `none` 없음, `temperature`는 오류). effort를 지정하지 않으면 API가 `max`로 생각하므로 `"effort": "low"`로 동봉합니다. Meta 모델의 Aux(`auxModel`)는 Muse Ember입니다(Muse Spark 요금의 약 10분의 1).

### 7.15 로컬 LLM (`provider: local`)

- 발화 모델도 로컬 LLM으로, 웹 검색도 로컬 LLM으로 할 수 있습니다. OpenAI의 Chat Completions처럼 응답하는 서버(Ollama, llama.cpp의 서버, vLLM 등)가 캐릭터의 AI 모델이 됩니다.
- `baseUrl`: 서버의 /v1 URL(GPU 1개의 동봉 모델은 llama-server: `http://<address of that PC>:8096/v1`, Ollama: `http://<address of that PC>:11434/v1`). 없으면 모델이 등록되지 않으며, 호출하지 않고 건너뜁니다(API 키가 없는 모델과 같습니다). 캐릭터의 "편집"과 Akane Chat 설정의 기본 AI 모델에는 "(URL 미설정)"으로 표시됩니다. 그것을 고른 뒤 [고급 설정]에서 URL을 입력하세요.
- `searchUrl`: 웹 검색용 SearXNG의 URL(`http://<address of that PC>:8888`). 로컬 LLM은 검색할 곳이 있을 때 검색 도구 `web_search`를 받으며, 그것을 호출하면 캐릭터가 검색해서 결과를 돌려줍니다(기본은 한 답에 최대 4번 검색이며, 캐릭터의 "인지·기억"의 "발언당 검색 횟수"에서 1~20으로 바꿀 수 있습니다. 결과가 모델의 문맥(`contextWindowTokens`)에 더 들어가지 않게 되면 거기서 검색을 멈추고 찾은 것으로 답합니다. 상위 5건. 출처는 답 뒤에). 검색하는 곳: `searchUrl`의 SearXNG, 없으면 캐릭터의 API 키 "Brave Search(웹 검색)"(`BRAVE_SEARCH_API_KEY`)로 Brave Search API. 둘 다 없으면 검색하지 않습니다. `setup-searxng`이 SearXNG를 설치합니다(json 형식을 켠 상태로).
- `apiKeyEnv`: 선택. 키를 요구하는 서버에만 씁니다(없으면 `LOCAL_LLM_API_KEY`를 찾으며, 그것도 없이 호출합니다).
- `reasoning`: `enabled`만. `false`는 사고를 끕니다(`reasoning_effort: "none"`과 `chat_template_kwargs.enable_thinking: false`를 전송). `effort`는 오류입니다. `temperature`는 0~2, `verbosity`는 오류입니다.
- 두 개를 동봉합니다(둘 다 미등록): `local-qwen3.5-35b-a3b`(Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`)와 `local-qwen3.5-27b`(Qwen3.5 27B (local), `qwen3.5:27b`). 각각 자기 자신이 Aux 모델이며, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false이고, `fallback`에는 다른 모델과 마찬가지로 모든 프로바이더가 들어 있습니다(키가 없는 것은 건너뜁니다. 클라우드를 쓰지 않으려면 [고급 설정]에서 폴백을 지우세요).
- Gemma 4 12B 두 개: `local-gemma4-12b`(Gemma 4 12B (local), `gemma4:12b`)와 그 Aux `local-gemma4-12b-aux`(Gemma 4 12B (local, aux), `selectable: false`). 각각의 [고급 설정]에서 URL을 넣습니다. 여러 GPU는 밸런서의 URL 하나로 사용하므로("로컬 AI 모델 추가"가 여러 GPU에 설정했을 때. `…:11434/v1`), 둘 다 같은 URL을 넣습니다(Aux가 별도 서버에서 동작할 때만 다른 URL).
- Qwen3.5 9B 두 개: `local-qwen3.5-9b`(Qwen3.5 9B (local), `qwen3.5:9b`)와 그 Aux `local-qwen3.5-9b-aux`(Qwen3.5 9B (local, aux), `selectable: false`). 11~12GB GPU용입니다. Gemma 4 12B와 같은 방식으로 씁니다(`--multi-gpu`이면 둘 다 밸런서의 URL 하나).
- 이 PC(또는 LAN 안의 다른 PC)에 설치하려면 Yaori 설정 페이지의 "로컬 AI 모델 추가"를 사용합니다. GPU 1개의 동봉 모델은 llama.cpp의 llama-server(포트 8096, 컨텍스트 길이 32768)가 실행하고, 모든 GPU에 넣은 모델과 동봉되지 않은 후보는 컨텍스트 길이를 유지하는 Ollama(포트 11434, `OLLAMA_CONTEXT_LENGTH`, 기본값 32768)가 실행합니다. 다른 모델은 그 모델 이름을 `apiModel`에 적은 항목을 추가하세요.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Mistral AI의 모델. `https://api.mistral.ai/v1/chat/completions`에서, 「API 키」의 Mistral AI 행의 키(`MISTRAL_API_KEY`)로 호출합니다. Mistral은 프랑스 회사이며, 대화는 Mistral의 서버로 갑니다.
- Mistral Large 4(`apiModel: mistral-large-4`) `effort`: `low` `medium` `high`(동봉: `medium`). `reasoning_effort`만 보냅니다.
- Mistral Small 4(`apiModel: mistral-small-2603`) `effort`: `none` `high`(동봉: `none`). `reasoning_effort`만 보냅니다.
- `enabled`와 `temperature`는 오류입니다.
- 이미지를 읽습니다(`vision: true`). 웹 검색은 캐릭터에게 Brave Search API 키가 있을 때만, 로컬 LLM과 같은 도구(`web_search`)로 합니다.
- 두 개를 동봉합니다. `mistral-large-4`(Aux 모델은 `mistral-small-4`, `contextWindowTokens` 1048576)와 `mistral-small-4`(`apiModel: mistral-small-2603`. 자신이 자기의 Aux 모델, `contextWindowTokens` 256000)이며, 둘 다 `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- DeepSeek의 모델. `https://api.deepseek.com/chat/completions`에서, 「API 키」의 DeepSeek 행의 키(`DEEPSEEK_API_KEY`)로 호출합니다. DeepSeek은 중국 회사이며, 대화는 DeepSeek의 서버로 갑니다.
- DeepSeek V4 Pro(`apiModel: deepseek-v4-pro`)와 DeepSeek V4.1 Flash(`apiModel: deepseek-flash`)의 `effort`: `none` `low` `high` `max`(동봉: `high`. `none`은 생각하지 않음). `reasoning_effort`만 보냅니다.
- `enabled`와 `temperature`는 오류입니다.
- Flash는 이미지를 읽습니다(`vision: true`). Pro는 글자만 읽습니다. 웹 검색은 캐릭터에게 Brave Search API 키가 있을 때만, 로컬 LLM과 같은 도구(`web_search`)로 합니다.
- 둘을 동봉합니다. `deepseek-v4-pro`(Aux는 `deepseek-flash`)와 `deepseek-flash`(Aux는 자신), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Moonshot AI의 Kimi 모델. `https://api.moonshot.ai/v1/chat/completions`에서, 「API 키」의 Moonshot AI Kimi 행의 키(`MOONSHOT_API_KEY`)로 호출합니다. Moonshot AI는 중국 회사이며, 대화는 Moonshot AI의 서버로 갑니다.
- Kimi K3.1 Pro(`apiModel: kimi-k3.1-pro`)는 항상 생각합니다. `effort`: `low` `high` `max`(동봉: `high`). `reasoning_effort`만 보냅니다.
- Kimi K3.2 Flash(`apiModel: kimi-k3.2-flash`)도 항상 생각합니다. `effort`: `low` `medium` `high` `xhigh` `max`(동봉: `high`). 이 범위는 그 모델 항목의 `capabilities`(7.19)에 적혀 있습니다.
- `enabled`와 `temperature`는 쓰면 오류입니다.
- 둘 다 이미지를 읽습니다(`vision: true`). 웹 검색은 캐릭터에게 Brave Search API 키가 있을 때만, 로컬 LLM과 같은 도구(`web_search`)로 합니다.
- 동봉은 `kimi-k3.1-pro`와 `kimi-k3.2-flash`(둘 다 Aux는 자기 자신) 2개이며, `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 모델 항목이 받는다고 적는 설정(`capabilities`)

- 제품의 표(7.1~7.18)에 없는 새 모델을 위해, 그 모델 항목의 `capabilities`에 받는 설정을 쓸 수 있습니다. 쓴 모델은 제품의 표 대신 이 값으로 [상세 설정]의 선택지를 내고, 시작할 때의 확인과 보내는 요청도 이 값으로 확인합니다(밖의 값은 오류). 동봉된 Kimi K3.2 Flash(7.18)도 이 형식으로 범위를 적습니다.
- 쓰는 법: `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. 네 가지 모두 씁니다. `effortsWhenDisabled`·`effortsWhenEnabled`(`efforts`의 일부)는 선택이며, 사고를 껐을 때·켰을 때의 단계입니다.
- 쓸 수 있는 것은 그 회사의 요청이 보내는 설정뿐입니다: `reasoningEnabled`는 `anthropic`·`sakana`, `temperature: true`는 `meta`, `verbosity`는 모든 회사에서 빈 값(`[]`). `efforts`는 모든 회사에서 쓸 수 있습니다. `local`과 `router`에는 쓸 수 없습니다(오류).
- 형태가 다른 `capabilities`(모르는 항목·모르는 단계·같은 값의 중복·쓸 수 없는 설정)는 시작 오류입니다.
- 업데이트는 제품이 내는 모델의 `capabilities`를 제품의 것으로 합니다(제품의 항목에 없으면 지움. `pricing`과 같음). 직접 추가한 모델의 `capabilities`는 그대로입니다.

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high` 중 하나이며, **GPT 6 Sol 전용**입니다. 다른 모델에서는 시작할 때 오류입니다. OpenAI Responses API의 `"text": { "verbosity": "..." }`로 전송합니다.

## 9. Embedding 모델 (`embeddingModels`와 각 모델의 `embedding`)

장기 기억과 연구 기억을 떠올리는 데 쓰는 Embedding 모델입니다. `embeddingModels`에 나열하고, **각 AI 모델이 `embedding`으로 사용할 것을 지정합니다**(Aux 모델과 마찬가지로 AI 모델의 속성). 캐릭터는 자신의 AI 모델의 것을 사용하며, 폴백 모델이 답하는 동안에도 바꾸지 않습니다. 지정한(체크한) 것은 어떤 경우에도 사용하고, 지정하지 않은 것은 절대 사용하지 않습니다(주로 요금 때문). `settings.json`에 `longMemory`와 `semanticKnowledge` 섹션은 없습니다(있으면 캐릭터가 시작하지 않습니다).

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

| 필드 | 의미 |
|---|---|
| `id` | 필수. 영문자·숫자·`.`·`_`·`-` 1~80자. 목록 안에서 중복 불가 |
| `label` | 필수. 표시 이름(1~120자) |
| `provider` | 필수. `openai` / `google` / `openai-compatible`(로컬 LLM 등 OpenAI 호환 서버) / `sparse`(희소 임베딩 서버. 키워드의 열쇠. 서버는 POST `/embed_sparse`에 응답. `size`와 `dimensions` 없음) / `router`(OpenAI 호환 라우터의 Embedding 모델: `baseUrl`은 라우터의 URL, `apiKeyEnv`는 `ROUTER_API_KEY`. 라우터 창이 씁니다. 캐릭터는 OpenAI 호환 서버와 마찬가지로 `<baseUrl>/embeddings`에 요청합니다. 로컬 서버가 아니므로 로컬의 기본값으로는 선택되지 않습니다) |
| `model` | 필수. 1~160자 |
| `size` | 선택. 모델이 만드는 차원 수(표시용. 정수 1~65536) |
| `dimensions` | 요청하는 차원 수(정수 1~65536). Google Gemini는 필수. OpenAI·로컬·라우터는 적었을 때만 전송 |
| `baseUrl` | `/v1`까지의 URL(http 또는 https). openai의 기본값은 `https://api.openai.com/v1`. 로컬은 적으면 "등록"(사용 가능)됩니다. google에는 불가. `router`는 필수(라우터의 URL) |
| `apiKeyEnv` | 기본값은 openai가 `OPENAI_API_KEY`, google이 `GEMINI_API_KEY`, router가 `ROUTER_API_KEY`(라우터 창이 그 라우터 키의 이름을 씁니다: `ROUTER_2_API_KEY` …). 로컬은 선택 |
| `pricing` | 선택. 100만 토큰당 미국 달러(`usdPer1MTokens`, 출력 0. 아래 "pricing"). AI Model Activity의 사용량 CSV의 비용용 |
| `recallFloor` | 선택. 떠올리기의 하한(0~1): 이 모델로 유사도가 이 값 이상인 기억과 지식이 후보가 됩니다(어느 것도 미치지 못하면 그 절반부터). 적지 않았을 때: dense(`openai`, `google`, `openai-compatible`, `router`)는 0.22, `sparse`는 0(희소 점수는 유사도가 아니라 공통 토큰 가중치의 곱의 합이므로 0보다 크면 후보). 모델마다 유사도를 내는 방식이 다르므로 각자 따로 가집니다. 화면에서 차원 수 옆에서도 바꿀 수 있습니다 |
| `dense` | 선택. `sparse` 모델만(불리언). `true`이면 같은 요청에서 서버에 밀집 벡터도 요청합니다. 가중치와 같은 행에 저장되며, 떠올릴 때는 가중치 목록과 밀집 벡터 목록을 순위로 합칩니다. 바꾸면 기억과 지식을 다시 만듭니다. `false`는 적은 대로 둡니다(업데이트는 적혀 있지 않은 것만 추가). 화면에서는 [고급 설정]의 "밀집 벡터(dense)도 사용" |
| `denseRecallFloor` | 선택. `sparse` 모델만(0~1). 밀집 목록의 하한. 생략하면 0.22 |
| `vision` | 선택. `google` 또는 `openai-compatible` 모델만 (true 또는 false). `true`이면 모델이 Character가 기억하는 그림(채팅에 붙여 넣은 PNG)의 벡터도 만든다. 단어와 같은 공간에 있으므로 그림이 보여 주는 내용으로 그림을 찾을 수 있다. 생략하면 단어만 |
| `visionLimits` | 선택. `vision`이 `true`일 때만. 모델에 주는 가장 큰 그림(아래 "visionLimits"처럼 쓴다. Google 모델은 `maxBytes`만 적용). 더 큰 그림은 보내기 전에 모양을 유지한 채 통째로 축소된다. 동봉된 Google 두 모델은 `maxBytes` 14000000, Qwen3-VL-Embedding 두 모델은 `patchSide` 32와 `maxPatches` 1800(모델의 최대 그림) |
| `inputFormat` | 선택. `openai-compatible` 모델만. `qwen3-vl-embedding`: 각 텍스트와 각 그림을 Qwen3-VL-Embedding 고유의 형식("Represent the user's input." 지시를 붙인 채팅 템플릿)으로 적어서 보낸다. llama.cpp의 llama-server는 보낸 것을 그대로 모델에 넣기 때문이다. 그림은 PNG를 data URL로 한 부품의 객체(`{"content": [...]}`)로 보내며, 한 장에 벡터 하나. 생략하면 텍스트를 그대로 보낸다 |

동봉된 목록(`embeddingModels`)에서 고를 수 있는 모델은 다음과 같습니다: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. 먼저 다음과 같습니다: OpenAI `text-embedding-3-small`(1536)과 `text-embedding-3-large`(3072), Google `gemini-embedding-2`의 1536차원과 3072차원, 로컬 Qwen3-Embedding 0.6B(1024)·4B(2560)·8B(4096)(Ollama의 모델 이름. `baseUrl`을 적기 전에는 사용할 수 없습니다. 이 PC의 Ollama로 실행하려면 설정 페이지의 "로컬 AI 모델 추가"의 "Embedding"에서 설정하세요(Ollama 설치, 모델 다운로드, URL `http://127.0.0.1:11434/v1` 확인과 설정을 합니다). LAN 안의 다른 PC의 Ollama라면: 그 PC의 창에서 "다른 PC의 Yaori에서 사용(LAN에 공개)", Yaori PC의 "로컬 AI 모델 추가"의 [로컬 서버/다른 PC]에서 그 주소로 [연결 확인]을 하고, `baseUrl`은 `http://<that PC's address>:11434/v1`). 로컬 LLM은 몇 개든 추가할 수 있습니다. 로컬 모델의 차원 수(`dimensions`)는 화면에서도 입력할 수 있습니다. 하한(`recallFloor`)은 모두 0.22로 동봉합니다. 그 밖에 `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}`도 있습니다(키워드의 열쇠. 준비한 서버의 `baseUrl`을 적으면 사용 가능. "로컬 AI 모델 추가"의 "Embedding"에 있는 BGE-M3가 이 PC에 설치합니다(그 화면이 `setup-bge-m3-sparse`를 실행). 기본값이 되는 일은 없으며 체크했을 때만 사용. `"dense": true, "denseRecallFloor": 0.22`도 함께 동봉하며, 같은 계산에서 나온 BGE-M3의 희소 가중치와 밀집 벡터를 사용합니다(ColBERT는 사용하지 않음). `sparse` 모델의 `recallFloor`는 적지 않으면 0). 로컬 Qwen3-VL-Embedding 2B(`qwen3-vl-embedding-2b`, 2048)와 8B(`qwen3-vl-embedding-8b`, 4096)(하한 0.22) 항목은 `"vision": true`와 `"inputFormat": "qwen3-vl-embedding"`으로 동봉됩니다(그림과 말을 하나의 공간에). Ollama가 아니라 llama.cpp의 llama-server에서 동작하며, `baseUrl`을 적기 전에는 쓸 수 없습니다. "로컬 AI 모델 추가"의 "Embedding"에 있는 "이미지 Embedding(Qwen3-VL-Embedding)"으로 이 PC에 설치합니다(llama.cpp(빌드: 이용 가이드의 "GPU 빌드와 CPU 빌드")와 모델의 GGUF·그림 부분을 내려받고(2B 약 2.7 GB, 8B 약 9.2 GB), 서버를 `http://127.0.0.1:8095/v1`에서 띄우며(이후에는 start-all이 띄움), 설정합니다).

**각 AI 모델의 `embedding`**: 목록의 ID 배열(각각 한 번씩). 여러 개면 각자 자신의 벡터를 만들고, 떠올릴 때는 모두로 한꺼번에 찾습니다(어느 하나가 찾으면 떠올림. 시간과 비용은 개수만큼 늘어납니다). 모델들의 결과(각자의 하한으로 거른 것)와 키워드 검색(BM25)의 결과는 유사도가 아니라 순위로 합칩니다(RRF). `[]`는 아무것도 쓰지 않습니다(텍스트 검색만). **없으면 기본값**:

1. 같은 회사의 1536차원 모델(OpenAI의 AI 모델: `openai-3-small`. Google의 AI 모델: `gemini-1536`. 라우터의 AI 모델: 1536차원으로 알려진 라우터의 Embedding 모델(`dimensions`, 없으면 `size`가 1536. 목록의 첫 번째))
2. 없으면 등록된 로컬 LLM(`baseUrl`이 있는 로컬 항목. 목록의 첫 번째)
3. 없으면 API 키가 등록된 회사의 1536차원 모델(OpenAI, 그다음 Google)

기본값은 저장되지 않고 사용할 때 정해집니다. 없는 동안은 텍스트 검색만 사용하며, 나중에 저장한 키는 바로 사용됩니다. Anthropic·Sakana·xAI·Meta는 여기에 Embedding 모델이 없습니다(기본값은 2 또는 3).

벡터는 종류·모델·요청한 차원 수별로 보관합니다. 다른 모델로 바꿔도 이전 벡터는 남고, 되돌려도 다시 만들지 않습니다. 바꾼 뒤에는 새 모델의 벡터를 차례로 만듭니다. 보통 모델은 Akane Chat 캐릭터 "편집"의 [고급 설정] 맨 아래에서 고릅니다("Embedding 모델": "기본값 사용", 또는 체크를 해제하고 목록의 체크 상자와 로컬 LLM 등록).

**Embedding 실패**: API 키가 설정되어 있는데도 임베딩에 실패하면(잘못된 키, 제한, 서비스 장애) `[ERROR] [Embedding] ...`을 로그에 남깁니다(키는 마지막 4자만. 같은 실패는 한 시간에 최대 한 번). 그동안 기억 검색은 텍스트 검색으로 계속됩니다. 다른 모델로 바꾸는 일은 없습니다. 5분 안에 응답하지 않는 모델은 포기하고 실패로 취급합니다.

## 10. 프로바이더별 빠른 표

| 프로바이더 / 모델 | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | 꺼져 있을 때만 | 사용 | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | 오류 | false는 오류 | low/medium/high/xhigh/max | 오류 |
| 그 밖의 OpenAI | 전송하지 않음 | 사용하지 않음 | API에 따름 | 오류 |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | 오류 | false는 오류 | low/medium/high/xhigh/max | 오류 |
| Claude Sonnet 5.5 | 오류 | 사용 | low/medium/high/xhigh/max(false일 때 low/medium/high) | 오류 |
| Claude Fable 5.2, Fable 5.1, Fable 5 | 오류 | false는 오류 | low/medium/high/xhigh/max | 오류 |
| Claude Opus 5 | 오류 | false는 xhigh/max와 함께 불가 | low/medium/high/xhigh/max | 오류 |
| Claude Haiku 4.5(동봉된 models.json에 없음) | 전송하지 않음 | true는 오류 | 오류(effort 없음) | 오류 |
| 그 밖의 Anthropic | 전송하지 않음 | thinking.type으로 전송 | API에 따름 | 오류 |
| Fugu(모든 모델) | 전송하지 않음 | 오류 | high/xhigh/max | 오류 |
| Namazu | 전송하지 않음 | chat_template_kwargs.thinking | 오류(effort 없음) | 오류 |
| Gemini | 전송하지 않음(Gemini 4: 오류) | 오류 | 모델별(7.9. 생략: 기본값) | 오류 |
| Meta (Muse Spark) | 전송 | 사용하지 않음 | API에 따름(Responses: none 불가, max는 1.3만) | 오류 |
| Grok 4.3 | 오류 | 오류 | none/low/medium/high/xhigh | 오류 |
| Grok 4.7 | 오류 | 오류 | low/medium/high/xhigh | 오류 |
| Mistral Large 4 | 오류 | 오류 | low/medium/high | 오류 |
| Mistral Small 4 | 오류 | 오류 | none/high | 오류 |
| DeepSeek V4 Pro | 오류 | 오류 | none/low/high/max | 오류 |
| DeepSeek V4.1 Flash | 오류 | 오류 | none/low/high/max | 오류 |
| Kimi K3.1 Pro | 오류 | 오류 | low/high/max | 오류 |
| Kimi K3.2 Flash | 오류 | 오류 | low/medium/high/xhigh/max | 오류 |
| Claude Haiku 5.5 | 오류 | false는 오류 | low/medium/high/xhigh/max | 오류 |
| Gemini 4 Carbon | 오류 | 오류 | low/medium/high | 오류 |
| Muse Wonder, Muse Ember | 오류 | 오류 | minimal~max(none 없음) | 오류 |
| Gemini 4 Hydrogen | 오류 | 오류 | low/medium/high/xhigh | 오류 |
| Gemini 4 Neon | 오류 | 오류 | low/medium/high/xhigh | 오류 |
| Gemini Helium | 오류 | 오류 | minimal/low/medium/high/xhigh | 오류 |

## 11. 템플릿

### 11.1 reasoning 없는 대화 모델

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

### 11.2 reasoning 있는 모델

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

모델이 받아들이는 `effort` 값만 사용하세요.

## 12. 새 모델 추가하기

1. 프로바이더를 고릅니다(3.의 8개 중 하나).
2. 프로바이더의 모델 목록에서 공식 API 모델 ID를 확인합니다.
3. Yaori용으로 중복되지 않는 `id`를 정합니다.
4. `apiModel`에 API의 공식 ID를 적습니다.
5. `auxModel`에 Aux 모델, 즉 같은 프로바이더의 가벼운 모델(또는 그 모델 자신)을 적습니다.
6. API 키 변수를 고릅니다(표준 이름이면 Akane Chat의 "API 키"에 입력한 API 키를 사용합니다).
7. `maxTokens`를 모델의 최대 출력으로, `contextWindowTokens`를 실제 컨텍스트 윈도로 설정합니다.
8. 어떤 reasoning 값을 받아들이는지 확인합니다. 일상 대화에서는 필요 이상으로 올리지 마세요.
9. `fallback` 모델을 명시적으로 나열합니다.
10. 캐릭터가 고를 수 있어야 할 때만 `selectable: true`, 새 캐릭터의 초기 모델로 하려면 `defaultCharacterModel: true`.
11. 그 모델을 쓰는 캐릭터들과 IC-Source의 `config\models.json`에 같은 정의를 넣습니다.
12. 그 캐릭터들을 다시 시작하고 `console.txt`와 "최근 오류"에서 오류를 확인합니다.
13. AI Model Activity에서 실제로 사용된 모델, 폴백, 응답 시간을 확인합니다.

## 13. 흔한 실수

### 13.1 `id`와 `apiModel`이 같다고 생각하기

같지 않습니다. `id`는 Yaori 자체의 이름이고, `apiModel`은 API의 공식 이름입니다.

### 13.2 `maxTokens`에 컨텍스트 윈도를 적기

아닙니다. `maxTokens`는 출력 상한이고, `contextWindowTokens`는 입력과 출력을 합친 상한입니다.

### 13.3 폴백의 폴백이 쓰일 거라고 기대하기

쓰이지 않습니다. 폴백은 처음 모델에 적힌 한 단계뿐입니다. `auxModel`도 한 단계입니다.

### 13.4 `auxModel`에 다른 프로바이더의 모델을 적기

오류입니다. `auxModel`은 같은 프로바이더의 모델이어야 합니다.

### 13.5 `selectable: false`가 모델을 끈다고 기대하기

끄지 않습니다. 선택지에서 빠질 뿐이며, 여전히 폴백 대상이나 `auxModel`이 될 수 있습니다. 완전히 멈추려면 `disabledProviders`를 사용하세요.

### 13.6 `reasoning.effort`의 7개 값이 어디서나 통한다고 기대하기

통하지 않습니다. 공통 값은 상위 집합입니다. 7.에서 모델마다의 제한을 확인하세요.

### 13.7 `none`으로 Gemini의 사고를 끌 수 있다고 기대하기

끌 수 없습니다. Gemini에는 `none`을 적을 수 없으며, 적으면 캐릭터가 시작하지 않습니다. 적을 수 있는 값은 7.9를 보세요.

### 13.8 IC-Source의 `models.json`만 편집하기

기존 캐릭터는 바뀌지 않습니다. 캐릭터는 자기 폴더의 `config\models.json`을 사용합니다.

### 13.9 `thinkingLevel`이나 `together`를 적기

둘 다 받아들이지 않으며, 시작할 때 오류입니다. 업데이트 도구는 이것들을 고치지 않으므로 손으로 지우세요.

## 14. `models.json`에서 설정하지 않는 것

- 캐릭터가 사용하는 AI 모델(캐릭터 카드의 `model`. "캐릭터 추가", Heaven's Door, Akane Chat의 편집 화면에서 고릅니다)
- "기본 AI 모델"(Akane Chat의 설정. `config\settings.json`의 `defaultModel`로 저장됩니다. 캐릭터 자신의 AI 모델에 API 키가 없거나 프로바이더가 꺼져 있을 때 대신 사용됩니다)
- 웹 검색 켜기/끄기(캐릭터 카드의 설정)
- Active Context 항목 수 같은 인지 설정, 인간 / 의체 / 안드로이드(캐릭터 카드)
- 대화 API의 URL, 알 수 없는 프로바이더

## 15. 실제로 어떻게 생각하면 좋은가

`models.json`은 단순한 모델 목록이 아니라 캐릭터마다의 **모델 라우팅 표**입니다. 특히 중요한 필드 6개:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

새 모델은 먼저 reasoning을 비운 상태로 보통의 대화가 되는지 확인하고, 필요할 때만 reasoning을 올리세요. 그렇게 하면 문제를 나누어 보기 쉽습니다.

일상 대화에서는 가장 높은 reasoning이 항상 가장 좋은 것은 아닙니다. 한 턴에 모델을 여러 번 호출하므로(SpeechIntent → 발화, ...), 호출마다의 사고 시간이 대화 전체에 쌓입니다. 가벼운 내부 작업은 `auxModel`로 가므로, 거기에는 빠른 모델이 좋은 선택입니다.

## 16. 값 참조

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

## 17. 마치며

이 매뉴얼에서 "설정할 수 있다"는 세 단계를 구별합니다:

1. **Yaori가 `models.json`에서 받아들이는가**(시작할 때의 검사)
2. **Yaori가 실제로 API 요청에 넣는가**(프로바이더마다 보내는 방식)
3. **프로바이더 / 모델이 그 값을 받아들이는가**(API 자체의 사양)

모델을 추가하거나 바꿀 때 이 세 가지를 구별해 두면 설정 실수를 나누어 보기 쉬워집니다.

## 18. 이미지 생성 모델 (`imageModels`)

캐릭터가 발언 안에서 그림을 부탁할 수 있는 이미지 생성 모델입니다(이용 가이드의 "PNG 이미지"). 대화 모델(`models`)과는 별도의 목록이며 **선택**입니다. 동봉된 models.json에는 OpenAI·Google·xAI·Meta의 23개 항목이 있습니다(아래 표). 캐릭터는 Heaven's Door의 편집 화면이나 Gold Experience의 생성에서, AI 모델의 [고급 설정](Embedding 모델 다음 줄)에서 그중 하나를 "이미지 모델"로 고릅니다(카드의 `imageModel`. "(없음)"이면 그림을 만들지 않습니다). 새 캐릭터의 기본값은 이 목록에서 `provider`가 그 AI 모델의 `provider`와 같은 **첫 번째** 항목입니다(동봉된 목록은 최신 순입니다. 항목을 추가할 때는 기본값으로 하고 싶은 것을 맨 앞에 두세요). 그 `provider`의 항목이 없거나(Anthropic, Sakana) 키가 없어서 선택지에 나오는 것이 없으면 아무것도 고르지 않습니다. Akane Chat 설정의 [고급 설정]에서 고른 이미지 모델은 IC-Source의 `config/settings.json`의 `defaultImageModel`에 들어가며, 새 캐릭터는 그것으로 시작합니다("모든 캐릭터에 설정"으로도 넘겨집니다). 고른 ID가 이 목록에 없으면 그 캐릭터의 시작 오류입니다.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| 필드 | 필수 | 형식 / 범위 | 기본값 |
|---|---|---|---|
| `id` | 예 | 영문자·숫자·`.` `_` `-` 1~80자, 중복 불가(대화 모델의 `id`와는 별도의 이름 공간) | — |
| `label` | 예 | 1~120자(화면에 표시하는 이름) | — |
| `provider` | 예 | `openai` / `google` / `xai` / `meta` / `local` / `router`(OpenAI 호환 라우터의 이미지 모델. 라우터 창이 씁니다) | — |
| `model` | 예 | 1~160자. 서비스에 보내는 모델 이름 | — |
| `apiKeyEnv` | 아니요 | `^[A-Z][A-Z0-9_]{1,79}$`. local은 적었을 때만 Bearer 토큰으로 전송 | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local 없음 |
| `baseUrl` | local과 router는 필수, google은 불가 | OpenAI 호환 `/v1` URL(http 또는 https. 끝의 `/`는 뗍니다) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | 아니요 | `WIDTHxHEIGHT`(각 64~2048, 예: `1024x1024`. `bestSize`가 있으면 그 면적 안에서 각 64~4096) | `1024x1024` |
| `bestSize` | 아니요(`local`만) | `WIDTHxHEIGHT`(각 64~4096): 그 모델이 잘 그리는 크기(이미지 서버가 `/health`에서 알려 주는 것으로, 설정 화면의 "연결 확인"이 넣습니다. 손으로 적어도 됩니다). 그리는 최대 크기이며, 설정 화면은 그보다 큰 크기를 선택지로 내지 않습니다 | 없음(각 변 2048까지) |
| `promptStyle` | 아니요 | `danbooru-tags`(영어 Danbooru 태그를 읽음) 또는 `tags-and-text`(태그와 문장). 캐릭터는 그림 설명을 그렇게 씁니다(이미지 서버의 카탈로그 모델은 "연결 확인"이 넣습니다) | (없음: 문장) |
| `comment` | 아니요 | 모델을 언제 쓸지("애니메이션풍 그림용", "사진용" 등). 한 줄, 최대 200자. 캐릭터가 그릴 때 AI 모델의 이미지 모델과 이미지 폴백 중에서 이것을 보고 고릅니다(이미지 모델의 [고급 설정]에서 적습니다) | (없음: 모델 이름으로 고름) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | 아니요 | 1 이상의 정수. 상한 없음. 그림 한 장을 기다리는 최대 시간 | 1800(local: 7200) |
| `pricing` | 아니요 | 100만 토큰당 미국 달러(`usdPer1MTokens`: 입력은 텍스트, 출력은 그림. 아래 "pricing"). AI Model Activity의 사용량 CSV의 비용용(그림 한 장당 요금인 xAI·Meta는 없음) | 없음(비용 없음) |
| `referenceStrength` | 아니요(`local`만) | 0보다 크고 1 이하: 밑그림으로 쓰는 기준 이미지를 얼마나 다시 그릴지(이미지 서버의 `strength`. 클라우드 모델에는 없음) | 없음(이미지 서버 자체의 0.7) |
| `drawing` | 아니요(`local`만) | 그리는 방식(AI 모델 [고급 설정]의 이미지 서버 부분): `steps`(1~150), `cfgScale`(0~30), `seed`(0 이상의 정수. 없으면 매번 다른 그림), `negativePrompt`(길이 제한 없음). 각각 선택. 없으면 이미지 서버 자체의 값. 채팅의 [🎨]로 그림 한 장에 대해 바꿀 수 있습니다 | 없음 |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | 라벨 | provider | 보내는 모델 이름 |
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

모두 `size` `1024x1024`, `timeoutSeconds` 1800입니다. 대화 모델과 마찬가지로 **`.env`(또는 환경)에 API 키가 있는 항목만 선택지에 나옵니다**(`disabledProviders`에 있는 프로바이더는 나오지 않습니다. 로컬은 `baseUrl`이 필요합니다).

호출 방법(`src/image-generation.ts`):
- `openai`와 `local`: `POST {baseUrl}/images/generations`(OpenAI Images API의 형식: `model`, `prompt`, `n: 1`, `size`. `output_format: "png"`. 로컬에는 `response_format: "b64_json"`도 함께). 응답의 `data[0].b64_json`을 PNG로 받습니다.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: Interactions API(`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, 헤더 `x-goog-api-key`). 응답의 `output_image.data`를 PNG로 받습니다. `size`는 종횡비(1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 등 중 가장 가까운 것)와 해상도(긴 변 1024까지는 `1K`, 그보다 크면 `2K`)로 보냅니다.
- `xai`: `POST {baseUrl}/images/generations`(`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution`(`1k`/`2k`), `response_format: "b64_json"`). xAI는 JPEG로 답하며, 제품이 직접 PNG로 디코딩합니다(`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: 항목의 `baseUrl`, 즉 라우터의 URL로 OpenAI의 `POST {baseUrl}/images/generations`(기준 이미지가 있으면 `/images/edits`)를 그 라우터의 키(항목의 `apiKeyEnv`. 첫 번째 라우터는 `ROUTER_API_KEY`)로 호출합니다. OpenAI의 GPT 이미지 모델(이름에 `gpt-image` 또는 `chatgpt-image`가 있는 것. `openai/gpt-image-2`처럼 접두사 뒤에 있어도)에는 `output_format: "png"`, 그 밖의 모델에는 `response_format: "b64_json"`(base64로 답하도록 요청. 링크로 답한 그림은 읽지 않습니다). `bestSize`, `referenceStrength`, `drawing`은 없습니다. 라우터 창에서 확인하고 저장합니다(이용 가이드의 "OpenAI 호환 라우터").
- 기준 이미지(이미지 생성 전문 캐릭터에게 준 것과 캐릭터가 주는 것. 최대 3장, PNG 또는 JPEG): `openai`와 `local`은 `POST {baseUrl}/images/edits`(JSON, `images: [{ image_url: <data URL> }]`. `openai`는 `size` `auto`, `local`은 `size` 없음: 이미지 서버가 첫 번째 그림의 모양으로 그립니다). `google`: `input`의 텍스트 뒤에 그림마다 `{ type: "image", mime_type, data }`, `aspect_ratio` 없음(첫 번째 그림의 모양). `xai`: `POST {baseUrl}/images/edits`(한 장이면 `image: { type: "image_url", url }`, 여러 장이면 `images`. `aspect_ratio` 없음). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- PNG도 JPEG도 아닌 응답, 읽을 수 없는 JPEG, `timeoutSeconds`를 넘는 대기(로컬 이미지 서버는 이 시간 동안 아무것도 진행되지 않았을 때. 대기열에서 기다리는 시간은 세지 않고, 스텝이 진행되는 그림은 중단하지 않습니다. 멈췄거나 연결되지 않는 서버는 이만큼 기다리지 않고 호출을 끝냅니다), HTTP 오류는 그 그림의 실패입니다(발언은 그림 없이 하고, 프로세스 로그에 `image.failed`가 남습니다. 다른 모델은 시도하지 않습니다). API 키는 대화 모델과 같은 순서로 `.env`에서 읽습니다(`apiKeyEnv`).
- 생성한 PNG에는 이미지 모델이 만들었다는 표시가 들어갑니다(tEXt `Software`와 `Comment`).

로컬 이미지 서버의 준비는 이용 가이드의 "로컬 서버 준비"("로컬 AI 모델 추가")에 설명되어 있습니다. 준비한 서버는 다른 로컬 LLM과 마찬가지로 **AI 모델의 [고급 설정]**에서 Yaori에 등록합니다(설정의 [고급 설정]은 IC-Source의 이 파일에 쓰고, 캐릭터의 "편집"과 Heaven's Door는 그 캐릭터의 다음 시작 때 적용되는 요청을 씁니다). Embedding 모델 아래의 "이미지 서버(로컬)"에서 URL(`http://<server>:8070/v1`)을 입력하고 연결 확인을 누르면 모델 이름이 들어갑니다(크기는 그 모델이 잘 그리는 크기 `bestSize`까지에서 입력합니다). 이 파일에 `local` 항목을 손으로 적어도 됩니다. 로드 밸런서가 있는 PC의 이미지 서버 URL은 `http://<server>:11434/yaori-images/v1`입니다(로드 밸런서 경유). "로컬 AI 모델 추가"의 [연결 확인]이 그 PC에 맞는 URL을 넣습니다.

## pricing

`pricing`은 제품의 것입니다(사용자는 편집하지 않습니다). 업데이트는 설치된 models.json에서 같은 ID인 항목의 `pricing`을 제품의 것으로 맞춥니다(항목의 나머지는 사용자의 것 그대로). 동봉된 요금표는 끝이 없는 요금 기간으로 끝납니다(프로모션만 있으면 끝난 뒤에 요금이 남지 않습니다. 시험이 이를 확인합니다). 모든 기간이 끝난 요금은 드롭다운에 마지막 요금을 표시합니다.

AI 모델 드롭다운에 표시하는 요금입니다. 하나 또는 둘 다 적으세요(그 밖의 이름은 시작을 멈춥니다).

- `usdPer1MTokens`: 종량제, 100만 토큰당 미국 달러. 기간의 배열(1~8개). 각 기간은 `input`과 `output`(0 이상의 숫자. 둘 다 있거나 둘 다 없음), `until`(기간이 끝나는 시각. ISO 8601)을 가집니다. 마지막 기간만 `until`이 없습니다. 지금을 포함하는 첫 번째 기간을 표시합니다. `input`과 `output`이 없는 기간은 요금을 표시하지 않습니다(예: 바탕 모델의 요금으로 청구되는 프로모션).
- `subscriptionUsdPerMonth`: 정액 요금(구독), 월 범위 `[least, most]`(미국 달러, least ≤ most).
- `usdPerImage`(이미지 모델): 그림 한 장당 요금, `[least, most]` 미국 달러(품질에 따라. 예: xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

예: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

드롭다운은 "이름 - 입력 $x / 출력 $y"(종량제) 또는 "이름 - 월정액 $a ~ $b"(정액 요금)로 표시합니다. 요금이 없는 모델은 "이름 - 요금 알 수 없음", 라우터와 로컬 모델은 이름만 표시합니다(Sakana의 두 계약은 "이름 - 종량제", "이름 - 월정액"). `imageModels`와 `embeddingModels`도 `pricing`을 받습니다(`usdPer1MTokens`만): 드롭다운에는 표시하지 않고, AI Model Activity의 사용량 CSV의 `paygCostUsd`에 씁니다(정액 요금 모델은 같은 제조사·같은 이름의 종량제 모델 요금으로 계산합니다).

## visionLimits

이미지를 보는 모델(`vision: true`)에 넘기는 이미지의 최대 크기입니다. 그보다 큰 이미지는 모양을 유지한 채 전체를 축소합니다(잘라내지 않습니다. 면적 평균으로 줄이므로 가는 선과 작은 글자가 남습니다). 범위 안의 이미지는 보내진 바이트 그대로 넘깁니다. 하나 이상 적으세요.

- `maxSide`: 가장 긴 변(픽셀, 64~65535).
- `patchSide`와 `maxPatches`: 이미지를 덮는 `patchSide` 픽셀 정사각형의 최대 개수(⌈너비/patchSide⌉ × ⌈높이/patchSide⌉). 함께 적습니다(1~1024, 1~10000000).
- `maxBytes`: PNG 파일의 최대 바이트 수(65536~1000000000). 제조사가 base64 텍스트를 제한하는 경우 그 3/4을 적으세요.

동봉된 값(2026-11-14에 각 제조사의 문서로 확인): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}`(Claude Opus 4.6, Opus 4.5, Sonnet 4.6은 표준 해상도인 `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}`(GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
