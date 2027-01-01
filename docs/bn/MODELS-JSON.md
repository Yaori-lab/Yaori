# `models.json` কনফিগারেশন নির্দেশিকা

প্রযোজ্য সংস্করণ: Yaori (অস্থায়ী নাম), পূর্বনাম AkaneChat v0.9.104.2

## 0. শুরুর আগে: স্ক্রিন ব্যবহার করুন

> **মৌলিক সেটিংস পণ্যের স্ক্রিন থেকেই করা যায় (1.1)। আমরা স্ক্রিন থেকে সেটিং করার পরামর্শ দিই।**
>
> **`models.json`-এ ভুল সেটিং করলে পণ্যটি ত্রুটির কারণে চালু না-ও হতে পারে (যেমন, সেই চরিত্রটি চালু হয় না)।**

এই নথিতে বর্ণনা করা হয়েছে `config\models.json`-এ কী কী সেট করা যায়, Yaori কোন মানগুলো গ্রহণ করে, প্রতিটি প্রদানকারী ও মডেলের জন্য আসলে কোন প্যারামিটার পাঠানো হয়, এবং ফলব্যাক ও API কী কীভাবে নির্ধারিত হয়।

> গুরুত্বপূর্ণ: `models.json` যে মান গ্রহণ করে, API-ও যে তা গ্রহণ করবে এমন নয়। সাধারণ সেটিংসগুলো একাধিক প্রদানকারীর একটি সমষ্টি (superset), তাই সবসময় প্রতিটি প্রদানকারী ও মডেলের সীমা যাচাই করুন।

## 1. ফাইলটি কোথায় এবং পরিবর্তন কখন কার্যকর হয়

**প্রতিটি চরিত্রের** নিজস্ব ফাইল আছে (এটি Akane Chat-এর সেটিং নয়)।

| ফাইল | ভূমিকা |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | সেই চরিত্র আসলে যা ব্যবহার করে |
| `independent-character-source\config\models.json` (IC-Source) | নতুন চরিত্রের টেমপ্লেট; Akane Chat-এর “ডিফল্ট AI মডেল”-ও এখান থেকেই বেছে নেওয়া হয় |

- চরিত্র চালু হওয়ার সময় এটি পড়ে। সম্পাদনার পরে **সেই চরিত্রটি পুনরায় চালু করুন** (`stop-all.cmd` → `start-all.cmd` করলেও হয়)।
- সব চরিত্র একইভাবে বদলাতে চাইলে IC-Source এবং প্রতিটি চরিত্র সম্পাদনা করুন।
- ফাইলটি কঠোরভাবে যাচাই করা হয়। অজানা কোনো ফিল্ড বা সীমার বাইরের কোনো মান থাকলে সেই চরিত্র চালু হয় না (ত্রুটিটি `console.txt`-এ এবং “সাম্প্রতিক ত্রুটি”-তে থাকে)।
- আপডেট টুল (deploy) আপনার ইনস্টল করা মান এবং আপনার যোগ করা মডেল রেখে রিলিজের `models.json` একত্রিত করে।
  - `models` তালিকা: যে মডেল রিলিজেও আছে, তার ক্ষেত্রে আপনার মান এবং সেই মডেলে আপনার যোগ করা কী (যেমন `temperature`) যেমন আছে তেমনই থাকে, শুধু রিলিজে নতুন কী যোগ হয়; কিছুই সরানো বা প্রতিস্থাপন করা হয় না। আপনার যোগ করা মডেল থেকে যায়। রিলিজে নতুন মডেল যোগ করা হয় (নতুন AI মডেল প্রায়ই আসে, তাই প্রতিটি রিলিজ নতুন মডেলসহ একটি `models.json` সঙ্গে দেয়)।
  - `models` তালিকা ছাড়া বাকি সব (`disabledProviders`, Embedding ইত্যাদি): রিলিজে আর নেই এমন কী সরানো হয়, নতুন কী যোগ করা হয়। একত্রিত করার পরে কোনো মেরামত হয় না, এবং বদলে যাওয়া সঙ্গে দেওয়া মান নতুন করে লেখা হয় না। রিলিজ আর সমর্থন করে না এমন প্রদানকারী, ফিল্ড বা মডেল থেকে গেলে আপডেট প্রোগ্রাম বদলানোর আগেই থেমে যায় এবং কারণ দেখায় (কিছুই বদলায় না); `models.json` ঠিক করে আবার আপডেট করুন।

### 1.1 স্ক্রিনে সম্পাদনা

হাতে সম্পাদনা করলে চরিত্র চালু না-ও হতে পারে, তাই Akane Chat-এর সেটিংস থেকে এটি সম্পাদনা করা যায়।

- “ডিফল্ট AI মডেল”-এর পাশের **উন্নত সেটিংস**: IC-Source-এ (নতুন চরিত্রের টেমপ্লেট) ডিফল্ট AI মডেলের এন্ট্রি সম্পাদনা করে। “সব চরিত্রে সেট করুন” এই সেটিংস প্রতিটি চরিত্রকেও দেয়, যা **পরেরবার চালু হওয়া থেকে** ব্যবহৃত হয়।
- সম্পাদনাযোগ্য: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`।
- **শুধু মডেলটি যে মান অনুমোদন করে (5. থেকে 8.-এর নিয়ম) এবং যা আসলে পাঠানো হয়, সেগুলোই দেখানো হয়।** পুরো ফাইলটি চরিত্র চালুর সময়ের একই যাচাইয়ে উত্তীর্ণ হলেই কেবল সংরক্ষণ হয় (নইলে কারণ দেখানো হয় এবং ফাইল বদলায় না)।
- Akane Chat-এ চরিত্রের “সম্পাদনা”-র **উন্নত সেটিংস**: সেই চরিত্রের নিজস্ব `models.json`-এ বেছে নেওয়া মডেলের এন্ট্রি সম্পাদনা করে। চরিত্র নিজেই এটি সংরক্ষণ করে, যা **পরেরবার চালু হওয়া থেকে** ব্যবহৃত হয় (চলমান অবস্থায় এটি `models.json` লেখে না; সেটিংস তার ফোল্ডারের `character-pending-model-entry.json`-এ অপেক্ষা করে — একাধিক মডেল অপেক্ষা করতে পারে, পরেরবার চালুর সময় একসঙ্গে যাচাই ও প্রয়োগ করা হয়)।
- **Aux মডেলের উন্নত সেটিংস**: ডায়ালগে Aux মডেলের ডানদিকের বোতাম সেই Aux মডেলের এন্ট্রিও সম্পাদনা করে। যে মডেল চরিত্রের AI মডেল হতে পারে না (`selectable: false`), সেগুলোও Aux মডেল হিসেবে বেছে নেওয়া যায়। ডিফল্ট AI মডেলের “সব চরিত্রে সেট করুন” Aux মডেলের সেটিংসও সঙ্গে দেয়।
- Heaven's Door-এর এডিটরের **উন্নত সেটিংস**: Akane Chat-এ চরিত্রের “সম্পাদনা”-র মতোই (বইয়ে রূপান্তরিত চরিত্রের ক্ষেত্রে সংরক্ষণ সেই অনুরোধে যায় যা তার পরেরবার চালুর সময় প্রয়োগ হয়; Heaven's Door `models.json` লেখে না)।
- “চরিত্র যোগ করুন”-এর **উন্নত সেটিংস**: টেমপ্লেটের (IC-Source-এর) সেটিংস থেকে শুরু হয়; সংরক্ষিত সেটিংস স্ক্রিন ধরে রাখে এবং তৈরির সঙ্গে যায় (নতুন চরিত্রের অনুরোধ হিসেবে রাখা হয়, প্রথমবার চালুর সময় প্রয়োগ হয়)। টেমপ্লেটের `models.json` বদলায় না।

## 2. সামগ্রিক গঠন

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

| ফিল্ড | ধরন | অর্থ |
|---|---|---|
| `version` | number | শুধু `1` |
| `disabledProviders` | string[] | পুরোপুরি বন্ধ করা প্রদানকারী (ঐচ্ছিক) |
| `embeddingModels` | object[] | Embedding মডেলের তালিকা (আবশ্যক; → 9.) |
| `imageModels` | object[] | ছবি তৈরির মডেলের তালিকা (ঐচ্ছিক; → 18.) |
| `models` | object[] | কথোপকথনে ব্যবহৃত মডেল |

## 3. `disabledProviders`

এই এগারোটি মান গ্রহণযোগ্য (`local` হলো লোকাল LLM, `router` হলো OpenAI-সামঞ্জস্যপূর্ণ রাউটার)।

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

উদাহরণ:

```json
"disabledProviders": ["sakana", "xai"]
```

নিষ্ক্রিয় করা প্রদানকারীর মডেলগুলো:

- চরিত্রের AI মডেল বা Akane Chat-এর “ডিফল্ট AI মডেল” হিসেবে দেখানো হয় না;
- কথোপকথনের ফলব্যাক এবং অভ্যন্তরীণ চিন্তাপ্রক্রিয়া (SpeechIntent, Active Context, Recent Episodic, LongMemory, …) থেকে বাদ পড়ে;
- যেকোনো অনুরোধের আগেই এড়িয়ে যাওয়া হয়, তাই কোনো অপেক্ষা হয় না।

মডেলের সংজ্ঞাগুলো নিজে থেকে যায়।

## 4. মডেলের ফিল্ড

শুধু এই 25টি ফিল্ড গ্রহণযোগ্য। অন্য যেকোনো ফিল্ড (`thinkingLevel`-সহ) ত্রুটি।

| ফিল্ড | আবশ্যক | ধরন / সীমা | ডিফল্ট |
|---|---|---|---|
| `id` | হ্যাঁ | 1–80টি অক্ষর, সংখ্যা, `.` `_` `-`; অনন্য | — |
| `label` | হ্যাঁ | 1–120 অক্ষর | — |
| `provider` | হ্যাঁ | 3.-এর আটটির একটি | — |
| `apiModel` | হ্যাঁ | 1–160 অক্ষর | — |
| `auxModel` | হ্যাঁ | একই প্রদানকারীর একটি মডেলের `id` | — |
| `deliberationModel` | না | একই প্রদানকারীর একটি মডেলের `id` (মনের ভেতরের বৈঠকের পরে উত্তর লেখার মডেল; কেবল এক স্তর; → 4.5; সঙ্গে আসা OpenAI, Anthropic, Meta, xAI ও DeepSeek-এর AI মডেলে নিজের কোম্পানির শীর্ষ মডেল লেখা থাকে) | সেই AI মডেল নিজেই |
| `apiKeyEnv` | Sakana ও local ছাড়া হ্যাঁ | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (না থাকলেও কল করা হয়) |
| `fallback` | হ্যাঁ | মডেলের `id`-এর অ্যারে (খালি হতে পারে) | — |
| `selectable` | না | true / false | true |
| `defaultCharacterModel` | না | true / false | নেই |
| `maxTokens` | না | পূর্ণসংখ্যা 512–131072 | 8192 |
| `contextWindowTokens` | না | পূর্ণসংখ্যা 2048–2000000 | বাজেট হিসাবের জন্য 65536 |
| `vision` | না | শুধু `true`। মডেলটি ছবি দেখে: USER-এর সর্বশেষ PNG ছবিগুলো তাকে দেওয়া হয় (যেকোনো প্রদানকারীর মডেলের জন্য; মডেলটি ছবি সামলাতে পারে কি না আপনি যাচাই করে লেখেন; সঙ্গে দেওয়া যে মডেলগুলো ছবি পড়ে (সব Sakana মডেল এবং Muse Spark 1.2 ও 1.3-সহ) সেগুলোতে চালু, উন্নত সেটিংসের “ছবি দেখা” দিয়ে বদলানো যায়) | নেই (দেখে না) |
| `visionLimits` | না | দেওয়া ছবির সর্বোচ্চ আকার (নিচের “visionLimits”); `vision` বন্ধ থাকলে অব্যবহৃত | নেই (ছবি যেমন আছে তেমন যায়; ডিকোডারেরও কোনো সীমা নেই) |
| `idleTimeoutSeconds` | না | 1 বা তার বেশি পূর্ণসংখ্যা, ঊর্ধ্বসীমা নেই | 900 |
| `temperature` | না | সংখ্যা 0–2 | নেই |
| `reasoning` | না | `{ "enabled": bool, "effort": … }` | নেই |
| `verbosity` | না | low / medium / high (শুধু GPT 6 Sol) | নেই |
| `embedding` | না | `embeddingModels`-এর `id`-এর অ্যারে (→ 9.; সঙ্গে দেওয়া OpenAI ও Google AI মডেলগুলো `auxModel`-এর পাশে নিজ নির্মাতার 1536 মাত্রার মডেলটির নাম দেয়; অন্যগুলোতে এটি নেই, তাদের ডিফল্ট কী এবং নিবন্ধিত লোকাল সার্ভারের ওপর নির্ভর করে) | ডিফল্ট (9.) |
| `baseUrl` | শুধু local, না | OpenAI-সামঞ্জস্যপূর্ণ সার্ভারের /v1 URL (→ 7.15) | নেই (নিবন্ধিত নয়) |
| `searchUrl` | শুধু local, না | ওয়েব অনুসন্ধানের SearXNG URL (→ 7.15) | নেই (“Brave Search” API কী থাকলে তা দিয়ে অনুসন্ধান, নইলে অনুসন্ধান নেই) |
| `imageModel` | না | `imageModels`-এর একটি `id` (এই AI মডেলের সেটের ছবির মডেল; সঙ্গে দেওয়া OpenAI, Google ও xAI-এর AI মডেলগুলো `auxModel`-এর পাশে নিজ নির্মাতার প্রথমটির নাম দেয়) | একই `provider`-এর `imageModels`-এর প্রথমটি (local: প্রথম লোকাল ছবির সার্ভার; না থাকলে: আঁকে না) |
| `pricing` | না | ড্রপডাউনে দেখানো মূল্য (নিচের “pricing”)। এটি না থাকলে “দাম অজানা” দেখানো হয় |
| `capabilities` | না | মডেল কী নেয় (চিন্তার স্তর, চিন্তা চালু বা বন্ধ, `temperature`, `verbosity`); লেখা থাকলে পণ্যের নিজের সারণির বদলে এটি ব্যবহৃত হয় (→ 7.19) | কিছু নয় (পণ্যের সারণি) |
| `imageFallback` | না | `imageModels`-এর `id`-এর একটি অ্যারে (ছবির মডেল আঁকতে না পারলে উপর থেকে ক্রমে চেষ্টা করা ছবির মডেল; প্রতিটি `id` একবার; খালি অ্যারে মানে ফলব্যাক নেই; API কী ছাড়া ক্লাউড মডেল এবং URL ছাড়া লোকাল মডেল বাদ পড়ে; সরিয়ে ফেলা লোকাল ছবির সার্ভার অ্যারে থেকে বেরিয়ে যায়) | ডিফল্ট ক্রম: সব লোকাল ছবির সার্ভার (`imageModels`-এর ক্রমে), তারপর OpenAI, Google, xAI ও Meta-এর `imageModels`-এর প্রথমটি (সর্বশেষ) |
| `custom` | না | `true` (অন্য কিছু নয়)। উন্নত সেটিংসে অন্য নামে সংরক্ষিত কাস্টম AI মডেল; এর `label` অন্য কোনো AI মডেলের নয়; মুছে ফেলা যায় | নেই |

### 4.1 `id`

Yaori-এর নিজস্ব মডেল ID। এটি চরিত্র কার্ডের `model`, `fallback`, `auxModel`, “ডিফল্ট AI মডেল”, লগ এবং AI Model Activity-তে ব্যবহৃত হয়।

`id` API-তে পাঠানো মডেলের নাম নয়: `"id": "namazu"`-এর সঙ্গে `"apiModel": "sakana-namazu"` ঠিক আছে। একই `apiModel` একাধিক `id`-এর অধীনে নিবন্ধিত হতে পারে (যেমন একই Fugu, মাসিক সাবস্ক্রিপশনের API কী-র জন্য `fugu` এবং ব্যবহার অনুযায়ী মূল্যের API কী-র জন্য `fugu-payg`)।

কোনো `id` বদলালে, যে চরিত্র কার্ডের `model` এবং অন্য মডেলের `fallback` ও `auxModel` সেটিকে নির্দেশ করে সেগুলোও বদলান।

### 4.2 `label`

স্ক্রিনে ও লগে দেখানো নাম। এটি API-কে প্রভাবিত করে না। একাধিক মডেলের একই লেবেল থাকতে পারে।

### 4.3 `provider`

কোন API পদ্ধতি ব্যবহার হবে। এটি শুধু একটি লেবেল নয়: এটি এন্ডপয়েন্ট, অনুরোধের ফরম্যাট, API কী-র মানক নাম, reasoning কীভাবে পাঠানো হয় এবং ওয়েব অনুসন্ধান কীভাবে কাজ করে তা নির্ধারণ করে।

তাই শুধু `models.json` দিয়ে অজানা কোনো প্রদানকারী বা ইচ্ছেমতো এন্ডপয়েন্ট (URL) যোগ করা যায় না।

| provider | এন্ডপয়েন্ট |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (ওয়েব অনুসন্ধানের সময় `/v1/responses`) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (একটি লোকাল LLM; URL হলো এন্ট্রির `baseUrl`; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (একটি OpenAI-সামঞ্জস্যপূর্ণ রাউটার; URL হলো এন্ট্রির `baseUrl` (রাউটারের), কী হলো সেই রাউটারের (প্রথমটি `ROUTER_API_KEY`, দ্বিতীয়টি `ROUTER_2_API_KEY` …: এন্ট্রির `apiKeyEnv`); “API কী / লোকাল LLM সেটিংস”-এর “OpenAI-সামঞ্জস্যপূর্ণ রাউটার” উইন্ডো টিক দেওয়া প্রতিটি মডেলের জন্য একটি কাস্টম AI মডেল লেখে; `searchUrl` নেই) |

### 4.4 `apiModel`

প্রদানকারীর API-তে আসলে যে মডেল ID পাঠানো হয়।

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

অফিসিয়াল মডেল ID ভুল হলে সঠিক API কী থাকলেও `404 Model not found` বা অনুরূপ ত্রুটি আসে। মডেল যোগ করার সময় প্রদানকারীর মডেল তালিকায় আসল API মডেল ID যাচাই করুন।

### 4.5 `auxModel`

হালকা অভ্যন্তরীণ চিন্তাপ্রক্রিয়ার জন্য Aux মডেলের `id`। এই কাজগুলো AI মডেল নয়, `auxModel` ব্যবহার করে:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- এটি অবশ্যই **একই প্রদানকারীর** মডেল হতে হবে (নইলে ত্রুটি)। কোনো মডেল নিজের নামও দিতে পারে।
- শুধু এক স্তর অনুসরণ করা হয় (`auxModel`-এর নিজের `auxModel` ব্যবহৃত হয় না)।
- Aux মডেলের রুট হলো Aux মডেলের নিজস্ব `fallback`।

### 4.6 `apiKeyEnv`

এই মডেল তার API কী-র জন্য যে এনভায়রনমেন্ট ভেরিয়েবল অগ্রাধিকার দেয়। প্রথমে একটি বড় হাতের অক্ষর, তারপর বড় হাতের অক্ষর, সংখ্যা ও `_` (2–80 অক্ষর)।

| provider | মানক ভেরিয়েবল |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (মাসিক সাবস্ক্রিপশন) / `NAMAZU_API_KEY` (ব্যবহার অনুযায়ী মূল্য) |
| `router` | `ROUTER_API_KEY` (উইন্ডো যে এন্ট্রিগুলো লেখে সেগুলো `apiKeyEnv`-এ এর নাম দেয়; পরের রাউটারগুলোর হলো `ROUTER_2_API_KEY` …, এবং কোনো রাউটারের মডেলের কী শুধু সেই নামেই খোঁজা হয়: অন্য রাউটারের কী কখনো ব্যবহৃত হয় না) |

Akane Chat-এর মেনুর “API কী”-তে দেওয়া API কী IC-Source এবং প্রতিটি চরিত্রের `.env`-এ লেখা হয়। Sakana-র দুটি এন্ট্রি আছে: মাসিক সাবস্ক্রিপশন (`SAKANA_API_KEY`) এবং ব্যবহার অনুযায়ী মূল্য (`NAMAZU_API_KEY`)।

**খোঁজার ক্রম** ব্যবহার নির্দেশিকার “API কী সেট করা”-র মতোই (শুধু এই চারটি ধাপ): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_মানক নাম → 4. মানক নাম (প্রতিটি নাম একবার)। `chara-1` ID-র চরিত্রের ক্ষেত্রে (ID বড় হাতের অক্ষরে রূপান্তরিত হয় এবং `-` হয়ে যায় `_`):

`apiKeyEnv` মানক নাম থেকে আলাদা হলে (যেমন `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

`apiKeyEnv` নিজেই মানক নাম হলে, বা বাদ দেওয়া হলে (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana-র ব্যবহার অনুযায়ী মূল্যের API কী আলাদা**: `"provider": "sakana"` এবং `"apiKeyEnv": "NAMAZU_API_KEY"` হলে মানক নামও `NAMAZU_API_KEY`, তাই শুধু `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` খোঁজা হয়, এবং মাসিক সাবস্ক্রিপশনের `SAKANA_API_KEY` **কখনো** ব্যবহৃত হয় না (তাই অন্য চুক্তিতে কোনো বিল হয় না)। Sakana-র অন্য যেকোনো `apiKeyEnv`-এর ক্ষেত্রে মানক নাম `SAKANA_API_KEY`।

শুধু Sakana-ই `apiKeyEnv` বাদ দিতে পারে (`SAKANA_API_KEY`)। অন্য প্রদানকারীর ক্ষেত্রে বাদ দেওয়া চরিত্র, Akane Chat-এর “ডিফল্ট AI মডেল”, Heaven's Door এবং “চরিত্র যোগ করুন” — সবখানেই সমানভাবে ত্রুটি (প্রদানকারী থেকে নাম অনুমান করা হয় না)। খালি মান এবং `PASTE_KEY_HERE` কী হিসেবে গণ্য হয় না।

ব্যবহারযোগ্য API কী ছাড়া কোনো মডেল কোনো অনুরোধ পাঠায় না এবং সঙ্গে সঙ্গে পরের ফলব্যাকে চলে যায়।

### 4.7 `fallback`

প্রথমটি ব্যবহার করা না গেলে তার বদলে যে মডেলগুলো ব্যবহার হয়, অগ্রাধিকারের ক্রমে।

**ফলব্যাক শুধু এক স্তরের।** A-র `fallback`-এ B এবং B-র ফলব্যাকে C থাকলে, A ব্যবহারকারী চরিত্র কখনো C-তে পৌঁছায় না।

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- প্রতিটি ID অবশ্যই `models`-এ থাকতে হবে।
- একাধিকবার লেখা ID যতবার লেখা ততবার, লেখার ক্রমে চেষ্টা করা হয় (পুনরাবৃত্তি একত্রিত করা হয় না)। প্রায়ই ব্যর্থ হয় এমন মডেল পরপর কয়েকবার লিখলে পরেরটিতে যাওয়ার আগে কয়েকবার চেষ্টা করা হয় (Gemini তিনবার ব্যর্থ হয়ে চতুর্থ বা পঞ্চম চেষ্টায় উত্তর দিতে পারে)।
- AI সেবা যে মডেল আপনার API কী দিয়ে বিনামূল্যে একেবারেই ব্যবহার করতে দেয় না, সেটি প্রায় এক ঘণ্টার জন্য ক্রমের শেষে চলে যায়। সেটি প্রথম মডেল হলে এবং তার `auxModel` `fallback`-এ থাকলে আগে `auxModel` চেষ্টা করা হয়।
- `selectable: false` মডেলগুলো ফলব্যাকের লক্ষ্য হতে পারে।
- `disabledProviders`-এর মডেলগুলো পাঠানোর আগে সরিয়ে ফেলা হয়।
- প্রথম মডেলটিকেই লিখলে রুটের মধ্যে সেটি আবার চেষ্টা করা হয় (কার্যত পুনঃচেষ্টা)।

পরেরটিতে যাওয়ার প্রধান কারণ:

- API কী নেই
- নেটওয়ার্ক ব্যর্থতা; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- ডেটা না আসার সময়সীমা (`idleTimeoutSeconds`)
- ভাঙা বা খালি উত্তর (প্রথমে একই মডেলে সর্বোচ্চ তিনবার পুনঃচেষ্টা; Gemini-তে একবার)

প্রদানকারীর নিরাপত্তা নীতির কারণে ব্লক (HTTP 451 ইত্যাদি) কথোপকথনে অন্য মডেল দিয়ে এড়ানো হয় না। শুধু যে অভ্যন্তরীণ প্রক্রিয়া কখনো কথায় পরিণত হয় না, যেমন স্মৃতি তৈরি, সেটিই পরের মডেলে যায়।

### 4.8 `selectable`

মডেলটি চরিত্রের AI মডেল হিসেবে (“চরিত্র যোগ করুন”, Heaven's Door, Akane Chat-এর এডিটর) এবং “ডিফল্ট AI মডেল” হিসেবে দেখানো হবে কি না। বাদ দিলে `true`।

ড্রপডাউনগুলো `models`-এর ক্রম অনুসরণ করে (নাম নয়)। সঙ্গে দেওয়া models.json তালিকায় আছে (নির্মাতা অনুযায়ী, নতুন ও উঁচু স্তরের আগে), দেখানো হয় না এমন এন্ট্রিগুলো তাদের সমগোত্রীয়দের পাশে। উন্নত সেটিংসে তৈরি কাস্টম AI মডেল যে মডেল থেকে তৈরি (একই `provider`, `apiModel` ও `apiKeyEnv`-এর প্রথম কাস্টম-নয় মডেল) তার ঠিক পরে আসে, তৈরির ক্রমে। `fugu-ultra` (Sakana Fugu Ultra)-ও দেখানো হয়।

`false` মডেলটিকে নিষ্ক্রিয় করে না: এটি তখনও ফলব্যাকের লক্ষ্য, `auxModel` এবং যে চরিত্রগুলো ইতিমধ্যে এটি ব্যবহার করে তাদের মডেল হতে পারে।

নিচের সবগুলো সত্য হলে মডেলটি দেখানো হয়:

1. `selectable` `false` নয়
2. এর প্রদানকারী `disabledProviders`-এ নেই
3. সেই চরিত্রের (বা IC-Source-এর) এর জন্য ব্যবহারযোগ্য API কী আছে

### 4.9 `defaultCharacterModel` (নতুন)

নতুন চরিত্রের প্রাথমিক AI মডেল চিহ্নিত করে।

- Akane Chat-এর “ডিফল্ট AI মডেল” সেটিং বেছে নেওয়া এবং ব্যবহারযোগ্য হলে সেটিই প্রাথমিক মডেল।
- নইলে ব্যবহারযোগ্য মডেলগুলোর মধ্যে `models.json`-এ যে প্রদানকারী প্রথমে আসে সেটি বেছে নেওয়া হয়, এবং তার `defaultCharacterModel: true` থাকা প্রথম মডেলটি (না থাকলে তার প্রথম মডেল) প্রাথমিক মডেল হয়।

একাধিক মডেলে `true` থাকতে পারে (তাদের ক্রম নির্ধারণ করে)।

সঙ্গে দেওয়া চিহ্ন: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), Sakana-র জন্য Fugu Max (`fugu-max`, মাসিক সাবস্ক্রিপশন) ও Fugu Max (`fugu-max-payg`, ব্যবহার অনুযায়ী মূল্য), XAI Grok 4.7 (`grok-4.7`): প্রতিটি API কী-র জন্য একটি। চরিত্র যোগ করার সময় প্রথম পাওয়া কী-র মডেলগুলোর মধ্য থেকে বেছে নেওয়া হয় (শুধু Sakana-র ব্যবহার অনুযায়ী মূল্যের কী থাকলে: Fugu Max)। আপডেট ইনস্টল করা models.json-এর চিহ্ন বদলায় না।

### 4.10 `maxTokens`

একবারের তৈরিতে সর্বোচ্চ আউটপুট টোকেন। পূর্ণসংখ্যা 512–131072, ডিফল্ট 8192। `contextWindowTokens` থাকা মডেলের ক্ষেত্রে, যে মানের সঙ্গে আরও 1024 যোগ করলে `contextWindowTokens`-এ পৌঁছায় তা প্রত্যাখ্যাত হয় (ইনপুটের জন্য কোনো জায়গা থাকত না)।

এটি কনটেক্সট উইন্ডো নয়। প্রদানকারীর আসল সীমার চেয়ে বড় মান সেই সীমা ছাড়াতে পারে না।

সঙ্গে দেওয়া মান (প্রদানকারী অনুযায়ী, কারণ যে মডেলগুলো চিন্তাকে আউটপুটের মধ্যে গোনে সেগুলো 8192-তে উত্তরের মাঝপথে কেটে যেতে পারে):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

আপনার নিজের `models.json`-এর মানগুলো যেমন আছে তেমনই থাকে (0.8 ব্যবহারকারীদের ডেটা শুধু মাইগ্রেশন টুলের মাধ্যমে বদলায়)।

### 4.11 `contextWindowTokens`

মডেলের কনটেক্সট উইন্ডো, যা দিয়ে Yaori ঠিক করে কতটা ইনপুট (চরিত্র কার্ড, Active Context, Recent Episodic, LongMemory, জ্ঞান, কথোপকথন) ভরবে। এটি API-তে পাঠানো হয় না। পূর্ণসংখ্যা 2048–2000000।

- বাদ দিলে বাজেট হিসাবের জন্য **65536** টোকেন ধরা হয়।
- ইনপুট বাজেট হলো রুটের সবচেয়ে ছোট মডেলের “সীমার 80%” এবং “সীমা − আউটপুট সীমা − 1024”-এর মধ্যে ছোটটি।
- তাই আসলের চেয়ে বড় মান দিলে ফলব্যাক মডেলে ইনপুট উপচে পড়তে পারে। ইনপুট বাজেট ছাড়ালেও চরিত্র ত্রুটি ছাড়াই কথা বলে: চরিত্র কার্ড, নিয়ম, Acquired Identity, যাকে বলা হচ্ছে সেই ব্যক্তি এবং সর্বশেষ বার্তা সবসময় পুরোটা দেওয়া হয়, কথোপকথন ও স্মৃতি যতটা ধরে ততটা, এবং যে স্মৃতি ধরে না তা পুরোটাই বাদ পড়ে, একবারে একটি রেকর্ড করে (ব্যবহার নির্দেশিকার “লোকাল LLM দিয়ে চরিত্রের কথা বলা”)। খুব ছোট মান দিলে স্মৃতির জন্য কম জায়গা থাকে।

### 4.12 `idleTimeoutSeconds`

API থেকে কিছু না আসা অবস্থায় কত সেকেন্ড অপেক্ষা করা হবে। 1 বা তার বেশি পূর্ণসংখ্যা, ঊর্ধ্বসীমা নেই, ডিফল্ট 900 (টাইমারের 2147483 সেকেন্ডের চেয়ে বড় মান হলে ততক্ষণ অপেক্ষা করে)। সঙ্গে দেওয়া মান 900 সেকেন্ড (Sakana Fugu Ultra 1800 সেকেন্ড)। ছেড়ে দেওয়া কলের অর্থ ও বিদ্যুৎ নষ্ট হয়, তাই খুব ছোট করবেন না।

ডেটা আসলেই এটি আবার শুরু হয়, তাই এটি **নীরবতার সীমা**, পুরো অনুরোধের সীমা নয়। যে মডেলগুলো অনেকক্ষণ চিন্তা করে, সেগুলোর ক্ষেত্রে খুব ছোট হলে সহজেই টাইমআউট হয়।

লোকাল AI মডেলের (`provider` `local`) ক্ষেত্রে লোড ব্যালান্সারের সারিতে অনুরোধ যতক্ষণ অপেক্ষা করে তা গোনা হয় না, এবং যে সার্ভার থেমে গেছে বা যার কাছে পৌঁছানো যায় না, সেটি এতক্ষণ অপেক্ষা না করেই কল শেষ করে (15 সেকেন্ড কিছু না এলে সার্ভারকে জিজ্ঞেস করা হয়, এবং পরপর তিনটি প্রশ্নের 5 সেকেন্ডের মধ্যে উত্তর না এলে শেষ হয়; সর্বনিম্ন প্রায় 40 সেকেন্ড)। লোড ব্যালান্সারের নিজস্ব 10 মিনিটের সীমা চরিত্রের কলে প্রযোজ্য নয়, তাই 600 সেকেন্ডের বেশি মান সেট করা অনুযায়ীই ব্যবহৃত হয়।

## 5. `temperature`

```json
"temperature": 1
```

0 থেকে 2 পর্যন্ত সংখ্যা লেখা যায়, কিন্তু **লেখা যাওয়া আর পাঠানো হওয়া আলাদা বিষয়।**

| প্রদানকারী / মডেল | `temperature` |
|---|---|
| Meta (Muse Spark) | পাঠানো হয় |
| GPT 6 Sol | শুধু reasoning কার্যত বন্ধ থাকলে (`effort: none`) পাঠানো হয় |
| GPT 6.1 Sol | ত্রুটি |
| অন্যান্য OpenAI | পাঠানো হয় না |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | ত্রুটি |
| অন্যান্য Anthropic | পাঠানো হয় না |
| Grok 4.3, Grok 4.7 | ত্রুটি |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | ত্রুটি |
| Sakana | পাঠানো হয় না |
| Gemini | পাঠানো হয় না |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

দুটোই ঐচ্ছিক। `"reasoning": {}` আর `reasoning` বাদ দেওয়া একই (কিছু নির্দিষ্ট নয়)।

- `enabled`: true / false
- `effort`: সাতটি মানের একটি `none` `minimal` `low` `medium` `high` `xhigh` `max`

**প্রতিটি মডেল সাতটিই গ্রহণ করে না।** 7. দেখুন।

## 7. মডেল অনুযায়ী reasoning

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (`minimal` নয়)
- `enabled: false` পাঠানো হয় `effort: none` হিসেবে। `effort` ছাড়া `enabled: true` হলো `medium`। `reasoning` ছাড়া প্রদানকারীর ডিফল্ট (medium) প্রযোজ্য।
- `{ "enabled": false, "effort": "high" }` এবং `{ "enabled": true, "effort": "none" }` ত্রুটি।
- `temperature` শুধু `effort: none`-এর সঙ্গে পাঠানো হয়।
- `verbosity` শুধু এই মডেলে কাজ করে (8.)।

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (`none` বা `minimal` নয়)
- `enabled: false` এবং `temperature` ত্রুটি।

### 7.3 অন্যান্য OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) এবং GPT 6 Astra শুধু `effort` `low` `medium` `high` `xhigh` `max` নেয় (`none` ও `minimal` ত্রুটি); `temperature` ও `enabled` ত্রুটি।

সাতটি মানই লেখা যায়, কিন্তু শুধু `effort` পাঠানো হয়, `"reasoning": { "effort": "..." }` হিসেবে। `enabled` ব্যবহৃত হয় না। মডেলটি মান গ্রহণ করবে কি না তা মডেলের ওপর নির্ভর করে।

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- চিন্তা সবসময় চালু। `enabled: false` এবং `temperature` ত্রুটি।
- `enabled: true` পাঠানো হয় Anthropic-এর adaptive thinking হিসেবে, এবং `effort` পাঠানো হয় `output_config.effort` হিসেবে।

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` ত্রুটি।
- `enabled: false` হলে `between_tools` চিন্তা ব্যবহৃত হয়, এবং শুধু `low` `medium` `high` অনুমোদিত (`xhigh` ও `max` ত্রুটি)।

### 7.6 অন্যান্য Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` পাঠানো হয় `thinking.type` হিসেবে (true: `adaptive`, false: `disabled`) এবং `effort` পাঠানো হয় `output_config.effort` হিসেবে। মডেল সমর্থন করে না এমন সমন্বয় প্রদানকারী প্রত্যাখ্যান করতে পারে। অফিসিয়াল স্পেসিফিকেশন অনুযায়ী চালুর সময় নিচের বিষয়গুলো যাচাই করা হয়:

- Claude Fable 5.2 (সঙ্গে দেওয়া), Fable 5.1, Fable 5: adaptive thinking সবসময় চালু, তাই `enabled: false` ত্রুটি। `effort` হলো `low` `medium` `high` `xhigh` `max`। `temperature` ত্রুটি।
- Claude Opus 5: `effort` `xhigh` বা `max`-এর সঙ্গে `enabled: false` ত্রুটি (এই সমন্বয়ে API 400 ফেরত দেয়)।
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): সঙ্গে দেওয়া `models.json`-এ নেই (এর অফিসিয়াল অবসর 2026-10-15 বা তার পরে)। নিজের `models.json`-এ লিখলে যাচাইগুলো হলো: ম্যানুয়াল extended thinking মডেল (`budget_tokens`-সহ `thinking.type: "enabled"`), adaptive নয়, এবং `output_config.effort` ছাড়া। চিন্তার বাজেট বাস্তবায়িত নয়, তাই `enabled: true` এবং `effort` ত্রুটি (`enabled: false` বা বাদ দেওয়া)। এর কনটেক্সট উইন্ডো 200K।
- Claude Opus 4.8-এর হালকা এন্ট্রি `claude-opus-4-8-aux` (Claude Haiku 4.5-এর বদলে Claude 4.x-এর `auxModel`): সাধারণ `claude-opus-4-8`-এর মতো একই `apiModel`, `selectable: false` (চরিত্রের মডেল হিসেবে দেখানো হয় না; এই বাদ দেওয়া হয় `models.json`-এর `selectable` দিয়ে, কোড দিয়ে নয়), `maxTokens` 8192 এবং `"reasoning": { "enabled": false, "effort": "low" }` (চিন্তা বন্ধ, সর্বনিম্ন effort)। এটি `claude-opus-4-8` ও `claude-opus-4-7`-এর `auxModel` এবং `claude-haiku-5-5`-এর প্রথম `fallback`। এর মূল্য Opus 4.8-এর মতো (প্রতি MTok $5 / $25), তাই অভ্যন্তরীণ কাজে Haiku 4.5-এর ($1 / $5) চেয়ে বেশি খরচ হয়।

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: শুধু `high` `xhigh` `max` (অফিসিয়াল: `high` ও `xhigh`; `max` গ্রহণ করা হয় এবং `xhigh` হিসেবে ধরা হয়; প্রতিটি Fugu একইভাবে যাচাই করা হয়)
- শুধু `"reasoning": { "effort": "..." }` পাঠানো হয়। `enabled` নেই; লিখলে ত্রুটি।

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- চিন্তা ডিফল্টভাবে চালু। এটি `enabled` (true / false) দিয়ে বদলানো হয়, পাঠানো হয় `"chat_template_kwargs": { "thinking": true|false }` হিসেবে। `effort` অফিসিয়াল স্পেসিফিকেশনে নেই, তাই লিখলে ত্রুটি।
- `max_output_tokens` (`maxTokens`)-এর মধ্যে চিন্তার টোকেন অন্তর্ভুক্ত (অফিসিয়াল ডিফল্ট 65,536)। সঙ্গে দেওয়া `maxTokens` হলো 32768 (4.10)।
- কনটেক্সট উইন্ডো 256K (সঙ্গে দেওয়া `contextWindowTokens` হলো 256000)।
- চলমান কথোপকথন: অফিসিয়াল স্পেসিফিকেশন অনুযায়ী API স্টেটলেস, এবং আগের উত্তরের `output` (সম্পন্ন ওয়েব অনুসন্ধানের `namazu_encrypted_content`-সহ) অপরিবর্তিত অবস্থায় পরের অনুরোধের `input`-এ জুড়ে দেওয়া হয়। কথা বলার জন্য (কথা ও খসড়ার পুনর্লিখন; SpeechIntent বা স্মৃতি তৈরি নয়) চরিত্র চ্যাটের সর্বশেষ সম্পন্ন `output` মেমরিতে রাখে এবং পরের কথা বলার অনুরোধের `input`-এর সামনে বসায়। প্রতি চ্যাটে শুধু সর্বশেষ উত্তর রাখা হয়, শুধু একই `apiModel`-এর জন্য, এবং শুধু চরিত্রের প্রসেস চলা পর্যন্ত (কোনো ফাইলে কিছু লেখা হয় না; পুনরায় চালুর পর প্রথম কথা এটি ছাড়াই শুরু হয়)। ব্যর্থ অনুরোধ রাখা আউটপুট ফেলে দেয়, এবং পরের অনুরোধ নতুন করে শুরু হয়। সর্বোচ্চ 64টি চ্যাট রাখা হয় (সবচেয়ে পুরোনোটি আগে বাদ পড়ে) এবং একটি এন্ট্রি সর্বোচ্চ 2 MiB (তার বেশি হলে লগে লেখা হয় এবং আবার পাঠানো হয় না)। Fugu ও অন্য প্রদানকারীরা প্রভাবিত হয় না।

### 7.9 Gemini

এটি পাঠানো হয় `thinkingConfig.thinkingLevel` হিসেবে; গ্রহণযোগ্য মান মডেল অনুযায়ী (অফিসিয়াল চিন্তার স্তর):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) সঙ্গে দেওয়া `models.json`-এ নেই (ফলব্যাক তালিকায় Gemini 3.5 Flash-Lite-এর নাম আছে; এর অফিসিয়াল বন্ধের তারিখ 2027-05-07 বা তার পরে)। নিজের `models.json`-এ লিখলে উপরের যাচাইগুলো প্রযোজ্য।

অন্য কিছু (`none`, `xhigh`, `max`, অথবা যেখানে সমর্থিত নয় সেখানে `minimal`) চালুর সময়ের ত্রুটি। `effort` ছাড়া কোনো `thinkingConfig` পাঠানো হয় না এবং মডেলের ডিফল্ট স্তর প্রযোজ্য হয়। `enabled` ব্যবহৃত হয় না।

`thinkingLevel` নামে কোনো ফিল্ড নেই (এটি ত্রুটি)। `reasoning.effort` ব্যবহার করুন।

### 7.10 Meta (Muse Spark 1.3, 1.2)

- সাধারণত Chat Completions, যেখানে `effort` পাঠানো হয় `reasoning_effort` হিসেবে।
- ওয়েব অনুসন্ধানের সময় Responses, `"reasoning": { "effort": "..." }`-সহ। তখন `none` অনুমোদিত নয় এবং `max` শুধু Muse Spark 1.3-এ।
- দুই ক্ষেত্রেই `temperature` পাঠানো হয়। `enabled` ব্যবহৃত হয় না।

`medium` বৈধ, কিন্তু Yaori এক পালায় মডেলটিকে কয়েকবার কল করে (SpeechIntent ও কথা বলা, …), তাই অপেক্ষা জমতে থাকে। দ্রুত উত্তর গুরুত্বপূর্ণ হলে `"reasoning": {}` (কিছু নির্দিষ্ট নয়) দিয়ে শুরু করুন এবং প্রয়োজনে `low` ইত্যাদি চেষ্টা করুন।

### 7.11 xAI (Grok 4.3, Grok 4.7; নতুন প্রদানকারী)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` এবং `temperature` ত্রুটি।
- শুধু `"reasoning": { "effort": "..." }` পাঠানো হয়।

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (সঙ্গে দেওয়া: `low`)
- adaptive thinking ডিফল্টভাবে চালু। `enabled: false` এবং `temperature` ত্রুটি।
- চিন্তা আউটপুট সীমার মধ্যে গোনা হয়, তাই `maxTokens` হলো 32768।
- এটি Claude 5 ও পরবর্তী মডেলগুলোর (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5) `auxModel`। এটি ব্যবহার করা না গেলে এর নিজস্ব `fallback` `claude-opus-4-8-aux`-এ যায় (7.6)।

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: শুধু `low` `medium` `high` (পাঠানো হয় `thinkingLevel` হিসেবে)
- API `temperature` উপেক্ষা করে, তাই লিখলে ত্রুটি। `enabled` ব্যবহৃত হয় না।
- `maxTokens` 32768 নিয়ে সঙ্গে দেওয়া (চিন্তা আউটপুটের মধ্যে গোনা হয়, তাই 8192 জটিল উত্তর কেটে দিতে পারে)।
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) একই রকম, `effort` `low` `medium` `high` `xhigh`।
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) Hydrogen-এর মতো।
- **Gemini Helium** (`apiModel: gemini-helium`) একই রকম, `effort` `minimal` `low` `medium` `high` `xhigh`।

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (`none` নেই; ওয়েব অনুসন্ধানের সময়ও `max`)
- এর `temperature` সমর্থন নিশ্চিত নয়, তাই লিখলে ত্রুটি।
- `"reasoning": {}` (মডেলের ওপর ছেড়ে দেওয়া) নিয়ে সঙ্গে দেওয়া। এর খরচ Muse Spark 1.3-এর প্রায় চার গুণ।
- **Muse Ember** (`apiModel: muse-ember-1.0`) একই রকম (`effort` `minimal` থেকে `max`, `none` নেই, `temperature` ত্রুটি)। effort ছাড়া API `max`-এ চিন্তা করে, তাই এটি `"effort": "low"` নিয়ে সঙ্গে দেওয়া হয়। Meta মডেলগুলোর Aux (`auxModel`) হলো Muse Ember (Muse Spark-এর মূল্যের প্রায় এক-দশমাংশ)।

### 7.15 লোকাল LLM (`provider: local`)

- লোকাল LLM-এও কথা বলার মডেল, এবং লোকাল LLM দিয়েও ওয়েব অনুসন্ধান। OpenAI-এর Chat Completions-এর মতো উত্তর দেয় এমন সার্ভার (Ollama, llama.cpp-এর সার্ভার, vLLM ইত্যাদি) চরিত্রের AI মডেল হয়।
- `baseUrl`: সার্ভারের /v1 URL (একটি GPU-তে সঙ্গে দেওয়া মডেল, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`)। এটি না থাকলে মডেলটি নিবন্ধিত হয় না এবং কল ছাড়াই এড়িয়ে যাওয়া হয় (API কী ছাড়া মডেলের মতো)। চরিত্রের “সম্পাদনা” এবং Akane Chat-এর সেটিংসের ডিফল্ট AI মডেল এটিকে “(URL সেট করা নেই)” সহ দেখায়: এটি বেছে নিয়ে [উন্নত সেটিংস]-এ URL লিখুন।
- `searchUrl`: ওয়েব অনুসন্ধানের জন্য SearXNG-এর URL (`http://<address of that PC>:8888`)। খোঁজার জায়গা থাকলে লোকাল LLM অনুসন্ধান টুল `web_search` পায়; সেটি কল করলে চরিত্র অনুসন্ধান করে ফল ফেরত দেয় (ডিফল্টভাবে প্রতি উত্তরে সর্বোচ্চ 4টি অনুসন্ধান, যা চরিত্রের “জ্ঞান ও স্মৃতি”-র “প্রতি বক্তব্যে অনুসন্ধানের সংখ্যা”-য় 1 থেকে 20 পর্যন্ত বদলানো যায়; আরও ফল মডেলের প্রসঙ্গে (`contextWindowTokens`) না ধরলে সেখানেই অনুসন্ধান থামে এবং যা পাওয়া গেছে তা দিয়ে উত্তর দেয়; শীর্ষ 5টি; উত্তরের পরে উৎস)। কোথায় খোঁজে: `searchUrl`-এর SearXNG-এ, অথবা এটি না থাকলে চরিত্রের “Brave Search (ওয়েব অনুসন্ধান)” API কী (`BRAVE_SEARCH_API_KEY`) দিয়ে Brave Search API-তে। দুটোর কোনোটিই না থাকলে অনুসন্ধান হয় না। `setup-searxng` SearXNG ইনস্টল করে (json ফরম্যাট চালু করে)।
- `apiKeyEnv`: ঐচ্ছিক, শুধু যে সার্ভার কী চায় তার জন্য (এটি না থাকলে `LOCAL_LLM_API_KEY` খোঁজা হয়, এবং কী ছাড়াও কল করা হয়)।
- `reasoning`: শুধু `enabled`। `false` চিন্তা বন্ধ করে (`reasoning_effort: "none"` এবং `chat_template_kwargs.enable_thinking: false` পাঠানো হয়)। `effort` ত্রুটি। `temperature` 0 থেকে 2; `verbosity` ত্রুটি।
- দুটি সঙ্গে দেওয়া (দুটিই নিবন্ধিত নয়): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) এবং `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`)। প্রতিটি নিজেই নিজের Aux মডেল, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, এবং `fallback`-এ অন্য মডেলগুলোর মতো প্রতিটি প্রদানকারী আছে (কী ছাড়া যেটি, সেটি এড়িয়ে যাওয়া হয়; ক্লাউড থেকে দূরে রাখতে [উন্নত সেটিংস]-এ ফলব্যাক সরিয়ে দিন)।
- Gemma 4 12B-এর দুটি: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) এবং এর Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`)। প্রতিটির [উন্নত সেটিংস]-এ তার URL দেওয়া হয়। একাধিক GPU লোড ব্যালান্সারের একটি URL দিয়ে ব্যবহৃত হয় (যখন “লোকাল AI মডেল যোগ করুন” এটিকে একাধিক GPU-তে সেট আপ করেছে; `…:11434/v1`), তাই দুটিই একই URL পায় (আলাদা URL শুধু তখন, যখন Aux নিজস্ব সার্ভারে চলে)।
- Qwen3.5 9B-এর দুটি: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) এবং এর Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`)। 11 থেকে 12 GB-র GPU-র জন্য। Gemma 4 12B-এর মতোই ব্যবহৃত হয় (`--multi-gpu`-সহ, দুটির জন্যই লোড ব্যালান্সারের একটি URL)।
- এই PC-তে (বা LAN-এর অন্য PC-তে) ইনস্টল করতে, Yaori-এর সেটিংস পাতার “লোকাল AI মডেল যোগ করুন” ব্যবহার করুন: একটি GPU-তে সঙ্গে দেওয়া মডেল llama.cpp-এর llama-server-এ চলে (পোর্ট 8096, কনটেক্সটের দৈর্ঘ্য 32768); প্রতিটি GPU-তে রাখা মডেল ও সঙ্গে না দেওয়া প্রার্থী Ollama-তে চলে, যা কনটেক্সটের দৈর্ঘ্য ধরে রাখে (পোর্ট 11434, `OLLAMA_CONTEXT_LENGTH`, ডিফল্ট 32768)। অন্য মডেলের জন্য `apiModel`-এ সেই মডেলের নাম দিয়ে একটি এন্ট্রি যোগ করুন।

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Mistral AI-এর মডেল। এগুলি `https://api.mistral.ai/v1/chat/completions`-এ ডাকা হয়, "API কী"-এর Mistral AI সারির কী (`MISTRAL_API_KEY`) দিয়ে। Mistral একটি ফরাসি কোম্পানি; কথোপকথন Mistral-এর সার্ভারে যায়।
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (সঙ্গে দেওয়া: `medium`)। শুধু `reasoning_effort` পাঠানো হয়।
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (সঙ্গে দেওয়া: `none`)। শুধু `reasoning_effort` পাঠানো হয়।
- `enabled` আর `temperature` ত্রুটি।
- এটি ছবি পড়ে (`vision: true`)। ওয়েব অনুসন্ধান কেবল তখনই, যখন ক্যারেক্টারের Brave Search API কী থাকে, লোকাল LLM-এর মতো একই টুল (`web_search`) দিয়ে।
- দুটি সঙ্গে দেওয়া হয়: `mistral-large-4` (এর Aux মডেল `mistral-small-4`, `contextWindowTokens` 1048576) এবং `mistral-small-4` (`apiModel: mistral-small-2603`; নিজেই নিজের Aux মডেল, `contextWindowTokens` 256000); দুটিরই `maxTokens` 16384।

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- DeepSeek-এর মডেল। এগুলি `https://api.deepseek.com/chat/completions`-এ ডাকা হয়, "API কী"-এর DeepSeek সারির কী (`DEEPSEEK_API_KEY`) দিয়ে। DeepSeek একটি চীনা কোম্পানি; কথোপকথন DeepSeek-এর সার্ভারে যায়।
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) ও DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (সঙ্গে দেওয়া: `high`; `none` চিন্তা করে না)। শুধু `reasoning_effort` পাঠানো হয়।
- `enabled` আর `temperature` ত্রুটি।
- Flash ছবি পড়ে (`vision: true`); Pro কেবল লেখা পড়ে। ওয়েব অনুসন্ধান কেবল তখনই, যখন ক্যারেক্টারের Brave Search API কী থাকে, লোকাল LLM-এর মতো একই টুল (`web_search`) দিয়ে।
- দুটি সঙ্গে দেওয়া হয়: `deepseek-v4-pro` (Aux মডেল `deepseek-flash`) ও `deepseek-flash` (নিজেই নিজের Aux), `maxTokens` 16384, `contextWindowTokens` 1048576।

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Moonshot AI-এর Kimi মডেল। এগুলি `https://api.moonshot.ai/v1/chat/completions`-এ ডাকা হয়, "API কী"-এর Moonshot AI Kimi সারির কী (`MOONSHOT_API_KEY`) দিয়ে। Moonshot AI একটি চীনা কোম্পানি; কথোপকথন Moonshot AI-এর সার্ভারে যায়।
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) সবসময় চিন্তা করে। `effort`: `low` `high` `max` (সঙ্গে আসে: `high`)। শুধু `reasoning_effort` পাঠানো হয়।
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`)-ও সবসময় চিন্তা করে। `effort`: `low` `medium` `high` `xhigh` `max` (সঙ্গে আসে: `high`)। এই পরিসর তার এন্ট্রির `capabilities`-এ (7.19) লেখা আছে।
- `enabled` ও `temperature` লিখলে ত্রুটি।
- দুটিই ছবি পড়তে পারে (`vision: true`)। ওয়েব অনুসন্ধান কেবল তখনই, যখন ক্যারেক্টারের Brave Search API কী থাকে, লোকাল LLM-এর একই টুল (`web_search`) দিয়ে।
- দুটি সঙ্গে আসে: `kimi-k3.1-pro` ও `kimi-k3.2-flash` (প্রতিটির Aux নিজেই), `maxTokens` 16384, `contextWindowTokens` 1048576।

### 7.19 মডেলের এন্ট্রি যা নেয় বলে জানায় (`capabilities`)

- যে নতুন মডেলের নাম পণ্যের সারণিতে (7.1 থেকে 7.18) নেই, তার এন্ট্রি `capabilities`-এ জানাতে পারে সে কী নেয়। এমন মডেলের জন্য বিস্তারিত (Details) পণ্যের সারণির বদলে এই মানগুলো দেখায়, আর চালুর সময়ের যাচাই ও অনুরোধ এগুলোই মেনে চলে (এর বাইরের মান ত্রুটি)। সঙ্গে আসা Kimi K3.2 Flash (7.18)-ও এভাবেই তার পরিসর লেখে।
- এভাবে লেখা হয়: `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`। চারটিই লেখা হয়। `effortsWhenDisabled` ও `effortsWhenEnabled` (`efforts`-এর অংশ) ঐচ্ছিক: চিন্তা বন্ধ বা চালু থাকলে স্তর।
- শুধু প্রদানকারীর অনুরোধ যা পাঠায় তা-ই জানানো যায়: `reasoningEnabled` `anthropic` ও `sakana`-র জন্য, `temperature: true` `meta`-র জন্য; `verbosity` সব প্রদানকারীর জন্য খালি (`[]`)। `efforts` সবার জন্য জানানো যায়। `local` ও `router` কিছুই নেয় না (ত্রুটি)।
- অন্য আকারের `capabilities` (অজানা ফিল্ড বা স্তর, দুবার লেখা মান, জানানো যায় না এমন সেটিং) চালুর ত্রুটি।
- আপডেট পণ্যের সাথে আসা মডেলকে পণ্যের `capabilities` দেয় (পণ্যের এন্ট্রিতে না থাকলে সরিয়ে দেয়, `pricing`-এর মতো)। আপনার যোগ করা মডেল নিজেরগুলো রাখে।

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high`-এর একটি, **শুধু GPT 6 Sol-এর জন্য**। অন্য যেকোনো মডেলে এটি চালুর সময়ের ত্রুটি। এটি OpenAI Responses API-র `"text": { "verbosity": "..." }` হিসেবে পাঠানো হয়।

## 9. Embedding মডেল (`embeddingModels` এবং প্রতিটি মডেলের `embedding`)

দীর্ঘমেয়াদি স্মৃতি ও গবেষণার স্মৃতি মনে করার জন্য ব্যবহৃত Embedding মডেল। এগুলো `embeddingModels`-এ তালিকাভুক্ত থাকে, এবং **প্রতিটি AI মডেল `embedding` দিয়ে নিজের ব্যবহৃতগুলোর নাম দেয়** (AI মডেলের একটি বৈশিষ্ট্য, তার Aux মডেলের মতো)। চরিত্র তার AI মডেলের গুলোই ব্যবহার করে, এবং ফলব্যাক মডেল উত্তর দেওয়ার সময়ও সেগুলো বদলায় না। নাম দেওয়া (টিক দেওয়া) মডেল যা-ই হোক ব্যবহৃত হয়; নাম না দেওয়া মডেল কখনো ব্যবহৃত হয় না (মূলত বিলিংয়ের কারণে)। `settings.json`-এ `longMemory` ও `semanticKnowledge` সেকশন নেই (এগুলো থাকলে চরিত্র চালু হয় না)।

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

| ফিল্ড | অর্থ |
|---|---|
| `id` | আবশ্যক। 1-80টি অক্ষর, সংখ্যা, `.`, `_`, `-`; তালিকায় অনন্য |
| `label` | আবশ্যক। দেখানো নাম (1-120 অক্ষর) |
| `provider` | আবশ্যক। `openai` / `google` / `openai-compatible` (লোকাল LLM-এর মতো OpenAI-সামঞ্জস্যপূর্ণ সার্ভার) / `sparse` (sparse embedding-এর সার্ভার, কীওয়ার্ডের চাবি; সার্ভার POST `/embed_sparse`-এর উত্তর দেয়; `size` বা `dimensions` নেই) / `router` (OpenAI-সামঞ্জস্যপূর্ণ রাউটারের Embedding মডেল: `baseUrl` হলো রাউটারের URL, `apiKeyEnv` হলো `ROUTER_API_KEY`; রাউটারের উইন্ডো এটি লেখে; চরিত্র OpenAI-সামঞ্জস্যপূর্ণ সার্ভারের মতোই `<baseUrl>/embeddings`-এ অনুরোধ করে; এটি লোকাল সার্ভার নয়, তাই লোকাল ডিফল্ট এটিকে বেছে নেয় না) |
| `model` | আবশ্যক। 1-160 অক্ষর |
| `size` | ঐচ্ছিক। মডেলটি যত মাত্রা তৈরি করে (দেখানো হয়; পূর্ণসংখ্যা 1-65536) |
| `dimensions` | যত মাত্রা চাওয়া হয় (পূর্ণসংখ্যা 1-65536)। Google Gemini-র জন্য আবশ্যক; OpenAI, লোকাল ও রাউটারের ক্ষেত্রে শুধু লেখা থাকলে পাঠানো হয় |
| `baseUrl` | `/v1` পর্যন্ত URL (http বা https)। openai-র ডিফল্ট `https://api.openai.com/v1`। লোকাল মডেল লেখার সঙ্গে সঙ্গে “নিবন্ধিত” (ব্যবহারযোগ্য) হয়। google-এর জন্য নয়। `router`-এর জন্য আবশ্যক (রাউটারের URL) |
| `apiKeyEnv` | ডিফল্ট openai-র জন্য `OPENAI_API_KEY`, google-এর জন্য `GEMINI_API_KEY` এবং router-এর জন্য `ROUTER_API_KEY` (রাউটারের উইন্ডো সেই রাউটারের কী-র নাম লেখে: `ROUTER_2_API_KEY` …)। লোকালগুলোর জন্য ঐচ্ছিক |
| `pricing` | ঐচ্ছিক। প্রতি 10 লাখ টোকেনে মার্কিন ডলার (`usdPer1MTokens`, আউটপুট 0; নিচের “pricing”), AI Model Activity-র ব্যবহারের CSV-তে খরচের জন্য |
| `recallFloor` | ঐচ্ছিক। মনে করার নিম্নসীমা (0 থেকে 1): এই মডেলে অন্তত এই সাদৃশ্যের স্মৃতি ও জ্ঞান এর প্রার্থী (কোনোটি না পৌঁছালে এর অর্ধেক থেকে)। না লিখলে: dense-এর (`openai`, `google`, `openai-compatible`, `router`) জন্য 0.22, `sparse`-এর জন্য 0 (sparse স্কোর হলো সাধারণ টোকেনগুলোর ওজনের গুণফলের যোগফল, সাদৃশ্য নয়, তাই 0-এর বেশি যেকোনো কিছু প্রার্থী)। মডেলভেদে সাদৃশ্যের মান আলাদা হয়, তাই প্রতিটির নিজস্ব আছে। স্ক্রিনে মাত্রার পাশেও এটি বদলানো যায় |
| `dense` | ঐচ্ছিক। শুধু `sparse` মডেল (বুলিয়ান)। `true` হলে একই অনুরোধে এর সার্ভারের কাছে ঘন ভেক্টর চাওয়া হয়; এটি ওজনের সঙ্গে একই সারিতে সংরক্ষিত হয়, এবং মনে করার সময় ওজনের তালিকা ও ঘন ভেক্টরের তালিকা র‍্যাঙ্ক অনুযায়ী একত্রিত হয়। পরিবর্তন করলে স্মৃতি ও জ্ঞান আবার তৈরি হয়। `false` লেখা অনুযায়ীই থাকে (আপডেট শুধু না লেখা জিনিস যোগ করে)। স্ক্রিনে: উন্নত সেটিংসের “ঘন ভেক্টরও (dense) ব্যবহার করুন” |
| `denseRecallFloor` | ঐচ্ছিক। শুধু `sparse` মডেল (0 থেকে 1)। ঘন তালিকার নিম্নসীমা; বাদ দিলে 0.22 |
| `vision` | ঐচ্ছিক। শুধু `google` বা `openai-compatible` মডেল (true বা false)। `true` হলে মডেলটি Character-এর মনে রাখা ছবিগুলোর (তার চ্যাটে পেস্ট করা PNG) ভেক্টরও তৈরি করে; সেগুলো শব্দের মতো একই স্থানে থাকে, তাই ছবিতে যা দেখা যায় তা দিয়ে ছবি খুঁজে পাওয়া যায়। না লিখলে শুধু শব্দ |
| `visionLimits` | ঐচ্ছিক, শুধু `vision` `true` হলে। মডেলকে দেওয়া সবচেয়ে বড় ছবি (নিচের "visionLimits"-এর মতো লেখা হয়; Google মডেলের ক্ষেত্রে শুধু `maxBytes` প্রযোজ্য)। বড় ছবি পাঠানোর আগে আকৃতি বজায় রেখে পুরোটা ছোট করা হয়। সঙ্গে আসা দুটি Google মডেলের `maxBytes` 14000000, দুটি Qwen3-VL-Embedding মডেলের `patchSide` 32 ও `maxPatches` 1800 (মডেলের সবচেয়ে বড় ছবি) |
| `inputFormat` | ঐচ্ছিক। শুধু `openai-compatible` মডেল। `qwen3-vl-embedding`: প্রতিটি লেখা ও প্রতিটি ছবি Qwen3-VL-Embedding-এর নিজস্ব রূপে লিখে পাঠানো হয় ("Represent the user's input." নির্দেশসহ তার চ্যাট টেমপ্লেট), কারণ llama.cpp-এর llama-server যা পাঠানো হয় তা হুবহু মডেলকে দেয়। ছবি যায় অংশগুলোর একটি বস্তু হিসেবে, যেখানে PNG একটি data URL (`{"content": [...]}`), প্রতিটির জন্য একটি ভেক্টর। না লিখলে লেখা হুবহু পাঠানো হয় |

সঙ্গে দেওয়া তালিকায় (`embeddingModels`) বেছে নেওয়ার জন্য এই মডেলগুলো আছে: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B। প্রথমে এগুলো: OpenAI `text-embedding-3-small` (1536) ও `text-embedding-3-large` (3072), 1536 ও 3072 মাত্রার Google `gemini-embedding-2`, এবং লোকাল Qwen3-Embedding 0.6B (1024), 4B (2560) ও 8B (4096) (Ollama-র মডেলের নাম; `baseUrl` লেখা না হওয়া পর্যন্ত ব্যবহারযোগ্য নয়। এই PC-তে Ollama দিয়ে চালাতে, সেটিংস পাতার “লোকাল AI মডেল যোগ করুন”-এর “Embedding”-এ সেট আপ করুন (এটি Ollama ইনস্টল করে, মডেল ডাউনলোড করে, URL `http://127.0.0.1:11434/v1` যাচাই করে সেট করে)। LAN-এর অন্য PC-তে Ollama থাকলে: সেই PC-র উইন্ডোতে “LAN-এর অন্য PC থেকে ব্যবহার করুন।”, Yaori-এর PC-তে “লোকাল AI মডেল যোগ করুন”-এর [লোকাল সার্ভার / অন্য PC]-এ তার ঠিকানা দিয়ে [সংযোগ যাচাই করুন], এবং `baseUrl` হলো `http://<that PC's address>:11434/v1`)। যত খুশি লোকাল LLM যোগ করা যায়। লোকাল মডেলের মাত্রা (`dimensions`) স্ক্রিনেও লেখা যায়। নিম্নসীমা (`recallFloor`) এগুলোর সবকটিতে 0.22 হিসেবে সঙ্গে দেওয়া। এছাড়া আছে `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (কীওয়ার্ডের চাবি; আপনার প্রস্তুত করা সার্ভারের `baseUrl` লেখার পরে ব্যবহারযোগ্য; “লোকাল AI মডেল যোগ করুন”-এর “Embedding”-এর BGE-M3 এই PC-তে একটি ইনস্টল করে (সেই স্ক্রিন `setup-bge-m3-sparse` চালায়); কখনো ডিফল্ট নয়, শুধু টিক দিলে ব্যবহৃত হয়; এটি `"dense": true, "denseRecallFloor": 0.22`-সহও সঙ্গে দেওয়া, একই গণনা থেকে BGE-M3-এর sparse ওজন ও ঘন ভেক্টর ব্যবহার করে (ColBERT ব্যবহৃত হয় না); `sparse` মডেলের `recallFloor` না লিখলে 0)। স্থানীয় Qwen3-VL-Embedding এন্ট্রিগুলো, 2B (`qwen3-vl-embedding-2b`, 2048) ও 8B (`qwen3-vl-embedding-8b`, 4096) (সীমা 0.22), `"vision": true` ও `"inputFormat": "qwen3-vl-embedding"`-সহ আসে (ছবি ও শব্দ একই স্থানে)। এগুলো Ollama-তে নয়, llama.cpp-এর llama-server-এ চলে এবং `baseUrl` লেখার আগে ব্যবহার করা যায় না: "স্থানীয় AI মডেল যোগ করুন"-এর "Embedding"-এ "ছবির Embedding (Qwen3-VL-Embedding)" এই PC-তে একটি ইনস্টল করে (এটি llama.cpp (বিল্ড: ব্যবহার গাইডের “GPU বিল্ড ও CPU বিল্ড”) এবং মডেলের GGUF ও ছবির অংশ ডাউনলোড করে, 2B-র জন্য প্রায় 2.7 GB ও 8B-র জন্য 9.2 GB, সার্ভারটি `http://127.0.0.1:8095/v1`-এ চালু করে, যা এরপর start-all চালু করে, এবং সেটি সেট করে)।

**প্রতিটি AI মডেলের `embedding`**: তালিকার ID-র একটি অ্যারে (প্রতিটি একবার)। একাধিক হলে প্রতিটি নিজস্ব ভেক্টর তৈরি করে এবং মনে করার সময় সবগুলো দিয়ে একসঙ্গে খোঁজা হয় (যেকোনোটিতে পাওয়া গেলে মনে পড়ে; সংখ্যার সঙ্গে সময় ও খরচ বাড়ে)। মডেলগুলোর ফল (প্রতিটি নিজস্ব নিম্নসীমা দিয়ে ছাঁটা) এবং কীওয়ার্ড অনুসন্ধানের (BM25) ফল সাদৃশ্য নয়, র‍্যাঙ্ক (RRF) অনুযায়ী একত্রিত হয়। `[]` কোনোটিই ব্যবহার করে না (শুধু লেখা অনুসন্ধান)। **এটি না থাকলে ডিফল্ট**:

1. একই কোম্পানির 1536 মাত্রার মডেল (OpenAI-এর AI মডেল: `openai-3-small`; Google-এর AI মডেল: `gemini-1536`; রাউটারের AI মডেল: রাউটারের যে Embedding মডেলের 1536 মাত্রা বলে জানা (`dimensions`, না থাকলে `size`, 1536; তালিকার প্রথমটি))
2. নইলে একটি নিবন্ধিত লোকাল LLM (`baseUrl`-সহ একটি লোকাল এন্ট্রি; তালিকার প্রথমটি)
3. নইলে যে কোম্পানির API কী নিবন্ধিত তার 1536 মাত্রার মডেল (OpenAI, তারপর Google)

ডিফল্ট সংরক্ষিত হয় না, ব্যবহারের সময় নির্ধারিত হয়। যতক্ষণ কোনোটি নেই, শুধু লেখা অনুসন্ধান ব্যবহৃত হয়, এবং পরে সংরক্ষিত কী সঙ্গে সঙ্গে ব্যবহৃত হয়। Anthropic, Sakana, xAI ও Meta-র এখানে কোনো Embedding মডেল নেই (তাদের ডিফল্ট হলো 2 বা 3)।

ভেক্টর ধরন, মডেল ও চাওয়া মাত্রা অনুযায়ী রাখা হয়: অন্য মডেলে গেলে আগের ভেক্টর থেকে যায়, এবং ফিরে এলে কিছুই নতুন করে তৈরি হয় না। পরিবর্তনের পরে নতুন মডেলগুলোর ভেক্টর পালাক্রমে তৈরি হয়। সাধারণত মডেলগুলো Akane Chat-এ চরিত্রের “সম্পাদনা”-র উন্নত সেটিংসের নিচে বেছে নেওয়া হয় (“Embedding মডেল”: “ডিফল্ট ব্যবহার করুন”, অথবা টিক তুলে দিলে তালিকার চেকবক্স ও লোকাল LLM-এর নিবন্ধন)।

**Embedding ব্যর্থতা**: API কী সেট থাকা সত্ত্বেও embedding ব্যর্থ হলে (অবৈধ কী, সীমা, পরিষেবার বিভ্রাট), `[ERROR] [Embedding] ...` লগে লেখা হয় (কী-র শুধু শেষ 4টি অক্ষর; একই ব্যর্থতা ঘণ্টায় সর্বোচ্চ একবার)। এর মধ্যে স্মৃতির অনুসন্ধান লেখা অনুসন্ধান দিয়ে চলতে থাকে। কখনো অন্য মডেলে বদলায় না। যে মডেল 5 মিনিটে উত্তর দেয় না তা ছেড়ে দেওয়া হয় এবং ব্যর্থতা হিসেবে ধরা হয়।

## 10. প্রদানকারী অনুযায়ী সংক্ষিপ্ত সারণি

| প্রদানকারী / মডেল | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | শুধু বন্ধ থাকলে | ব্যবহৃত | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | ত্রুটি | false ত্রুটি | low/medium/high/xhigh/max | ত্রুটি |
| অন্যান্য OpenAI | পাঠানো হয় না | ব্যবহৃত হয় না | API-র ওপর নির্ভর করে | ত্রুটি |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | ত্রুটি | false ত্রুটি | low/medium/high/xhigh/max | ত্রুটি |
| Claude Sonnet 5.5 | ত্রুটি | ব্যবহৃত | low/medium/high/xhigh/max (false হলে low/medium/high) | ত্রুটি |
| Claude Fable 5.2, Fable 5.1, Fable 5 | ত্রুটি | false ত্রুটি | low/medium/high/xhigh/max | ত্রুটি |
| Claude Opus 5 | ত্রুটি | xhigh/max-এর সঙ্গে false নয় | low/medium/high/xhigh/max | ত্রুটি |
| Claude Haiku 4.5 (সঙ্গে দেওয়া models.json-এ নেই) | পাঠানো হয় না | true ত্রুটি | ত্রুটি (effort নেই) | ত্রুটি |
| অন্যান্য Anthropic | পাঠানো হয় না | thinking.type হিসেবে পাঠানো হয় | API-র ওপর নির্ভর করে | ত্রুটি |
| Fugu (প্রতিটি মডেল) | পাঠানো হয় না | ত্রুটি | high/xhigh/max | ত্রুটি |
| Namazu | পাঠানো হয় না | chat_template_kwargs.thinking | ত্রুটি (effort নেই) | ত্রুটি |
| Gemini | পাঠানো হয় না (Gemini 4: ত্রুটি) | ত্রুটি | মডেল অনুযায়ী (7.9; বাদ দিলে: ডিফল্ট) | ত্রুটি |
| Meta (Muse Spark) | পাঠানো হয় | ব্যবহৃত হয় না | API-র ওপর নির্ভর করে (Responses: none নেই, max শুধু 1.3) | ত্রুটি |
| Grok 4.3 | ত্রুটি | ত্রুটি | none/low/medium/high/xhigh | ত্রুটি |
| Grok 4.7 | ত্রুটি | ত্রুটি | low/medium/high/xhigh | ত্রুটি |
| Mistral Large 4 | ত্রুটি | ত্রুটি | low/medium/high | ত্রুটি |
| Mistral Small 4 | ত্রুটি | ত্রুটি | none/high | ত্রুটি |
| DeepSeek V4 Pro | ত্রুটি | ত্রুটি | none/low/high/max | ত্রুটি |
| DeepSeek V4.1 Flash | ত্রুটি | ত্রুটি | none/low/high/max | ত্রুটি |
| Kimi K3.1 Pro | ত্রুটি | ত্রুটি | low/high/max | ত্রুটি |
| Kimi K3.2 Flash | ত্রুটি | ত্রুটি | low/medium/high/xhigh/max | ত্রুটি |
| Claude Haiku 5.5 | ত্রুটি | false ত্রুটি | low/medium/high/xhigh/max | ত্রুটি |
| Gemini 4 Carbon | ত্রুটি | ত্রুটি | low/medium/high | ত্রুটি |
| Muse Wonder, Muse Ember | ত্রুটি | ত্রুটি | minimal থেকে max (none নেই) | ত্রুটি |
| Gemini 4 Hydrogen | ত্রুটি | ত্রুটি | low/medium/high/xhigh | ত্রুটি |
| Gemini 4 Neon | ত্রুটি | ত্রুটি | low/medium/high/xhigh | ত্রুটি |
| Gemini Helium | ত্রুটি | ত্রুটি | minimal/low/medium/high/xhigh | ত্রুটি |

## 11. টেমপ্লেট

### 11.1 reasoning ছাড়া একটি কথোপকথনের মডেল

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

### 11.2 reasoning-সহ একটি মডেল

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

শুধু মডেলটি যে `effort` মান গ্রহণ করে সেগুলোই ব্যবহার করুন।

## 12. নতুন মডেল যোগ করা

1. প্রদানকারী বেছে নিন (3.-এর আটটির একটি)।
2. প্রদানকারীর মডেল তালিকায় অফিসিয়াল API মডেল ID যাচাই করুন।
3. Yaori-এর জন্য একটি অনন্য `id` বেছে নিন।
4. API-র অফিসিয়াল ID `apiModel`-এ লিখুন।
5. Aux মডেল, অর্থাৎ একই প্রদানকারীর একটি হালকা মডেল (বা মডেলটি নিজেই), `auxModel`-এ লিখুন।
6. API কী-র ভেরিয়েবল বেছে নিন (মানক নাম দিলে Akane Chat-এর “API কী”-তে দেওয়া API কী ব্যবহৃত হয়)।
7. `maxTokens`-কে মডেলের সর্বোচ্চ আউটপুটে এবং `contextWindowTokens`-কে তার আসল কনটেক্সট উইন্ডোতে সেট করুন।
8. এটি কোন reasoning মান গ্রহণ করে তা যাচাই করুন। দৈনন্দিন কথোপকথনের জন্য প্রয়োজনের বেশি বাড়াবেন না।
9. `fallback` মডেলগুলো স্পষ্টভাবে তালিকাভুক্ত করুন।
10. চরিত্ররা এটি বেছে নিতে পারুক চাইলে তবেই `selectable: true`; নতুন চরিত্রের প্রাথমিক মডেল করতে `defaultCharacterModel: true`।
11. যে চরিত্রগুলো এটি ব্যবহার করে তাদের এবং IC-Source-এর `config\models.json`-এ একই সংজ্ঞা দিন।
12. সেই চরিত্রগুলো পুনরায় চালু করুন এবং ত্রুটির জন্য `console.txt` ও “সাম্প্রতিক ত্রুটি” দেখুন।
13. AI Model Activity-তে আসলে ব্যবহৃত মডেল, ফলব্যাক ও উত্তরের সময় যাচাই করুন।

## 13. সাধারণ ভুল

### 13.1 `id` ও `apiModel`-কে একই ভাবা

এগুলো এক নয়। `id` হলো Yaori-এর নিজস্ব নাম; `apiModel` হলো API-র অফিসিয়াল নাম।

### 13.2 `maxTokens`-এ কনটেক্সট উইন্ডো লেখা

না। `maxTokens` হলো আউটপুটের সীমা; `contextWindowTokens` হলো ইনপুট ও আউটপুট মিলিয়ে সীমা।

### 13.3 ফলব্যাকের ফলব্যাক ব্যবহৃত হবে বলে আশা করা

হয় না। ফলব্যাক শুধু প্রথম মডেলে লেখা একটি স্তর। `auxModel`-ও এক স্তরের।

### 13.4 `auxModel`-এ অন্য প্রদানকারীর মডেল লেখা

এটি ত্রুটি। `auxModel` অবশ্যই একই প্রদানকারীর মডেল হতে হবে।

### 13.5 `selectable: false` মডেলকে নিষ্ক্রিয় করবে বলে আশা করা

করে না। এটি শুধু পছন্দের তালিকা থেকে সরায়; এটি তখনও ফলব্যাকের লক্ষ্য বা `auxModel` হতে পারে। পুরোপুরি বন্ধ করতে `disabledProviders` ব্যবহার করুন।

### 13.6 `reasoning.effort`-এর সাতটি মানই সব জায়গায় কাজ করবে বলে আশা করা

করে না। সাধারণ মানগুলো একটি সমষ্টি (superset); প্রতিটি মডেলের সীমা 7.-এ দেখুন।

### 13.7 `none` Gemini-র চিন্তা বন্ধ করবে বলে আশা করা

করে না। Gemini-র জন্য `none` লেখা যায় না: এটি থাকলে চরিত্র চালু হয় না। লেখা যায় এমন মানের জন্য 7.9 দেখুন।

### 13.8 শুধু IC-Source-এর `models.json` সম্পাদনা করা

বিদ্যমান চরিত্রগুলো বদলায় না। চরিত্র নিজের ফোল্ডারের `config\models.json` ব্যবহার করে।

### 13.9 `thinkingLevel` বা `together` লেখা

কোনোটিই গ্রহণযোগ্য নয়; দুটিই চালুর সময়ের ত্রুটি। আপডেট টুল এগুলো মেরামত করে না; হাতে সরিয়ে দিন।

## 14. `models.json` যা সেট করে না

- চরিত্র যে AI মডেল ব্যবহার করে (চরিত্র কার্ডের `model`, “চরিত্র যোগ করুন”, Heaven's Door বা Akane Chat-এর এডিটরে বেছে নেওয়া)
- “ডিফল্ট AI মডেল” (Akane Chat-এর একটি সেটিং, `config\settings.json`-এ `defaultModel` হিসেবে সংরক্ষিত; চরিত্রের নিজস্ব AI মডেলের API কী না থাকলে বা প্রদানকারী নিষ্ক্রিয় থাকলে এর বদলে ব্যবহৃত)
- ওয়েব অনুসন্ধান চালু/বন্ধ (চরিত্র কার্ডের সেটিং)
- চিন্তাপ্রক্রিয়ার সেটিংস, যেমন Active Context আইটেমের সংখ্যা, এবং মানুষ / কৃত্রিম অঙ্গধারী / অ্যান্ড্রয়েড (চরিত্র কার্ড)
- কথোপকথন API-র URL, বা অজানা কোনো প্রদানকারী

## 15. বাস্তবে কীভাবে ভাববেন

`models.json` শুধু মডেলের তালিকা নয়, বরং প্রতিটি চরিত্রের **মডেল রাউটিং টেবিল**। সবচেয়ে গুরুত্বপূর্ণ ছয়টি ফিল্ড:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

নতুন মডেলের ক্ষেত্রে প্রথমে reasoning খালি রেখে সাধারণ কথোপকথন কাজ করে কি না যাচাই করুন, তারপর শুধু প্রয়োজন হলে reasoning বাড়ান; এভাবে সমস্যা আলাদা করা সহজ হয়।

দৈনন্দিন কথোপকথনের জন্য সর্বোচ্চ reasoning সবসময় সেরা নয়। এক পালায় মডেল কয়েকবার কল হয় (SpeechIntent → কথা বলা, …), তাই প্রতিটি কলের চিন্তার সময় কথোপকথন জুড়ে জমতে থাকে। হালকা অভ্যন্তরীণ কাজ `auxModel`-এ যায়, তাই সেখানে দ্রুত মডেল ভালো পছন্দ।

## 16. মানের রেফারেন্স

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

## 17. শেষ কথা

এই নির্দেশিকায় “সেট করা যায়” তিনটি স্তর আলাদা করে:

1. **Yaori কি `models.json`-এ এটি গ্রহণ করে** (চালুর সময়ের যাচাই)
2. **Yaori কি এটি আসলে API অনুরোধে রাখে** (প্রতিটি প্রদানকারীকে কীভাবে পাঠানো হয়)
3. **প্রদানকারী / মডেল কি মানটি গ্রহণ করে** (API-র নিজস্ব স্পেসিফিকেশন)

মডেল যোগ বা পরিবর্তনের সময় এই তিনটি আলাদা রাখলে কনফিগারেশনের ভুল আলাদা করা সহজ হয়।

## 18. ছবি তৈরির মডেল (`imageModels`)

যে ছবি তৈরির মডেলগুলোর কাছে চরিত্র তার কথার মধ্য থেকে ছবি চাইতে পারে (ব্যবহার নির্দেশিকার “PNG ছবি”)। কথোপকথনের মডেল (`models`) থেকে আলাদা একটি তালিকা, এবং **ঐচ্ছিক**। সঙ্গে দেওয়া models.json-এ OpenAI, Google, xAI ও Meta-র 23টি এন্ট্রি আছে (নিচের সারণি)। চরিত্র এগুলোর একটিকে তার “ছবির মডেল” হিসেবে বেছে নেয় Heaven's Door-এর এডিটরে বা Gold Experience-এর তৈরিতে, AI মডেলের উন্নত সেটিংসে (Embedding মডেলের পরের সারি) (কার্ডের `imageModel`; “(কোনোটি নয়)” হলে ছবি তৈরি করে না)। নতুন চরিত্রের ডিফল্ট হলো এই তালিকার **প্রথম** এন্ট্রি যার `provider` তার AI মডেলের `provider` (সঙ্গে দেওয়া তালিকায় নতুনগুলো আগে; এন্ট্রি যোগ করলে যেটিকে ডিফল্ট চান সেটি প্রথমে রাখুন)। সেই `provider`-এর কোনো এন্ট্রি না থাকলে (Anthropic, Sakana), বা কী না থাকায় কোনোটি দেখানো না হলে, কিছুই বেছে নেওয়া হয় না। Akane Chat-এর সেটিংসের উন্নত সেটিংসে বেছে নেওয়া ছবির মডেল IC-Source-এর `config/settings.json`-এর `defaultImageModel`-এ যায়, এবং নতুন চরিত্ররা সেটি দিয়ে শুরু করে (“সব চরিত্রে সেট করুন” দিয়েও দেওয়া হয়)। এই তালিকায় নেই এমন বেছে নেওয়া ID সেই চরিত্রের চালুর সময়ের ত্রুটি।

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| ফিল্ড | আবশ্যক | ধরন / সীমা | ডিফল্ট |
|---|---|---|---|
| `id` | হ্যাঁ | অক্ষর, সংখ্যা, `.` `_` `-`, 1–80 অক্ষর, অনন্য (নিজস্ব নামস্থান, কথোপকথনের মডেলের `id` থেকে আলাদা) | — |
| `label` | হ্যাঁ | 1–120 অক্ষর (স্ক্রিনে দেখানো নাম) | — |
| `provider` | হ্যাঁ | `openai` / `google` / `xai` / `meta` / `local` / `router` (OpenAI-সামঞ্জস্যপূর্ণ রাউটারের ছবির মডেল; রাউটারের উইন্ডো এটি লেখে) | — |
| `model` | হ্যাঁ | 1–160 অক্ষর; পরিষেবায় পাঠানো মডেলের নাম | — |
| `apiKeyEnv` | না | `^[A-Z][A-Z0-9_]{1,79}$`; local-এর ক্ষেত্রে শুধু লেখা থাকলে Bearer টোকেন হিসেবে পাঠানো হয় | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local নেই |
| `baseUrl` | local ও router-এর জন্য আবশ্যক, google-এর জন্য অনুমোদিত নয় | OpenAI-সামঞ্জস্যপূর্ণ `/v1` URL (http বা https; শেষের `/` বাদ দেওয়া হয়) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | না | `WIDTHxHEIGHT` (প্রতিটি 64–2048, যেমন `1024x1024`; `bestSize` সেট থাকলে তার ক্ষেত্রফলের মধ্যে, প্রতিটি 64–4096) | `1024x1024` |
| `bestSize` | না (শুধু `local`) | `WIDTHxHEIGHT` (প্রতিটি 64–4096): এর মডেল যে আকারে সবচেয়ে ভালো (ছবির সার্ভার `/health`-এ যা বলে, সেটিংস স্ক্রিনের “সংযোগ যাচাই করুন” দিয়ে পূরণ হয়; হাতেও লেখা যায়)। আঁকা সর্বোচ্চ আকার; সেটিংস স্ক্রিন এর চেয়ে বড় দেখায় না | নেই (প্রতিটি দিক 2048 পর্যন্ত) |
| `promptStyle` | না | `danbooru-tags` (ইংরেজি Danbooru ট্যাগ পড়ে) বা `tags-and-text` (ট্যাগ ও বাক্য); চরিত্র ছবির বর্ণনা সেভাবে লেখে (ছবির সার্ভারের ক্যাটালগ মডেলের ক্ষেত্রে “সংযোগ যাচাই করুন” এটি পূরণ করে) | (নেই: বাক্য) |
| `comment` | না | মডেলটি কখন ব্যবহার করতে হবে (“অ্যানিমে ধাঁচের ছবির জন্য”, “ফটোগ্রাফের জন্য” ইত্যাদি)। এক লাইন, সর্বোচ্চ 200 অক্ষর। চরিত্র আঁকার সময় এটি দেখে তার AI মডেলের ছবির মডেল ও ছবির ফলব্যাকগুলোর মধ্য থেকে বেছে নেয় (ছবির মডেলের [উন্নত সেটিংস]-এ লেখা) | (নেই: মডেলের নাম দেখে বেছে নেওয়া হয়) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | না | 1 বা তার বেশি পূর্ণসংখ্যা, ঊর্ধ্বসীমা নেই; একটি ছবির জন্য সর্বোচ্চ অপেক্ষা | 1800 (local: 7200) |
| `pricing` | না | প্রতি 10 লাখ টোকেনে মার্কিন ডলার (`usdPer1MTokens`: লেখা ইনপুট, ছবি আউটপুট; নিচের “pricing”), AI Model Activity-র ব্যবহারের CSV-তে খরচের জন্য (xAI ও Meta-এর জন্য নেই, যার মূল্য প্রতি ছবিতে) | নেই (খরচ নেই) |
| `referenceStrength` | না (শুধু `local`) | 0-এর বেশি, সর্বোচ্চ 1: যে রেফারেন্স ছবির ওপর আঁকা হয় তা কতটা নতুন করে আঁকা হবে (ছবির সার্ভারের `strength`; ক্লাউড মডেলের জন্য নয়) | নেই (ছবির সার্ভারের নিজস্ব 0.7) |
| `drawing` | না (শুধু `local`) | কীভাবে আঁকে (AI মডেলের [উন্নত সেটিংস]-এর ছবির সার্ভারের অংশ): `steps` (1–150), `cfgScale` (0–30), `seed` (0 বা তার বেশি পূর্ণসংখ্যা; না থাকলে: প্রতিবার আলাদা ছবি), `negativePrompt` (যেকোনো দৈর্ঘ্য)। প্রতিটি ঐচ্ছিক; না থাকলে: ছবির সার্ভারের নিজস্ব। চ্যাটের [🎨] একটি ছবির জন্য এগুলো বদলায় | নেই |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | লেবেল | provider | পাঠানো মডেলের নাম |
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

সবগুলোর `size` `1024x1024` এবং `timeoutSeconds` 1800। কথোপকথনের মডেলের মতোই, **শুধু যে এন্ট্রিগুলোর API কী `.env`-এ (বা এনভায়রনমেন্টে) আছে সেগুলোই দেখানো হয়** (`disabledProviders`-এর প্রদানকারী দেখানো হয় না; লোকাল এন্ট্রির `baseUrl` লাগে)।

কীভাবে কল করা হয় (`src/image-generation.ts`):
- `openai` ও `local`: `POST {baseUrl}/images/generations` (OpenAI-এর Images API-র আকৃতি: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; লোকাল এন্ট্রি এর সঙ্গে `response_format: "b64_json"` পায়)। উত্তরের `data[0].b64_json` PNG হিসেবে নেওয়া হয়।
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, হেডার `x-goog-api-key`)। উত্তরের `output_image.data` PNG হিসেবে নেওয়া হয়। `size` পাঠানো হয় একটি অনুপাত (1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 ইত্যাদির মধ্যে নিকটতমটি) এবং একটি রেজোলিউশন হিসেবে (লম্বা দিক 1024 পর্যন্ত `1K`, তার বেশি হলে `2K`)।
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`)। xAI একটি JPEG দিয়ে উত্তর দেয়, যা প্রোডাক্ট নিজেই PNG-তে ডিকোড করে (`src/jpeg-image.ts`)।
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: এন্ট্রির `baseUrl`, অর্থাৎ রাউটারের URL-এ OpenAI-এর `POST {baseUrl}/images/generations` (রেফারেন্স ছবিসহ `/images/edits`), সেই রাউটারের কী দিয়ে (এন্ট্রির `apiKeyEnv`; প্রথম রাউটারের `ROUTER_API_KEY`)। OpenAI-এর GPT ছবির মডেলগুলোর একটি (`gpt-image` বা `chatgpt-image` থাকা নাম, `openai/gpt-image-2`-এর মতো প্রিফিক্সের পরেও) `output_format: "png"` পায়, অন্য যেকোনো মডেল `response_format: "b64_json"` (base64-এ উত্তর দিতে বলা হয়; লিংক হিসেবে উত্তর দেওয়া ছবি পড়া হয় না)। `bestSize`, `referenceStrength` বা `drawing` নেই। রাউটারের উইন্ডোতে যাচাই ও সংরক্ষণ করা হয় (ব্যবহার নির্দেশিকা, “OpenAI-সামঞ্জস্যপূর্ণ রাউটার”)।
- রেফারেন্স ছবি (শুধু ছবি তৈরির চরিত্রকে দেওয়া, এবং চরিত্র যা দেয়; সর্বোচ্চ 3টি, PNG বা JPEG): `openai` ও `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` `size` `auto`-সহ, `local` `size` ছাড়া: ছবির সার্ভার প্রথম ছবির আকৃতিতে আঁকে)। `google`: `input`-এর লেখার পরে প্রতি ছবিতে `{ type: "image", mime_type, data }`, `aspect_ratio` নেই (প্রথম ছবির আকৃতি)। `xai`: `POST {baseUrl}/images/edits` (একটির জন্য `image: { type: "image_url", url }`, একাধিকের জন্য `images`; `aspect_ratio` নেই)। `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- PNG বা JPEG কোনোটিই নয় এমন উত্তর, পড়া যায় না এমন JPEG, `timeoutSeconds` ছাড়ানো অপেক্ষা (লোকাল ছবির সার্ভারের ক্ষেত্রে, যখন এতক্ষণ কোনো অগ্রগতি হয়নি; তার সারিতে অপেক্ষা গোনা হয় না এবং যে ছবির ধাপ এগোচ্ছে তা কাটা হয় না; থেমে যাওয়া বা পৌঁছানো যায় না এমন সার্ভার এতক্ষণ অপেক্ষা না করেই কল শেষ করে) এবং HTTP ত্রুটি সেই ছবির ব্যর্থতা (কথা ছবি ছাড়াই বলা হয় এবং প্রসেস লগে `image.failed` লেখা হয়; অন্য কোনো মডেল চেষ্টা করা হয় না)। API কী `.env` থেকে কথোপকথনের মডেলের মতো একই ক্রমে পড়া হয় (`apiKeyEnv`)।
- তৈরি হওয়া PNG-তে একটি নোট থাকে যে একটি ছবির মডেল এটি তৈরি করেছে (tEXt `Software` ও `Comment`)।

লোকাল ছবির সার্ভার সেট আপ করার বর্ণনা আছে ব্যবহার নির্দেশিকার “লোকাল সার্ভারের প্রস্তুতি”-তে (“লোকাল AI মডেল যোগ করুন”)। একবার সেট আপ করা সার্ভার অন্য লোকাল LLM-এর মতোই Yaori-এ নিবন্ধিত হয়, **AI মডেলের উন্নত সেটিংসে** (সেটিংসের উন্নত সেটিংস IC-Source-এর এই ফাইল লেখে; চরিত্রের “সম্পাদনা” ও Heaven's Door একটি অনুরোধ লেখে যা সেই চরিত্রের পরেরবার চালুর সময় প্রয়োগ হয়)। Embedding মডেলের নিচে, “ছবির সার্ভার (লোকাল)”: URL লিখুন (`http://<server>:8070/v1`) এবং “সংযোগ যাচাই করুন” চাপুন, যা মডেলের নাম পূরণ করে (আকার লিখে দিতে হয়, মডেল যে আকারে সবচেয়ে ভালো, `bestSize`, সেই পর্যন্ত)। এই ফাইলে হাতে একটি `local` এন্ট্রি লিখলেও কাজ করে। লোড ব্যালান্সার থাকা PC-র ছবির সার্ভারের URL হলো `http://<server>:11434/yaori-images/v1` (লোড ব্যালান্সারের মাধ্যমে); “লোকাল AI মডেল যোগ করুন”-এর [সংযোগ যাচাই করুন] PC-র সঙ্গে মানানসইটি বসিয়ে দেয়।

## pricing

`pricing` প্রোডাক্টের (ব্যবহারকারী এটি সম্পাদনা করেন না)। আপডেট ইনস্টল করা models.json-এর একই ID-র এন্ট্রির `pricing`-কে প্রোডাক্টেরটিতে সেট করে (এন্ট্রির বাকি অংশ ব্যবহারকারীর থাকে)। সঙ্গে দেওয়া মূল্যতালিকা শেষ হয় শেষ-সময় ছাড়া একটি মূল্যযুক্ত সময়কাল দিয়ে (শুধু একটি প্রচারমূলক অফার থাকলে তা শেষ হওয়ার পরে কোনো মূল্য থাকত না; একটি টেস্ট এটি নজরে রাখে)। যে মূল্যের সব সময়কাল শেষ হয়ে গেছে তা ড্রপডাউনে তার শেষ মূল্য দেখায়।

AI মডেলের ড্রপডাউনে দেখানো মূল্য। একটি বা দুটিই লিখুন (অন্য যেকোনো নাম চালু হওয়া আটকায়)।

- `usdPer1MTokens`: ব্যবহার অনুযায়ী মূল্য, প্রতি 10 লাখ টোকেনে মার্কিন ডলার। সময়কালের একটি অ্যারে (1 থেকে 8)। প্রতিটি সময়কালে `input` ও `output` (0 বা তার বেশি সংখ্যা; দুটিই বা কোনোটিই নয়) এবং `until` (সময়কাল কখন শেষ হয়; ISO 8601) থাকে। শুধু শেষ সময়কালে `until` থাকে না। বর্তমান সময় অন্তর্ভুক্ত প্রথম সময়কালটি দেখানো হয়। `input` ও `output` ছাড়া সময়কাল কোনো মূল্য দেখায় না (যেমন মূল মডেলের মূল্যে চার্জ করা প্রচারমূলক অফার)।
- `subscriptionUsdPerMonth`: নির্দিষ্ট হার (মাসিক সাবস্ক্রিপশন), মাসিক পরিসর `[least, most]` (মার্কিন ডলার, least ≤ most)।
- `usdPerImage` (ছবির মডেল): প্রতি ছবির মূল্য, `[least, most]` মার্কিন ডলার (মান অনুযায়ী; যেমন xAI Grok Imagine Image 2.0: `[0.04, 0.06]`)।

উদাহরণ: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

ড্রপডাউন দেখায় “নাম - In $x / Out $y” (ব্যবহার অনুযায়ী মূল্য) অথবা “নাম - মাসিক $a – $b” (নির্দিষ্ট হার); মূল্য ছাড়া মডেল “নাম - দাম অজানা” দেখায়, রাউটার ও লোকাল মডেল শুধু নাম দেখায় (Sakana-র দুটি চুক্তি “নাম - ব্যবহার অনুযায়ী মূল্য”, “নাম - মাসিক সাবস্ক্রিপশন”)। `imageModels` ও `embeddingModels`-ও `pricing` নেয় (শুধু `usdPer1MTokens`): ড্রপডাউনে দেখানো হয় না, AI Model Activity-র ব্যবহারের CSV-তে `paygCostUsd`-এর জন্য ব্যবহৃত হয় (নির্দিষ্ট হারের মডেলের মূল্য ধরা হয় একই নির্মাতা ও নামের ব্যবহার অনুযায়ী মূল্যের মডেলের মতো)।

## visionLimits

ছবি দেখে এমন মডেলকে (`vision: true`) দেওয়া ছবির সর্বোচ্চ আকার। বড় ছবি আকৃতি বজায় রেখে পুরোটা ছোট করা হয় (কখনো কাটা হয় না; ক্ষেত্রফলের গড় দিয়ে, তাই সরু রেখা ও ছোট অক্ষর থেকে যায়)। সীমার মধ্যের ছবি পাঠানো বাইট হিসেবেই দেওয়া হয়। একটি বা একাধিক লিখুন।

- `maxSide`: সবচেয়ে লম্বা দিক (পিক্সেল, 64 থেকে 65535)।
- `patchSide` ও `maxPatches`: ছবি ঢাকা `patchSide`-পিক্সেলের বর্গের সর্বোচ্চ সংখ্যা (⌈প্রস্থ/patchSide⌉ × ⌈উচ্চতা/patchSide⌉)। একসঙ্গে লেখা হয় (1 থেকে 1024, 1 থেকে 10000000)।
- `maxBytes`: PNG ফাইলের সর্বোচ্চ বাইট (65536 থেকে 1000000000)। যেখানে নির্মাতা base64 লেখার সীমা দেয়, সেখানে তার 3/4 লিখুন।

সঙ্গে দেওয়া মান (2026-11-14-এ প্রতিটি নির্মাতার ডকুমেন্টেশনে যাচাই করা): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 ও Sonnet 4.6, মানক রেজোলিউশনের, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`।
