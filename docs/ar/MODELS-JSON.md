# دليل إعداد `models.json`

ينطبق على: Yaori (اسم مؤقت)، المعروف سابقًا باسم AkaneChat v0.9.104.2

## 0. قبل أن تبدأ: استخدم الشاشات

> **يمكن ضبط الإعدادات الأساسية من شاشات المنتج (1.1). نوصي بإجراء الإعدادات هناك.**
>
> **قد يؤدي إعداد خاطئ في `models.json` إلى توقف المنتج عن البدء مع ظهور خطأ (مثلًا: لا تبدأ تلك الشخصية).**

يشرح هذا المستند ما يمكن ضبطه في `config\models.json`، والقيم التي يقبلها Yaori، والمعاملات التي تُرسل فعلًا لكل مزوّد ونموذج، وكيف يُحسم أمر النماذج الاحتياطية (fallback) ومفاتيح API.

> مهم: القيمة التي يقبلها `models.json` ليست بالضرورة قيمة تقبلها واجهة API. فالإعدادات المشتركة مجموعة شاملة لعدة مزوّدين، لذا تحقّق دائمًا من حدود كل مزوّد وكل نموذج.

## 1. مكان الملف ومتى تسري التغييرات

**لكل شخصية** ملفها الخاص (وليس إعدادًا من إعدادات Akane Chat).

| الملف | الدور |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | ما تستخدمه تلك الشخصية فعلًا |
| `independent-character-source\config\models.json` (IC-Source) | القالب للشخصيات الجديدة؛ ومنه أيضًا يُختار "نموذج الذكاء الاصطناعي الافتراضي" في Akane Chat |

- تقرأ الشخصية الملف عند بدئها. بعد التعديل **أعد تشغيل تلك الشخصية** (يصلح أيضًا `stop-all.cmd` ← `start-all.cmd`).
- لتغيير كل الشخصيات بالطريقة نفسها، عدّل IC-Source وكل شخصية.
- يُفحص الملف بصرامة. أي حقل غير معروف أو قيمة خارج النطاق يمنع تلك الشخصية من البدء (يظهر الخطأ في `console.txt` وفي "الأخطاء الأخيرة").
- تدمج أداة التحديث (deploy) ملف `models.json` الخاص بالإصدار مع الإبقاء على القيم المثبّتة لديك والنماذج التي أضفتها.
  - قائمة `models`: بالنسبة إلى نموذج يأتي مع الإصدار أيضًا، تُحفظ قيمك والمفاتيح التي أضفتها إلى ذلك النموذج (مثل `temperature`) كما هي، ولا يُضاف إلا المفاتيح الجديدة في الإصدار؛ لا يُحذف شيء ولا يُستبدل. تُحفظ النماذج التي أضفتها. وتُضاف النماذج الجديدة في الإصدار (تظهر نماذج ذكاء اصطناعي جديدة كثيرًا، لذا يأتي كل إصدار بملف `models.json` يضم النماذج الجديدة).
  - كل ما عدا قائمة `models` (`disabledProviders` ونماذج Embedding وغيرها): تُحذف المفاتيح التي لم تعد في الإصدار، وتُضاف المفاتيح الجديدة. لا يوجد إصلاح بعد الدمج ولا إعادة كتابة للقيم المضمّنة التي غيّرتها. إذا بقيت مزوّدات أو حقول أو نماذج لم يعد الإصدار يدعمها، يتوقف التحديث قبل استبدال البرامج ويعرض السبب (دون تغيير أي شيء)؛ أصلح `models.json` ثم حدّث مرة أخرى.

### 1.1 التعديل من شاشة

قد يمنع التعديل اليدوي الشخصية من البدء، لذا تستطيع إعدادات Akane Chat تعديل الملف.

- **التفاصيل** بجانب "نموذج الذكاء الاصطناعي الافتراضي": تعدّل مُدخل نموذج الذكاء الاصطناعي الافتراضي في IC-Source (القالب للشخصيات الجديدة). ويسلّم "ضبط لكل الشخصيات" هذه الإعدادات أيضًا إلى كل شخصية، فتُستخدم **من بدئها التالي**.
- القابل للتعديل: `reasoning` (`enabled` و`effort`)، و`temperature`، و`verbosity`، و`maxTokens`، و`idleTimeoutSeconds`، و`contextWindowTokens`، و`auxModel`، و`fallback`.
- **لا تُعرض إلا القيم التي يسمح بها النموذج (قواعد 5. إلى 8.) والتي تُرسل فعلًا.** لا يُحفظ شيء إلا إذا اجتاز الملف كله الفحص نفسه الذي يجري عند بدء الشخصية (وإلا يُعرض السبب ولا يتغير الملف).
- **التفاصيل** في "تعديل" الشخصية في Akane Chat: تعدّل مُدخل النموذج المختار في ملف `models.json` الخاص بتلك الشخصية. تحفظه الشخصية بنفسها، ويُستخدم **من بدئها التالي** (أثناء تشغيلها لا تكتب `models.json`؛ تنتظر الإعدادات في `character-pending-model-entry.json` داخل مجلدها — وقد تنتظر عدة نماذج، فتُفحص وتُطبّق معًا عند البدء التالي).
- **تفاصيل نموذج Aux**: الزر الموجود على يمين نموذج Aux في مربع الحوار يعدّل مُدخل نموذج Aux ذاك أيضًا. النماذج التي لا يمكن أن تكون نموذج الذكاء الاصطناعي لشخصية (`selectable: false`) يمكن اختيارها نموذجَ Aux. ويسلّم "ضبط لكل الشخصيات" الخاص بنموذج الذكاء الاصطناعي الافتراضي إعدادات نموذج Aux معه.
- **التفاصيل** في محرّر Heaven's Door: مثل "تعديل" الشخصية في Akane Chat (بالنسبة إلى شخصية حُوّلت إلى كتاب، يدخل الحفظ في الطلب الذي يُطبّق عند بدئها التالي؛ لا يكتب Heaven's Door الملف `models.json`).
- **التفاصيل** في "إضافة شخصية": تبدأ من إعدادات القالب (IC-Source)؛ تحتفظ الشاشة بالإعدادات المحفوظة وترسلها مع الإنشاء (توضع طلبًا للشخصية الجديدة، ويُطبّق عند أول بدء لها). لا يتغير ملف `models.json` الخاص بالقالب.

## 2. البنية العامة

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

| الحقل | النوع | المعنى |
|---|---|---|
| `version` | number | `1` فقط |
| `disabledProviders` | string[] | المزوّدات المعطّلة بالكامل (اختياري) |
| `embeddingModels` | object[] | قائمة نماذج Embedding (إلزامي؛ ← 9.) |
| `imageModels` | object[] | قائمة نماذج توليد الصور (اختياري؛ ← 18.) |
| `models` | object[] | النماذج المستخدمة في المحادثة |

## 3. `disabledProviders`

تُقبل هذه القيم الإحدى عشرة (`local` هو LLM المحلي، و`router` هو الموجّه المتوافق مع OpenAI).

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

نماذج المزوّد المعطّل:

- لا تُعرض خيارًا لنموذج الذكاء الاصطناعي لشخصية ولا لـ "نموذج الذكاء الاصطناعي الافتراضي" في Akane Chat؛
- تُستبعد من النماذج الاحتياطية للمحادثة ومن الإدراك الداخلي (SpeechIntent وActive Context وRecent Episodic وLongMemory و...)؛
- تُتخطّى قبل أي طلب، فلا يكون هناك انتظار.

تبقى تعريفات النماذج نفسها.

## 4. حقول النموذج

لا تُقبل إلا هذه الحقول الـ 25. أي حقل آخر (بما في ذلك `thinkingLevel`) يُعدّ خطأ.

| الحقل | إلزامي | النوع / النطاق | الافتراضي |
|---|---|---|---|
| `id` | نعم | من 1 إلى 80 من الحروف والأرقام و`.` `_` `-`؛ فريد | — |
| `label` | نعم | من 1 إلى 120 حرفًا | — |
| `provider` | نعم | واحد من الثمانية في 3. | — |
| `apiModel` | نعم | من 1 إلى 160 حرفًا | — |
| `auxModel` | نعم | `id` نموذج من المزوّد نفسه | — |
| `deliberationModel` | لا | `id` نموذج من المزوّد نفسه (نموذج التروّي الذي يكتب الرد بعد المجلس الداخلي؛ مستوى واحد؛ ← 4.5؛ نماذج الذكاء الاصطناعي المضمّنة من OpenAI وAnthropic وMeta وxAI وDeepSeek تسمّي النموذج الأعلى لدى صانعها) | نموذج الذكاء الاصطناعي نفسه |
| `apiKeyEnv` | نعم ما عدا Sakana والمحلي | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`؛ المحلي: `LOCAL_LLM_API_KEY` (ويُستدعى بدونه أيضًا) |
| `fallback` | نعم | مصفوفة من `id` النماذج (قد تكون فارغة) | — |
| `selectable` | لا | true / false | true |
| `defaultCharacterModel` | لا | true / false | لا شيء |
| `maxTokens` | لا | عدد صحيح 512–131072 | 8192 |
| `contextWindowTokens` | لا | عدد صحيح 2048–2000000 | 65536 لحساب الميزانية |
| `vision` | لا | `true` فقط. يرى النموذج الصور: تُعطى له أحدث صور PNG من USER (لنموذج أي مزوّد؛ أنت من يتحقق من أن النموذج يتعامل مع الصور ويكتب ذلك؛ مفعّل للنماذج المرفقة التي تقرأ الصور (بما فيها كل نماذج Sakana وMuse Spark 1.2 و1.3)، ويُبدَّل عبر "يرى الصور" في التفاصيل) | لا شيء (لا يرى) |
| `visionLimits` | لا | أكبر صورة تُعطى ("visionLimits" أدناه)؛ غير مستخدم ما دام `vision` معطّلًا | لا شيء (تذهب الصورة كما هي؛ ولا حدّ لدى أداة فك الترميز أيضًا) |
| `idleTimeoutSeconds` | لا | عدد صحيح 1 أو أكثر، بلا حدّ أعلى | 900 |
| `temperature` | لا | رقم 0–2 | لا شيء |
| `reasoning` | لا | `{ "enabled": bool, "effort": … }` | لا شيء |
| `verbosity` | لا | low / medium / high (GPT 6 Sol فقط) | لا شيء |
| `embedding` | لا | مصفوفة من `id` عناصر `embeddingModels` (← 9.؛ نماذج الذكاء الاصطناعي المضمّنة من OpenAI وGoogle تسمّي نموذج صانعها ذا الأبعاد 1536 بجانب `auxModel`؛ أما البقية فلا تحدّده، ويتوقف الافتراضي لديها على المفاتيح والخوادم المحلية المسجّلة) | الافتراضي (9.) |
| `baseUrl` | المحلي فقط، لا | عنوان /v1 لخادم متوافق مع OpenAI (← 7.15) | لا شيء (غير مسجّل) |
| `searchUrl` | المحلي فقط، لا | عنوان SearXNG للبحث على الويب (← 7.15) | لا شيء (مع مفتاح API "Brave Search" يبحث به، وإلا فلا بحث) |
| `imageModel` | لا | `id` من `imageModels` (نموذج الصور ضمن مجموعة نموذج الذكاء الاصطناعي هذا؛ نماذج الذكاء الاصطناعي المضمّنة من OpenAI وGoogle وxAI تسمّي أول نموذج لصانعها، بجانب `auxModel`) | أول عنصر في `imageModels` له `provider` نفسه (المحلي: أول خادم صور محلي؛ لا شيء: لا يرسم) |
| `pricing` | لا | السعر المعروض في القوائم المنسدلة ("pricing" أدناه). بدونه تُعرض «السعر غير معروف» |
| `capabilities` | لا | ما يقبله النموذج (مستويات التفكير، وتشغيل التفكير أو إيقافه، و`temperature`، و`verbosity`)؛ إذا كُتب يُستخدم بدلًا من جدول المنتج نفسه (← 7.19) | لا شيء (جدول المنتج نفسه) |
| `imageFallback` | لا | مصفوفة من `id` عناصر `imageModels` (نماذج الصور التي تُجرّب من الأعلى عندما لا يستطيع نموذج الصور الرسم؛ كل `id` مرة واحدة؛ المصفوفة الفارغة تعني عدم وجود بديل؛ يُتخطّى النموذج السحابي الذي ليس له مفتاح API والمحلي الذي ليس له URL؛ وخادم الصور المحلي المحذوف يخرج من المصفوفة) | الترتيب الافتراضي: كل خوادم الصور المحلية (بترتيب `imageModels`)، ثم أول (أحدث) عنصر في `imageModels` لكل من OpenAI وGoogle وxAI وMeta |
| `custom` | لا | `true` (لا شيء غيره). نموذج ذكاء اصطناعي مخصّص حُفظ باسم آخر في التفاصيل؛ لا يكون `label` الخاص به هو اسم نموذج ذكاء اصطناعي آخر؛ ويمكن حذفه | لا شيء |

### 4.1 `id`

المعرّف الخاص بالنموذج لدى Yaori. يُستخدم في `model` و`fallback` و`auxModel` في بطاقة الشخصية، وفي "نموذج الذكاء الاصطناعي الافتراضي"، والسجلات، وAI Model Activity.

ليس `id` اسمَ النموذج المرسل إلى API: فلا بأس بـ `"id": "namazu"` مع `"apiModel": "sakana-namazu"`. ويمكن تسجيل `apiModel` نفسه تحت عدة قيم `id` (مثلًا Fugu نفسه بالمعرّف `fugu` لمفتاح API الخاص بالاشتراك و`fugu-payg` لمفتاح API الخاص بالدفع حسب الاستخدام).

عندما تغيّر `id`، غيّر أيضًا `model` في بطاقات الشخصيات و`fallback` و`auxModel` في النماذج الأخرى التي تشير إليه.

### 4.2 `label`

الاسم المعروض على الشاشات وفي السجلات. لا يؤثر في API. ويمكن لعدة نماذج أن تتشارك التسمية نفسها.

### 4.3 `provider`

آلية API المستخدمة. ليس مجرد تسمية: فهو يحدد نقطة النهاية، وصيغة الطلب، والاسم القياسي لمفتاح API، وكيفية إرسال الاستدلال، وكيفية عمل البحث على الويب.

لذلك لا يمكن لـ `models.json` وحده إضافة مزوّد غير معروف أو نقطة نهاية (URL) عشوائية.

| provider | نقطة النهاية |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` عند البحث على الويب) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (LLM محلي؛ العنوان هو `baseUrl` الخاص بالمُدخل؛ ← 7.15) |
| `router` | `{baseUrl}/chat/completions` (موجّه متوافق مع OpenAI؛ العنوان هو `baseUrl` الخاص بالمُدخل (عنوان الموجّه)، والمفتاح هو مفتاح ذلك الموجّه (الأول `ROUTER_API_KEY`، والثاني `ROUTER_2_API_KEY` …: وهو `apiKeyEnv` الخاص بالمُدخل)؛ تكتب نافذة "موجّه متوافق مع OpenAI" ضمن "مفاتيح API / إعدادات LLM المحلي" نموذج ذكاء اصطناعي مخصّصًا لكل نموذج محدَّد؛ لا `searchUrl`) |

### 4.4 `apiModel`

معرّف النموذج الذي يُرسل فعلًا إلى API الخاص بالمزوّد.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

يؤدي معرّف النموذج الرسمي الخاطئ إلى `404 Model not found` أو ما شابه حتى مع مفتاح API صحيح. عند إضافة نموذج، تحقّق من معرّف نموذج API الحقيقي في قائمة نماذج المزوّد.

### 4.5 `auxModel`

`id` نموذج Aux المخصّص للإدراك الداخلي الخفيف. تستخدم هذه المهام `auxModel` لا نموذج الذكاء الاصطناعي:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- يجب أن يكون نموذجًا من **المزوّد نفسه** (وإلا فهو خطأ). ويمكن للنموذج أن يسمّي نفسه.
- لا يُتّبع إلا مستوى واحد (لا يُستخدم `auxModel` الخاص بـ `auxModel`).
- مسار نموذج Aux هو `fallback` الخاص بنموذج Aux نفسه.
- في الدردشة الفردية 1:1 يقرأ نموذج Aux موجّه الرد نفسه أولًا ويختار طريقة الرد: أن يسكت، أو أن يجيب بوصفه حديثًا يوميًا (يكتب نموذج Aux الرد في ذلك الاستدعاء الواحد)، أو أن يجيب بعناية (يكتبه نموذج الذكاء الاصطناعي بالموجّه نفسه)، أو أن يتروّى أولًا (بعد المجلس الداخلي يكتبه `deliberationModel`). وعندما يكون `auxModel` هو النموذج نفسه، يجيب نموذج الذكاء الاصطناعي في استدعاء واحد.
- في الدردشة الجماعية يختار طريقة الرد بالطريقة نفسها: تختارها Speech Intent حين تقرر الكلام (الحديث اليومي: يكتب نموذج Aux القول)، والمجموعة التي يُجاب فيها مباشرة (`groupDirectReply`) تختار في استدعاء واحد، كما في الدردشة الفردية 1:1.

`deliberationModel` (اختياري) هو `id` النموذج الذي يكتب الرد بعد أن تداولت الشخصية الأمر في ذهنها (المجلس الداخلي). القواعد نفسها كما في `auxModel`: نموذج من **المزوّد نفسه**، ومستوى واحد. بدونه يكتب نموذج الذكاء الاصطناعي نفسه ذلك الرد (ويبقى التروّي خيارًا متاحًا: كما في نماذج الذكاء الاصطناعي المضمّنة من Google وSakana مثلًا). نماذج الذكاء الاصطناعي المضمّنة من OpenAI وAnthropic وMeta وxAI وDeepSeek تسمّي النموذج الأعلى لدى صانعها (GPT 6.3 Astra وClaude Fable 5.2 وMuse Wonder وGrok 4.7 وDeepSeek V4 Pro)؛ أما النموذج الأعلى نفسه والنموذج الخفيف `claude-opus-4-8-aux` فليس لهما ذلك.

### 4.6 `apiKeyEnv`

متغير البيئة الذي يفضّله هذا النموذج لمفتاح API الخاص به. حرف كبير أولًا، ثم حروف كبيرة وأرقام و`_` (من 2 إلى 80 حرفًا).

| provider | المتغير القياسي |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (الاشتراك) / `NAMAZU_API_KEY` (الدفع حسب الاستخدام) |
| `router` | `ROUTER_API_KEY` (المُدخلات التي تكتبها النافذة تسمّيه في `apiKeyEnv`؛ ومفاتيح الموجّهات التالية هي `ROUTER_2_API_KEY` …، ومفتاح نموذج تابع لموجّه يُبحث عنه بذلك الاسم فقط: لا يُستخدم مفتاح موجّه آخر أبدًا) |

تُكتب مفاتيح API المُدخلة ضمن "مفاتيح API" في قائمة Akane Chat في ملف `.env` الخاص بـ IC-Source وبكل شخصية. لدى Sakana مُدخلان: الاشتراك (`SAKANA_API_KEY`) والدفع حسب الاستخدام (`NAMAZU_API_KEY`).

**ترتيب البحث** هو المذكور في "ضبط مفاتيح API" في دليل المستخدم (هذه الخطوات الأربع فقط): 1. CharacterID_`apiKeyEnv` ← 2. `apiKeyEnv` ← 3. CharacterID_الاسم القياسي ← 4. الاسم القياسي (كل اسم مرة واحدة). لشخصية معرّفها `chara-1` (يُحوَّل المعرّف إلى حروف كبيرة ويصبح `-` هو `_`):

عندما يختلف `apiKeyEnv` عن الاسم القياسي (مثلًا `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

عندما يكون `apiKeyEnv` هو الاسم القياسي نفسه، أو محذوفًا (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**مفتاح API الخاص بالدفع حسب الاستخدام لدى Sakana منفصل**: مع `"provider": "sakana"` و`"apiKeyEnv": "NAMAZU_API_KEY"` يكون الاسم القياسي `NAMAZU_API_KEY` أيضًا، فلا يُبحث إلا عن `CHARA_1_NAMAZU_API_KEY` ← `NAMAZU_API_KEY`، و**لا** يُستخدم مفتاح الاشتراك `SAKANA_API_KEY` أبدًا (فلا يُحتسب شيء على العقد الآخر). ولأي `apiKeyEnv` آخر لدى Sakana يكون الاسم القياسي `SAKANA_API_KEY`.

لا يجوز حذف `apiKeyEnv` إلا لـ Sakana (`SAKANA_API_KEY`). وحذفه لمزوّد آخر خطأ في الشخصية، وفي "نموذج الذكاء الاصطناعي الافتراضي" في Akane Chat، وفي Heaven's Door، وفي "إضافة شخصية" على حد سواء (لا يُخمَّن الاسم من المزوّد). القيمة الفارغة و`PASTE_KEY_HERE` لا تُعامَلان على أنهما مفتاحان.

النموذج الذي لا يملك مفتاح API صالحًا للاستخدام لا يرسل أي طلب، وينتقل فورًا إلى النموذج الاحتياطي التالي.

### 4.7 `fallback`

النماذج المستخدمة بدلًا من الأول عندما يتعذر استخدامه، بترتيب الأفضلية.

**النماذج الاحتياطية مستوى واحد فقط.** إذا كان `fallback` الخاص بـ A يضم B، وكان `fallback` الخاص بـ B يضم C، فإن الشخصية التي تستخدم A لا تصل إلى C أبدًا.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- يجب أن يكون كل معرّف موجودًا في `models`.
- المعرّف المكتوب أكثر من مرة يُجرَّب بعدد مرات كتابته، بالترتيب المكتوب (لا تُدمج التكرارات). كتابة نموذج يفشل كثيرًا عدة مرات متتالية تجعله يُجرَّب بضع مرات قبل الانتقال (قد يفشل Gemini ثلاث مرات ثم يجيب في المحاولة الرابعة أو الخامسة).
- النموذج الذي لا تتيح خدمة الذكاء الاصطناعي لمفتاح API الخاص بك استخدامه مجانًا على الإطلاق ينتقل إلى آخر الترتيب لمدة ساعة تقريبًا. وإذا كان هو النموذج الأول وكان `auxModel` الخاص به موجودًا في `fallback`، يُجرَّب `auxModel` أولًا.
- النماذج التي لها `selectable: false` يمكن أن تكون أهدافًا احتياطية.
- تُحذف نماذج `disabledProviders` قبل الإرسال.
- كتابة النموذج الأول نفسه تجعله يُجرَّب مجددًا داخل المسار (أي إعادة محاولة في الواقع).

الأسباب الرئيسية للانتقال:

- عدم وجود مفتاح API
- عطل في الشبكة؛ HTTP 401 و402 و403 و408 و409 و425 و429 و5xx
- مهلة غياب البيانات (`idleTimeoutSeconds`)
- إجابة معطوبة أو فارغة (يُعاد المحاولة حتى ثلاث مرات بالنموذج نفسه أولًا؛ ومرة واحدة لـ Gemini)

لا يُلتفّ على حظر سياسة الأمان لدى المزوّد (HTTP 451 وما شابه) بنموذج آخر في المحادثة. لا ينتقل إلى النموذج التالي إلا المعالجة الداخلية التي لا تصير كلامًا أبدًا، مثل توليد الذكريات.

### 4.8 `selectable`

ما إذا كان النموذج يُعرض خيارًا لنموذج الذكاء الاصطناعي لشخصية (“إضافة شخصية”، وHeaven's Door، ومحرّر Akane Chat) ولـ "نموذج الذكاء الاصطناعي الافتراضي". الحذف يعني `true`.

تتبع القوائم المنسدلة ترتيب `models` (لا الأسماء). ملف models.json المضمّن مرتب في القائمة (حسب الصانع، الأحدث والأعلى أولًا)، والمُدخلات غير المعروضة بجانب نظيراتها. نموذج الذكاء الاصطناعي المخصّص المصنوع في التفاصيل يأتي مباشرة بعد النموذج الذي صُنع منه (أول نموذج غير مخصّص له `provider` و`apiModel` و`apiKeyEnv` نفسها)، بترتيب الصنع. ويُعرض `fugu-ultra` (Sakana Fugu Ultra) أيضًا.

القيمة `false` لا تعطّل النموذج: إذ يمكن أن يبقى هدفًا احتياطيًا، و`auxModel`، ونموذجَ الشخصيات التي تستخدمه أصلًا.

الحقل `selectable` ملك للمنتج (لا يعدّله المستخدم). يضبط التحديث `selectable` لمُدخل models.json المثبّت ذي المعرّف نفسه على قيمة المنتج (ويُزال حين لا يحمله مُدخل المنتج، فيُعرض النموذج).

يُعرض النموذج عندما تتحقق كل هذه الشروط:

1. ليس `selectable` هو `false`
2. ليس مزوّده ضمن `disabledProviders`
3. لدى تلك الشخصية (أو IC-Source) مفتاح API صالح للاستخدام له

### 4.9 `defaultCharacterModel` (جديد)

يحدّد نموذج الذكاء الاصطناعي الأولي للشخصيات الجديدة.

- عندما يكون إعداد "نموذج الذكاء الاصطناعي الافتراضي" في Akane Chat مختارًا وصالحًا للاستخدام، فهو النموذج الأولي.
- وإلا فمن بين النماذج الصالحة للاستخدام يُختار المزوّد الذي يأتي أولًا في `models.json`، ويكون أول نموذج له يحمل `defaultCharacterModel: true` (أو أول نموذج له إن لم يوجد) هو النموذج الأولي.

يمكن أن تحمل عدة نماذج القيمة `true` (ويحسم ترتيبها الأمر).

العلامات المضمّنة: ChatGPT 5.6 Sol (`gpt-5.6-sol`)، وClaude Sonnet 5.5 (`claude-sonnet-5-5`)، وGemini 4 Neon (`gemini-4-neon`)، وMuse Spark 1.2 (`muse-spark-1.2`)، ولـ Sakana Fugu Max (`fugu-max`، الاشتراك) وFugu Max (`fugu-max-payg`، الدفع حسب الاستخدام)، وXAI Grok 4.7 (`grok-4.7`): واحد لكل مفتاح API. تختار إضافة شخصية من بين نماذج أول مفتاح يُعثر عليه (مع مفتاح الدفع حسب الاستخدام لدى Sakana وحده: Fugu Max). لا يغيّر التحديث علامات ملف models.json المثبّت.

### 4.10 `maxTokens`

الحد الأقصى لرموز الإخراج (tokens) في عملية توليد واحدة. عدد صحيح 512–131072، والافتراضي 8192. لنموذج له `contextWindowTokens`، تُرفض القيمة التي تبلغ `contextWindowTokens` إذا أضيف إليها 1024 (لن يبقى مكان للإدخال).

هذه ليست نافذة السياق. والقيمة التي تتجاوز الحد الحقيقي لدى المزوّد لا يمكنها تجاوز ذلك الحد.

القيم المضمّنة (حسب المزوّد، لأن النماذج التي تحتسب التفكير ضمن الإخراج قد تنقطع في منتصف الإجابة عند 8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

تبقى القيم في ملف `models.json` الخاص بك كما هي (لا تتغير بيانات مستخدمي 0.8 إلا عبر أداة الترحيل).

### 4.11 `contextWindowTokens`

نافذة السياق للنموذج، وتُستخدم لتقرير مقدار الإدخال (بطاقة الشخصية، وActive Context، وRecent Episodic، وLongMemory، والمعرفة، والمحادثة) الذي يحزمه Yaori. لا تُرسل إلى API. عدد صحيح 2048–2000000.

- عند حذفها، يُفترض **65536** رمزًا لحساب الميزانية.
- ميزانية الإدخال هي الأصغر بين "80% من الحد" و"الحد − حد الإخراج − 1024" لأصغر نموذج في المسار.
- لذلك قد تؤدي قيمة أكبر من الحقيقية إلى فيض الإدخال على نموذج احتياطي. وعند تجاوز ميزانية الإدخال تظل الشخصية تتكلم دون خطأ: تُعطى بطاقة الشخصية والقواعد والهوية المكتسبة (Acquired Identity) والشخص المخاطَب وآخر رسالة كاملةً دائمًا، والمحادثة والذكريات بقدر ما يتسع، والذكرى التي لا تتسع تُستبعد كاملةً، سجلًّا تلو سجل ("كلام الشخصية مع LLM محلي" في دليل المستخدم). والقيمة الصغيرة جدًا تترك مساحة أقل للذكريات.

### 4.12 `idleTimeoutSeconds`

عدد الثواني التي يُنتظر خلالها حين لا يصل شيء من API. عدد صحيح 1 أو أكثر، بلا حد أعلى، والافتراضي 900 (القيمة الأطول من حد المؤقت البالغ 2147483 ثانية تنتظر بقدر ذلك الحد). القيمة المضمّنة 900 ثانية (Sakana Fugu Ultra 1800 ثانية). المال والطاقة المبذولان في استدعاء تم التخلي عنه يضيعان، فلا تجعلها قصيرة جدًا.

تبدأ من جديد كلما وصلت بيانات، فهي **حد الصمت** لا حد الطلب كله. النماذج التي تفكر طويلًا تنتهي مهلتها بسهولة إذا كانت القيمة قصيرة جدًا.

بالنسبة إلى نموذج ذكاء اصطناعي محلي (`provider` `local`) لا يُحتسب الوقت الذي ينتظره الطلب في طابور موازن الحمل، والخادم المتوقف أو الذي يتعذر الوصول إليه ينهي الاستدعاء دون انتظار هذه المدة (حين لا يصل شيء لمدة 15 ثانية يُسأل الخادم، وثلاثة أسئلة متتالية دون إجابة خلال 5 ثوانٍ تنهيه؛ نحو 40 ثانية على الأقل). لا ينطبق حد موازن الحمل نفسه البالغ 10 دقائق على استدعاء الشخصية، فتُستخدم القيمة الأطول من 600 ثانية كما ضُبطت.

## 5. `temperature`

```json
"temperature": 1
```

يمكن كتابة رقم من 0 إلى 2، لكن **إمكان الكتابة شيء والإرسال شيء آخر.**

| المزوّد / النموذج | `temperature` |
|---|---|
| Meta (Muse Spark) | يُرسل |
| GPT 6 Sol | يُرسل فقط عندما يكون الاستدلال معطّلًا فعليًا (`effort: none`) |
| GPT 6.1 Sol | خطأ |
| بقية OpenAI | لا يُرسل |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | خطأ |
| بقية Anthropic | لا يُرسل |
| Grok 4.3, Grok 4.7 | خطأ |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | خطأ |
| Sakana | لا يُرسل |
| Gemini | لا يُرسل |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

كلاهما اختياري. و`"reasoning": {}` مثل حذف `reasoning` (لا شيء محدد).

- `enabled`: true / false
- `effort`: واحدة من القيم السبع `none` `minimal` `low` `medium` `high` `xhigh` `max`

**لا يقبل كل نموذج القيم السبع كلها.** انظر 7.

## 7. الاستدلال حسب النموذج

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (ليس `minimal`)
- تُرسل `enabled: false` على أنها `effort: none`. و`enabled: true` بدون `effort` تعني `medium`. وبدون `reasoning` يُطبّق الافتراضي لدى المزوّد (medium).
- `{ "enabled": false, "effort": "high" }` و`{ "enabled": true, "effort": "none" }` خطأ.
- لا يُرسل `temperature` إلا مع `effort: none`.
- لا يعمل `verbosity` إلا مع هذا النموذج (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (ليس `none` ولا `minimal`)
- `enabled: false` و`temperature` خطأ.

### 7.3 بقية OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

يقبل GPT 6.3 Astra (`gpt-6.3-astra`) وGPT 6.2 Astra و6.2 Sol (`gpt-6.2-astra` و`gpt-6.2-sol`) وGPT 6 Astra قيم `effort` `low` `medium` `high` `xhigh` `max` فقط (`none` و`minimal` خطأ)؛ و`temperature` و`enabled` خطأ.

يمكن كتابة القيم السبع كلها، لكن لا يُرسل إلا `effort`، على هيئة `"reasoning": { "effort": "..." }`. لا يُستخدم `enabled`. ويتوقف قبول القيمة على النموذج.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- التفكير مفعّل دائمًا. `enabled: false` و`temperature` خطأ.
- تُرسل `enabled: true` على أنها التفكير التكيّفي (adaptive thinking) لدى Anthropic، و`effort` على أنها `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` خطأ.
- مع `enabled: false` يُستخدم التفكير `between_tools`، ولا يُسمح إلا بـ `low` `medium` `high` (`xhigh` و`max` خطأ).

### 7.6 بقية Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

تُرسل `enabled` على أنها `thinking.type` (true: `adaptive`، false: `disabled`) و`effort` على أنها `output_config.effort`. قد يرفض المزوّد تركيبة لا يدعمها النموذج. ويُفحص ما يلي عند البدء، وفق المواصفات الرسمية:

- Claude Fable 5.2 (مضمّن)، وFable 5.1، وFable 5: التفكير التكيّفي مفعّل دائمًا، لذا `enabled: false` خطأ. و`effort` هي `low` `medium` `high` `xhigh` `max`. و`temperature` خطأ.
- Claude Opus 5: `enabled: false` خطأ مع `effort` `xhigh` أو `max` (تُعيد API الرمز 400 لهذه التركيبة).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): ليس في `models.json` المضمّن (إيقافه الرسمي في 2026-10-15 أو بعده). إذا كتبته في ملف `models.json` الخاص بك، فالفحوص هي: نموذج تفكير موسّع يدوي (`thinking.type: "enabled"` مع `budget_tokens`)، غير تكيّفي، وبدون `output_config.effort`. لم تُنفَّذ ميزانية التفكير، لذا `enabled: true` و`effort` خطأ (`enabled: false` أو الحذف). نافذة السياق لديه 200K.
- مُدخل Claude Opus 4.8 الخفيف `claude-opus-4-8-aux` (`auxModel` الخاص بـ Claude 4.x بدلًا من Claude Haiku 4.5): له `apiModel` نفسه الذي لـ `claude-opus-4-8` العادي، و`selectable: false` (لا يُعرض نموذجًا لشخصية؛ الاستبعاد يتم عبر `selectable` في `models.json` لا عبر الشيفرة)، و`maxTokens` 8192، و`"reasoning": { "enabled": false, "effort": "low" }` (التفكير معطّل، وأدنى جهد). وهو `auxModel` لـ `claude-opus-4-8` و`claude-opus-4-7`، وأول `fallback` لـ `claude-haiku-5-5`. يُسعَّر كـ Opus 4.8 ($5 / $25 لكل MTok)، لذا يكلّف العمل الداخلي أكثر مما على Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: `high` `xhigh` `max` فقط (رسميًا: `high` و`xhigh`؛ تُقبل `max` وتُعامل على أنها `xhigh`؛ ويُفحص كل Fugu بالطريقة نفسها)
- لا يُرسل إلا `"reasoning": { "effort": "..." }`. لا يوجد `enabled`؛ وكتابته خطأ.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- التفكير مفعّل افتراضيًا. ويُبدَّل عبر `enabled` (true / false)، ويُرسل على هيئة `"chat_template_kwargs": { "thinking": true|false }`. أما `effort` فليس في المواصفات الرسمية، لذا كتابته خطأ.
- يشمل `max_output_tokens` (`maxTokens`) رموز التفكير (الافتراضي الرسمي 65,536). و`maxTokens` المضمّن هو 32768 (4.10).
- نافذة السياق 256K (و`contextWindowTokens` المضمّن هو 256000).
- المحادثات المستمرة: تقول المواصفات الرسمية إن API عديمة الحالة (stateless) وإن `output` الخاص بالاستجابة السابقة (بما في ذلك `namazu_encrypted_content` لبحث ويب منفَّذ) يُلحق دون تغيير بـ `input` الطلب التالي. بالنسبة إلى الكلام (القول وإعادة كتابة المسودة؛ لا SpeechIntent ولا توليد الذكريات)، تحتفظ الشخصية في الذاكرة بآخر `output` مكتمل للدردشة وتضعه قبل `input` طلب الكلام التالي. لا تُحفظ إلا أحدث استجابة لكل دردشة، ولـ `apiModel` نفسه فقط، وفقط ما دامت عملية الشخصية تعمل (لا يُكتب شيء في ملف؛ أول قول بعد إعادة التشغيل يبدأ بدونها). الطلب الفاشل يُسقط المخرَج المحفوظ، ويبدأ الطلب التالي نظيفًا. يُحفظ 64 دردشة على الأكثر (يُسقط الأقدم أولًا) ولا يتجاوز المُدخل الواحد 2 MiB (ما زاد على ذلك يُسجَّل ولا يُعاد تشغيله). لا يتأثر Fugu ولا المزوّدات الأخرى.

### 7.9 Gemini

يُرسل على هيئة `thinkingConfig.thinkingLevel`؛ والقيم المقبولة تختلف حسب النموذج (مستويات التفكير الرسمية):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) ليس في `models.json` المضمّن (قوائم النماذج الاحتياطية تسمّي Gemini 3.5 Flash-Lite؛ وإيقافه الرسمي في 2027-05-07 أو بعده). إذا كتبته في ملف `models.json` الخاص بك، تنطبق الفحوص أعلاه.

أي قيمة أخرى (`none` أو `xhigh` أو `max`، أو `minimal` حيث لا تُدعم) خطأ عند البدء. وبدون `effort` لا يُرسل `thinkingConfig` ويُطبّق المستوى الافتراضي للنموذج. لا يُستخدم `enabled`.

لا يوجد حقل `thinkingLevel` (فهو خطأ). استخدم `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- في الحالة العادية Chat Completions، مع إرسال `effort` على هيئة `reasoning_effort`.
- عند البحث على الويب Responses، مع `"reasoning": { "effort": "..." }`. وحينئذ لا يُسمح بـ `none`، ولا يُسمح بـ `max` إلا مع Muse Spark 1.3.
- يُرسل `temperature` في الحالتين. لا يُستخدم `enabled`.

القيمة `medium` صالحة، لكن Yaori يستدعي النموذج عدة مرات في الدور الواحد (SpeechIntent والكلام، ...)، فيتراكم الانتظار. إذا كانت سرعة الإجابة مهمة، فابدأ بـ `"reasoning": {}` (لا شيء محدد) وجرّب `low` وغيرها عند الحاجة.

### 7.11 xAI (Grok 4.3, Grok 4.7؛ مزوّد جديد)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` و`temperature` خطأ.
- لا يُرسل إلا `"reasoning": { "effort": "..." }`.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (المضمّن: `low`)
- التفكير التكيّفي مفعّل افتراضيًا. `enabled: false` و`temperature` خطأ.
- يُحتسب التفكير ضمن حد الإخراج، لذا `maxTokens` هو 32768.
- وهو `auxModel` لـ Claude 5 وما بعده (Fable 5.2، وFable 5.1، وFable 5، وOpus 5.6، وOpus 5.5، وSonnet 5.6، وSonnet 5.5، وOpus 5). وعندما يتعذر استخدامه، يذهب `fallback` الخاص به إلى `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: `low` `medium` `high` فقط (يُرسل على هيئة `thinkingLevel`)
- تتجاهل API قيمة `temperature`، لذا كتابتها خطأ. لا يُستخدم `enabled`.
- يأتي مع `maxTokens` 32768 (يُحتسب التفكير ضمن الإخراج، لذا قد تقطع 8192 إجابةً معقدة).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) مثله، مع `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) مثل Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) مثله، مع `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (لا `none`؛ و`max` أيضًا عند البحث على الويب)
- دعمه لـ `temperature` غير مؤكد، لذا كتابته خطأ.
- يأتي مع `"reasoning": {}` (متروك للنموذج). يكلّف نحو أربعة أضعاف Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) مثله (`effort` من `minimal` إلى `max`، لا `none`، و`temperature` خطأ). بدون جهد محدد تفكر API عند `max`، لذا يأتي مع `"effort": "low"`. ونموذج Aux (`auxModel`) لنماذج Meta هو Muse Ember (نحو عُشر سعر Muse Spark).

### 7.15 LLM محلي (`provider: local`)

- نموذج الكلام على LLM محلي أيضًا، والبحث على الويب مع LLM محلي أيضًا. أي خادم يجيب على هيئة Chat Completions من OpenAI (Ollama، وخادم llama.cpp، وvLLM وما شابه) يصبح نموذج الذكاء الاصطناعي لشخصية.
- `baseUrl`: عنوان /v1 للخادم (نموذج مضمّن على وحدة GPU واحدة، llama-server: `http://<address of that PC>:8096/v1`؛ Ollama: `http://<address of that PC>:11434/v1`). بدونه لا يُسجَّل النموذج ويُتخطّى دون استدعاء (كالنموذج الذي ليس له مفتاح API). يعرضه "تعديل" الشخصية ونموذج الذكاء الاصطناعي الافتراضي في إعدادات Akane Chat مع "(لم يُضبط URL)": اختره، ثم أدخل العنوان في [التفاصيل].
- `searchUrl`: عنوان SearXNG للبحث على الويب (`http://<address of that PC>:8888`). يحصل LLM المحلي على أداة البحث `web_search` حين يكون لديه مكان يبحث فيه؛ وعندما يستدعيها، تبحث الشخصية وتعيد النتائج (حتى 4 عمليات بحث لكل إجابة افتراضيًا، ويغيّرها "عمليات البحث لكل قول" للشخصية في "الإدراك / الذاكرة" إلى ما بين 1 و20؛ وعندما لا تتسع نتائج إضافية في سياق النموذج (`contextWindowTokens`)، تتوقف عمليات البحث عند ذلك ويجيب بما وجده؛ أعلى 5 نتائج؛ والمصادر بعد الإجابة). مكان البحث: SearXNG الخاص بـ `searchUrl`، أو بدونه Brave Search API بمفتاح API الخاص بالشخصية "Brave Search (البحث على الويب)" (`BRAVE_SEARCH_API_KEY`). وبدون أيٍّ منهما لا بحث. يثبّت `setup-searxng` SearXNG (مع تفعيل صيغة json).
- `apiKeyEnv`: اختياري، فقط لخادم يطلب مفتاحًا (بدونه يُبحث عن `LOCAL_LLM_API_KEY`، ويُستدعى بدونه أيضًا).
- `reasoning`: `enabled` فقط. القيمة `false` توقف التفكير (يُرسل `reasoning_effort: "none"` و`chat_template_kwargs.enable_thinking: false`). و`effort` خطأ. و`temperature` من 0 إلى 2؛ و`verbosity` خطأ.
- يأتي اثنان (كلاهما غير مسجّل): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local)، `qwen3.5:35b-a3b`) و`local-qwen3.5-27b` (Qwen3.5 27B (local)، `qwen3.5:27b`). كل منهما هو نموذج Aux لنفسه، و`maxTokens` 8192، و`contextWindowTokens` 32768، و`idleTimeoutSeconds` 300، و`reasoning.enabled` false، و`fallback` يضم كل مزوّد كما في النماذج الأخرى (يُتخطّى ما ليس له مفتاح؛ احذف النماذج الاحتياطية في [التفاصيل] لإبقائه بعيدًا عن السحابة).
- اثنان من Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local)، `gemma4:12b`) ونموذج Aux الخاص به `local-gemma4-12b-aux` (Gemma 4 12B (local, aux)، `selectable: false`). يحصل كل منهما على عنوانه في [التفاصيل]. تُستخدم عدة وحدات GPU عبر عنوان موازن الحمل الواحد (حين ضبطه "إضافة نماذج ذكاء اصطناعي محلية" على عدة وحدات GPU؛ `…:11434/v1`)، لذا يحصل كلاهما على العنوان نفسه (وعلى عنوان مختلف فقط حين يعمل نموذج Aux على خادم خاص به).
- اثنان من Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local)، `qwen3.5:9b`) ونموذج Aux الخاص به `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux)، `selectable: false`). لوحدة GPU بسعة 11 إلى 12 GB. ويُستخدم كما يُستخدم Gemma 4 12B (مع `--multi-gpu`، عنوان موازن الحمل الواحد لكليهما).
- لتثبيته على هذا الحاسوب (أو على حاسوب آخر في الشبكة المحلية LAN)، استخدم "إضافة نماذج ذكاء اصطناعي محلية" في صفحة الإعدادات في Yaori: النموذج المضمّن على وحدة GPU واحدة يعمل على llama-server من llama.cpp (المنفذ 8096، وطول السياق 32768)؛ والنموذج على كل وحدات GPU والمرشّح غير المضمّن يعملان على Ollama، الذي يحتفظ بطول السياق (المنفذ 11434، `OLLAMA_CONTEXT_LENGTH`، والافتراضي 32768). لنموذج آخر، أضف مُدخلًا يحمل اسم ذلك النموذج في `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- نماذج Mistral AI. تُستدعى عند `https://api.mistral.ai/v1/chat/completions`، بمفتاح صف Mistral AI في "مفاتيح API" (`MISTRAL_API_KEY`). Mistral شركة فرنسية؛ وتذهب المحادثة إلى خوادم Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (المضمّن: `medium`). لا يُرسل إلا `reasoning_effort`.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (المضمّن: `none`). لا يُرسل إلا `reasoning_effort`.
- `enabled` و`temperature` خطأ.
- يقرأ الصور (`vision: true`). البحث على الويب فقط حين يكون لدى الشخصية مفتاح Brave Search API، بالأداة نفسها (`web_search`) التي لدى LLM المحلي.
- يأتي نموذجان: `mistral-large-4` (نموذج Aux له هو `mistral-small-4`، و`contextWindowTokens` 1048576) و`mistral-small-4` (`apiModel: mistral-small-2603`؛ نموذج Aux لنفسه، و`contextWindowTokens` 256000)؛ ولكليهما `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- نماذج DeepSeek. تُستدعى عند `https://api.deepseek.com/chat/completions`، بمفتاح صف DeepSeek في "مفاتيح API" (`DEEPSEEK_API_KEY`). DeepSeek شركة صينية؛ وتذهب المحادثة إلى خوادم DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) وDeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (المضمّن: `high`؛ و`none` لا يفكر). لا يُرسل إلا `reasoning_effort`.
- `enabled` و`temperature` خطأ.
- يقرأ Flash الصور (`vision: true`)؛ ويقرأ Pro النصوص فقط. البحث على الويب فقط حين يكون لدى الشخصية مفتاح Brave Search API، بالأداة نفسها (`web_search`) التي لدى LLM المحلي.
- يأتي اثنان: `deepseek-v4-pro` (نموذج Aux الخاص به `deepseek-flash`) و`deepseek-flash` (نموذج Aux لنفسه)، و`maxTokens` 16384، و`contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- نماذج Kimi من Moonshot AI. تُستدعى عند `https://api.moonshot.ai/v1/chat/completions`، بمفتاح صف Moonshot AI Kimi في "مفاتيح API" (`MOONSHOT_API_KEY`). Moonshot AI شركة صينية؛ وتذهب المحادثة إلى خوادم Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) يفكر دائمًا. `effort`: `low` `high` `max` (المضمّن: `high`). لا يُرسل إلا `reasoning_effort`.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) يفكر دائمًا أيضًا. `effort`: `low` `medium` `high` `xhigh` `max` (المضمّن: `high`). هذا النطاق مكتوب في `capabilities` في مدخله (7.19).
- `enabled` و`temperature` خطأ.
- كلاهما يقرأ الصور (`vision: true`). البحث على الويب فقط حين يكون لدى الشخصية مفتاح Brave Search API، بالأداة نفسها (`web_search`) التي لدى LLM المحلي.
- يأتي اثنان: `kimi-k3.1-pro` و`kimi-k3.2-flash` (كل منهما نموذج Aux لنفسه)، و`maxTokens` 16384، و`contextWindowTokens` 1048576.

### 7.19 ما يصرّح مُدخل النموذج بأنه يقبله (`capabilities`)

- بالنسبة إلى نموذج جديد لا تسمّيه جداول المنتج (7.1 إلى 7.18)، يمكن لمُدخله أن يصرّح في `capabilities` بما يقبله. وللنموذج الذي يصرّح بذلك، تعرض التفاصيل هذه القيم بدلًا من جدول المنتج، ويُلزَم بها فحص البدء والطلبات (القيمة الخارجة عنها خطأ). ويكتب Kimi K3.2 Flash المضمّن (7.18) نطاقه بهذه الطريقة أيضًا.
- يُكتب على هيئة `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. تُكتب الأربعة كلها. أما `effortsWhenDisabled` و`effortsWhenEnabled` (جزء من `efforts`) فاختياريان: المستويات حين يكون التفكير معطّلًا أو مفعّلًا.
- لا يمكن التصريح إلا بما يرسله طلب المزوّد: `reasoningEnabled` لـ `anthropic` و`sakana`، و`temperature: true` لـ `meta`؛ و`verbosity` فارغة (`[]`) لكل مزوّد. ويمكن التصريح بـ `efforts` لكل مزوّد. أما `local` و`router` فلا يقبلان شيئًا (خطأ).
- `capabilities` بهيئة أخرى (حقل أو مستوى غير معروف، أو قيمة مكتوبة مرتين، أو إعداد لا يمكن التصريح به) خطأ عند البدء.
- يعطي التحديث النموذجَ الذي يأتي مع المنتج `capabilities` الخاصة بالمنتج (وتُزال حين لا يحملها مُدخل المنتج، كما في `pricing`). أما النموذج الذي أضفته فيحتفظ بما لديه.

## 8. `verbosity`

```json
"verbosity": "medium"
```

واحدة من `low` `medium` `high`، **لـ GPT 6 Sol فقط**. وعلى أي نموذج آخر تكون خطأ عند البدء. تُرسل على هيئة `"text": { "verbosity": "..." }` في OpenAI Responses API.

## 9. نماذج Embedding (`embeddingModels` و`embedding` لكل نموذج)

نماذج Embedding المستخدمة لاستدعاء الذكريات طويلة المدى وذاكرة البحث. تُدرج في `embeddingModels`، و**يسمّي كل نموذج ذكاء اصطناعي ما يستخدمه منها عبر `embedding`** (سمة من سمات نموذج الذكاء الاصطناعي، مثل نموذج Aux الخاص به). تستخدم الشخصية نماذج نموذج الذكاء الاصطناعي الخاص بها، ولا تغيّرها حين يجيب نموذج احتياطي. النموذج المسمّى (المحدَّد) يُستخدم مهما حدث؛ وغير المسمّى لا يُستخدم أبدًا (لأجل الفوترة أساسًا). لا توجد أقسام `longMemory` و`semanticKnowledge` في `settings.json` (مع وجودها لا تبدأ الشخصية).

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

| الحقل | المعنى |
|---|---|
| `id` | إلزامي. من 1 إلى 80 من الحروف والأرقام و`.` و`_` و`-`؛ مميَّز في القائمة |
| `label` | إلزامي. الاسم المعروض (من 1 إلى 120 حرفًا) |
| `provider` | إلزامي. `openai` / `google` / `openai-compatible` (خادم متوافق مع OpenAI مثل LLM محلي) / `sparse` (خادم تضمينات متفرقة، مفتاح الكلمات المفتاحية؛ يجيب الخادم على POST `/embed_sparse`؛ لا `size` ولا `dimensions`) / `router` (نموذج Embedding تابع للموجّه المتوافق مع OpenAI: `baseUrl` هو عنوان الموجّه، و`apiKeyEnv` هو `ROUTER_API_KEY`؛ تكتبه نافذة الموجّه؛ تسأل الشخصية `<baseUrl>/embeddings` كما تسأل خادمًا متوافقًا مع OpenAI؛ ليس خادمًا محليًا، لذا لا يختاره الافتراضي المحلي) |
| `model` | إلزامي. من 1 إلى 160 حرفًا |
| `size` | اختياري. عدد الأبعاد التي يُنتجها النموذج (معروض؛ عدد صحيح 1-65536) |
| `dimensions` | عدد الأبعاد المطلوب (عدد صحيح 1-65536). إلزامي لـ Google Gemini؛ ويُرسل لنماذج OpenAI والمحلية والموجّه فقط إذا كُتب |
| `baseUrl` | العنوان حتى `/v1` (http أو https). الافتراضي لـ openai هو `https://api.openai.com/v1`. يصبح النموذج المحلي "مسجّلًا" (صالحًا للاستخدام) بمجرد كتابته. ليس لـ google. إلزامي لـ `router` (عنوان الموجّه) |
| `apiKeyEnv` | الافتراضي `OPENAI_API_KEY` لـ openai، و`GEMINI_API_KEY` لـ google، و`ROUTER_API_KEY` لـ router (تكتب نافذة الموجّه اسم مفتاح ذلك الموجّه: `ROUTER_2_API_KEY` …). اختياري للنماذج المحلية |
| `pricing` | اختياري. بالدولار الأمريكي لكل مليون رمز (`usdPer1MTokens`، الإخراج 0؛ "pricing" أدناه)، لحساب التكلفة في ملف CSV الخاص بالاستخدام في AI Model Activity |
| `recallFloor` | اختياري. الحد الأدنى للاستدعاء (من 0 إلى 1): الذكريات والمعارف التي يبلغ تشابهها وفق هذا النموذج هذا الحد على الأقل هي مرشّحاته (ومن نصفه حين لا يبلغه شيء). عند عدم كتابته: 0.22 للكثيف (`openai` و`google` و`openai-compatible` و`router`)، و0 لـ `sparse` (درجة المتفرق هي مجموع حواصل ضرب أوزان الرموز المشتركة، وليست تشابهًا، لذا يكون أي شيء فوق 0 مرشّحًا). تعطي النماذج التشابه بطرق مختلفة، لذا لكل منها حدّه. ويمكن تغييره أيضًا على الشاشة بجانب الأبعاد |
| `dense` | اختياري. لنموذج `sparse` فقط (قيمة منطقية). عندما يكون `true`، يُطلب من خادمه المتجه الكثيف في الطلب نفسه؛ ويُخزَّن في الصف نفسه مع الأوزان، ويجمع الاستدعاء قائمة الأوزان وقائمة المتجهات الكثيفة حسب الترتيب. يؤدي التغيير إلى إعادة إنشاء الذكريات والمعارف. وتبقى `false` كما كُتبت (لا يضيف التحديث إلا ما لم يُكتب). على الشاشة: "استخدام متجهه الكثيف أيضًا" في التفاصيل |
| `denseRecallFloor` | اختياري. لنموذج `sparse` فقط (من 0 إلى 1). الحد الأدنى للقائمة الكثيفة؛ 0.22 عند الحذف |
| `vision` | اختياري. لنموذج `google` أو `openai-compatible` فقط (true أو false). عندما يكون `true`، يُنشئ النموذج أيضًا متجهات للصور التي تتذكرها الشخصية (صور PNG الملصقة في دردشاتها)؛ وهي في الفضاء نفسه الذي للكلمات، لذا يمكن العثور على الصورة بما تُظهره. الكلمات فقط عند الحذف |
| `visionLimits` | اختياري، فقط مع `vision` `true`. أكبر صورة تُعطى للنموذج (تُكتب كما في "visionLimits" أدناه؛ نموذج Google مقيَّد بـ `maxBytes` فقط). الصورة الأكبر تُصغَّر كاملةً مع الحفاظ على شكلها قبل إرسالها. للنموذجين المضمّنين من Google `maxBytes` 14000000، ولنموذجي Qwen3-VL-Embedding `patchSide` 32 و`maxPatches` 1800 (أكبر صورة لدى النموذج) |
| `inputFormat` | اختياري. لنموذج `openai-compatible` فقط. `qwen3-vl-embedding`: يُرسل كل نص وكل صورة مكتوبًا بصيغة Qwen3-VL-Embedding الخاصة (قالب الدردشة الخاص به مع التعليمة "Represent the user's input.")، لأن llama-server من llama.cpp يعطي النموذج ما يُرسل إليه كما هو. وتذهب الصورة كائنًا من أجزاء مع PNG بوصفه data URL (`{"content": [...]}`)، ومتجه واحد لكل منها. بدونه يُرسل النص كما هو |

تعرض القائمة المضمّنة (`embeddingModels`) هذه النماذج: OpenAI text-embedding-3-small، وOpenAI text-embedding-3-large، وGoogle gemini-embedding-2، وQwen3-Embedding 0.6B، وQwen3-Embedding 4B، وQwen3-Embedding 8B، وBGE-M3 sparse، وQwen3-VL-Embedding 2B، وQwen3-VL-Embedding 8B (BGE-M3 sparse للكلمات المفتاحية؛ والبقية متجهات لمعنى الكلمات أو الصور). أولًا هذه: OpenAI `text-embedding-3-small` (1536) و`text-embedding-3-large` (3072)، وGoogle `gemini-embedding-2` بأبعاد 1536 و3072، وQwen3-Embedding المحلية 0.6B (1024) و4B (2560) و8B (4096) (أسماء نماذج Ollama؛ غير صالحة للاستخدام حتى يُكتب `baseUrl`. لتشغيلها مع Ollama على هذا الحاسوب، اضبطها ضمن "Embedding" في "إضافة نماذج ذكاء اصطناعي محلية" في صفحة الإعدادات (يثبّت Ollama، وينزّل النموذج، ويتحقق من العنوان `http://127.0.0.1:11434/v1` ويضبطه). ومع Ollama على حاسوب آخر في الشبكة المحلية LAN: "السماح لـ Yaori على الحواسيب الأخرى باستخدام هذه الخوادم" في نافذة ذلك الحاسوب، ثم [التحقق من الاتصال] بعنوانه ضمن [خادم محلي / حاسوب آخر] في "إضافة نماذج ذكاء اصطناعي محلية" على حاسوب Yaori، ويكون `baseUrl` هو `http://<that PC's address>:11434/v1`). يمكن إضافة أي عدد من نماذج LLM المحلية. ويمكن أيضًا إدخال أبعاد النموذج المحلي (`dimensions`) على الشاشة. ويأتي الحد الأدنى (`recallFloor`) لكل هذه النماذج بقيمة 0.22. BGE-M3 sparse هو `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (مفتاح الكلمات المفتاحية؛ صالح للاستخدام بمجرد كتابة `baseUrl` الخاص بالخادم الذي تجهّزه؛ يثبّت BGE-M3 ضمن "Embedding" في "إضافة نماذج ذكاء اصطناعي محلية" خادمًا على هذا الحاسوب (تشغّل تلك الشاشة `setup-bge-m3-sparse`)؛ ليس افتراضيًا أبدًا، ولا يُستخدم إلا حين يُحدَّد؛ ويأتي أيضًا مع `"dense": true, "denseRecallFloor": 0.22`، مستخدمًا أوزان BGE-M3 المتفرقة ومتجهه الكثيف من الحساب نفسه (لا يُستخدم ColBERT)؛ و`recallFloor` لنموذج `sparse` هو 0 حين لا يُكتب). تأتي مُدخلات Google `gemini-embedding-2` (بأيٍّ من البعدين) مع `"vision": true` (يقبل النموذج الصور أيضًا). وتأتي مُدخلات Qwen3-VL-Embedding المحلية، 2B (`qwen3-vl-embedding-2b`، 2048) و8B (`qwen3-vl-embedding-8b`، 4096) (الحد الأدنى 0.22)، مع `"vision": true` و`"inputFormat": "qwen3-vl-embedding"` (الصور والكلمات في فضاء واحد). تعمل على llama-server من llama.cpp لا على Ollama، وليست صالحة للاستخدام حتى يُكتب `baseUrl`: يضبط "Embedding للصور (Qwen3-VL-Embedding)" ضمن "Embedding" في "إضافة نماذج ذكاء اصطناعي محلية" واحدًا على هذا الحاسوب (ينزّل llama.cpp (الإصدار: "بنية GPU وبنية CPU" في دليل المستخدم) وملف GGUF الخاص بالنموذج وجزء الرؤية فيه، نحو 2.7 GB لـ 2B و9.2 GB لـ 8B، ويشغّل الخادم على `http://127.0.0.1:8095/v1`، الذي يشغّله start-all من ذلك الحين، ويضبطه).

**`embedding` لكل نموذج ذكاء اصطناعي**: مصفوفة من معرّفات القائمة (كل منها مرة واحدة). مع وجود عدة نماذج، يُنشئ كل منها متجهاته الخاصة ويبحث الاستدعاء بها كلها في آن واحد (ما يعثر عليه أيٌّ منها يُستدعى؛ ويزداد الوقت والتكلفة بازدياد عددها). تُجمع نتائج النماذج (كلٌّ مقطوعة بحدها الأدنى) ونتائج البحث بالكلمات المفتاحية (BM25) حسب الترتيب (RRF)، لا حسب التشابه. و`[]` لا يستخدم شيئًا (البحث النصي فقط). **بدونه، الافتراضي**:

1. نموذج الشركة نفسها ذو الأبعاد 1536 (نماذج الذكاء الاصطناعي من OpenAI: `openai-3-small`؛ ونماذج الذكاء الاصطناعي من Google: `gemini-1536`؛ ونموذج ذكاء اصطناعي تابع للموجّه: نموذج Embedding الخاص بالموجّه المعروف بأن له 1536 بُعدًا (قيمة `dimensions`، وإلا `size`، هي 1536؛ أول ما في القائمة))
2. وإلا فـ LLM محلي مسجّل (مُدخل محلي له `baseUrl`؛ أول ما في القائمة)
3. وإلا فالنموذج ذو الأبعاد 1536 لشركة مفتاح API الخاص بها مسجّل (OpenAI، ثم Google)

لا يُحفظ الافتراضي بل يُحسم عند الاستخدام. وما دام لا يوجد افتراضي، يُستخدم البحث النصي وحده، والمفتاح الذي يُحفظ لاحقًا يُستخدم فورًا. ليس لدى Anthropic وSakana وxAI وMeta نموذج Embedding هنا (الافتراضي لديها هو 2 أو 3).

تُحفظ المتجهات حسب النوع والنموذج والأبعاد المطلوبة: النموذج الآخر يترك المتجهات السابقة، والعودة لا تُعيد إنشاء شيء. بعد التغيير تُنشأ متجهات النماذج الجديدة تباعًا. وعادةً تُختار النماذج في أسفل التفاصيل في "تعديل" الشخصية في Akane Chat ("نموذج Embedding": "استخدام الافتراضي"، أو، عند إلغاء تحديده، مربعات الاختيار في القائمة وتسجيل نماذج LLM المحلية).

**إخفاقات Embedding**: عندما يفشل التضمين رغم ضبط مفتاح API (مفتاح غير صالح، أو حدود، أو انقطاع في الخدمة)، يُسجَّل `[ERROR] [Embedding] ...` (آخر 4 أحرف فقط من المفتاح؛ والإخفاق نفسه مرة واحدة في الساعة على الأكثر). وفي الأثناء يستمر البحث في الذاكرة بالبحث النصي. ولا يتحول أبدًا إلى نموذج آخر. والنموذج الذي لا يجيب خلال 5 دقائق يُتخلّى عنه ويُعامل على أنه إخفاق.

## 10. جدول سريع حسب المزوّد

| المزوّد / النموذج | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | فقط عند التعطيل | يُستخدم | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | خطأ | false خطأ | low/medium/high/xhigh/max | خطأ |
| بقية OpenAI | لا يُرسل | لا يُستخدم | يتوقف على API | خطأ |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | خطأ | false خطأ | low/medium/high/xhigh/max | خطأ |
| Claude Sonnet 5.5 | خطأ | يُستخدم | low/medium/high/xhigh/max (low/medium/high عند false) | خطأ |
| Claude Fable 5.2, Fable 5.1, Fable 5 | خطأ | false خطأ | low/medium/high/xhigh/max | خطأ |
| Claude Opus 5 | خطأ | false ليس مع xhigh/max | low/medium/high/xhigh/max | خطأ |
| Claude Haiku 4.5 (ليس في models.json المضمّن) | لا يُرسل | true خطأ | خطأ (لا effort) | خطأ |
| بقية Anthropic | لا يُرسل | يُرسل على هيئة thinking.type | يتوقف على API | خطأ |
| Fugu (كل النماذج) | لا يُرسل | خطأ | high/xhigh/max | خطأ |
| Namazu | لا يُرسل | chat_template_kwargs.thinking | خطأ (لا effort) | خطأ |
| Gemini | لا يُرسل (Gemini 4: خطأ) | خطأ | حسب النموذج (7.9؛ عند الحذف: الافتراضي) | خطأ |
| Meta (Muse Spark) | يُرسل | لا يُستخدم | يتوقف على API (Responses: لا none، وmax مع 1.3 فقط) | خطأ |
| Grok 4.3 | خطأ | خطأ | none/low/medium/high/xhigh | خطأ |
| Grok 4.7 | خطأ | خطأ | low/medium/high/xhigh | خطأ |
| Mistral Large 4 | خطأ | خطأ | low/medium/high | خطأ |
| Mistral Small 4 | خطأ | خطأ | none/high | خطأ |
| DeepSeek V4 Pro | خطأ | خطأ | none/low/high/max | خطأ |
| DeepSeek V4.1 Flash | خطأ | خطأ | none/low/high/max | خطأ |
| Kimi K3.1 Pro | خطأ | خطأ | low/high/max | خطأ |
| Kimi K3.2 Flash | خطأ | خطأ | low/medium/high/xhigh/max | خطأ |
| Claude Haiku 5.5 | خطأ | false خطأ | low/medium/high/xhigh/max | خطأ |
| Gemini 4 Carbon | خطأ | خطأ | low/medium/high | خطأ |
| Muse Wonder, Muse Ember | خطأ | خطأ | من minimal إلى max (لا none) | خطأ |
| Gemini 4 Hydrogen | خطأ | خطأ | low/medium/high/xhigh | خطأ |
| Gemini 4 Neon | خطأ | خطأ | low/medium/high/xhigh | خطأ |
| Gemini Helium | خطأ | خطأ | minimal/low/medium/high/xhigh | خطأ |

## 11. القوالب

### 11.1 نموذج محادثة بدون استدلال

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

### 11.2 نموذج مع استدلال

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

لا تستخدم إلا قيم `effort` التي يقبلها النموذج.

## 12. إضافة نموذج جديد

1. اختر المزوّد (واحدًا من الثمانية في 3.).
2. تحقّق من معرّف نموذج API الرسمي في قائمة نماذج المزوّد.
3. اختر `id` فريدًا لـ Yaori.
4. اكتب المعرّف الرسمي لدى API في `apiModel`.
5. اكتب نموذج Aux، وهو نموذج خفيف من المزوّد نفسه (أو النموذج نفسه)، في `auxModel`.
6. اختر متغير مفتاح API (مع الاسم القياسي يُستخدم مفتاح API المُدخل ضمن "مفاتيح API" في Akane Chat).
7. اضبط `maxTokens` على أقصى إخراج للنموذج، و`contextWindowTokens` على نافذة السياق الحقيقية لديه.
8. تحقّق من قيم الاستدلال التي يقبلها. وللمحادثة اليومية لا ترفعها أكثر من اللازم.
9. أدرج نماذج `fallback` صراحةً.
10. `selectable: true` فقط حين ينبغي أن تتمكن الشخصيات من اختياره؛ و`defaultCharacterModel: true` لجعله النموذج الأولي للشخصيات الجديدة.
11. ضع التعريف نفسه في `config\models.json` الخاص بالشخصيات التي تستخدمه وبـ IC-Source.
12. أعد تشغيل تلك الشخصيات وتحقّق من وجود أخطاء في `console.txt` و"الأخطاء الأخيرة".
13. في AI Model Activity، تحقّق من النموذج المستخدم فعلًا، والنماذج الاحتياطية، وأزمنة الاستجابة.

## 13. أخطاء شائعة

### 13.1 الظن بأن `id` و`apiModel` شيء واحد

ليسا كذلك. `id` هو اسم Yaori الخاص؛ و`apiModel` هو الاسم الرسمي لدى API.

### 13.2 كتابة نافذة السياق في `maxTokens`

لا. `maxTokens` هو حد الإخراج؛ و`contextWindowTokens` هو حد الإدخال والإخراج معًا.

### 13.3 توقّع استخدام النموذج الاحتياطي للنموذج الاحتياطي

لا يُستخدم. النماذج الاحتياطية هي المستوى الواحد المكتوب في النموذج الأول فقط. و`auxModel` مستوى واحد أيضًا.

### 13.4 كتابة نموذج من مزوّد آخر في `auxModel`

هذا خطأ. يجب أن يكون `auxModel` نموذجًا من المزوّد نفسه.

### 13.5 توقّع أن يعطّل `selectable: false` النموذج

لا يفعل. إنه يُخرجه من الخيارات فقط؛ ويمكن أن يبقى هدفًا احتياطيًا أو `auxModel`. لإيقافه تمامًا، استخدم `disabledProviders`.

### 13.6 توقّع أن تعمل قيم `reasoning.effort` السبع في كل مكان

لا تعمل. القيم المشتركة مجموعة شاملة؛ تحقّق من حدود كل نموذج في 7.

### 13.7 توقّع أن يوقف `none` تفكير Gemini

لا يفعل. لا يمكن كتابة `none` لـ Gemini: لا تبدأ الشخصية معها. انظر 7.9 للقيم التي يمكن كتابتها.

### 13.8 تعديل `models.json` الخاص بـ IC-Source فقط

لا تتغير الشخصيات الموجودة. تستخدم الشخصية `config\models.json` الموجود في مجلدها.

### 13.9 كتابة `thinkingLevel` أو `together`

لا يُقبل أيٌّ منهما؛ كلاهما خطأ عند البدء. لا تصلحهما أداة التحديث؛ احذفهما يدويًا.

## 14. ما لا يضبطه `models.json`

- نموذج الذكاء الاصطناعي الذي تستخدمه الشخصية (`model` في بطاقة الشخصية، ويُختار في “إضافة شخصية” أو Heaven's Door أو محرّر Akane Chat)
- "نموذج الذكاء الاصطناعي الافتراضي" (إعداد في Akane Chat، يُخزَّن بوصفه `defaultModel` في `config\settings.json`؛ ويُستخدم بدلًا من نموذج الشخصية حين لا يكون لنموذج الذكاء الاصطناعي الخاص بها مفتاح API أو يكون مزوّده معطّلًا)
- تشغيل البحث على الويب أو إيقافه (إعداد في بطاقة الشخصية)
- إعدادات الإدراك مثل عدد عناصر Active Context، والإنسان / الجسد الاصطناعي / الأندرويد (بطاقة الشخصية)
- عنوان API المحادثة، أو مزوّد غير معروف

## 15. كيف تفكّر فيه عمليًا

ليس `models.json` مجرد قائمة نماذج، بل هو **جدول توجيه النماذج** لكل شخصية. الحقول الستة الأهم:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

لنموذج جديد، تحقّق أولًا من أن المحادثة العادية تعمل مع ترك الاستدلال فارغًا، ثم ارفع الاستدلال فقط عند الحاجة؛ فبهذه الطريقة يسهل عزل المشكلات.

للمحادثة اليومية، ليس أعلى استدلال هو الأفضل دائمًا. فالدور الواحد يستدعي النماذج عدة مرات (SpeechIntent ← الكلام، ...)، لذا يتراكم زمن التفكير لكل استدعاء على امتداد المحادثة. وتذهب المهام الداخلية الخفيفة إلى `auxModel`، لذا فالنموذج السريع اختيار جيد هناك.

## 16. مرجع القيم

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

## 17. ختامًا

يميّز "يمكن ضبطه" في هذا الدليل بين ثلاثة مستويات:

1. **هل يقبله Yaori في `models.json`** (الفحص عند البدء)
2. **هل يضعه Yaori فعلًا في طلب API** (طريقة الإرسال إلى كل مزوّد)
3. **هل يقبل المزوّد / النموذج القيمة** (مواصفات API نفسها)

عند إضافة النماذج أو تغييرها، يسهّل الفصل بين هذه المستويات الثلاثة عزلَ أخطاء الإعداد.

## 18. نماذج توليد الصور (`imageModels`)

نماذج توليد الصور التي يمكن للشخصية أن تطلب منها صورة من داخل قولها ("صور PNG" في دليل المستخدم). وهي قائمة منفصلة عن نماذج المحادثة (`models`)، و**اختيارية**. يضم ملف models.json المضمّن 23 مُدخلًا من OpenAI وGoogle وxAI وMeta (الجدول أدناه). تختار الشخصية واحدًا منها بوصفه "نموذج الصور" الخاص بها في محرّر Heaven's Door أو في الإنشاء عبر Gold Experience، ضمن تفاصيل نموذج الذكاء الاصطناعي (الصف الذي يلي نموذج Embedding) (`imageModel` في البطاقة؛ ومع "(لا شيء)" لا تصنع صورًا). الافتراضي للشخصية الجديدة هو **أول** مُدخل في هذه القائمة يكون `provider` الخاص به هو `provider` نموذج الذكاء الاصطناعي الخاص بها (القائمة المضمّنة مرتبة من الأحدث؛ وحين تضيف مُدخلات، ضع أولًا ما تريده افتراضيًا). وإن لم يوجد مُدخل لذلك `provider` (Anthropic، وSakana)، أو لم يُعرض شيء لعدم وجود مفتاح، فلا يُختار شيء. ونموذج الصور المختار في تفاصيل إعدادات Akane Chat يدخل في `defaultImageModel` ضمن `config/settings.json` الخاص بـ IC-Source، وتبدأ به الشخصيات الجديدة (ويُسلَّم عبر "ضبط لكل الشخصيات" أيضًا). والمعرّف المختار غير الموجود في هذه القائمة خطأ عند بدء تلك الشخصية.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| الحقل | إلزامي | النوع / النطاق | الافتراضي |
|---|---|---|---|
| `id` | نعم | حروف وأرقام و`.` `_` `-`، من 1 إلى 80 حرفًا، فريد (له نطاق أسماء خاص، منفصل عن `id` نماذج المحادثة) | — |
| `label` | نعم | من 1 إلى 120 حرفًا (الاسم المعروض على الشاشة) | — |
| `provider` | نعم | `openai` / `google` / `xai` / `meta` / `local` / `router` (نموذج صور تابع للموجّه المتوافق مع OpenAI؛ تكتبه نافذة الموجّه) | — |
| `model` | نعم | من 1 إلى 160 حرفًا؛ اسم النموذج المرسل إلى الخدمة | — |
| `apiKeyEnv` | لا | `^[A-Z][A-Z0-9_]{1,79}$`؛ وللمحلي يُرسل رمزَ Bearer فقط إذا كُتب | openai `OPENAI_API_KEY`، وgoogle `GEMINI_API_KEY`، وxai `XAI_API_KEY`، وmeta `META_API_KEY`، وrouter `ROUTER_API_KEY`، والمحلي لا شيء |
| `baseUrl` | إلزامي للمحلي وrouter، وغير مسموح لـ google | عنوان `/v1` المتوافق مع OpenAI (http أو https؛ تُحذف `/` اللاحقة) | openai `https://api.openai.com/v1`، وxai `https://api.x.ai/v1`، وmeta `https://api.meta.ai/v1` |
| `size` | لا | `WIDTHxHEIGHT` (كلٌّ من 64 إلى 2048، مثل `1024x1024`؛ وضمن مساحة `bestSize` حين يُضبط، كلٌّ من 64 إلى 4096) | `1024x1024` |
| `bestSize` | لا (`local` فقط) | `WIDTHxHEIGHT` (كلٌّ من 64 إلى 4096): الحجم الذي يُجيده نموذجه (ما يذكره خادم الصور في `/health`، ويملؤه "التحقق من الاتصال" في شاشة الإعدادات؛ ويمكن كتابته يدويًا). أكبر حجم يُرسم؛ ولا تعرض شاشات الإعدادات حجمًا أكبر | لا شيء (كل ضلع حتى 2048) |
| `promptStyle` | لا | `danbooru-tags` (يقرأ وسوم Danbooru بالإنجليزية) أو `tags-and-text` (وسوم وجمل)؛ تكتب الشخصية وصف الصورة على هذا النحو (لنماذج كتالوج خادم الصور يملؤه "التحقق من الاتصال") | (لا شيء: جمل) |
| `comment` | لا | متى يُستخدم النموذج ("لصور بأسلوب الأنمي"، "للصور الفوتوغرافية" وما شابه). سطر واحد، 200 حرف على الأكثر. حين ترسم الشخصية، تختار به من بين نموذج الصور الخاص بنموذج الذكاء الاصطناعي لديها ونماذج الصور الاحتياطية (ويُكتب في [الإعدادات التفصيلية] لنموذج الصور) | (لا شيء: يُختار حسب اسم النموذج) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | لا | عدد صحيح 1 أو أكثر، بلا حد أعلى؛ أطول انتظار لصورة واحدة | 1800 (المحلي: 7200) |
| `pricing` | لا | بالدولار الأمريكي لكل مليون رمز (`usdPer1MTokens`: نص داخل، وصورة خارجة؛ "pricing" أدناه)، لحساب التكلفة في ملف CSV الخاص بالاستخدام في AI Model Activity (لا شيء لـ xAI وMeta، إذ تُسعَّر بالصورة) | لا شيء (بلا تكلفة) |
| `referenceStrength` | لا (`local` فقط) | أكبر من 0، و1 على الأكثر: مقدار ما يُعاد رسمه من صورة مرجعية يُرسم فوقها (`strength` لدى خادم الصور؛ ليس للنموذج السحابي) | لا شيء (القيمة الخاصة بخادم الصور 0.7) |
| `drawing` | لا (`local` فقط) | طريقة الرسم (جزء خادم الصور في [التفاصيل] لنموذج الذكاء الاصطناعي): `steps` (1–150)، و`cfgScale` (0–30)، و`seed` (عدد صحيح، 0 أو أكثر؛ عند الغياب: صورة مختلفة في كل مرة)، و`negativePrompt` (بأي طول). كلٌّ منها اختياري؛ وعند الغياب: قيم خادم الصور نفسه. يغيّرها [🎨] في الدردشة لصورة واحدة | لا شيء |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| المعرّف | التسمية | provider | اسم النموذج المرسل |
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

لكلها `size` `1024x1024` و`timeoutSeconds` 1800. وكما في نماذج المحادثة، **لا تُعرض إلا المُدخلات التي يوجد مفتاح API الخاص بها في `.env` (أو في البيئة)** (لا يُعرض مزوّد ضمن `disabledProviders`؛ ويحتاج المحلي إلى `baseUrl` الخاص به).

طريقة الاستدعاء (`src/image-generation.ts`):
- `openai` و`local`: `POST {baseUrl}/images/generations` (هيئة Images API من OpenAI: `model`، `prompt`، `n: 1`، `size`؛ `output_format: "png"`؛ ويحصل المحلي معها على `response_format: "b64_json"`). يؤخذ `data[0].b64_json` من الإجابة بوصفه PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`، `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`، الترويسة `x-goog-api-key`). يؤخذ `output_image.data` من الإجابة بوصفه PNG. ويُرسل `size` على هيئة نسبة أبعاد (الأقرب من 1:1، و3:2، و2:3، و16:9، و9:16، و4:3، و3:4 وغيرها) ودقة (`1K` حتى ضلع طويل يبلغ 1024، و`2K` فوق ذلك).
- `xai`: `POST {baseUrl}/images/generations` (`model`، `prompt`، `n: 1`، `aspect_ratio`، `resolution` (`1k`/`2k`)، `response_format: "b64_json"`). يجيب xAI بصورة JPEG، يفك المنتج ترميزها بنفسه إلى PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` الخاص بـ OpenAI (`/images/edits` مع الصور المرجعية) عند `baseUrl` الخاص بالمُدخل، أي عنوان الموجّه، بمفتاح ذلك الموجّه (`apiKeyEnv` الخاص بالمُدخل؛ و`ROUTER_API_KEY` للموجّه الأول). يحصل أحد نماذج الصور GPT من OpenAI (اسم يحوي `gpt-image` أو `chatgpt-image`، ولو بعد بادئة كما في `openai/gpt-image-2`) على `output_format: "png"`، وأي نموذج آخر على `response_format: "b64_json"` (يُطلب منه الرد بـ base64؛ ولا تُقرأ الصورة المُعادة رابطًا). لا `bestSize` ولا `referenceStrength` ولا `drawing`. يُفحص ويُحفظ في نافذة الموجّه (دليل المستخدم، "موجّه متوافق مع OpenAI").
- الصور المرجعية (تلك المعطاة لشخصية توليد الصور، وتلك التي تعطيها شخصية؛ حتى 3، بصيغة PNG أو JPEG): `openai` و`local` `POST {baseUrl}/images/edits` (JSON، `images: [{ image_url: <data URL> }]`؛ `openai` مع `size` `auto`، و`local` بدون `size`: يرسم خادم الصور بشكل الصورة الأولى). `google`: بعد نص `input`، `{ type: "image", mime_type, data }` لكل صورة، بلا `aspect_ratio` (شكل الصورة الأولى). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` لصورة واحدة، و`images` لأكثر؛ بلا `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON، `images: [{ image_url: <data URL> }]`؛ بلا `size` حين لا يُضبط: شكل الصورة الأولى).
- الإجابة التي ليست PNG ولا JPEG، وصورة JPEG التي يتعذر قراءتها، والانتظار الذي يتجاوز `timeoutSeconds` (لخادم صور محلي: حين لا يتقدم شيء طوال هذه المدة؛ ولا يُحتسب الانتظار في طابوره، ولا تُقطع الصورة التي تتواصل خطواتها؛ والخادم المتوقف أو الذي يتعذر الوصول إليه ينهي الاستدعاء دون انتظار هذه المدة)، وخطأ HTTP، كلها إخفاق لتلك الصورة (يُقال القول بدونها ويسجّل سجل العملية `image.failed`؛ ولا يُجرَّب نموذج آخر). يُقرأ مفتاح API من `.env` بالترتيب نفسه كما في نماذج المحادثة (`apiKeyEnv`).
- تحمل صورة PNG المولَّدة ملاحظة بأن نموذج صور صنعها (tEXt `Software` و`Comment`).

إعداد خادم صور محلي موصوف في "إعداد الخوادم المحلية" في دليل المستخدم ("إضافة نماذج ذكاء اصطناعي محلية"). الخادم الذي أُعدّ مرة يُسجَّل في Yaori، كسائر نماذج LLM المحلية، في **تفاصيل نموذج الذكاء الاصطناعي** (تكتب تفاصيل الإعدادات هذا الملف الخاص بـ IC-Source؛ ويكتب "تعديل" الشخصية وHeaven's Door طلبًا يُطبّق عند البدء التالي لتلك الشخصية). تحت نموذج Embedding، في "خادم الصور (محلي)": اكتب العنوان (`http://<server>:8070/v1`) واضغط "التحقق من الاتصال"، فيملأ اسم النموذج (ويُكتب الحجم، حتى الحجم الذي يُجيده النموذج، `bestSize`). وكتابة مُدخل `local` في هذا الملف يدويًا تصلح أيضًا. عنوان خادم الصور لحاسوب فيه موازن الحمل هو `http://<server>:11434/yaori-images/v1` (عبر موازن الحمل)؛ ويُدخل [التحقق من الاتصال] في "إضافة نماذج ذكاء اصطناعي محلية" العنوان المناسب للحاسوب.

## pricing

الحقل `pricing` ملك للمنتج (لا يعدّله المستخدم). يضبط التحديث `pricing` لمُدخل models.json المثبّت ذي المعرّف نفسه على قيمة المنتج (ويُزال حين لا يحمله مُدخل المنتج؛ وكذلك `selectable`، 4.8؛ ويبقى باقي المُدخل ملكًا للمستخدم). تنتهي قائمة الأسعار المضمّنة بفترة مسعّرة بلا نهاية (العرض الترويجي وحده لا يترك سعرًا بعد انتهائه؛ ويراقب ذلك اختبار). والسعر الذي انتهت كل فتراته يعرض آخر سعر له في القوائم المنسدلة.

السعر المعروض في القوائم المنسدلة لنماذج الذكاء الاصطناعي. اكتب أحدهما أو كليهما (أي اسم آخر يوقف البدء).

- `usdPer1MTokens`: الدفع حسب الاستخدام، بالدولار الأمريكي لكل مليون رمز. مصفوفة من الفترات (من 1 إلى 8). لكل فترة `input` و`output` (رقمان 0 أو أكثر؛ كلاهما أو لا شيء) و`until` (وقت انتهاء الفترة؛ ISO 8601). الفترة الأخيرة وحدها ليس لها `until`. تُعرض أول فترة تشمل الوقت الحالي. والفترة التي ليس فيها `input` و`output` لا تعرض سعرًا (مثل عرض ترويجي يُحتسب بسعر النموذج الأساسي).
- `subscriptionUsdPerMonth`: سعر ثابت (اشتراك)، النطاق الشهري `[least, most]` (بالدولار الأمريكي، least ≤ most).
- `usdPerImage` (نموذج صور): السعر لكل صورة، `[least, most]` بالدولار الأمريكي (حسب الجودة؛ مثل xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

مثال: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

تعرض القائمة المنسدلة "الاسم - مدخلات $x / مخرجات $y" (الدفع حسب الاستخدام) أو "الاسم - شهريًا $a – $b" (سعر ثابت)؛ والنموذج الذي ليس له سعر يعرض "الاسم - السعر غير معروف"، ونماذج الموجّه والنماذج المحلية تعرض اسمها فقط (عقدا Sakana: "الاسم - الدفع حسب الاستخدام"، و"الاسم - اشتراك"). وتقبل `imageModels` و`embeddingModels` الحقل `pricing` أيضًا (`usdPer1MTokens` فقط): لا يُعرض في القوائم المنسدلة، ويُستخدم لـ `paygCostUsd` في ملف CSV الخاص بالاستخدام في AI Model Activity (ونموذج السعر الثابت يُسعَّر كنموذج الدفع حسب الاستخدام من الصانع نفسه وبالاسم نفسه).

## visionLimits

أكبر صورة تُعطى لنموذج يرى الصور (`vision: true`). الصورة الأكبر تُصغَّر كاملةً مع الحفاظ على شكلها (لا تُقصّ أبدًا؛ بمتوسط المساحة، فتبقى الخطوط الرفيعة والحروف الصغيرة). والصورة التي تقع ضمن الحدود تُعطى بالبايتات التي أُرسلت. اكتب واحدًا أو أكثر.

- `maxSide`: أطول ضلع (بالبكسل، من 64 إلى 65535).
- `patchSide` و`maxPatches`: أكبر عدد من المربعات التي ضلعها `patchSide` بكسل تغطي الصورة (⌈width/patchSide⌉ × ⌈height/patchSide⌉). يُكتبان معًا (من 1 إلى 1024، ومن 1 إلى 10000000).
- `maxBytes`: أكبر عدد من بايتات ملف PNG (من 65536 إلى 1000000000). وحيث يحدّ الصانع نص base64، اكتب 3/4 منه.

القيم المضمّنة (تم التحقق منها في وثائق كل صانع في 2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6 وOpus 4.5 وSonnet 4.6، بالدقة القياسية، `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`)، وOpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`)، وGoogle `{maxSide: 3072, maxBytes: 14000000}`، وxAI `{maxBytes: 20971520}`، والمحلي `{maxSide: 2048}`.
