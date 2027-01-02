# `models.json` کی سیٹنگز کا مینوئل

لاگو ہوتا ہے: Yaori (عارضی نام)، سابقہ AkaneChat v0.9.104.5

## 0. شروع کرنے سے پہلے: اسکرینیں استعمال کریں

> **بنیادی سیٹنگز پروڈکٹ کی اسکرینوں پر کی جا سکتی ہیں (1.1)۔ ہم سیٹنگز وہیں کرنے کا مشورہ دیتے ہیں۔**
>
> **`models.json` میں غلط سیٹنگ کی وجہ سے پروڈکٹ خرابی کے ساتھ شروع ہونے سے رک سکتی ہے (مثلاً وہ کردار شروع نہیں ہوتا)۔**

یہ دستاویز بتاتی ہے کہ `config\models.json` میں کیا سیٹ کیا جا سکتا ہے، Yaori کون سی قدریں قبول کرتا ہے، ہر پرووائیڈر اور ماڈل کے لیے اصل میں کون سے پیرامیٹر بھیجے جاتے ہیں، اور فال بیک اور API کلیدیں کیسے طے ہوتی ہیں۔

> اہم: جو قدر `models.json` قبول کرتا ہے، ضروری نہیں کہ API بھی اسے قبول کرے۔ مشترکہ سیٹنگز کئی پرووائیڈرز کا مجموعہ (superset) ہیں، اس لیے ہر پرووائیڈر اور ماڈل کی حدیں ضرور چیک کریں۔

## 1. فائل کہاں ہے اور تبدیلیاں کب نافذ ہوتی ہیں

**ہر کردار** کی اپنی فائل ہوتی ہے (یہ Akane Chat کی سیٹنگ نہیں ہے)۔

| فائل | کردار |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | جو وہ کردار اصل میں استعمال کرتا ہے |
| `independent-character-source\config\models.json` (IC-Source) | نئے کرداروں کا سانچہ؛ Akane Chat کا "ڈیفالٹ AI ماڈل" بھی اسی میں سے چنا جاتا ہے |

- کردار شروع ہوتے وقت اسے پڑھتا ہے۔ ترمیم کے بعد **اس کردار کو دوبارہ شروع کریں** (`stop-all.cmd` → `start-all.cmd` بھی چلتا ہے)۔
- تمام کرداروں کو ایک جیسا بدلنے کے لیے IC-Source اور ہر کردار میں ترمیم کریں۔
- فائل کی سختی سے جانچ ہوتی ہے۔ کوئی نامعلوم فیلڈ یا حد سے باہر قدر اس کردار کو شروع نہیں ہونے دیتی (خرابی `console.txt` اور "حالیہ خرابیاں" میں ہوتی ہے)۔
- اپ ڈیٹ ٹول (deploy) آپ کی انسٹال شدہ قدریں اور آپ کے شامل کیے ہوئے ماڈل برقرار رکھتے ہوئے ریلیز کی `models.json` کو ضم کرتا ہے۔
  - `models` کی فہرست: جو ماڈل ریلیز میں بھی شامل ہے، اس کی آپ کی قدریں اور اس ماڈل میں آپ کی شامل کی ہوئی کلیدیں (مثلاً `temperature`) جوں کی توں رہتی ہیں، اور صرف ریلیز میں نئی کلیدیں شامل کی جاتی ہیں؛ کچھ بھی ہٹایا یا بدلا نہیں جاتا۔ آپ کے شامل کیے ہوئے ماڈل برقرار رہتے ہیں۔ ریلیز میں نئے ماڈل شامل کیے جاتے ہیں (نئے AI ماڈل اکثر آتے ہیں، اس لیے ہر ریلیز نئے ماڈلز والی `models.json` کے ساتھ آتی ہے)۔
  - `models` کی فہرست کے سوا سب کچھ (`disabledProviders`، Embedding وغیرہ): جو کلیدیں ریلیز میں اب نہیں ہیں وہ ہٹا دی جاتی ہیں، نئی کلیدیں شامل کی جاتی ہیں۔ ضم کرنے کے بعد نہ کوئی مرمت ہوتی ہے اور نہ ساتھ آنے والی بدلی ہوئی قدریں دوبارہ لکھی جاتی ہیں۔ اگر ایسے پرووائیڈر، فیلڈ یا ماڈل باقی رہ جائیں جنہیں ریلیز اب سپورٹ نہیں کرتی، تو اپ ڈیٹ پروگرام بدلنے سے پہلے رک جاتا ہے اور وجہ دکھاتا ہے (کچھ نہیں بدلا جاتا)؛ `models.json` درست کریں، پھر دوبارہ اپ ڈیٹ کریں۔

### 1.1 اسکرین پر ترمیم

ہاتھ سے ترمیم کرنے سے کردار شروع ہونے سے رک سکتا ہے، اس لیے Akane Chat کی سیٹنگز میں اس کی ترمیم کی جا سکتی ہے۔

- "ڈیفالٹ AI ماڈل" کے ساتھ **[تفصیلات]**: IC-Source (نئے کرداروں کے سانچے) میں ڈیفالٹ AI ماڈل کے اندراج میں ترمیم کرتا ہے۔ "تمام کرداروں کے لیے سیٹ کریں" یہ سیٹنگز ہر کردار کو بھی دے دیتا ہے، جو **اگلی بار شروع ہونے سے** استعمال ہوتی ہیں۔
- قابلِ ترمیم: `reasoning` (`enabled`، `effort`)، `temperature`، `verbosity`، `maxTokens`، `idleTimeoutSeconds`، `contextWindowTokens`، `auxModel`، `fallback`۔
- **صرف وہی قدریں پیش کی جاتی ہیں جن کی ماڈل اجازت دیتا ہے (5. سے 8. تک کے قواعد) اور جو اصل میں بھیجی جاتی ہیں۔** محفوظ صرف تب ہوتا ہے جب پوری فائل وہی جانچ پاس کر لے جو کردار کے شروع ہوتے وقت ہوتی ہے (ورنہ وجہ دکھائی جاتی ہے اور فائل نہیں بدلتی)۔
- Akane Chat میں کردار کی "ترمیم" میں **[تفصیلات]**: اس کردار کی اپنی `models.json` میں منتخب ماڈل کے اندراج میں ترمیم کرتا ہے۔ کردار اسے خود محفوظ کرتا ہے، جو **اگلی بار شروع ہونے سے** استعمال ہوتا ہے (چلتے ہوئے وہ `models.json` نہیں لکھتا؛ سیٹنگز اس کے فولڈر میں `character-pending-model-entry.json` میں انتظار کرتی ہیں — کئی ماڈل انتظار کر سکتے ہیں، جن کی اگلی بار شروع ہونے پر ایک ساتھ جانچ ہوتی ہے اور نافذ ہوتے ہیں)۔
- **Aux ماڈل کی [تفصیلات]**: ڈائیلاگ میں Aux ماڈل کے دائیں طرف والا بٹن اس Aux ماڈل کے اندراج میں بھی ترمیم کرتا ہے۔ جو ماڈل کردار کا AI ماڈل نہیں بن سکتے (`selectable: false`) انہیں Aux ماڈل کے طور پر چنا جا سکتا ہے۔ ڈیفالٹ AI ماڈل کا "تمام کرداروں کے لیے سیٹ کریں" اس کے ساتھ Aux ماڈل کی سیٹنگز بھی دے دیتا ہے۔
- Heaven's Door کے ایڈیٹر میں **[تفصیلات]**: Akane Chat میں کردار کی "ترمیم" جیسا ہی (کتاب بنائے گئے کردار کے لیے، محفوظ کرنا اس درخواست میں جاتا ہے جو اس کے اگلی بار شروع ہونے پر نافذ ہوتی ہے؛ Heaven's Door `models.json` نہیں لکھتا)۔
- کردار شامل کریں میں **[تفصیلات]**: سانچے (IC-Source) کی سیٹنگز سے شروع ہوتا ہے؛ محفوظ کی گئی سیٹنگز اسکرین رکھتی ہے اور تخلیق کے ساتھ جاتی ہیں (نئے کردار کی درخواست کے طور پر رکھی جاتی ہیں، جو اس کے پہلی بار شروع ہونے پر نافذ ہوتی ہے)۔ سانچے کی `models.json` نہیں بدلتی۔

## 2. مجموعی ساخت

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

| فیلڈ | قسم | مطلب |
|---|---|---|
| `version` | number | صرف `1` |
| `disabledProviders` | string[] | پورے طور پر بند کیے گئے پرووائیڈرز (اختیاری) |
| `embeddingModels` | object[] | Embedding ماڈلز کی فہرست (لازمی؛ → 9.) |
| `imageModels` | object[] | امیج بنانے والے ماڈلز کی فہرست (اختیاری؛ → 18.) |
| `models` | object[] | بات چیت کے لیے استعمال ہونے والے ماڈل |

## 3. `disabledProviders`

یہ گیارہ قدریں قبول کی جاتی ہیں (`local` لوکل LLM ہے، `router` OpenAI کے موافق راؤٹر)۔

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

مثال:

```json
"disabledProviders": ["sakana", "xai"]
```

بند کیے گئے پرووائیڈر کے ماڈل:

- کردار کے AI ماڈل یا Akane Chat کے "ڈیفالٹ AI ماڈل" کے طور پر پیش نہیں کیے جاتے؛
- بات چیت کے فال بیک اور اندرونی ادراک (SpeechIntent، Active Context، Recent Episodic، LongMemory، ...) سے نکال دیے جاتے ہیں؛
- کسی بھی درخواست سے پہلے چھوڑ دیے جاتے ہیں، اس لیے کوئی انتظار نہیں ہوتا۔

ماڈلز کی تعریفیں خود باقی رہتی ہیں۔

## 4. ماڈل کی فیلڈز

صرف یہ 25 فیلڈز قبول کی جاتی ہیں۔ کوئی اور فیلڈ (بشمول `thinkingLevel`) خرابی ہے۔

| فیلڈ | لازمی | قسم / حد | ڈیفالٹ |
|---|---|---|---|
| `id` | ہاں | 1–80 حروف، ہندسے، `.` `_` `-`؛ منفرد | — |
| `label` | ہاں | 1–120 حروف | — |
| `provider` | ہاں | 3. میں دیے گئے آٹھ میں سے ایک | — |
| `apiModel` | ہاں | 1–160 حروف | — |
| `auxModel` | ہاں | اسی پرووائیڈر کے کسی ماڈل کی `id` | — |
| `deliberationModel` | نہیں | اسی پرووائیڈر کے کسی ماڈل کی `id` (غور و فکر کا ماڈل جو اندرونی مجلس کے بعد جواب لکھتا ہے؛ ایک سطح؛ → 4.5؛ ساتھ آنے والے OpenAI، Anthropic، Meta، xAI اور DeepSeek کے AI ماڈل اپنے بنانے والے کے سب سے اعلیٰ ماڈل کا نام دیتے ہیں) | خود وہی AI ماڈل |
| `apiKeyEnv` | Sakana اور local کے سوا ہاں | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`؛ local: `LOCAL_LLM_API_KEY` (اس کے بغیر بھی کال کیا جاتا ہے) |
| `fallback` | ہاں | ماڈل `id`s کی array (خالی ہو سکتی ہے) | — |
| `selectable` | نہیں | true / false | true |
| `defaultCharacterModel` | نہیں | true / false | کوئی نہیں |
| `maxTokens` | نہیں | integer 512–131072 | 8192 |
| `contextWindowTokens` | نہیں | integer 2048–2000000 | بجٹ کے لیے 65536 |
| `vision` | نہیں | صرف `true`۔ ماڈل تصویریں دیکھتا ہے: USER کی تازہ ترین PNGs اسے دی جاتی ہیں (کسی بھی پرووائیڈر کے ماڈل کے لیے؛ آپ چیک کرتے ہیں کہ ماڈل تصویریں سنبھالتا ہے یا نہیں اور اسے لکھتے ہیں؛ تصویریں پڑھنے والے ساتھ آنے والے ماڈلز (ہر Sakana ماڈل اور Muse Spark 1.2 اور 1.3 سمیت) کے لیے آن، [تفصیلات] میں "تصویریں دیکھتا ہے" سے بدلا جاتا ہے) | کوئی نہیں (نہیں دیکھتا) |
| `visionLimits` | نہیں | دی جانے والی سب سے بڑی تصویر (نیچے "visionLimits")؛ جب تک `vision` بند ہے غیر استعمال شدہ | کوئی نہیں (تصویر جوں کی توں جاتی ہے؛ ڈیکوڈر کی بھی کوئی حد نہیں) |
| `idleTimeoutSeconds` | نہیں | 1 یا اس سے زیادہ کا integer، کوئی بالائی حد نہیں | 900 |
| `temperature` | نہیں | number 0–2 | کوئی نہیں |
| `reasoning` | نہیں | `{ "enabled": bool, "effort": … }` | کوئی نہیں |
| `verbosity` | نہیں | low / medium / high (صرف GPT 6 Sol) | کوئی نہیں |
| `embedding` | نہیں | `embeddingModels` کی `id`s کی array (→ 9.؛ ساتھ آنے والے OpenAI اور Google کے AI ماڈل `auxModel` کے ساتھ اپنے بنانے والے کے 1536 والے کا نام دیتے ہیں؛ باقیوں میں یہ نہیں، ان کا ڈیفالٹ کلیدوں اور رجسٹر شدہ لوکل سرورز پر منحصر ہے) | ڈیفالٹ (9.) |
| `baseUrl` | صرف local، نہیں | OpenAI کے موافق سرور کا /v1 URL (→ 7.15) | کوئی نہیں (رجسٹر نہیں) |
| `searchUrl` | صرف local، نہیں | ویب سرچ کے لیے SearXNG کا URL (→ 7.15) | کوئی نہیں (API کلید "Brave Search" ہو تو اسی سے سرچ کرتا ہے، ورنہ کوئی سرچ نہیں) |
| `imageModel` | نہیں | `imageModels` کی کوئی `id` (اس AI ماڈل کے سیٹ کا امیج ماڈل؛ ساتھ آنے والے OpenAI، Google اور xAI کے AI ماڈل `auxModel` کے ساتھ اپنے بنانے والے کے پہلے والے کا نام دیتے ہیں) | `imageModels` میں اسی `provider` والا پہلا (local: پہلا لوکل امیج سرور؛ کوئی نہیں: تصویر نہیں بناتا) |
| `pricing` | نہیں | ڈراپ ڈاؤن میں دکھائی جانے والی قیمت (نیچے "pricing")۔ اس کے بغیر "قیمت نامعلوم" دکھایا جاتا ہے |
| `capabilities` | نہیں | ماڈل کیا لیتا ہے (سوچ کی سطحیں، سوچ آن یا بند، `temperature`، `verbosity`)؛ لکھا ہو تو پروڈکٹ کی اپنی جدول کی جگہ یہ استعمال ہوتا ہے (→ 7.19) | کوئی نہیں (پروڈکٹ کی اپنی جدول) |
| `imageFallback` | نہیں | `imageModels` کی `id`s کی array (جب امیج ماڈل تصویر نہ بنا سکے تو اوپر سے آزمائے جانے والے امیج ماڈل؛ ہر `id` ایک بار؛ خالی array کا مطلب کوئی فال بیک نہیں؛ اپنی API کلید کے بغیر کلاؤڈ والا اور اپنے URL کے بغیر لوکل والا چھوڑ دیا جاتا ہے؛ ہٹایا گیا لوکل امیج سرور array سے نکل جاتا ہے) | ڈیفالٹ ترتیب: ہر لوکل امیج سرور (`imageModels` کی ترتیب میں)، پھر OpenAI، Google، xAI اور Meta کے `imageModels` میں سے پہلا (سب سے نیا) |
| `custom` | نہیں | `true` (اور کچھ نہیں)۔ [تفصیلات] میں دوسرے نام سے محفوظ کیا گیا کسٹم AI ماڈل؛ اس کا `label` کسی دوسرے AI ماڈل کا نہیں ہوتا؛ اسے حذف کیا جا سکتا ہے | کوئی نہیں |

### 4.1 `id`

Yaori کی اپنی ماڈل ID۔ یہ Character Card کے `model`، `fallback`، `auxModel`، "ڈیفالٹ AI ماڈل"، لاگز اور AI Model Activity میں استعمال ہوتی ہے۔

`id` وہ ماڈل نام نہیں جو API کو بھیجا جاتا ہے: `"id": "namazu"` کے ساتھ `"apiModel": "sakana-namazu"` ٹھیک ہے۔ ایک ہی `apiModel` کئی `id`s کے تحت رجسٹر ہو سکتا ہے (مثلاً وہی Fugu سبسکرپشن API کلید کے لیے `fugu` اور استعمال کے مطابق ادائیگی والی API کلید کے لیے `fugu-payg` کے طور پر)۔

جب آپ کوئی `id` بدلیں تو Character Cards کا `model` اور دوسرے ماڈلز کے وہ `fallback` اور `auxModel` بھی بدلیں جو اس کا حوالہ دیتے ہیں۔

### 4.2 `label`

اسکرینوں اور لاگز میں دکھایا جانے والا نام۔ اس کا API پر کوئی اثر نہیں۔ کئی ماڈلز کا ایک ہی لیبل ہو سکتا ہے۔

### 4.3 `provider`

کون سا API طریقۂ کار استعمال ہوتا ہے۔ یہ صرف ایک لیبل نہیں: یہ endpoint، درخواست کا فارمیٹ، API کلید کا معیاری نام، استدلال (reasoning) کیسے بھیجا جائے اور ویب سرچ کیسے کام کرے، یہ سب طے کرتا ہے۔

اس لیے صرف `models.json` سے کوئی نامعلوم پرووائیڈر یا من مانا endpoint (URL) شامل نہیں کیا جا سکتا۔

| provider | Endpoint |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (ویب سرچ کرتے وقت `/v1/responses`) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI؛ → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek؛ → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI؛ → 7.18) |
| `local` | `{baseUrl}/chat/completions` (لوکل LLM؛ URL اندراج کا `baseUrl` ہے؛ → 7.15) |
| `router` | `{baseUrl}/chat/completions` (OpenAI کے موافق راؤٹر؛ URL اندراج کا `baseUrl` (راؤٹر کا) ہے، کلید اسی راؤٹر کی (پہلے کی `ROUTER_API_KEY`، دوسرے کی `ROUTER_2_API_KEY` …: اندراج کا `apiKeyEnv`)؛ "API کلیدیں / لوکل LLM سیٹنگز" کی ونڈو "OpenAI کے موافق راؤٹر" ہر چیک کیے گئے ماڈل کے لیے ایک کسٹم AI ماڈل لکھتی ہے؛ کوئی `searchUrl` نہیں) |

### 4.4 `apiModel`

وہ ماڈل ID جو اصل میں پرووائیڈر کے API کو بھیجی جاتی ہے۔

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

غلط سرکاری ماڈل ID درست API کلید کے باوجود `404 Model not found` یا اس جیسی خرابی دیتی ہے۔ ماڈل شامل کرتے وقت پرووائیڈر کی ماڈل فہرست میں اصل API ماڈل ID چیک کریں۔

### 4.5 `auxModel`

ہلکے اندرونی ادراک کے لیے Aux ماڈل کی `id`۔ یہ کام AI ماڈل کے بجائے `auxModel` استعمال کرتے ہیں:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- یہ **اسی پرووائیڈر** کا ماڈل ہونا چاہیے (ورنہ خرابی)۔ ماڈل خود اپنا نام بھی دے سکتا ہے۔
- صرف ایک سطح تک پیروی ہوتی ہے (`auxModel` کا اپنا `auxModel` استعمال نہیں ہوتا)۔
- Aux ماڈل کا راستہ Aux ماڈل کا اپنا `fallback` ہے۔
- 1:1 چیٹ میں Aux ماڈل پہلے جواب کا اپنا پرامپٹ پڑھتا ہے اور طے کرتا ہے کہ کیسے جواب دے: کچھ نہ کہے، روزمرہ گفتگو کی طرح جواب دے (Aux ماڈل اسی ایک کال میں جواب لکھتا ہے)، احتیاط سے جواب دے (AI ماڈل اسی پرامپٹ سے لکھتا ہے)، یا پہلے سوچ بچار کرے (اندرونی مجلس کے بعد `deliberationModel` لکھتا ہے)۔ جب `auxModel` خود وہی ماڈل ہو تو AI ماڈل ایک ہی کال میں جواب دیتا ہے۔
- گروپ چیٹ میں بھی یہ اسی طرح جواب کا طریقہ چنتا ہے: Speech Intent بولنے کا فیصلہ کرتے وقت اسے چنتا ہے (روزمرہ گفتگو: Aux ماڈل بات لکھتا ہے)، اور براہِ راست جواب دیا جانے والا گروپ (`groupDirectReply`) 1:1 چیٹ کی طرح ایک کال میں چنتا ہے۔

`deliberationModel` (اختیاری) اس ماڈل کی `id` ہے جو اس وقت جواب لکھتا ہے جب کردار نے اپنے ذہن میں بات پر غور کر لیا ہو (اندرونی مجلس)۔ قواعد `auxModel` جیسے ہیں: **اسی پرووائیڈر** کا ماڈل، ایک سطح۔ اس کے بغیر وہ جواب خود AI ماڈل لکھتا ہے (غور و فکر پھر بھی ایک انتخاب رہتا ہے: مثلاً ساتھ آنے والے Google اور Sakana کے AI ماڈل)۔ ساتھ آنے والے OpenAI، Anthropic، Meta، xAI اور DeepSeek کے AI ماڈل اپنے بنانے والے کے سب سے اعلیٰ ماڈل (GPT 6.3 Astra، Claude Fable 5.2، Muse Wonder، Grok 4.7، DeepSeek V4 Pro) کا نام دیتے ہیں؛ سب سے اعلیٰ ماڈل خود اور ہلکے `claude-opus-4-8-aux` میں یہ نہیں ہوتا۔

### 4.6 `apiKeyEnv`

وہ environment variable جسے یہ ماڈل اپنی API کلید کے لیے ترجیح دیتا ہے۔ پہلے بڑا حرف، پھر بڑے حروف، ہندسے اور `_` (2–80 حروف)۔

| provider | معیاری variable |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (سبسکرپشن) / `NAMAZU_API_KEY` (استعمال کے مطابق ادائیگی) |
| `router` | `ROUTER_API_KEY` (ونڈو جو اندراجات لکھتی ہے وہ `apiKeyEnv` میں اسی کا نام دیتے ہیں؛ اگلے راؤٹرز کی `ROUTER_2_API_KEY` … ہیں، اور راؤٹر کے ماڈل کی کلید صرف اسی نام سے تلاش کی جاتی ہے: کسی دوسرے راؤٹر کی کلید کبھی استعمال نہیں ہوتی) |

Akane Chat کے مینو میں "API کلیدیں" کے تحت درج کی گئی API کلیدیں IC-Source اور ہر کردار کی `.env` میں لکھی جاتی ہیں۔ Sakana کے دو اندراج ہیں: سبسکرپشن (`SAKANA_API_KEY`) اور استعمال کے مطابق ادائیگی (`NAMAZU_API_KEY`)۔

**تلاش کی ترتیب** وہی ہے جو استعمال کی گائیڈ کے "API کلیدیں سیٹ کرنا" میں ہے (صرف یہ چار مراحل): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_معیاری نام → 4. معیاری نام (ہر نام ایک بار)۔ `chara-1` ID والے کردار کے لیے (ID کو بڑے حروف میں بدلا جاتا ہے اور `-` کی جگہ `_` آتا ہے):

جب `apiKeyEnv` معیاری نام سے مختلف ہو (مثلاً `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

جب `apiKeyEnv` خود معیاری نام ہو، یا چھوڑ دیا گیا ہو (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana کی استعمال کے مطابق ادائیگی والی API کلید الگ ہے**: `"provider": "sakana"` اور `"apiKeyEnv": "NAMAZU_API_KEY"` کے ساتھ معیاری نام بھی `NAMAZU_API_KEY` ہے، اس لیے صرف `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` تلاش کیے جاتے ہیں، اور سبسکرپشن والی `SAKANA_API_KEY` **کبھی** استعمال نہیں ہوتی (تاکہ دوسرے معاہدے پر کوئی بل نہ آئے)۔ Sakana کے کسی بھی دوسرے `apiKeyEnv` کے لیے معیاری نام `SAKANA_API_KEY` ہے۔

صرف Sakana `apiKeyEnv` کو چھوڑ سکتا ہے (`SAKANA_API_KEY`)۔ کسی دوسرے پرووائیڈر کے لیے اسے چھوڑنا کردار، Akane Chat کے "ڈیفالٹ AI ماڈل"، Heaven's Door اور کردار شامل کریں، سب میں یکساں خرابی ہے (نام پرووائیڈر سے اندازہ نہیں لگایا جاتا)۔ خالی قدر اور `PASTE_KEY_HERE` کو کلید نہیں سمجھا جاتا۔

جس ماڈل کے پاس قابلِ استعمال API کلید نہ ہو وہ کوئی درخواست نہیں بھیجتا اور فوراً اگلے فال بیک پر چلا جاتا ہے۔

### 4.7 `fallback`

وہ ماڈل جو پہلا ماڈل استعمال نہ ہو سکنے پر اس کی جگہ، ترجیح کی ترتیب میں، استعمال ہوتے ہیں۔

**فال بیک صرف ایک سطح کا ہے۔** اگر A کے `fallback` میں B ہے اور B کے میں C، تو A استعمال کرنے والا کردار کبھی C تک نہیں پہنچتا۔

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- ہر ID کا `models` میں موجود ہونا ضروری ہے۔
- ایک سے زیادہ بار لکھی گئی ID اتنی ہی بار آزمائی جاتی ہے جتنی بار لکھی گئی ہے، لکھی گئی ترتیب میں (دہرائی گئی IDs یکجا نہیں کی جاتیں)۔ اکثر ناکام ہونے والے ماڈل کو لگاتار کئی بار لکھنے سے آگے بڑھنے سے پہلے اسے چند بار آزمایا جاتا ہے (Gemini تین بار ناکام ہو کر چوتھی یا پانچویں کوشش پر جواب دے سکتا ہے)۔
- جس ماڈل کا مفت استعمال AI سروس آپ کی API کلید کو بالکل نہیں دیتی، وہ تقریباً ایک گھنٹے کے لیے ترتیب کے آخر میں چلا جاتا ہے۔ اگر وہ پہلا ماڈل ہو اور اس کا `auxModel` `fallback` میں ہو تو پہلے `auxModel` آزمایا جاتا ہے۔
- `selectable: false` والے ماڈل فال بیک کا ہدف بن سکتے ہیں۔
- `disabledProviders` کے ماڈل بھیجنے سے پہلے ہٹا دیے جاتے ہیں۔
- پہلے ماڈل کو خود لکھنے سے اسے راستے کے اندر دوبارہ آزمایا جاتا ہے (عملاً دوبارہ کوشش)۔

آگے بڑھنے کی بنیادی وجوہات:

- کوئی API کلید نہیں
- نیٹ ورک کی ناکامی؛ HTTP 401، 402، 403، 408، 409، 425، 429، 5xx
- ڈیٹا نہ آنے کی وقت کی حد (`idleTimeoutSeconds`)
- ٹوٹا ہوا یا خالی جواب (پہلے اسی ماڈل سے تین بار تک دوبارہ کوشش کی جاتی ہے؛ Gemini کے لیے ایک بار)

پرووائیڈر کی حفاظتی پالیسی کی رکاوٹ (HTTP 451 وغیرہ) کو بات چیت میں کسی دوسرے ماڈل سے نہیں ٹالا جاتا۔ صرف وہ اندرونی پروسیسنگ جو کبھی بات نہیں بنتی، جیسے یادداشت بنانا، اگلے ماڈل پر جاتی ہے۔

### 4.8 `selectable`

آیا ماڈل کردار کے AI ماڈل (“کردار شامل کریں”، Heaven's Door، Akane Chat کا ایڈیٹر) اور "ڈیفالٹ AI ماڈل" کے طور پر پیش کیا جاتا ہے۔ چھوڑ دینے کا مطلب `true` ہے۔

ڈراپ ڈاؤن `models` کی ترتیب کی پیروی کرتے ہیں (ناموں کی نہیں)۔ ساتھ آنے والی models.json اسی فہرست میں ہے (بنانے والے کے لحاظ سے، سب سے نیا اور سب سے اعلیٰ پہلے)، پیش نہ کیے جانے والے اندراجات اپنے ہم جنسوں کے ساتھ۔ [تفصیلات] میں بنایا گیا کسٹم AI ماڈل اس ماڈل کے فوراً بعد آتا ہے جس سے وہ بنایا گیا (اسی `provider`، `apiModel` اور `apiKeyEnv` والا پہلا غیر کسٹم ماڈل)، بنائے جانے کی ترتیب میں۔ `fugu-ultra` (Sakana Fugu Ultra) بھی پیش کیا جاتا ہے۔

`false` ماڈل کو بند نہیں کرتا: یہ پھر بھی فال بیک کا ہدف، `auxModel`، اور اسے پہلے سے استعمال کرنے والے کرداروں کا ماڈل ہو سکتا ہے۔

`selectable` پروڈکٹ کا ہے (صارف اس میں ترمیم نہیں کرتا)۔ اپ ڈیٹ انسٹال شدہ models.json میں اسی ID والے اندراج کا `selectable` پروڈکٹ والا کر دیتا ہے (جب پروڈکٹ کے اندراج میں یہ نہ ہو تو ہٹا دیا جاتا ہے، اس لیے ماڈل پیش کیا جاتا ہے)۔

ماڈل تب پیش کیا جاتا ہے جب یہ سب درست ہوں:

1. `selectable` `false` نہیں ہے
2. اس کا پرووائیڈر `disabledProviders` میں نہیں ہے
3. اس کردار (یا IC-Source) کے پاس اس کے لیے قابلِ استعمال API کلید ہے

### 4.9 `defaultCharacterModel` (نیا)

نئے کرداروں کے ابتدائی AI ماڈل کی نشاندہی کرتا ہے۔

- جب Akane Chat کی "ڈیفالٹ AI ماڈل" سیٹنگ چنی گئی ہو اور قابلِ استعمال ہو تو وہی ابتدائی ماڈل ہے۔
- ورنہ قابلِ استعمال ماڈلز میں سے وہ پرووائیڈر چنا جاتا ہے جو `models.json` میں پہلے آتا ہے، اور اس کا `defaultCharacterModel: true` والا پہلا ماڈل (ورنہ اس کا پہلا ماڈل) ابتدائی ماڈل ہوتا ہے۔

کئی ماڈلز میں `true` ہو سکتا ہے (ان کی ترتیب فیصلہ کرتی ہے)۔

ساتھ آنے والے نشانات: ChatGPT 5.6 Sol (`gpt-5.6-sol`)، Claude Sonnet 5.5 (`claude-sonnet-5-5`)، Gemini 4 Neon (`gemini-4-neon`)، Muse Spark 1.2 (`muse-spark-1.2`)، Sakana کے لیے Fugu Max (`fugu-max`، سبسکرپشن) اور Fugu Max (`fugu-max-payg`، استعمال کے مطابق ادائیگی)، XAI Grok 4.7 (`grok-4.7`): ہر API کلید کے لیے ایک۔ کردار شامل کرنا پہلی ملنے والی کلید کے ماڈلز میں سے چنتا ہے (صرف Sakana کی استعمال کے مطابق ادائیگی والی کلید کے ساتھ: Fugu Max)۔ اپ ڈیٹ انسٹال شدہ models.json کے نشانات نہیں بدلتا۔

### 4.10 `maxTokens`

ایک بار بنانے میں آؤٹ پٹ ٹوکنز کی زیادہ سے زیادہ تعداد۔ integer 512–131072، ڈیفالٹ 8192۔ `contextWindowTokens` والے ماڈل کے لیے ایسی قدر رد کر دی جاتی ہے جو 1024 مزید کے ساتھ `contextWindowTokens` تک پہنچ جائے (ان پٹ کے لیے کوئی جگہ نہیں بچے گی)۔

یہ context window نہیں ہے۔ پرووائیڈر کی اصل حد سے زیادہ قدر اس حد سے آگے نہیں جا سکتی۔

ساتھ آنے والی قدریں (فی پرووائیڈر، کیونکہ جو ماڈل سوچ کو آؤٹ پٹ میں گنتے ہیں وہ 8192 پر جواب کے بیچ میں کٹ سکتے ہیں):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

آپ کی اپنی `models.json` کی قدریں جوں کی توں رہتی ہیں (0.8 کے صارفین کا ڈیٹا صرف مائیگریشن ٹول کے ذریعے بدلتا ہے)۔

### 4.11 `contextWindowTokens`

ماڈل کی context window، جس سے یہ طے ہوتا ہے کہ Yaori کتنا ان پٹ (Character Card، Active Context، Recent Episodic، LongMemory، معلومات، بات چیت) شامل کرے۔ یہ API کو نہیں بھیجی جاتی۔ integer 2048–2000000۔

- چھوڑ دی جائے تو بجٹ کے لیے **65536** ٹوکنز فرض کیے جاتے ہیں۔
- ان پٹ کا بجٹ راستے کے سب سے چھوٹے ماڈل کی "حد کا 80%" اور "حد − آؤٹ پٹ کی حد − 1024" میں سے چھوٹا ہے۔
- اس لیے اصل سے بڑی قدر فال بیک ماڈل پر ان پٹ کو حد سے بڑھا سکتی ہے۔ ان پٹ کے بجٹ سے زیادہ ہونے پر بھی کردار بغیر خرابی کے بولتا ہے: Character Card، قواعد، Acquired Identity، جس سے بات ہو رہی ہے وہ شخص اور تازہ ترین پیغام ہمیشہ پورے دیے جاتے ہیں، بات چیت اور یادیں جتنی سما سکیں، اور جو یاد نہ سمائے وہ پوری کی پوری، ایک وقت میں ایک ریکارڈ، چھوڑ دی جاتی ہے (استعمال کی گائیڈ میں "لوکل LLM کے ساتھ کردار کی گفتگو")۔ بہت چھوٹی قدر یادوں کے لیے کم جگہ چھوڑتی ہے۔

### 4.12 `idleTimeoutSeconds`

API سے کچھ نہ آنے کی صورت میں کتنے سیکنڈ انتظار کیا جائے۔ 1 یا اس سے زیادہ کا integer، کوئی بالائی حد نہیں، ڈیفالٹ 900 (ٹائمر کے 2147483 s سے لمبی قدر اتنا ہی انتظار کرتی ہے)۔ ساتھ آنے والی قدر 900 s ہے (Sakana Fugu Ultra 1800 s)۔ چھوڑ دی گئی کال کا پیسہ اور بجلی ضائع ہوتے ہیں، اس لیے اسے بہت مختصر نہ کریں۔

ڈیٹا آنے پر یہ ہر بار دوبارہ شروع ہوتا ہے، اس لیے یہ **خاموشی کی حد** ہے، پوری درخواست کی حد نہیں۔ دیر تک سوچنے والے ماڈل اس کے بہت مختصر ہونے پر آسانی سے ٹائم آؤٹ ہو جاتے ہیں۔

لوکل AI ماڈل (`provider` `local`) کے لیے درخواست کا لوڈ بیلنسر کی قطار میں انتظار کا وقت نہیں گنا جاتا، اور جو سرور رک گیا ہو یا جس تک پہنچا نہ جا سکے وہ اتنا انتظار کیے بغیر کال ختم کر دیتا ہے (15 s تک کچھ نہ آئے تو سرور سے پوچھا جاتا ہے، اور 5 s کے اندر جواب کے بغیر لگاتار تین سوال اسے ختم کر دیتے ہیں؛ کم از کم تقریباً 40 s)۔ لوڈ بیلنسر کی اپنی 10 منٹ کی حد کردار کی کال پر لاگو نہیں ہوتی، اس لیے 600 s سے لمبی قدر سیٹ کے مطابق استعمال ہوتی ہے۔

## 5. `temperature`

```json
"temperature": 1
```

0 سے 2 تک کا عدد لکھا جا سکتا ہے، لیکن **لکھا جا سکنا اور بھیجا جانا الگ الگ باتیں ہیں۔**

| پرووائیڈر / ماڈل | `temperature` |
|---|---|
| Meta (Muse Spark) | بھیجا جاتا ہے |
| GPT 6 Sol | صرف تب بھیجا جاتا ہے جب استدلال عملاً بند ہو (`effort: none`) |
| GPT 6.1 Sol | خرابی |
| دیگر OpenAI | نہیں بھیجا جاتا |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | خرابی |
| دیگر Anthropic | نہیں بھیجا جاتا |
| Grok 4.3, Grok 4.7 | خرابی |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | خرابی |
| Sakana | نہیں بھیجا جاتا |
| Gemini | نہیں بھیجا جاتا |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

دونوں اختیاری ہیں۔ `"reasoning": {}` کا مطلب وہی ہے جو `reasoning` کو چھوڑ دینے کا (کچھ مخصوص نہیں)۔

- `enabled`: true / false
- `effort`: سات قدروں `none` `minimal` `low` `medium` `high` `xhigh` `max` میں سے ایک

**ہر ماڈل ساتوں قبول نہیں کرتا۔** 7. دیکھیں۔

## 7. ہر ماڈل کے لیے استدلال

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (`minimal` نہیں)
- `enabled: false` کو `effort: none` کے طور پر بھیجا جاتا ہے۔ `effort` کے بغیر `enabled: true` کا مطلب `medium` ہے۔ `reasoning` کے بغیر پرووائیڈر کا ڈیفالٹ (medium) لاگو ہوتا ہے۔
- `{ "enabled": false, "effort": "high" }` اور `{ "enabled": true, "effort": "none" }` خرابیاں ہیں۔
- `temperature` صرف `effort: none` کے ساتھ بھیجا جاتا ہے۔
- `verbosity` صرف اسی ماڈل کے لیے کام کرتا ہے (8.)۔

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (`none` یا `minimal` نہیں)
- `enabled: false` اور `temperature` خرابیاں ہیں۔

### 7.3 دیگر OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`)، GPT 6.2 Astra، 6.2 Sol (`gpt-6.2-astra`، `gpt-6.2-sol`) اور GPT 6 Astra صرف `effort` `low` `medium` `high` `xhigh` `max` لیتے ہیں (`none` اور `minimal` خرابیاں ہیں)؛ `temperature` اور `enabled` خرابیاں ہیں۔

ساتوں قدریں لکھی جا سکتی ہیں، لیکن صرف `effort` بھیجا جاتا ہے، `"reasoning": { "effort": "..." }` کے طور پر۔ `enabled` استعمال نہیں ہوتا۔ ماڈل قدر قبول کرتا ہے یا نہیں، یہ ماڈل پر منحصر ہے۔

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- سوچ ہمیشہ آن رہتی ہے۔ `enabled: false` اور `temperature` خرابیاں ہیں۔
- `enabled: true` کو Anthropic کی adaptive thinking کے طور پر بھیجا جاتا ہے، اور `effort` کو `output_config.effort` کے طور پر۔

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` خرابی ہے۔
- `enabled: false` کے ساتھ `between_tools` thinking استعمال ہوتی ہے، اور صرف `low` `medium` `high` کی اجازت ہے (`xhigh` اور `max` خرابیاں ہیں)۔

### 7.6 دیگر Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` کو `thinking.type` کے طور پر (true: `adaptive`، false: `disabled`) اور `effort` کو `output_config.effort` کے طور پر بھیجا جاتا ہے۔ ماڈل جس امتزاج کو سپورٹ نہیں کرتا اسے پرووائیڈر رد کر سکتا ہے۔ سرکاری تفصیلات کے مطابق آغاز پر درج ذیل کی جانچ ہوتی ہے:

- Claude Fable 5.2 (ساتھ آنے والا)، Fable 5.1، Fable 5: adaptive thinking ہمیشہ آن رہتی ہے، اس لیے `enabled: false` خرابی ہے۔ `effort` `low` `medium` `high` `xhigh` `max` ہے۔ `temperature` خرابی ہے۔
- Claude Opus 5: `effort` `xhigh` یا `max` کے ساتھ `enabled: false` خرابی ہے (اس امتزاج پر API 400 لوٹاتا ہے)۔
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): ساتھ آنے والی `models.json` میں نہیں (اس کی سرکاری ریٹائرمنٹ 2026-10-15 کو یا اس کے بعد ہے)۔ اگر آپ اسے اپنی `models.json` میں لکھیں تو جانچ یہ ہے: دستی extended-thinking ماڈل (`budget_tokens` کے ساتھ `thinking.type: "enabled"`)، adaptive نہیں، اور `output_config.effort` کے بغیر۔ سوچ کا کوئی بجٹ لاگو نہیں کیا گیا، اس لیے `enabled: true` اور `effort` خرابیاں ہیں (`enabled: false` یا چھوڑ دیا جائے)۔ اس کی context window 200K ہے۔
- Claude Opus 4.8 کا ہلکا اندراج `claude-opus-4-8-aux` (Claude Haiku 4.5 کی جگہ Claude 4.x کا `auxModel`): عام `claude-opus-4-8` والا ہی `apiModel`، `selectable: false` (کردار کے ماڈل کے طور پر پیش نہیں کیا جاتا؛ یہ اخراج `models.json` میں `selectable` سے ہے، کوڈ سے نہیں)، `maxTokens` 8192 اور `"reasoning": { "enabled": false, "effort": "low" }` (سوچ بند، سب سے کم effort)۔ یہ `claude-opus-4-8` اور `claude-opus-4-7` کا `auxModel` اور `claude-haiku-5-5` کا پہلا `fallback` ہے۔ اس کی قیمت Opus 4.8 والی ہے ($5 / $25 فی MTok)، اس لیے اندرونی کام Haiku 4.5 ($1 / $5) سے زیادہ مہنگا پڑتا ہے۔

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: صرف `high` `xhigh` `max` (سرکاری: `high` اور `xhigh`؛ `max` قبول کر کے `xhigh` سمجھا جاتا ہے؛ ہر Fugu کی جانچ اسی طرح ہوتی ہے)
- صرف `"reasoning": { "effort": "..." }` بھیجا جاتا ہے۔ `enabled` نہیں ہے؛ اسے لکھنا خرابی ہے۔

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- سوچ ڈیفالٹ طور پر آن ہے۔ اسے `enabled` (true / false) سے بدلا جاتا ہے، جو `"chat_template_kwargs": { "thinking": true|false }` کے طور پر بھیجا جاتا ہے۔ `effort` سرکاری تفصیلات میں نہیں، اس لیے اسے لکھنا خرابی ہے۔
- `max_output_tokens` (`maxTokens`) میں سوچ کے ٹوکنز شامل ہیں (سرکاری ڈیفالٹ 65,536 ہے)۔ ساتھ آنے والا `maxTokens` 32768 ہے (4.10)۔
- context window 256K ہے (ساتھ آنے والا `contextWindowTokens` 256000 ہے)۔
- جاری بات چیت: سرکاری تفصیلات کہتی ہیں کہ API stateless ہے اور پچھلے جواب کا `output` (چلائی گئی ویب سرچ کے `namazu_encrypted_content` سمیت) بغیر تبدیلی کے اگلی درخواست کے `input` کے ساتھ جوڑا جاتا ہے۔ گفتگو کے لیے (بات اور مسودے کی دوبارہ تحریر؛ SpeechIntent یا یادداشت بنانا نہیں)، کردار چیٹ کا آخری مکمل `output` میموری میں رکھتا ہے اور اسے اگلی گفتگو کی درخواست کے `input` کے آگے لگاتا ہے۔ ہر چیٹ کا صرف تازہ ترین جواب رکھا جاتا ہے، صرف اسی `apiModel` کے لیے، اور صرف جب تک کردار کا پراسیس چل رہا ہو (فائل میں کچھ نہیں لکھا جاتا؛ دوبارہ شروع ہونے کے بعد پہلی بات اس کے بغیر شروع ہوتی ہے)۔ ناکام درخواست رکھے گئے آؤٹ پٹ کو ختم کر دیتی ہے، اور اگلی درخواست صاف شروع ہوتی ہے۔ زیادہ سے زیادہ 64 چیٹس رکھی جاتی ہیں (سب سے پرانی پہلے نکالی جاتی ہے) اور ایک اندراج زیادہ سے زیادہ 2 MiB ہوتا ہے (اس سے زیادہ ہو تو لاگ کیا جاتا ہے اور دوبارہ نہیں بھیجا جاتا)۔ Fugu اور دوسرے پرووائیڈرز متاثر نہیں ہوتے۔

### 7.9 Gemini

یہ `thinkingConfig.thinkingLevel` کے طور پر بھیجا جاتا ہے؛ قبول کی جانے والی قدریں ہر ماڈل کی الگ ہیں (سرکاری thinking levels):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) ساتھ آنے والی `models.json` میں نہیں (فال بیک فہرستیں Gemini 3.5 Flash-Lite کا نام دیتی ہیں؛ اس کی سرکاری بندش 2027-05-07 کو یا اس کے بعد ہے)۔ اگر آپ اسے اپنی `models.json` میں لکھیں تو اوپر والی جانچ لاگو ہوتی ہے۔

کچھ اور (`none`، `xhigh`، `max`، یا جہاں سپورٹ نہ ہو وہاں `minimal`) آغاز کی خرابی ہے۔ `effort` کے بغیر کوئی `thinkingConfig` نہیں بھیجا جاتا اور ماڈل کی ڈیفالٹ سطح لاگو ہوتی ہے۔ `enabled` استعمال نہیں ہوتا۔

`thinkingLevel` نام کی کوئی فیلڈ نہیں (یہ خرابی ہے)۔ `reasoning.effort` استعمال کریں۔

### 7.10 Meta (Muse Spark 1.3, 1.2)

- عام طور پر Chat Completions، جس میں `effort` کو `reasoning_effort` کے طور پر بھیجا جاتا ہے۔
- ویب سرچ کرتے وقت Responses، `"reasoning": { "effort": "..." }` کے ساتھ۔ تب `none` کی اجازت نہیں اور `max` صرف Muse Spark 1.3 کے ساتھ۔
- `temperature` دونوں میں بھیجا جاتا ہے۔ `enabled` استعمال نہیں ہوتا۔

`medium` درست ہے، لیکن Yaori ایک باری میں ماڈل کو کئی بار کال کرتا ہے (SpeechIntent اور گفتگو، ...)، اس لیے انتظار بڑھتا جاتا ہے۔ اگر فوری جواب اہم ہوں تو `"reasoning": {}` (کچھ مخصوص نہیں) سے شروع کریں اور ضرورت پڑنے پر `low` وغیرہ آزمائیں۔

### 7.11 xAI (Grok 4.3, Grok 4.7؛ ایک نیا پرووائیڈر)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` اور `temperature` خرابیاں ہیں۔
- صرف `"reasoning": { "effort": "..." }` بھیجا جاتا ہے۔

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (ساتھ آنے والا: `low`)
- adaptive thinking ڈیفالٹ طور پر آن ہے۔ `enabled: false` اور `temperature` خرابیاں ہیں۔
- سوچ آؤٹ پٹ کی حد میں گنی جاتی ہے، اس لیے `maxTokens` 32768 ہے۔
- یہ Claude 5 اور بعد کے ماڈلز (Fable 5.2، Fable 5.1، Fable 5، Opus 5.6، Opus 5.5، Sonnet 5.6، Sonnet 5.5، Opus 5) کا `auxModel` ہے۔ جب یہ استعمال نہ ہو سکے تو اس کا اپنا `fallback` `claude-opus-4-8-aux` پر جاتا ہے (7.6)۔

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: صرف `low` `medium` `high` (`thinkingLevel` کے طور پر بھیجا جاتا ہے)
- API `temperature` کو نظرانداز کرتا ہے، اس لیے اسے لکھنا خرابی ہے۔ `enabled` استعمال نہیں ہوتا۔
- `maxTokens` 32768 کے ساتھ آتا ہے (سوچ آؤٹ پٹ میں گنی جاتی ہے، اس لیے 8192 کسی پیچیدہ جواب کو ادھورا کاٹ سکتا ہے)۔
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) بھی ویسا ہی ہے، `effort` `low` `medium` `high` `xhigh` کے ساتھ۔
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) Hydrogen جیسا ہے۔
- **Gemini Helium** (`apiModel: gemini-helium`) بھی ویسا ہی ہے، `effort` `minimal` `low` `medium` `high` `xhigh` کے ساتھ۔

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (`none` نہیں؛ ویب سرچ کرتے وقت بھی `max`)
- اس کی `temperature` سپورٹ کی تصدیق نہیں ہوئی، اس لیے اسے لکھنا خرابی ہے۔
- `"reasoning": {}` کے ساتھ آتا ہے (ماڈل پر چھوڑا گیا)۔ اس کی قیمت Muse Spark 1.3 کی تقریباً چار گنا ہے۔
- **Muse Ember** (`apiModel: muse-ember-1.0`) بھی ویسا ہی ہے (`effort` `minimal` سے `max` تک، `none` نہیں، `temperature` خرابی)۔ effort کے بغیر API `max` پر سوچتا ہے، اس لیے یہ `"effort": "low"` کے ساتھ آتا ہے۔ Meta کے ماڈلز کا Aux (`auxModel`) Muse Ember ہے (Muse Spark کی قیمت کا تقریباً دسواں حصہ)۔

### 7.15 لوکل LLM (`provider: local`)

- گفتگو کا ماڈل لوکل LLM پر بھی، اور ویب سرچ لوکل LLM کے ساتھ بھی۔ OpenAI کے Chat Completions کی طرح جواب دینے والا سرور (Ollama، llama.cpp کا سرور، vLLM وغیرہ) کردار کا AI ماڈل بن جاتا ہے۔
- `baseUrl`: سرور کا /v1 URL (ایک GPU پر ساتھ آنے والا ماڈل، llama-server: `http://<address of that PC>:8096/v1`؛ Ollama: `http://<address of that PC>:11434/v1`)۔ اس کے بغیر ماڈل رجسٹر نہیں ہوتا اور کال کے بغیر چھوڑ دیا جاتا ہے (اپنی API کلید کے بغیر ماڈل کی طرح)۔ کردار کی "ترمیم" اور Akane Chat کی سیٹنگز کا ڈیفالٹ AI ماڈل اسے "(URL سیٹ نہیں)" کے ساتھ دکھاتے ہیں: اسے چنیں، پھر [تفصیلات] میں URL درج کریں۔
- `searchUrl`: ویب سرچ کے لیے SearXNG کا URL (`http://<address of that PC>:8888`)۔ لوکل LLM کو سرچ ٹول `web_search` تب ملتا ہے جب اس کے پاس سرچ کرنے کی کوئی جگہ ہو؛ جب وہ اسے کال کرتا ہے تو کردار سرچ کر کے نتائج لوٹاتا ہے (ڈیفالٹ طور پر فی جواب 4 سرچز تک، جسے کردار کی "ادراک / یادداشت" میں "فی بات سرچز" 1 سے 20 تک بدلتا ہے؛ جب مزید نتائج ماڈل کے context (`contextWindowTokens`) میں نہ سما سکیں تو سرچز وہیں رک جاتی ہیں اور وہ جو ملا اسی سے جواب دیتا ہے؛ سرفہرست 5؛ ذرائع جواب کے بعد)۔ کہاں سرچ کرتا ہے: `searchUrl` کا SearXNG، یا اس کے بغیر کردار کی API کلید "Brave Search (ویب سرچ)" (`BRAVE_SEARCH_API_KEY`) کے ساتھ Brave Search API۔ دونوں میں سے کوئی نہ ہو تو کوئی سرچ نہیں۔ `setup-searxng` SearXNG انسٹال کرتا ہے (json فارمیٹ آن کے ساتھ)۔
- `apiKeyEnv`: اختیاری، صرف اس سرور کے لیے جو کلید مانگے (اس کے بغیر `LOCAL_LLM_API_KEY` تلاش کی جاتی ہے، اور اس کے بغیر بھی کال کیا جاتا ہے)۔
- `reasoning`: صرف `enabled`۔ `false` سوچ بند کرتا ہے (`reasoning_effort: "none"` اور `chat_template_kwargs.enable_thinking: false` بھیجے جاتے ہیں)۔ `effort` خرابی ہے۔ `temperature` 0 سے 2؛ `verbosity` خرابی ہے۔
- دو ساتھ آتے ہیں (دونوں رجسٹر نہیں): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local)، `qwen3.5:35b-a3b`) اور `local-qwen3.5-27b` (Qwen3.5 27B (local)، `qwen3.5:27b`)۔ ہر ایک اپنا Aux ماڈل ہے، `maxTokens` 8192، `contextWindowTokens` 32768، `idleTimeoutSeconds` 300، `reasoning.enabled` false، اور `fallback` میں دوسرے ماڈلز کی طرح ہر پرووائیڈر ہے (اپنی کلید کے بغیر والا چھوڑ دیا جاتا ہے؛ اسے کلاؤڈ سے دور رکھنے کے لیے [تفصیلات] میں فال بیک ہٹا دیں)۔
- Gemma 4 12B کے دو: `local-gemma4-12b` (Gemma 4 12B (local)، `gemma4:12b`) اور اس کا Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux)، `selectable: false`)۔ ہر ایک کی [تفصیلات] میں اس کا URL ڈالا جاتا ہے۔ کئی GPUs بیلنسر کے ایک URL کے ذریعے استعمال ہوتے ہیں (جب "لوکل AI ماڈل شامل کریں" نے اسے کئی GPUs پر سیٹ کیا ہو؛ `…:11434/v1`)، اس لیے دونوں کو ایک ہی URL ملتا ہے (مختلف صرف تب جب Aux اپنے الگ سرور پر چلے)۔
- Qwen3.5 9B کے دو: `local-qwen3.5-9b` (Qwen3.5 9B (local)، `qwen3.5:9b`) اور اس کا Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux)، `selectable: false`)۔ 11 سے 12 GB والے GPU کے لیے۔ Gemma 4 12B کی طرح استعمال ہوتا ہے (`--multi-gpu` کے ساتھ دونوں کے لیے بیلنسر کا ایک URL)۔
- اسے اس PC (یا LAN کے کسی دوسرے PC) پر انسٹال کرنے کے لیے Yaori کے سیٹنگز صفحے پر "لوکل AI ماڈل شامل کریں" استعمال کریں: ایک GPU پر ساتھ آنے والا ماڈل llama.cpp کے llama-server پر چلتا ہے (port 8096، context کی لمبائی 32768)؛ ہر GPU پر چلنے والا ماڈل اور ساتھ نہ آنے والا امیدوار Ollama پر چلتے ہیں، جو context کی لمبائی برقرار رکھتا ہے (port 11434، `OLLAMA_CONTEXT_LENGTH`، ڈیفالٹ 32768)۔ کسی دوسرے ماڈل کے لیے `apiModel` میں اس ماڈل کے نام کے ساتھ ایک اندراج شامل کریں۔

### 7.16 Mistral (Mistral Large 4, Mistral Small 4؛ `provider: mistral`)

- Mistral AI کے ماڈل۔ انہیں `https://api.mistral.ai/v1/chat/completions` پر، "API کلیدیں" کی Mistral AI والی قطار کی کلید (`MISTRAL_API_KEY`) کے ساتھ کال کیا جاتا ہے۔ Mistral ایک فرانسیسی کمپنی ہے؛ بات چیت Mistral کے سرورز پر جاتی ہے۔
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (ساتھ آنے والا: `medium`)۔ صرف `reasoning_effort` بھیجا جاتا ہے۔
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (ساتھ آنے والا: `none`)۔ صرف `reasoning_effort` بھیجا جاتا ہے۔
- `enabled` اور `temperature` خرابیاں ہیں۔
- یہ تصویریں پڑھتا ہے (`vision: true`)۔ ویب سرچ صرف تب جب کردار کے پاس Brave Search API کلید ہو، لوکل LLM والے ہی ٹول (`web_search`) کے ساتھ۔
- دو ساتھ آتے ہیں: `mistral-large-4` (اس کا Aux ماڈل `mistral-small-4`، `contextWindowTokens` 1048576) اور `mistral-small-4` (`apiModel: mistral-small-2603`؛ اپنا Aux ماڈل، `contextWindowTokens` 256000)؛ دونوں کا `maxTokens` 16384۔

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash؛ `provider: deepseek`)

- DeepSeek کے ماڈل۔ انہیں `https://api.deepseek.com/chat/completions` پر، "API کلیدیں" کی DeepSeek والی قطار کی کلید (`DEEPSEEK_API_KEY`) کے ساتھ کال کیا جاتا ہے۔ DeepSeek ایک چینی کمپنی ہے؛ بات چیت DeepSeek کے سرورز پر جاتی ہے۔
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) اور DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (ساتھ آنے والا: `high`؛ `none` نہیں سوچتا)۔ صرف `reasoning_effort` بھیجا جاتا ہے۔
- `enabled` اور `temperature` خرابیاں ہیں۔
- Flash تصویریں پڑھتا ہے (`vision: true`)؛ Pro صرف متن پڑھتا ہے۔ ویب سرچ صرف تب جب کردار کے پاس Brave Search API کلید ہو، لوکل LLM والے ہی ٹول (`web_search`) کے ساتھ۔
- دو ساتھ آتے ہیں: `deepseek-v4-pro` (اس کا Aux ماڈل `deepseek-flash`) اور `deepseek-flash` (اپنا Aux ماڈل)، `maxTokens` 16384، `contextWindowTokens` 1048576۔

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash؛ `provider: moonshot`)

- Moonshot AI کے Kimi ماڈل۔ انہیں `https://api.moonshot.ai/v1/chat/completions` پر، "API کلیدیں" کی Moonshot AI Kimi والی قطار کی کلید (`MOONSHOT_API_KEY`) کے ساتھ کال کیا جاتا ہے۔ Moonshot AI ایک چینی کمپنی ہے؛ بات چیت Moonshot AI کے سرورز پر جاتی ہے۔
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) ہمیشہ سوچتا ہے۔ `effort`: `low` `high` `max` (ساتھ آنے والا: `high`)۔ صرف `reasoning_effort` بھیجا جاتا ہے۔
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) بھی ہمیشہ سوچتا ہے۔ `effort`: `low` `medium` `high` `xhigh` `max` (ساتھ آنے والا: `high`)۔ یہ دائرہ اس کے اندراج کی `capabilities` (7.19) میں لکھا ہے۔
- `enabled` اور `temperature` خرابیاں ہیں۔
- دونوں تصویریں پڑھتے ہیں (`vision: true`)۔ ویب سرچ صرف تب جب کردار کے پاس Brave Search API کلید ہو، لوکل LLM والے ہی ٹول (`web_search`) کے ساتھ۔
- دو ساتھ آتے ہیں: `kimi-k3.1-pro` اور `kimi-k3.2-flash` (ہر ایک اپنا Aux ماڈل)، `maxTokens` 16384، `contextWindowTokens` 1048576۔

### 7.19 ماڈل کا اندراج کیا بتاتا ہے کہ وہ کیا لیتا ہے (`capabilities`)

- کسی ایسے نئے ماڈل کے لیے جس کا نام پروڈکٹ کی جدولوں (7.1 سے 7.18) میں نہیں، اس کا اندراج `capabilities` میں بتا سکتا ہے کہ وہ کیا لیتا ہے۔ یہ بتانے والے ماڈل کے لیے [تفصیلات] پروڈکٹ کی جدول کی جگہ یہی قدریں پیش کرتا ہے، اور آغاز کی جانچ اور درخواستیں انہی کی پابند ہوتی ہیں (ان سے باہر کی قدر خرابی ہے)۔ ساتھ آنے والا Kimi K3.2 Flash (7.18) بھی اپنا دائرہ اسی طرح لکھتا ہے۔
- `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }` کی صورت میں لکھا جاتا ہے۔ چاروں لکھے جاتے ہیں۔ `effortsWhenDisabled` اور `effortsWhenEnabled` (`efforts` میں سے کچھ) اختیاری ہیں: سوچ بند یا آن ہونے پر سطحیں۔
- صرف وہی بتایا جا سکتا ہے جو پرووائیڈر کی درخواست بھیجتی ہے: `anthropic` اور `sakana` کے لیے `reasoningEnabled`، `meta` کے لیے `temperature: true`؛ ہر پرووائیڈر کے لیے `verbosity` خالی (`[]`) ہے۔ `efforts` ہر پرووائیڈر کے لیے بتائے جا سکتے ہیں۔ `local` اور `router` کچھ نہیں لیتے (خرابی)۔
- کسی دوسری شکل کی `capabilities` (نامعلوم فیلڈ یا سطح، دو بار لکھی گئی قدر، ایسی سیٹنگ جو بتائی نہیں جا سکتی) آغاز کی خرابی ہے۔
- اپ ڈیٹ پروڈکٹ کے ساتھ آنے والے ماڈل کو پروڈکٹ کی `capabilities` دیتا ہے (جب پروڈکٹ کے اندراج میں یہ نہ ہو تو ہٹا دی جاتی ہیں، `pricing` کی طرح)۔ آپ کا شامل کیا ہوا ماڈل اپنی رکھتا ہے۔

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high` میں سے ایک، **صرف GPT 6 Sol کے لیے**۔ کسی دوسرے ماڈل پر یہ آغاز پر خرابی ہے۔ اسے OpenAI Responses API کے `"text": { "verbosity": "..." }` کے طور پر بھیجا جاتا ہے۔

## 9. Embedding ماڈل (`embeddingModels` اور ہر ماڈل کا `embedding`)

طویل مدتی یادیں اور تحقیق کی یادداشت یاد کرنے کے لیے استعمال ہونے والے Embedding ماڈل۔ یہ `embeddingModels` میں درج ہوتے ہیں، اور **ہر AI ماڈل `embedding` سے ان کے نام دیتا ہے جنہیں وہ استعمال کرتا ہے** (AI ماڈل کی ایک خصوصیت، اس کے Aux ماڈل کی طرح)۔ کردار اپنے AI ماڈل والے استعمال کرتا ہے، اور جب فال بیک ماڈل جواب دے رہا ہو تب بھی انہیں نہیں بدلتا۔ نام دیا گیا (چیک کیا گیا) ہر حال میں استعمال ہوتا ہے؛ جس کا نام نہ ہو وہ کبھی استعمال نہیں ہوتا (بنیادی طور پر بلنگ کی خاطر)۔ `settings.json` میں `longMemory` اور `semanticKnowledge` کے حصے نہیں ہیں (ان کے ساتھ کردار شروع نہیں ہوتا)۔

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

| فیلڈ | مطلب |
|---|---|
| `id` | لازمی۔ 1-80 حروف، ہندسے، `.`، `_`، `-`؛ فہرست میں منفرد |
| `label` | لازمی۔ دکھایا جانے والا نام (1-120 حروف) |
| `provider` | لازمی۔ `openai` / `google` / `openai-compatible` (OpenAI کے موافق سرور جیسے لوکل LLM) / `sparse` (sparse embeddings کا سرور، کلیدی الفاظ کی کلید؛ سرور POST `/embed_sparse` کا جواب دیتا ہے؛ نہ `size` نہ `dimensions`) / `router` (OpenAI کے موافق راؤٹر کا Embedding ماڈل: `baseUrl` راؤٹر کا URL ہے، `apiKeyEnv` `ROUTER_API_KEY` ہے؛ راؤٹر کی ونڈو لکھتی ہے؛ کردار `<baseUrl>/embeddings` سے اسی طرح پوچھتا ہے جیسے OpenAI کے موافق سرور سے؛ یہ لوکل سرور نہیں، اس لیے لوکل ڈیفالٹ اسے نہیں چنتا) |
| `model` | لازمی۔ 1-160 حروف |
| `size` | اختیاری۔ ماڈل جو dimensions بناتا ہے (دکھایا جاتا ہے؛ integer 1-65536) |
| `dimensions` | مانگی گئی dimensions (integer 1-65536)۔ Google Gemini کے لیے لازمی؛ OpenAI، لوکل اور راؤٹر والوں کے لیے صرف لکھے جانے پر بھیجی جاتی ہیں |
| `baseUrl` | `/v1` تک کا URL (http یا https)۔ openai کا ڈیفالٹ `https://api.openai.com/v1` ہے۔ لوکل والا لکھے جاتے ہی "رجسٹر" (قابلِ استعمال) ہو جاتا ہے۔ google کے لیے نہیں۔ `router` کے لیے لازمی (راؤٹر کا URL) |
| `apiKeyEnv` | ڈیفالٹ openai کے لیے `OPENAI_API_KEY`، google کے لیے `GEMINI_API_KEY` اور router کے لیے `ROUTER_API_KEY` (راؤٹر کی ونڈو اسی راؤٹر کی کلید کا نام لکھتی ہے: `ROUTER_2_API_KEY` …)۔ لوکل والوں کے لیے اختیاری |
| `pricing` | اختیاری۔ فی 1M ٹوکن امریکی ڈالر (`usdPer1MTokens`، آؤٹ پٹ 0؛ نیچے "pricing")، AI Model Activity کی استعمال والی CSV میں لاگت کے لیے |
| `recallFloor` | اختیاری۔ یاد کرنے کی کم از کم حد (0 سے 1): اس ماڈل کے مطابق کم از کم اتنی مماثلت والی یادیں اور معلومات اس کے امیدوار ہیں (جب کوئی اس تک نہ پہنچے تو اس کے نصف سے)۔ نہ لکھی ہو تو: dense (`openai`، `google`، `openai-compatible`، `router`) کے لیے 0.22، `sparse` کے لیے 0 (sparse اسکور مشترکہ ٹوکنز کے وزنوں کے حاصلِ ضرب کا مجموعہ ہے، مماثلت نہیں، اس لیے 0 سے اوپر کچھ بھی امیدوار ہے)۔ ماڈل مماثلت مختلف طریقے سے دیتے ہیں، اس لیے ہر ایک کی اپنی ہے۔ اسے اسکرین پر dimensions کے ساتھ بھی بدلا جا سکتا ہے |
| `dense` | اختیاری۔ صرف `sparse` ماڈل (boolean)۔ `true` ہو تو اس کے سرور سے اسی درخواست میں dense vector مانگا جاتا ہے؛ یہ وزنوں والی قطار ہی میں محفوظ ہوتا ہے، اور یاد کرنا وزنوں کی فہرست اور dense vectors کی فہرست کو درجے کے لحاظ سے یکجا کرتا ہے۔ تبدیلی یادیں اور معلومات دوبارہ بناتی ہے۔ `false` لکھے کے مطابق رہتا ہے (اپ ڈیٹ صرف وہی شامل کرتا ہے جو لکھا نہ ہو)۔ اسکرین پر: [تفصیلات] میں "اس کا dense vector بھی استعمال کریں" |
| `denseRecallFloor` | اختیاری۔ صرف `sparse` ماڈل (0 سے 1)۔ dense فہرست کی کم از کم حد؛ چھوڑ دی جائے تو 0.22 |
| `vision` | اختیاری۔ صرف `google` یا `openai-compatible` ماڈل (true یا false)۔ `true` ہو تو ماڈل ان تصویروں کے vectors بھی بناتا ہے جو کردار کو یاد ہیں (اس کی چیٹس میں چسپاں کی گئی PNGs)؛ یہ الفاظ والی ہی جگہ (space) میں ہوتے ہیں، اس لیے تصویر کو اس میں دکھائی جانے والی چیز سے ڈھونڈا جا سکتا ہے۔ چھوڑ دیا جائے تو صرف الفاظ |
| `visionLimits` | اختیاری، صرف `vision` `true` کے ساتھ۔ ماڈل کو دی جانے والی سب سے بڑی تصویر (نیچے "visionLimits" کی طرح لکھی جاتی ہے؛ Google ماڈل صرف `maxBytes` کا پابند ہے)۔ بڑی تصویر بھیجنے سے پہلے پوری کی پوری، شکل برقرار رکھتے ہوئے، چھوٹی کی جاتی ہے۔ ساتھ آنے والے دو Google والوں میں `maxBytes` 14000000 ہے، دو Qwen3-VL-Embedding والوں میں `patchSide` 32 اور `maxPatches` 1800 (ماڈل کی سب سے بڑی تصویر) |
| `inputFormat` | اختیاری۔ صرف `openai-compatible` ماڈل۔ `qwen3-vl-embedding`: ہر متن اور ہر تصویر Qwen3-VL-Embedding کی اپنی شکل میں لکھ کر بھیجی جاتی ہے (اس کا chat template، ہدایت "Represent the user's input." کے ساتھ)، کیونکہ llama.cpp کا llama-server ماڈل کو وہی دیتا ہے جو اسے جوں کا توں بھیجا جائے۔ تصویر حصوں کے ایک object کے طور پر جاتی ہے جس میں PNG ایک data URL کے طور پر ہوتی ہے (`{"content": [...]}`)، ہر ایک کا ایک vector۔ اس کے بغیر متن جوں کا توں بھیجا جاتا ہے |

ساتھ آنے والی فہرست (`embeddingModels`) یہ ماڈل پیش کرتی ہے: OpenAI text-embedding-3-small، OpenAI text-embedding-3-large، Google gemini-embedding-2، Qwen3-Embedding 0.6B، Qwen3-Embedding 4B، Qwen3-Embedding 8B، BGE-M3 sparse، Qwen3-VL-Embedding 2B، Qwen3-VL-Embedding 8B (BGE-M3 sparse کلیدی الفاظ کے لیے ہے؛ باقی الفاظ یا تصویروں کے معنی کے vectors ہیں)۔ پہلے یہ: OpenAI `text-embedding-3-small` (1536) اور `text-embedding-3-large` (3072)، Google `gemini-embedding-2` 1536 اور 3072 dimensions کے ساتھ، اور لوکل Qwen3-Embedding 0.6B (1024)، 4B (2560) اور 8B (4096) (Ollama کے ماڈل نام؛ `baseUrl` لکھے جانے تک قابلِ استعمال نہیں۔ انہیں اس PC پر Ollama کے ساتھ چلانے کے لیے سیٹنگز صفحے پر "لوکل AI ماڈل شامل کریں" کے "Embedding" کے تحت سیٹ اپ کریں (یہ Ollama انسٹال کرتا ہے، ماڈل ڈاؤن لوڈ کرتا ہے، URL `http://127.0.0.1:11434/v1` چیک کر کے سیٹ کرتا ہے)۔ LAN کے کسی دوسرے PC پر Ollama کے ساتھ: اس PC کی ونڈو میں "دوسرے PCs پر Yaori کو یہ سرورز استعمال کرنے دیں"، Yaori والے PC پر "لوکل AI ماڈل شامل کریں" کے [لوکل سرور / دوسرا PC] کے تحت اس کے پتے کے ساتھ [کنکشن چیک کریں]، اور `baseUrl` `http://<that PC's address>:11434/v1` ہے)۔ کتنے بھی لوکل LLM شامل کیے جا سکتے ہیں۔ لوکل ماڈل کی dimensions (`dimensions`) اسکرین پر بھی درج کی جا سکتی ہیں۔ ان سب کی کم از کم حد (`recallFloor`) 0.22 کے ساتھ آتی ہے۔ BGE-M3 sparse `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` ہے (کلیدی الفاظ کی کلید؛ آپ کے تیار کردہ سرور کا `baseUrl` لکھے جانے پر قابلِ استعمال؛ "لوکل AI ماڈل شامل کریں" کے "Embedding" کے تحت BGE-M3 اس PC پر ایک انسٹال کرتا ہے (وہ اسکرین `setup-bge-m3-sparse` چلاتی ہے)؛ کبھی ڈیفالٹ نہیں، صرف چیک کیے جانے پر استعمال ہوتا ہے؛ یہ `"dense": true, "denseRecallFloor": 0.22` کے ساتھ بھی آتا ہے، اور BGE-M3 کے sparse وزن اور اسی حساب سے اس کا dense vector استعمال کرتا ہے (ColBERT استعمال نہیں ہوتا)؛ `sparse` ماڈل کا `recallFloor` نہ لکھا ہو تو 0 ہے)۔ Google `gemini-embedding-2` کے اندراجات (دونوں dimensions) `"vision": true` کے ساتھ آتے ہیں (ماڈل تصویریں بھی لیتا ہے)۔ لوکل Qwen3-VL-Embedding کے اندراجات، 2B (`qwen3-vl-embedding-2b`، 2048) اور 8B (`qwen3-vl-embedding-8b`، 4096) (کم از کم حد 0.22)، `"vision": true` اور `"inputFormat": "qwen3-vl-embedding"` کے ساتھ آتے ہیں (تصویریں اور الفاظ ایک ہی space میں)۔ یہ Ollama پر نہیں بلکہ llama.cpp کے llama-server پر چلتے ہیں، اور `baseUrl` لکھے جانے تک قابلِ استعمال نہیں: "لوکل AI ماڈل شامل کریں" کے "Embedding" کے تحت "تصویروں کی Embedding (Qwen3-VL-Embedding)" اس PC پر ایک سیٹ اپ کرتا ہے (یہ llama.cpp ڈاؤن لوڈ کرتا ہے (بلڈ: استعمال کی گائیڈ میں "GPU build اور CPU build") اور ماڈل کا GGUF اور vision حصہ، 2B کے لیے تقریباً 2.7 GB اور 8B کے لیے 9.2 GB، سرور کو `http://127.0.0.1:8095/v1` پر شروع کرتا ہے، جسے اس کے بعد start-all شروع کرتا ہے، اور اسے سیٹ کرتا ہے)۔

**ہر AI ماڈل کا `embedding`**: فہرست کی IDs کی array (ہر ایک ایک بار)۔ کئی ہوں تو ہر ایک اپنے vectors بناتا ہے اور یاد کرنا سب کے ساتھ ایک ساتھ سرچ کرتا ہے (کسی سے بھی ملا تو یاد کیا گیا؛ وقت اور لاگت تعداد کے ساتھ بڑھتے ہیں)۔ ماڈلز کے نتائج (ہر ایک اپنی کم از کم حد سے کٹا ہوا) اور کلیدی الفاظ کی سرچ (BM25) کے نتائج مماثلت سے نہیں بلکہ درجے کے لحاظ سے (RRF) یکجا کیے جاتے ہیں۔ `[]` کوئی استعمال نہیں کرتا (صرف متن کی سرچ)۔ **اس کے بغیر ڈیفالٹ**:

1. اسی کمپنی کا 1536 dimensions والا ماڈل (OpenAI کے AI ماڈل: `openai-3-small`؛ Google کے AI ماڈل: `gemini-1536`؛ راؤٹر کا AI ماڈل: راؤٹر کا وہ Embedding ماڈل جس کی 1536 dimensions معلوم ہوں (`dimensions`، ورنہ `size`، 1536 ہو؛ فہرست کا پہلا))
2. ورنہ رجسٹر شدہ لوکل LLM (`baseUrl` والا لوکل اندراج؛ فہرست کا پہلا)
3. ورنہ اس کمپنی کا 1536 dimensions والا جس کی API کلید رجسٹر ہو (OpenAI، پھر Google)

ڈیفالٹ محفوظ نہیں کیا جاتا بلکہ استعمال کے وقت طے ہوتا ہے۔ جب تک کوئی نہ ہو، صرف متن کی سرچ استعمال ہوتی ہے، اور بعد میں محفوظ کی گئی کلید فوراً استعمال ہوتی ہے۔ Anthropic، Sakana، xAI اور Meta کا یہاں کوئی Embedding ماڈل نہیں (ان کا ڈیفالٹ 2 یا 3 ہے)۔

Vectors قسم، ماڈل اور مانگی گئی dimensions کے لحاظ سے رکھے جاتے ہیں: دوسرا ماڈل پچھلے vectors چھوڑ دیتا ہے، اور واپس جانے پر کچھ دوبارہ نہیں بنتا۔ تبدیلی کے بعد نئے ماڈلز کے vectors باری باری بنتے ہیں۔ عام طور پر ماڈل Akane Chat میں کردار کی "ترمیم" کی [تفصیلات] کے نیچے چنے جاتے ہیں ("Embedding ماڈل": "ڈیفالٹ استعمال کریں"، یا اسے ان چیک کر کے فہرست کے چیک باکس اور لوکل LLMs کی رجسٹریشن)۔

**Embedding کی ناکامیاں**: جب API کلید سیٹ ہونے کے باوجود embedding ناکام ہو (غلط کلید، حدیں، سروس کی بندش) تو `[ERROR] [Embedding] ...` لاگ ہوتا ہے (کلید کے صرف آخری 4 حروف؛ ایک ہی ناکامی گھنٹے میں زیادہ سے زیادہ ایک بار)۔ اس دوران یادداشت کی سرچ متن کی سرچ کے ساتھ جاری رہتی ہے۔ یہ کبھی دوسرے ماڈل پر نہیں جاتا۔ جو ماڈل 5 منٹ میں جواب نہ دے اسے چھوڑ کر ناکامی سمجھا جاتا ہے۔

## 10. پرووائیڈر کے لحاظ سے فوری جدول

| پرووائیڈر / ماڈل | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | صرف بند ہونے پر | استعمال ہوتا ہے | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | خرابی | false خرابی ہے | low/medium/high/xhigh/max | خرابی |
| دیگر OpenAI | نہیں بھیجا جاتا | استعمال نہیں ہوتا | API پر منحصر | خرابی |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | خرابی | false خرابی ہے | low/medium/high/xhigh/max | خرابی |
| Claude Sonnet 5.5 | خرابی | استعمال ہوتا ہے | low/medium/high/xhigh/max (false ہونے پر low/medium/high) | خرابی |
| Claude Fable 5.2, Fable 5.1, Fable 5 | خرابی | false خرابی ہے | low/medium/high/xhigh/max | خرابی |
| Claude Opus 5 | خرابی | false، xhigh/max کے ساتھ نہیں | low/medium/high/xhigh/max | خرابی |
| Claude Haiku 4.5 (ساتھ آنے والی models.json میں نہیں) | نہیں بھیجا جاتا | true خرابی ہے | خرابی (کوئی effort نہیں) | خرابی |
| دیگر Anthropic | نہیں بھیجا جاتا | thinking.type کے طور پر بھیجا جاتا ہے | API پر منحصر | خرابی |
| Fugu (ہر ماڈل) | نہیں بھیجا جاتا | خرابی | high/xhigh/max | خرابی |
| Namazu | نہیں بھیجا جاتا | chat_template_kwargs.thinking | خرابی (کوئی effort نہیں) | خرابی |
| Gemini | نہیں بھیجا جاتا (Gemini 4: خرابی) | خرابی | ہر ماڈل کا الگ (7.9؛ چھوڑ دیا جائے: ڈیفالٹ) | خرابی |
| Meta (Muse Spark) | بھیجا جاتا ہے | استعمال نہیں ہوتا | API پر منحصر (Responses: none نہیں، max صرف 1.3) | خرابی |
| Grok 4.3 | خرابی | خرابی | none/low/medium/high/xhigh | خرابی |
| Grok 4.7 | خرابی | خرابی | low/medium/high/xhigh | خرابی |
| Mistral Large 4 | خرابی | خرابی | low/medium/high | خرابی |
| Mistral Small 4 | خرابی | خرابی | none/high | خرابی |
| DeepSeek V4 Pro | خرابی | خرابی | none/low/high/max | خرابی |
| DeepSeek V4.1 Flash | خرابی | خرابی | none/low/high/max | خرابی |
| Kimi K3.1 Pro | خرابی | خرابی | low/high/max | خرابی |
| Kimi K3.2 Flash | خرابی | خرابی | low/medium/high/xhigh/max | خرابی |
| Claude Haiku 5.5 | خرابی | false خرابی ہے | low/medium/high/xhigh/max | خرابی |
| Gemini 4 Carbon | خرابی | خرابی | low/medium/high | خرابی |
| Muse Wonder, Muse Ember | خرابی | خرابی | minimal سے max تک (none نہیں) | خرابی |
| Gemini 4 Hydrogen | خرابی | خرابی | low/medium/high/xhigh | خرابی |
| Gemini 4 Neon | خرابی | خرابی | low/medium/high/xhigh | خرابی |
| Gemini Helium | خرابی | خرابی | minimal/low/medium/high/xhigh | خرابی |

## 11. سانچے

### 11.1 استدلال کے بغیر بات چیت کا ماڈل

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

### 11.2 استدلال والا ماڈل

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

صرف وہی `effort` قدریں استعمال کریں جو ماڈل قبول کرتا ہے۔

## 12. نیا ماڈل شامل کرنا

1. پرووائیڈر چنیں (3. میں دیے گئے آٹھ میں سے ایک)۔
2. پرووائیڈر کی ماڈل فہرست میں سرکاری API ماڈل ID چیک کریں۔
3. Yaori کے لیے ایک منفرد `id` چنیں۔
4. `apiModel` میں API کی سرکاری ID لکھیں۔
5. `auxModel` میں Aux ماڈل لکھیں، یعنی اسی پرووائیڈر کا کوئی ہلکا ماڈل (یا خود وہی ماڈل)۔
6. API کلید کا variable چنیں (معیاری نام کے ساتھ Akane Chat میں "API کلیدیں" کے تحت درج کی گئی API کلید استعمال ہوتی ہے)۔
7. `maxTokens` کو ماڈل کے زیادہ سے زیادہ آؤٹ پٹ اور `contextWindowTokens` کو اس کی اصل context window پر سیٹ کریں۔
8. چیک کریں کہ یہ استدلال کی کون سی قدریں قبول کرتا ہے۔ روزمرہ بات چیت کے لیے اسے ضرورت سے زیادہ نہ بڑھائیں۔
9. `fallback` ماڈلز واضح طور پر درج کریں۔
10. `selectable: true` صرف تب جب کرداروں کو اسے چننے کے قابل ہونا چاہیے؛ نئے کرداروں کا ابتدائی ماڈل بنانے کے لیے `defaultCharacterModel: true`۔
11. اسے استعمال کرنے والے کرداروں اور IC-Source کی `config\models.json` میں یہی تعریف ڈالیں۔
12. ان کرداروں کو دوبارہ شروع کریں اور خرابیوں کے لیے `console.txt` اور "حالیہ خرابیاں" چیک کریں۔
13. AI Model Activity میں اصل میں استعمال ہونے والا ماڈل، فال بیک اور جواب کے اوقات چیک کریں۔

## 13. عام غلطیاں

### 13.1 یہ سمجھنا کہ `id` اور `apiModel` ایک ہی ہیں

ایسا نہیں ہے۔ `id` Yaori کا اپنا نام ہے؛ `apiModel` API کا سرکاری نام ہے۔

### 13.2 `maxTokens` میں context window لکھنا

نہیں۔ `maxTokens` آؤٹ پٹ کی حد ہے؛ `contextWindowTokens` ان پٹ اور آؤٹ پٹ کی مجموعی حد ہے۔

### 13.3 یہ توقع کرنا کہ فال بیک کا فال بیک استعمال ہوگا

نہیں ہوتا۔ فال بیک صرف وہی ایک سطح ہے جو پہلے ماڈل میں لکھی گئی ہے۔ `auxModel` بھی ایک ہی سطح کا ہے۔

### 13.4 `auxModel` میں کسی دوسرے پرووائیڈر کا ماڈل لکھنا

یہ خرابی ہے۔ `auxModel` کا اسی پرووائیڈر کا ماڈل ہونا ضروری ہے۔

### 13.5 یہ توقع کرنا کہ `selectable: false` ماڈل کو بند کر دے گا

ایسا نہیں ہوتا۔ یہ اسے صرف انتخاب سے نکالتا ہے؛ یہ پھر بھی فال بیک کا ہدف یا `auxModel` ہو سکتا ہے۔ اسے مکمل طور پر روکنے کے لیے `disabledProviders` استعمال کریں۔

### 13.6 یہ توقع کرنا کہ `reasoning.effort` کی ساتوں قدریں ہر جگہ کام کریں گی

ایسا نہیں ہوتا۔ مشترکہ قدریں ایک مجموعہ (superset) ہیں؛ 7. میں ہر ماڈل کی حدیں چیک کریں۔

### 13.7 یہ توقع کرنا کہ `none` Gemini کی سوچ بند کر دے گا

ایسا نہیں ہوتا۔ Gemini کے لیے `none` نہیں لکھا جا سکتا: اس کے ساتھ کردار شروع نہیں ہوتا۔ لکھی جا سکنے والی قدروں کے لیے 7.9 دیکھیں۔

### 13.8 صرف IC-Source کی `models.json` میں ترمیم کرنا

موجودہ کردار نہیں بدلتے۔ کردار اپنے فولڈر کی `config\models.json` استعمال کرتا ہے۔

### 13.9 `thinkingLevel` یا `together` لکھنا

دونوں میں سے کوئی قبول نہیں؛ دونوں آغاز پر خرابیاں ہیں۔ اپ ڈیٹ ٹول انہیں درست نہیں کرتا؛ انہیں ہاتھ سے ہٹائیں۔

## 14. `models.json` کیا سیٹ نہیں کرتی

- کردار جو AI ماڈل استعمال کرتا ہے (Character Card کا `model`، جو “کردار شامل کریں”، Heaven's Door یا Akane Chat کے ایڈیٹر میں چنا جاتا ہے)
- "ڈیفالٹ AI ماڈل" (Akane Chat کی ایک سیٹنگ، `config\settings.json` میں `defaultModel` کے طور پر محفوظ؛ جب کردار کے اپنے AI ماڈل کی API کلید نہ ہو یا اس کا پرووائیڈر بند ہو تو اس کی جگہ استعمال ہوتا ہے)
- ویب سرچ آن/آف (Character Card کی سیٹنگ)
- ادراک کی سیٹنگز جیسے Active Context کے آئٹمز کی تعداد، اور انسان / مصنوعی جسم / اینڈرائیڈ (Character Card)
- بات چیت کے API کا URL، یا کوئی نامعلوم پرووائیڈر

## 15. عملی طور پر اس کے بارے میں کیسے سوچیں

`models.json` صرف ماڈلز کی فہرست نہیں بلکہ ہر کردار کی **ماڈل روٹنگ ٹیبل** ہے۔ سب سے اہم چھ فیلڈز:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

نئے ماڈل کے لیے پہلے چیک کریں کہ استدلال خالی رکھ کر عام بات چیت کام کرتی ہے، پھر صرف ضرورت پڑنے پر استدلال بڑھائیں؛ اس طرح مسائل الگ کرنا آسان ہوتا ہے۔

روزمرہ بات چیت کے لیے سب سے اونچا استدلال ہمیشہ بہترین نہیں ہوتا۔ ایک باری ماڈلز کو کئی بار کال کرتی ہے (SpeechIntent → گفتگو، ...)، اس لیے ہر کال کا سوچنے کا وقت پوری بات چیت میں جمع ہوتا جاتا ہے۔ ہلکے اندرونی کام `auxModel` کو جاتے ہیں، اس لیے وہاں تیز ماڈل اچھا انتخاب ہے۔

## 16. قدروں کا حوالہ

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

## 17. آخر میں

اس مینوئل میں "سیٹ کیا جا سکتا ہے" تین سطحوں میں فرق کرتا ہے:

1. **کیا Yaori اسے `models.json` میں قبول کرتا ہے** (آغاز پر جانچ)
2. **کیا Yaori اسے اصل میں API درخواست میں ڈالتا ہے** (ہر پرووائیڈر کو کیسے بھیجا جاتا ہے)
3. **کیا پرووائیڈر / ماڈل اس قدر کو قبول کرتا ہے** (API کی اپنی تفصیلات)

ماڈل شامل کرتے یا بدلتے وقت ان تینوں کو الگ رکھنے سے سیٹنگز کی غلطیاں الگ کرنا آسان ہو جاتا ہے۔

## 18. امیج بنانے والے ماڈل (`imageModels`)

وہ امیج بنانے والے ماڈل جن سے کردار اپنی بات کے اندر تصویر مانگ سکتا ہے (استعمال کی گائیڈ کا "PNG تصاویر")۔ یہ بات چیت کے ماڈلز (`models`) سے الگ فہرست ہے، اور **اختیاری** ہے۔ ساتھ آنے والی models.json میں OpenAI، Google، xAI اور Meta کے 23 اندراجات ہیں (نیچے کی جدول)۔ کردار Heaven's Door کے ایڈیٹر یا Gold Experience کی تخلیق میں، AI ماڈل کی [تفصیلات] (Embedding ماڈل کے بعد والی قطار) میں ان میں سے ایک کو اپنا "امیج ماڈل" چنتا ہے (کارڈ کا `imageModel`؛ "(کوئی نہیں)" کے ساتھ یہ تصویریں نہیں بناتا)۔ نئے کردار کا ڈیفالٹ اس فہرست کا وہ **پہلا** اندراج ہے جس کا `provider` اس کے AI ماڈل کا `provider` ہو (ساتھ آنے والی فہرست میں سب سے نیا پہلے ہے؛ اندراجات شامل کرتے وقت جسے ڈیفالٹ بنانا چاہتے ہیں اسے سب سے پہلے رکھیں)۔ اس `provider` کا کوئی اندراج نہ ہو (Anthropic، Sakana)، یا کلید نہ ہونے کی وجہ سے کوئی پیش نہ کیا جائے، تو کچھ نہیں چنا جاتا۔ Akane Chat کی سیٹنگز کی [تفصیلات] میں چنا گیا امیج ماڈل IC-Source کی `config/settings.json` کے `defaultImageModel` میں جاتا ہے، اور نئے کردار اسی سے شروع ہوتے ہیں ("سب کے لیے سیٹ کریں" سے بھی دیا جاتا ہے)۔ چنی گئی ID اس فہرست میں نہ ہو تو یہ اس کردار کے آغاز کی خرابی ہے۔

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| فیلڈ | لازمی | قسم / حد | ڈیفالٹ |
|---|---|---|---|
| `id` | ہاں | حروف، ہندسے، `.` `_` `-`، 1–80 حروف، منفرد (اس کی اپنی namespace، بات چیت کے ماڈلز کی `id` سے الگ) | — |
| `label` | ہاں | 1–120 حروف (اسکرین پر دکھایا جانے والا نام) | — |
| `provider` | ہاں | `openai` / `google` / `xai` / `meta` / `local` / `router` (OpenAI کے موافق راؤٹر کا امیج ماڈل؛ راؤٹر کی ونڈو لکھتی ہے) | — |
| `model` | ہاں | 1–160 حروف؛ سروس کو بھیجا جانے والا ماڈل نام | — |
| `apiKeyEnv` | نہیں | `^[A-Z][A-Z0-9_]{1,79}$`؛ local کے لیے یہ صرف لکھے جانے پر Bearer token کے طور پر بھیجا جاتا ہے | openai `OPENAI_API_KEY`، google `GEMINI_API_KEY`، xai `XAI_API_KEY`، meta `META_API_KEY`، router `ROUTER_API_KEY`، local کوئی نہیں |
| `baseUrl` | local اور router کے لیے لازمی، google کے لیے اجازت نہیں | OpenAI کے موافق `/v1` URL (http یا https؛ آخر کا `/` ہٹا دیا جاتا ہے) | openai `https://api.openai.com/v1`، xai `https://api.x.ai/v1`، meta `https://api.meta.ai/v1` |
| `size` | نہیں | `WIDTHxHEIGHT` (ہر ایک 64–2048، مثلاً `1024x1024`؛ `bestSize` سیٹ ہو تو اس کے رقبے کے اندر، ہر ایک 64–4096) | `1024x1024` |
| `bestSize` | نہیں (صرف `local`) | `WIDTHxHEIGHT` (ہر ایک 64–4096): وہ سائز جس میں اس کا ماڈل سب سے اچھا ہے (جو امیج سرور `/health` میں بتاتا ہے، سیٹنگز اسکرین پر "کنکشن چیک کریں" سے بھرا جاتا ہے؛ ہاتھ سے بھی لکھا جا سکتا ہے)۔ بنایا جانے والا سب سے بڑا سائز؛ سیٹنگز اسکرینیں اس سے بڑا پیش نہیں کرتیں | کوئی نہیں (ہر طرف 2048 تک) |
| `promptStyle` | نہیں | `danbooru-tags` (یہ انگریزی Danbooru tags پڑھتا ہے) یا `tags-and-text` (tags اور جملے)؛ کردار تصویر کی تفصیل اسی طرح لکھتا ہے (امیج سرور کے کیٹلاگ ماڈلز کے لیے "کنکشن چیک کریں" اسے بھرتا ہے) | (کوئی نہیں: جملے) |
| `comment` | نہیں | ماڈل کب استعمال کیا جائے ("اینیمے انداز کی تصویروں کے لیے"، "تصاویر (فوٹوگراف) کے لیے" وغیرہ)۔ ایک سطر، زیادہ سے زیادہ 200 حروف۔ جب کردار تصویر بناتا ہے تو وہ اسی کے مطابق اپنے AI ماڈل کے امیج ماڈل اور امیج فال بیکس میں سے چنتا ہے (امیج ماڈل کی [تفصیلی سیٹنگز] میں لکھا جاتا ہے) | (کوئی نہیں: ماڈل کے نام سے چنا جاتا ہے) |
| `moderation` | نہیں (صرف `openai` اور `meta`) | `auto` (معیاری فلٹرنگ) یا `low` (کم پابندی والی فلٹرنگ)، سروس کے Images API کے `moderation` کے طور پر جوں کا توں بھیجا جاتا ہے (تصویر بنانے اور حوالہ جاتی تصاویر سے بنانے کے لیے)۔ `low` کے ساتھ بھی سروس پرامپٹ اور تصویر کو اپنی استعمال کی پالیسیوں کے مطابق چیک کرتی ہے (یہ فلٹرنگ بند نہیں کرتا) | (کوئی نہیں: نہیں بھیجا جاتا؛ سروس کا اپنا، `auto`) |
| `timeoutSeconds` | نہیں | 1 یا اس سے زیادہ کا integer، کوئی بالائی حد نہیں؛ ایک تصویر کے لیے سب سے لمبا انتظار | 1800 (local: 7200) |
| `pricing` | نہیں | فی 1M ٹوکن امریکی ڈالر (`usdPer1MTokens`: متن اندر، تصویر باہر؛ نیچے "pricing")، AI Model Activity کی استعمال والی CSV میں لاگت کے لیے (xAI اور Meta کے لیے نہیں، جن کی قیمت فی تصویر ہے) | کوئی نہیں (کوئی لاگت نہیں) |
| `referenceStrength` | نہیں (صرف `local`) | 0 سے اوپر، زیادہ سے زیادہ 1: جس حوالہ جاتی تصویر پر بنایا جائے وہ کتنی دوبارہ بنائی جائے (امیج سرور کا `strength`؛ کلاؤڈ ماڈل کے لیے نہیں) | کوئی نہیں (امیج سرور کا اپنا 0.7) |
| `drawing` | نہیں (صرف `local`) | یہ کیسے بناتا ہے (AI ماڈل کی [تفصیلات] کا امیج سرور والا حصہ): `steps` (1–150)، `cfgScale` (0–30)، `seed` (پورا عدد، 0 یا زیادہ؛ نہ ہو تو ہر بار مختلف تصویر)، `negativePrompt` (کسی بھی لمبائی کا)۔ ہر ایک اختیاری؛ نہ ہو تو امیج سرور کا اپنا۔ چیٹ کا [🎨] انہیں ایک تصویر کے لیے بدلتا ہے | کوئی نہیں |

ساتھ آنے والی models.json کے 23 اندراجات (نام 2026-11-07 کو ہر کمپنی کی سرکاری دستاویزات سے، اور Meta کا Muse Image 2، 2026-12-17 کو جانچے گئے):

| ID | لیبل | provider | بھیجا جانے والا ماڈل نام |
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

سب کا `size` `1024x1024` اور `timeoutSeconds` 1800 ہے۔ بات چیت کے ماڈلز کی طرح **صرف وہی اندراجات پیش کیے جاتے ہیں جن کی API کلید `.env` (یا environment) میں ہو** (`disabledProviders` میں موجود پرووائیڈر کے نہیں؛ لوکل والے کو اپنا `baseUrl` چاہیے)۔

اسے کیسے کال کیا جاتا ہے (`src/image-generation.ts`):
- `openai` اور `local`: `POST {baseUrl}/images/generations` (OpenAI کے Images API کی شکل: `model`، `prompt`، `n: 1`، `size`؛ `output_format: "png"`؛ لوکل والے کو اس کے ساتھ `response_format: "b64_json"` ملتا ہے)۔ جواب کا `data[0].b64_json` PNG کے طور پر لیا جاتا ہے۔
- `moderation` والا اندراج (ساتھ آنے والی فائل میں OpenAI کے GPT Image کے 7 "moderation low" اندراجات): Images API کی درخواست اسے جوں کا توں لے جاتی ہے (`/images/generations` اور `/images/edits`)۔ کوئی سروس اپنے امیج ماڈلز کا بغیر سنسر ورژن پیش نہیں کرتی؛ ان کی سرکاری دستاویزات میں دی گئی واحد کم پابندی والی فلٹرنگ OpenAI کے GPT Image کا `moderation: "low"` ہے (2026-12-18 کو جانچا گیا)۔
- `google`: Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`، `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`، header `x-goog-api-key`)۔ جواب کا `output_image.data` PNG کے طور پر لیا جاتا ہے۔ `size` کو aspect ratio (1:1، 3:2، 2:3، 16:9، 9:16، 4:3، 3:4 وغیرہ میں سے قریب ترین) اور resolution (لمبی طرف 1024 تک `1K`، اس سے اوپر `2K`) کے طور پر بھیجا جاتا ہے۔
- `xai`: `POST {baseUrl}/images/generations` (`model`، `prompt`، `n: 1`، `aspect_ratio`، `resolution` (`1k`/`2k`)، `response_format: "b64_json"`)۔ xAI JPEG میں جواب دیتا ہے، جسے پروڈکٹ خود PNG میں ڈیکوڈ کرتی ہے (`src/jpeg-image.ts`)۔
- `meta`: `https://api.meta.ai/v1` پر `META_API_KEY` کے ساتھ `POST {baseUrl}/images/generations` (OpenAI کے Images API کی شکل: `model`، `prompt`، `n: 1`، `size`، `output_format: "png"`؛ Meta `size` کا aspect ratio استعمال کرتا ہے)۔ جواب کا `data[0].b64_json` PNG کے طور پر لیا جاتا ہے۔
- `router`: اندراج کے `baseUrl` یعنی راؤٹر کے URL پر، اسی راؤٹر کی کلید (اندراج کا `apiKeyEnv`؛ پہلے راؤٹر کی `ROUTER_API_KEY`) کے ساتھ OpenAI کا `POST {baseUrl}/images/generations` (حوالہ جاتی تصاویر کے ساتھ `/images/edits`)۔ OpenAI کے GPT امیج ماڈلز میں سے کسی کو (`gpt-image` یا `chatgpt-image` والا نام، `openai/gpt-image-2` کی طرح کسی سابقے کے بعد بھی) `output_format: "png"` ملتا ہے، کسی اور ماڈل کو `response_format: "b64_json"` (base64 میں جواب دینے کو کہا جاتا ہے؛ لنک کے طور پر جواب دی گئی تصویر نہیں پڑھی جاتی)۔ نہ `bestSize`، نہ `referenceStrength`، نہ `drawing`۔ راؤٹر کی ونڈو میں جانچا اور محفوظ کیا جاتا ہے (استعمال کی گائیڈ، "OpenAI کے موافق راؤٹر")۔
- حوالہ جاتی تصاویر (جو امیج بنانے والے کردار کو دی جائیں، اور جو کردار دے؛ 3 تک، PNG یا JPEG): `openai` اور `local` `POST {baseUrl}/images/edits` (JSON، `images: [{ image_url: <data URL> }]`؛ `openai` `size` `auto` کے ساتھ، `local` بغیر `size` کے: امیج سرور پہلی تصویر کی شکل میں بناتا ہے)۔ `google`: `input` کے متن کے بعد ہر تصویر کے لیے `{ type: "image", mime_type, data }`، کوئی `aspect_ratio` نہیں (پہلی تصویر کی شکل)۔ `xai`: `POST {baseUrl}/images/edits` (ایک کے لیے `image: { type: "image_url", url }`، زیادہ کے لیے `images`؛ کوئی `aspect_ratio` نہیں)۔ `meta`: `POST {baseUrl}/images/edits` (JSON، `images: [{ image_url: <data URL> }]`؛ جب کوئی سیٹ نہ ہو تو کوئی `size` نہیں: پہلی تصویر کی شکل)۔
- ایسا جواب جو نہ PNG ہو نہ JPEG، ایسی JPEG جو پڑھی نہ جا سکے، `timeoutSeconds` سے زیادہ انتظار (لوکل امیج سرور کے لیے، جب اتنی دیر تک کوئی پیش رفت نہ ہو؛ اس کی قطار میں انتظار نہیں گنا جاتا اور جس تصویر کے steps جاری ہوں وہ نہیں کاٹی جاتی؛ جو سرور رک گیا ہو یا جس تک پہنچا نہ جا سکے وہ اتنا انتظار کیے بغیر کال ختم کر دیتا ہے) اور HTTP خرابی اس تصویر کی ناکامی ہیں (بات اس کے بغیر کہی جاتی ہے اور پراسیس لاگ میں `image.failed` آتا ہے؛ کوئی دوسرا ماڈل نہیں آزمایا جاتا)۔ API کلید `.env` سے اسی ترتیب میں پڑھی جاتی ہے جیسے بات چیت کے ماڈلز کے لیے (`apiKeyEnv`)۔
- بنائی گئی PNG میں یہ نوٹ ہوتا ہے کہ اسے امیج ماڈل نے بنایا (tEXt `Software` اور `Comment`)۔

لوکل امیج سرور سیٹ اپ کرنا استعمال کی گائیڈ کے "لوکل سرورز سیٹ اپ کرنا" ("لوکل AI ماڈل شامل کریں") میں بیان کیا گیا ہے۔ ایک بار سیٹ اپ کیا گیا سرور، دوسرے لوکل LLMs کی طرح، **AI ماڈل کی [تفصیلات]** میں Yaori میں رجسٹر کیا جاتا ہے (سیٹنگز کی [تفصیلات] IC-Source کی یہ فائل لکھتی ہیں؛ کردار کی "ترمیم" اور Heaven's Door ایک درخواست لکھتے ہیں جو اس کردار کے اگلی بار شروع ہونے پر نافذ ہوتی ہے)۔ Embedding ماڈل کے نیچے "امیج سرور (لوکل)": URL (`http://<server>:8070/v1`) ٹائپ کریں اور کنکشن چیک کریں دبائیں، جو ماڈل کا نام بھر دیتا ہے (سائز ٹائپ کیا جاتا ہے، اس سائز تک جس میں ماڈل سب سے اچھا ہے، `bestSize`)۔ اس فائل میں ہاتھ سے `local` اندراج لکھنا بھی کام کرتا ہے۔ لوڈ بیلنسر والے PC کے امیج سرور کا URL `http://<server>:11434/yaori-images/v1` ہے (لوڈ بیلنسر کے ذریعے)؛ "لوکل AI ماڈل شامل کریں" میں [کنکشن چیک کریں] اس PC کے مطابق URL درج کرتا ہے۔

## pricing

`pricing` پروڈکٹ کا ہے (صارف اس میں ترمیم نہیں کرتا)۔ اپ ڈیٹ انسٹال شدہ models.json میں اسی ID والے اندراج کا `pricing` پروڈکٹ والا کر دیتا ہے (جب پروڈکٹ کے اندراج میں یہ نہ ہو تو ہٹا دیا جاتا ہے؛ `selectable` بھی اسی طرح، 4.8؛ اندراج کا باقی حصہ صارف کا رہتا ہے)۔ ساتھ آنے والی قیمتوں کی فہرست ایسی قیمت والی مدت پر ختم ہوتی ہے جس کا کوئی اختتام نہ ہو (صرف پروموشن ہو تو اس کے ختم ہونے پر کوئی قیمت نہیں بچتی؛ ایک ٹیسٹ اس پر نظر رکھتا ہے)۔ جس قیمت کی تمام مدتیں ختم ہو چکی ہوں وہ ڈراپ ڈاؤن میں اپنی آخری قیمت دکھاتی ہے۔

AI ماڈل کے ڈراپ ڈاؤن میں دکھائی جانے والی قیمت۔ ایک یا دونوں لکھیں (کوئی اور نام آغاز روک دیتا ہے)۔

- `usdPer1MTokens`: استعمال کے مطابق ادائیگی، فی 1M ٹوکن امریکی ڈالر۔ مدتوں کی array (1 سے 8)۔ ہر مدت میں `input` اور `output` (0 یا زیادہ کے اعداد؛ دونوں یا کوئی نہیں) اور `until` (مدت کب ختم ہوتی ہے؛ ISO 8601) ہوتے ہیں۔ صرف آخری مدت میں `until` نہیں ہوتا۔ موجودہ وقت والی پہلی مدت دکھائی جاتی ہے۔ `input` اور `output` کے بغیر مدت کوئی قیمت نہیں دکھاتی (مثلاً بنیادی ماڈل کی قیمت پر وصول کیا جانے والا پروموشن)۔
- `subscriptionUsdPerMonth`: مقررہ نرخ (سبسکرپشن)، ماہانہ حد `[least, most]` (امریکی ڈالر، least ≤ most)۔
- `usdPerImage` (امیج ماڈل): فی تصویر قیمت، `[least, most]` امریکی ڈالر (معیار کے لحاظ سے؛ مثلاً xAI Grok Imagine Image 2.0: `[0.04, 0.06]`)۔

مثال: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

ڈراپ ڈاؤن "name - In $x / Out $y" (استعمال کے مطابق ادائیگی) یا "name - Monthly $a – $b" (مقررہ نرخ) دکھاتا ہے؛ بغیر قیمت والا ماڈل "name - قیمت نامعلوم" دکھاتا ہے، راؤٹر اور لوکل ماڈل صرف نام (Sakana کے دو معاہدے "name - Pay-as-you-go"، "name - Subscription")۔ `imageModels` اور `embeddingModels` بھی `pricing` لیتے ہیں (صرف `usdPer1MTokens`): ڈراپ ڈاؤن میں نہیں دکھایا جاتا، AI Model Activity کی استعمال والی CSV میں `paygCostUsd` کے لیے استعمال ہوتا ہے (مقررہ نرخ والے ماڈل کی قیمت اسی بنانے والے اور نام کے استعمال کے مطابق ادائیگی والے ماڈل جیسی لگائی جاتی ہے)۔

## visionLimits

تصویریں دیکھنے والے ماڈل (`vision: true`) کو دی جانے والی سب سے بڑی تصویر۔ بڑی تصویر پوری کی پوری، شکل برقرار رکھتے ہوئے، چھوٹی کی جاتی ہے (کبھی کاٹی نہیں جاتی؛ رقبے کی اوسط سے، اس لیے باریک لکیریں اور چھوٹے حروف باقی رہتے ہیں)۔ ان حدوں کے اندر کی تصویر انہی bytes کے طور پر دی جاتی ہے جو بھیجے گئے تھے۔ ایک یا زیادہ لکھیں۔

- `maxSide`: سب سے لمبی طرف (پکسل، 64 سے 65535)۔
- `patchSide` اور `maxPatches`: تصویر کو ڈھانپنے والے `patchSide` پکسل کے مربعوں کی زیادہ سے زیادہ تعداد (⌈width/patchSide⌉ × ⌈height/patchSide⌉)۔ ایک ساتھ لکھے جاتے ہیں (1 سے 1024، 1 سے 10000000)۔
- `maxBytes`: PNG فائل کے زیادہ سے زیادہ bytes (65536 سے 1000000000)۔ جہاں بنانے والا base64 متن کو محدود کرے، وہاں اس کا 3/4 لکھیں۔

ساتھ آنے والی قدریں (2026-11-14 کو ہر بنانے والے کی دستاویزات میں جانچی گئیں): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6، Opus 4.5 اور Sonnet 4.6، معیاری resolution والے، `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`)، OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`)، Google `{maxSide: 3072, maxBytes: 14000000}`، xAI `{maxBytes: 20971520}`، local `{maxSide: 2048}`۔
