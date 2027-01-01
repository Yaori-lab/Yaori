# `models.json` सेटिंग मैनुअल

लागू संस्करण: Yaori (अस्थायी नाम), पूर्व नाम AkaneChat, v0.9.101.1

## 0. शुरू करने से पहले: स्क्रीन का उपयोग करें

> **बुनियादी सेटिंग्स उत्पाद की स्क्रीन से ही की जा सकती हैं (1.1)। हम स्क्रीन से सेटिंग करने की सलाह देते हैं।**
>
> **`models.json` में गलत सेटिंग करने से उत्पाद त्रुटि के कारण शुरू न हो सकता है (जैसे, वह पात्र शुरू नहीं होता)।**

यह दस्तावेज़ बताता है कि `config\models.json` में क्या सेट किया जा सकता है, Yaori कौन-से मान स्वीकार करता है, हर प्रोवाइडर और मॉडल के लिए असल में कौन-से पैरामीटर भेजे जाते हैं, और फ़ॉलबैक तथा API कुंजियाँ कैसे तय होती हैं।

> महत्वपूर्ण: जो मान `models.json` स्वीकार करता है, ज़रूरी नहीं कि API भी उसे स्वीकार करे। साझा सेटिंग्स कई प्रोवाइडरों का एक सुपरसेट हैं, इसलिए हर प्रोवाइडर और मॉडल की सीमाएँ हमेशा जाँचें।

## 1. फ़ाइल कहाँ है और बदलाव कब लागू होते हैं

**हर पात्र** की अपनी फ़ाइल होती है (यह Akane Chat की सेटिंग नहीं है)।

| फ़ाइल | भूमिका |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | वह पात्र असल में जो इस्तेमाल करता है |
| `independent-character-source\config\models.json` (IC-Source) | नए पात्रों का टेम्पलेट; Akane Chat का "डिफ़ॉल्ट AI मॉडल" भी इसी में से चुना जाता है |

- पात्र इसे शुरू होते समय पढ़ता है। संपादन के बाद **उस पात्र को फिर से शुरू करें** (`stop-all.cmd` → `start-all.cmd` भी चलेगा)।
- सभी पात्रों को एक जैसा बदलने के लिए IC-Source और हर पात्र की फ़ाइल संपादित करें।
- फ़ाइल की कड़ी जाँच होती है। कोई अनजान फ़ील्ड या सीमा से बाहर का मान उस पात्र को शुरू होने से रोकता है (त्रुटि `console.txt` में और "हाल की त्रुटियाँ" में दिखती है)।
- अपडेट टूल (deploy) रिलीज़ के `models.json` को मिलाता है, आपके इंस्टॉल किए मान और आपके जोड़े मॉडल बनाए रखते हुए।
  - `models` सूची: जिस मॉडल को रिलीज़ भी साथ लाती है, उसके आपके मान और उस मॉडल में आपकी जोड़ी कुंजियाँ (जैसे `temperature`) जैसी हैं वैसी रहती हैं, और केवल रिलीज़ में नई कुंजियाँ जोड़ी जाती हैं; कुछ हटाया या बदला नहीं जाता। आपके जोड़े मॉडल बने रहते हैं। रिलीज़ में नए मॉडल जोड़े जाते हैं (नए AI मॉडल अक्सर आते हैं, इसलिए हर रिलीज़ नए मॉडलों वाला `models.json` साथ लाती है)।
  - `models` सूची के अलावा सब कुछ (`disabledProviders`, Embedding आदि): जो कुंजियाँ रिलीज़ में अब नहीं हैं वे हटा दी जाती हैं, नई कुंजियाँ जोड़ी जाती हैं। मिलाने के बाद कोई मरम्मत नहीं होती और बदले हुए साथ आए मान फिर से नहीं लिखे जाते। अगर ऐसे प्रोवाइडर, फ़ील्ड या मॉडल बचे रहें जिन्हें रिलीज़ अब समर्थित नहीं करती, तो अपडेट प्रोग्राम बदलने से पहले रुक जाता है और कारण दिखाता है (कुछ नहीं बदलता); `models.json` ठीक करें, फिर दोबारा अपडेट करें।

### 1.1 स्क्रीन पर संपादन

हाथ से संपादन करने से पात्र शुरू होने से रुक सकता है, इसलिए Akane Chat की सेटिंग्स से इसे संपादित किया जा सकता है।

- "डिफ़ॉल्ट AI मॉडल" के पास **विस्तृत सेटिंग्स**: IC-Source (नए पात्रों का टेम्पलेट) में डिफ़ॉल्ट AI मॉडल की प्रविष्टि संपादित करता है। "सभी पात्रों पर लागू करें" ये सेटिंग्स हर पात्र को भी देता है, जो **उसके अगली बार शुरू होने से** इस्तेमाल होती हैं।
- संपादित किए जा सकने वाले: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`।
- **केवल वे मान दिखाए जाते हैं जिन्हें मॉडल अनुमति देता है (5. से 8. के नियम) और जो असल में भेजे जाते हैं।** सहेजना तभी होता है जब पूरी फ़ाइल वही जाँच पास करे जो पात्र के शुरू होने पर होती है (नहीं तो कारण दिखाया जाता है और फ़ाइल नहीं बदलती)।
- Akane Chat के पात्र "संपादित करें" में **विस्तृत सेटिंग्स**: उस पात्र के अपने `models.json` में चुने हुए मॉडल की प्रविष्टि संपादित करता है। पात्र इसे खुद सहेजता है, जो **उसके अगली बार शुरू होने से** इस्तेमाल होती है (चलते समय वह `models.json` नहीं लिखता; सेटिंग्स उसके फ़ोल्डर में `character-pending-model-entry.json` में प्रतीक्षा करती हैं — कई मॉडल प्रतीक्षा कर सकते हैं, जिन्हें अगली बार शुरू होने पर एक साथ जाँचा और लागू किया जाता है)।
- **Aux मॉडल की विस्तृत सेटिंग्स**: डायलॉग में Aux मॉडल के दाईं ओर का बटन उस Aux मॉडल की प्रविष्टि भी संपादित करता है। जो मॉडल पात्र का AI मॉडल नहीं बन सकते (`selectable: false`), उन्हें Aux मॉडल के रूप में चुना जा सकता है। डिफ़ॉल्ट AI मॉडल का "सभी पात्रों पर लागू करें" उसके साथ Aux मॉडल की सेटिंग्स भी देता है।
- Heaven's Door के एडिटर में **विस्तृत सेटिंग्स**: Akane Chat के पात्र "संपादित करें" जैसा ही (किताब बना दिए गए पात्र के लिए सहेजी गई सेटिंग उस अनुरोध में जाती है जो उसके अगली बार शुरू होने पर लागू होता है; Heaven's Door `models.json` नहीं लिखता)।
- "पात्र जोड़ें" में **विस्तृत सेटिंग्स**: टेम्पलेट (IC-Source) की सेटिंग्स से शुरू होता है; सहेजी गई सेटिंग्स स्क्रीन रखती है और वे बनाने के साथ जाती हैं (नए पात्र के अनुरोध के रूप में रखी जाती हैं, उसके पहली बार शुरू होने पर लागू)। टेम्पलेट का `models.json` नहीं बदलता।

## 2. कुल संरचना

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

| फ़ील्ड | प्रकार | अर्थ |
|---|---|---|
| `version` | number | केवल `1` |
| `disabledProviders` | string[] | पूरी तरह बंद किए गए प्रोवाइडर (वैकल्पिक) |
| `embeddingModels` | object[] | Embedding मॉडलों की सूची (आवश्यक; → 9.) |
| `imageModels` | object[] | इमेज जनरेशन मॉडलों की सूची (वैकल्पिक; → 18.) |
| `models` | object[] | बातचीत के लिए इस्तेमाल होने वाले मॉडल |

## 3. `disabledProviders`

ये ग्यारह मान स्वीकार किए जाते हैं (`local` लोकल LLM है, `router` OpenAI-संगत राउटर)।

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

उदाहरण:

```json
"disabledProviders": ["sakana", "xai"]
```

बंद किए गए प्रोवाइडर के मॉडल:

- पात्र के AI मॉडल के रूप में या Akane Chat के "डिफ़ॉल्ट AI मॉडल" के रूप में नहीं दिखाए जाते;
- बातचीत के फ़ॉलबैक और आंतरिक संज्ञान (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...) से बाहर रखे जाते हैं;
- किसी भी अनुरोध से पहले छोड़ दिए जाते हैं, इसलिए कोई प्रतीक्षा नहीं होती।

मॉडल की परिभाषाएँ खुद बनी रहती हैं।

## 4. मॉडल के फ़ील्ड

केवल ये 25 फ़ील्ड स्वीकार किए जाते हैं। कोई भी दूसरा फ़ील्ड (`thinkingLevel` समेत) त्रुटि है।

| फ़ील्ड | आवश्यक | प्रकार / सीमा | डिफ़ॉल्ट |
|---|---|---|---|
| `id` | हाँ | 1–80 अक्षर, अंक, `.` `_` `-`; अद्वितीय | — |
| `label` | हाँ | 1–120 वर्ण | — |
| `provider` | हाँ | 3. के आठ में से एक | — |
| `apiModel` | हाँ | 1–160 वर्ण | — |
| `auxModel` | हाँ | उसी प्रोवाइडर के किसी मॉडल का `id` | — |
| `deliberationModel` | नहीं | उसी प्रोवाइडर के किसी मॉडल का `id` (मन की बैठक के बाद जवाब लिखने वाला मॉडल; केवल एक स्तर; → 4.5; साथ आने वाले OpenAI, Anthropic, Meta, xAI और DeepSeek के AI मॉडल अपनी कंपनी का सबसे ऊँचा मॉडल लिखते हैं) | वही AI मॉडल |
| `apiKeyEnv` | Sakana और local को छोड़कर हाँ | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (इसके बिना भी कॉल होता है) |
| `fallback` | हाँ | मॉडल `id` की सरणी (ख़ाली हो सकती है) | — |
| `selectable` | नहीं | true / false | true |
| `defaultCharacterModel` | नहीं | true / false | नहीं |
| `maxTokens` | नहीं | पूर्णांक 512–131072 | 8192 |
| `contextWindowTokens` | नहीं | पूर्णांक 2048–2000000 | बजट के लिए 65536 |
| `vision` | नहीं | केवल `true`। मॉडल चित्र देखता है: USER के सबसे नए PNG उसे दिए जाते हैं (किसी भी प्रोवाइडर के मॉडल के लिए; मॉडल चित्र संभालता है या नहीं, यह आप जाँचकर लिखते हैं; चित्र पढ़ने वाले साथ आए मॉडलों (हर Sakana मॉडल और Muse Spark 1.2 और 1.3 समेत) के लिए चालू, विस्तृत सेटिंग्स में "चित्र देखना (vision)" से बदला जाता है) | नहीं (वह नहीं देखता) |
| `visionLimits` | नहीं | दिया जाने वाला सबसे बड़ा चित्र (नीचे "visionLimits"); `vision` बंद रहते हुए इस्तेमाल नहीं होता | नहीं (चित्र जैसा है वैसा जाता है; डिकोडर की भी कोई सीमा नहीं) |
| `idleTimeoutSeconds` | नहीं | 1 या अधिक का पूर्णांक, कोई ऊपरी सीमा नहीं | 900 |
| `temperature` | नहीं | संख्या 0–2 | नहीं |
| `reasoning` | नहीं | `{ "enabled": bool, "effort": … }` | नहीं |
| `verbosity` | नहीं | low / medium / high (केवल GPT 6 Sol) | नहीं |
| `embedding` | नहीं | `embeddingModels` के `id` की सरणी (→ 9.; साथ आए OpenAI और Google AI मॉडल `auxModel` के बगल में अपनी कंपनी का 1536 वाला मॉडल लिखते हैं; बाकी में यह नहीं होता, उनका डिफ़ॉल्ट कुंजियों और पंजीकृत लोकल सर्वरों पर निर्भर करता है) | डिफ़ॉल्ट (9.) |
| `baseUrl` | केवल local, नहीं | OpenAI-संगत सर्वर का /v1 URL (→ 7.15) | नहीं (पंजीकृत नहीं) |
| `searchUrl` | केवल local, नहीं | वेब सर्च के लिए SearXNG का URL (→ 7.15) | नहीं (API कुंजी "Brave Search" हो तो उससे सर्च करता है, नहीं तो सर्च नहीं) |
| `imageModel` | नहीं | `imageModels` का एक `id` (इस AI मॉडल के सेट का इमेज मॉडल; साथ आए OpenAI, Google और xAI AI मॉडल `auxModel` के बगल में अपनी कंपनी का पहला लिखते हैं) | `imageModels` में उसी `provider` वाला पहला (local: पहला लोकल इमेज सर्वर; कोई नहीं: वह चित्र नहीं बनाता) |
| `pricing` | नहीं | पुल-डाउन में दिखने वाला मूल्य (नीचे "pricing")। इसके बिना "कीमत अज्ञात" दिखता है |
| `capabilities` | नहीं | मॉडल क्या लेता है (सोचने के स्तर, सोचना चालू या बंद, `temperature`, `verbosity`); लिखा हो तो उत्पाद की अपनी तालिका की जगह इसका उपयोग होता है (→ 7.19) | कोई नहीं (उत्पाद की तालिका) |
| `imageFallback` | नहीं | `imageModels` के `id` की सरणी (जब इमेज मॉडल चित्र नहीं बना पाता तब ऊपर से आज़माए जाने वाले इमेज मॉडल; हर `id` एक बार; ख़ाली सरणी का मतलब कोई फ़ॉलबैक नहीं; बिना API कुंजी वाला क्लाउड मॉडल और बिना URL वाला लोकल मॉडल छोड़ दिया जाता है; हटाया गया लोकल इमेज सर्वर सरणी से निकल जाता है) | डिफ़ॉल्ट क्रम: हर लोकल इमेज सर्वर (`imageModels` के क्रम में), फिर OpenAI, Google, xAI और Meta के `imageModels` में पहला (सबसे नया) |
| `custom` | नहीं | `true` (और कुछ नहीं)। विस्तृत सेटिंग्स में दूसरे नाम से सहेजा गया कस्टम AI मॉडल; इसका `label` किसी दूसरे AI मॉडल का नहीं होता; इसे हटाया जा सकता है | नहीं |

### 4.1 `id`

Yaori की अपनी मॉडल ID। इसका इस्तेमाल पात्र कार्ड के `model`, `fallback`, `auxModel`, "डिफ़ॉल्ट AI मॉडल", लॉग और AI Model Activity में होता है।

`id` API को भेजा जाने वाला मॉडल नाम नहीं है: `"id": "namazu"` के साथ `"apiModel": "sakana-namazu"` ठीक है। एक ही `apiModel` कई `id` के तहत पंजीकृत हो सकता है (जैसे एक ही Fugu, सब्सक्रिप्शन API कुंजी के लिए `fugu` और उपयोग-आधारित भुगतान API कुंजी के लिए `fugu-payg`)।

जब आप कोई `id` बदलें, तो उसे संदर्भित करने वाले पात्र कार्डों का `model` और दूसरे मॉडलों के `fallback` और `auxModel` भी बदलें।

### 4.2 `label`

स्क्रीन पर और लॉग में दिखने वाला नाम। इसका API पर कोई असर नहीं होता। कई मॉडलों का एक ही लेबल हो सकता है।

### 4.3 `provider`

कौन-सी API व्यवस्था इस्तेमाल होती है। यह सिर्फ़ एक लेबल नहीं है: यह एंडपॉइंट, अनुरोध का फ़ॉर्मैट, मानक API कुंजी का नाम, रीज़निंग कैसे भेजी जाती है और वेब सर्च कैसे काम करता है, यह तय करता है।

इसलिए केवल `models.json` से कोई अनजान प्रोवाइडर या मनमाना एंडपॉइंट (URL) नहीं जोड़ा जा सकता।

| provider | एंडपॉइंट |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (वेब सर्च करते समय `/v1/responses`) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (लोकल LLM; URL प्रविष्टि का `baseUrl` है; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (OpenAI-संगत राउटर; URL प्रविष्टि का `baseUrl` (राउटर का) है, कुंजी उस राउटर की (पहला `ROUTER_API_KEY`, दूसरा `ROUTER_2_API_KEY` …: प्रविष्टि का `apiKeyEnv`); "API कुंजी / लोकल LLM सेटिंग्स" की "OpenAI-संगत राउटर" विंडो हर चुने हुए मॉडल के लिए एक कस्टम AI मॉडल लिखती है; `searchUrl` नहीं) |

### 4.4 `apiModel`

प्रोवाइडर की API को असल में भेजी जाने वाली मॉडल ID।

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

आधिकारिक मॉडल ID ग़लत हो तो सही API कुंजी होने पर भी `404 Model not found` या ऐसी ही त्रुटि आती है। मॉडल जोड़ते समय प्रोवाइडर की मॉडल सूची में असली API मॉडल ID जाँचें।

### 4.5 `auxModel`

हल्के आंतरिक संज्ञान के लिए Aux मॉडल का `id`। ये कार्य AI मॉडल नहीं, बल्कि `auxModel` इस्तेमाल करते हैं:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- यह **उसी प्रोवाइडर** का मॉडल होना चाहिए (नहीं तो त्रुटि)। कोई मॉडल खुद को भी लिख सकता है।
- केवल एक स्तर माना जाता है (`auxModel` का अपना `auxModel` इस्तेमाल नहीं होता)।
- Aux मॉडल का रास्ता Aux मॉडल का अपना `fallback` है।

### 4.6 `apiKeyEnv`

वह एनवायरनमेंट वेरिएबल जिसे यह मॉडल अपनी API कुंजी के लिए प्राथमिकता देता है। पहले एक बड़ा अक्षर, फिर बड़े अक्षर, अंक और `_` (2–80 वर्ण)।

| provider | मानक वेरिएबल |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (सब्सक्रिप्शन) / `NAMAZU_API_KEY` (उपयोग-आधारित भुगतान) |
| `router` | `ROUTER_API_KEY` (विंडो जो प्रविष्टियाँ लिखती है वे इसे `apiKeyEnv` में लिखती हैं; अगले राउटरों के `ROUTER_2_API_KEY` … हैं, और राउटर के मॉडल की कुंजी केवल उसी नाम से खोजी जाती है: दूसरे राउटर की कुंजी कभी इस्तेमाल नहीं होती) |

Akane Chat के मेनू में "API कुंजियाँ" के तहत दर्ज की गई API कुंजियाँ IC-Source और हर पात्र के `.env` में लिखी जाती हैं। Sakana की दो प्रविष्टियाँ हैं: सब्सक्रिप्शन (`SAKANA_API_KEY`) और उपयोग-आधारित भुगतान (`NAMAZU_API_KEY`)।

**खोज का क्रम** उपयोग गाइड के "API कुंजी सेट करना" वाला ही है (केवल ये चार चरण): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_मानक नाम → 4. मानक नाम (हर नाम एक बार)। `chara-1` ID वाले पात्र के लिए (ID बड़े अक्षरों में बदली जाती है और `-` की जगह `_` होता है):

जब `apiKeyEnv` मानक नाम से अलग हो (जैसे `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

जब `apiKeyEnv` खुद मानक नाम हो, या छोड़ दिया गया हो (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana की उपयोग-आधारित भुगतान API कुंजी अलग है**: `"provider": "sakana"` और `"apiKeyEnv": "NAMAZU_API_KEY"` के साथ मानक नाम भी `NAMAZU_API_KEY` होता है, इसलिए केवल `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` खोजे जाते हैं, और सब्सक्रिप्शन वाली `SAKANA_API_KEY` **कभी** इस्तेमाल नहीं होती (इसलिए दूसरे अनुबंध पर कोई बिल नहीं बनता)। Sakana के किसी भी दूसरे `apiKeyEnv` के लिए मानक नाम `SAKANA_API_KEY` है।

केवल Sakana `apiKeyEnv` छोड़ सकता है (`SAKANA_API_KEY`)। किसी दूसरे प्रोवाइडर के लिए इसे छोड़ना पात्र, Akane Chat के "डिफ़ॉल्ट AI मॉडल", Heaven's Door और "पात्र जोड़ें" सभी में त्रुटि है (नाम प्रोवाइडर से अनुमान नहीं लगाया जाता)। ख़ाली मान और `PASTE_KEY_HERE` को कुंजी नहीं माना जाता।

जिस मॉडल के पास इस्तेमाल लायक API कुंजी नहीं है, वह कोई अनुरोध नहीं भेजता और तुरंत अगले फ़ॉलबैक पर चला जाता है।

### 4.7 `fallback`

पहला मॉडल इस्तेमाल न हो सके तब उसकी जगह इस्तेमाल होने वाले मॉडल, प्राथमिकता के क्रम में।

**फ़ॉलबैक केवल एक स्तर का है।** अगर A के `fallback` में B है और B के में C, तो A इस्तेमाल करने वाला पात्र कभी C तक नहीं पहुँचता।

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- हर ID `models` में मौजूद होनी चाहिए।
- एक से अधिक बार लिखी गई ID उतनी बार आज़माई जाती है जितनी बार लिखी गई है, लिखे गए क्रम में (दोहराव मिलाए नहीं जाते)। अक्सर विफल होने वाले मॉडल को लगातार कई बार लिखने से आगे बढ़ने से पहले उसे कुछ बार आज़माया जाता है (Gemini तीन बार विफल होकर चौथी या पाँचवीं कोशिश में जवाब दे सकता है)।
- जिस मॉडल का मुफ़्त इस्तेमाल AI सेवा आपकी API कुंजी से बिल्कुल नहीं करने देती, वह लगभग एक घंटे के लिए क्रम के अंत में चला जाता है। अगर वह पहला मॉडल है और उसका `auxModel` `fallback` में है, तो पहले `auxModel` आज़माया जाता है।
- `selectable: false` वाले मॉडल फ़ॉलबैक के लक्ष्य हो सकते हैं।
- `disabledProviders` के मॉडल भेजने से पहले हटा दिए जाते हैं।
- पहले मॉडल को खुद लिखने से रास्ते में उसे फिर से आज़माया जाता है (असल में एक पुनःप्रयास)।

आगे बढ़ने के मुख्य कारण:

- API कुंजी नहीं
- नेटवर्क विफलता; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- डेटा न आने की समय सीमा (`idleTimeoutSeconds`)
- टूटा हुआ या ख़ाली जवाब (पहले उसी मॉडल से तीन बार तक पुनःप्रयास; Gemini के लिए एक बार)

प्रोवाइडर की सुरक्षा नीति वाली रोक (HTTP 451 आदि) को बातचीत में किसी दूसरे मॉडल से टाला नहीं जाता। केवल ऐसी आंतरिक प्रोसेसिंग, जो कभी संदेश नहीं बनती, जैसे स्मृति बनाना, अगले मॉडल पर जाती है।

### 4.8 `selectable`

मॉडल पात्र के AI मॉडल के रूप में ("पात्र जोड़ें", Heaven's Door, Akane Chat का एडिटर) और "डिफ़ॉल्ट AI मॉडल" के रूप में दिखाया जाए या नहीं। छोड़ने पर `true` माना जाता है।

पुल-डाउन `models` के क्रम का पालन करते हैं (नामों का नहीं)। साथ आया models.json सूची के रूप में है (कंपनी के अनुसार, सबसे नए और सबसे ऊँचे पहले), न दिखाई जाने वाली प्रविष्टियाँ अपने समूह के पास। विस्तृत सेटिंग्स में बनाया गया कस्टम AI मॉडल उस मॉडल के ठीक बाद आता है जिससे वह बना था (उसी `provider`, `apiModel` और `apiKeyEnv` वाला पहला गैर-कस्टम मॉडल), बनाए जाने के क्रम में। `fugu-ultra` (Sakana Fugu Ultra) भी दिखाया जाता है।

`false` मॉडल को बंद नहीं करता: वह तब भी फ़ॉलबैक का लक्ष्य, `auxModel`, और उसे पहले से इस्तेमाल कर रहे पात्रों का मॉडल हो सकता है।

मॉडल तब दिखाया जाता है जब ये सब सही हों:

1. `selectable` `false` नहीं है
2. उसका प्रोवाइडर `disabledProviders` में नहीं है
3. उस पात्र (या IC-Source) के पास उसके लिए इस्तेमाल लायक API कुंजी है

### 4.9 `defaultCharacterModel` (नया)

नए पात्रों के शुरुआती AI मॉडल को चिह्नित करता है।

- जब Akane Chat की "डिफ़ॉल्ट AI मॉडल" सेटिंग चुनी गई हो और इस्तेमाल लायक हो, तो वही शुरुआती मॉडल है।
- नहीं तो, इस्तेमाल लायक मॉडलों में से `models.json` में सबसे पहले आने वाला प्रोवाइडर चुना जाता है, और उसका `defaultCharacterModel: true` वाला पहला मॉडल (वरना उसका पहला मॉडल) शुरुआती मॉडल होता है।

कई मॉडलों में `true` हो सकता है (उनका क्रम तय करता है)।

साथ आए चिह्न: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), Sakana के लिए Fugu Max (`fugu-max`, सब्सक्रिप्शन) और Fugu Max (`fugu-max-payg`, उपयोग-आधारित भुगतान), XAI Grok 4.7 (`grok-4.7`): हर API कुंजी के लिए एक। पात्र जोड़ते समय पहली मिली कुंजी के मॉडलों में से चुना जाता है (केवल Sakana की उपयोग-आधारित भुगतान कुंजी हो तो: Fugu Max)। अपडेट इंस्टॉल किए गए models.json के चिह्न नहीं बदलता।

### 4.10 `maxTokens`

एक जनरेशन के अधिकतम आउटपुट टोकन। पूर्णांक 512–131072, डिफ़ॉल्ट 8192। `contextWindowTokens` वाले मॉडल के लिए ऐसा मान अस्वीकार किया जाता है जो 1024 और जोड़ने पर `contextWindowTokens` तक पहुँच जाए (इनपुट के लिए कोई जगह नहीं बचेगी)।

यह कॉन्टेक्स्ट विंडो नहीं है। प्रोवाइडर की असली सीमा से ऊपर का मान उस सीमा से आगे नहीं जा सकता।

साथ आए मान (प्रोवाइडर के अनुसार, क्योंकि जो मॉडल सोचने को आउटपुट में गिनते हैं वे 8192 पर जवाब के बीच में कट सकते हैं):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

आपके अपने `models.json` के मान जैसे हैं वैसे रहते हैं (0.8 के उपयोगकर्ताओं का डेटा केवल माइग्रेशन टूल से बदलता है)।

### 4.11 `contextWindowTokens`

मॉडल की कॉन्टेक्स्ट विंडो, जिससे तय होता है कि Yaori कितना इनपुट (पात्र कार्ड, Active Context, Recent Episodic, LongMemory, ज्ञान, बातचीत) भरता है। यह API को नहीं भेजा जाता। पूर्णांक 2048–2000000।

- छोड़ने पर बजट के लिए **65536** टोकन माने जाते हैं।
- इनपुट बजट रास्ते के सबसे छोटे मॉडल के "सीमा का 80%" और "सीमा − आउटपुट सीमा − 1024" में से छोटा होता है।
- इसलिए असली से बड़ा मान फ़ॉलबैक मॉडल पर इनपुट को सीमा से बाहर कर सकता है। इनपुट बजट से ऊपर जाने पर भी पात्र बिना त्रुटि के बोलता है: पात्र कार्ड, नियम, Acquired Identity, जिससे बात की जा रही है वह व्यक्ति और नवीनतम संदेश हमेशा पूरे दिए जाते हैं, बातचीत और स्मृतियाँ जितनी समा सकें उतनी, और जो स्मृति न समाए उसे एक-एक रिकॉर्ड करके पूरी छोड़ दिया जाता है (उपयोग गाइड में "पात्र के संदेश लोकल LLM से")। बहुत छोटा मान स्मृतियों के लिए कम जगह छोड़ता है।

### 4.12 `idleTimeoutSeconds`

API से कुछ न आने के दौरान कितने सेकंड प्रतीक्षा करनी है। 1 या अधिक का पूर्णांक, कोई ऊपरी सीमा नहीं, डिफ़ॉल्ट 900 (टाइमर के 2147483 सेकंड से लंबा मान उतनी देर प्रतीक्षा करता है)। साथ आया मान 900 सेकंड है (Sakana Fugu Ultra 1800 सेकंड)। छोड़ दिए गए कॉल का पैसा और बिजली बेकार जाते हैं, इसलिए इसे बहुत छोटा न करें।

डेटा आने पर यह हर बार फिर से शुरू होता है, इसलिए यह **चुप्पी की सीमा** है, पूरे अनुरोध की सीमा नहीं। लंबे समय तक सोचने वाले मॉडल इसके बहुत छोटा होने पर आसानी से टाइमआउट हो जाते हैं।

लोकल AI मॉडल (`provider` `local`) के लिए अनुरोध का लोड बैलेंसर की कतार में बिताया समय नहीं गिना जाता, और रुका हुआ या पहुँच से बाहर सर्वर इतनी देर प्रतीक्षा किए बिना कॉल ख़त्म कर देता है (15 सेकंड तक कुछ न आए तो सर्वर से पूछा जाता है, और लगातार तीन सवालों का 5 सेकंड में जवाब न आए तो कॉल ख़त्म; कम से कम लगभग 40 सेकंड)। लोड बैलेंसर की अपनी 10 मिनट की सीमा पात्र के कॉल पर लागू नहीं होती, इसलिए 600 सेकंड से लंबा मान जैसा सेट है वैसा इस्तेमाल होता है।

## 5. `temperature`

```json
"temperature": 1
```

0 से 2 तक की संख्या लिखी जा सकती है, लेकिन **लिखा जा सकना और भेजा जाना अलग बातें हैं।**

| प्रोवाइडर / मॉडल | `temperature` |
|---|---|
| Meta (Muse Spark) | भेजा जाता है |
| GPT 6 Sol | केवल तब भेजा जाता है जब रीज़निंग असल में बंद हो (`effort: none`) |
| GPT 6.1 Sol | त्रुटि |
| दूसरे OpenAI | नहीं भेजा जाता |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | त्रुटि |
| दूसरे Anthropic | नहीं भेजा जाता |
| Grok 4.3, Grok 4.7 | त्रुटि |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | त्रुटि |
| Sakana | नहीं भेजा जाता |
| Gemini | नहीं भेजा जाता |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

दोनों वैकल्पिक हैं। `"reasoning": {}` का मतलब `reasoning` छोड़ देने जैसा ही है (कुछ निर्दिष्ट नहीं)।

- `enabled`: true / false
- `effort`: सात मानों `none` `minimal` `low` `medium` `high` `xhigh` `max` में से एक

**हर मॉडल सातों को स्वीकार नहीं करता।** 7. देखें।

## 7. मॉडल के अनुसार रीज़निंग

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (`minimal` नहीं)
- `enabled: false` को `effort: none` के रूप में भेजा जाता है। `effort` के बिना `enabled: true` का मतलब `medium` है। `reasoning` के बिना प्रोवाइडर का डिफ़ॉल्ट (medium) लागू होता है।
- `{ "enabled": false, "effort": "high" }` और `{ "enabled": true, "effort": "none" }` त्रुटियाँ हैं।
- `temperature` केवल `effort: none` के साथ भेजा जाता है।
- `verbosity` केवल इसी मॉडल के लिए काम करता है (8.)।

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (`none` या `minimal` नहीं)
- `enabled: false` और `temperature` त्रुटियाँ हैं।

### 7.3 दूसरे OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) और GPT 6 Astra केवल `effort` `low` `medium` `high` `xhigh` `max` लेते हैं (`none` और `minimal` त्रुटियाँ हैं); `temperature` और `enabled` त्रुटियाँ हैं।

सातों मान लिखे जा सकते हैं, लेकिन केवल `effort` भेजा जाता है, `"reasoning": { "effort": "..." }` के रूप में। `enabled` इस्तेमाल नहीं होता। मॉडल मान स्वीकार करता है या नहीं, यह मॉडल पर निर्भर है।

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- सोचना हमेशा चालू रहता है। `enabled: false` और `temperature` त्रुटियाँ हैं।
- `enabled: true` को Anthropic के adaptive thinking के रूप में भेजा जाता है, और `effort` को `output_config.effort` के रूप में।

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` त्रुटि है।
- `enabled: false` के साथ `between_tools` thinking इस्तेमाल होता है, और केवल `low` `medium` `high` की अनुमति है (`xhigh` और `max` त्रुटियाँ हैं)।

### 7.6 दूसरे Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` को `thinking.type` के रूप में (true: `adaptive`, false: `disabled`) और `effort` को `output_config.effort` के रूप में भेजा जाता है। मॉडल जिस संयोजन का समर्थन नहीं करता, उसे प्रोवाइडर अस्वीकार कर सकता है। आधिकारिक विनिर्देशों के अनुसार, शुरू होते समय यह जाँचा जाता है:

- Claude Fable 5.2 (साथ आया), Fable 5.1, Fable 5: adaptive thinking हमेशा चालू रहता है, इसलिए `enabled: false` त्रुटि है। `effort` `low` `medium` `high` `xhigh` `max` है। `temperature` त्रुटि है।
- Claude Opus 5: `effort` `xhigh` या `max` के साथ `enabled: false` त्रुटि है (API उस संयोजन के लिए 400 लौटाता है)।
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): साथ आए `models.json` में नहीं है (इसकी आधिकारिक सेवानिवृत्ति 2026-10-15 को या उसके बाद है)। अगर आप इसे अपने `models.json` में लिखते हैं, तो जाँच ये हैं: मैनुअल extended-thinking मॉडल (`budget_tokens` के साथ `thinking.type: "enabled"`), adaptive नहीं, और `output_config.effort` के बिना। thinking बजट लागू नहीं किया गया है, इसलिए `enabled: true` और `effort` त्रुटियाँ हैं (`enabled: false` या छोड़ा हुआ)। इसकी कॉन्टेक्स्ट विंडो 200K है।
- हल्की Claude Opus 4.8 प्रविष्टि `claude-opus-4-8-aux` (Claude Haiku 4.5 की जगह Claude 4.x का `auxModel`): सामान्य `claude-opus-4-8` वाला ही `apiModel`, `selectable: false` (पात्र के मॉडल के रूप में नहीं दिखाया जाता; यह बहिष्करण `models.json` का `selectable` है, कोड नहीं), `maxTokens` 8192 और `"reasoning": { "enabled": false, "effort": "low" }` (सोचना बंद, सबसे कम effort)। यह `claude-opus-4-8` और `claude-opus-4-7` का `auxModel` और `claude-haiku-5-5` का पहला `fallback` है। इसकी क़ीमत Opus 4.8 जैसी है ($5 / $25 प्रति MTok), इसलिए आंतरिक काम Haiku 4.5 ($1 / $5) से महँगा पड़ता है।

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: केवल `high` `xhigh` `max` (आधिकारिक: `high` और `xhigh`; `max` स्वीकार किया जाता है और `xhigh` माना जाता है; हर Fugu की जाँच एक ही तरह होती है)
- केवल `"reasoning": { "effort": "..." }` भेजा जाता है। `enabled` नहीं है; इसे लिखना त्रुटि है।

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- सोचना डिफ़ॉल्ट रूप से चालू है। इसे `enabled` (true / false) से बदला जाता है, जो `"chat_template_kwargs": { "thinking": true|false }` के रूप में भेजा जाता है। `effort` आधिकारिक विनिर्देश में नहीं है, इसलिए इसे लिखना त्रुटि है।
- `max_output_tokens` (`maxTokens`) में thinking टोकन शामिल हैं (आधिकारिक डिफ़ॉल्ट 65,536 है)। साथ आया `maxTokens` 32768 है (4.10)।
- कॉन्टेक्स्ट विंडो 256K है (साथ आया `contextWindowTokens` 256000 है)।
- जारी बातचीत: आधिकारिक विनिर्देश कहता है कि API stateless है और पिछले जवाब का `output` (किए गए वेब सर्च के `namazu_encrypted_content` समेत) बिना बदले अगले अनुरोध के `input` में जोड़ा जाता है। संदेश के लिए (कथन और ड्राफ़्ट का पुनर्लेखन; SpeechIntent या स्मृति बनाना नहीं), पात्र चैट का आख़िरी पूरा हुआ `output` मेमोरी में रखता है और उसे अगले संदेश अनुरोध के `input` के आगे रखता है। हर चैट के लिए केवल नवीनतम जवाब रखा जाता है, केवल उसी `apiModel` के लिए, और केवल जब तक पात्र की प्रोसेस चलती है (फ़ाइल में कुछ नहीं लिखा जाता; फिर से शुरू होने के बाद का पहला कथन इसके बिना शुरू होता है)। विफल अनुरोध रखे हुए आउटपुट को हटा देता है, और अगला अनुरोध साफ़ शुरू होता है। अधिकतम 64 चैट रखी जाती हैं (सबसे पुरानी पहले हटती है) और एक प्रविष्टि अधिकतम 2 MiB की होती है (उससे ऊपर लॉग में लिखा जाता है और दोहराया नहीं जाता)। Fugu और दूसरे प्रोवाइडर प्रभावित नहीं होते।

### 7.9 Gemini

इसे `thinkingConfig.thinkingLevel` के रूप में भेजा जाता है; स्वीकार किए जाने वाले मान मॉडल के अनुसार हैं (आधिकारिक thinking स्तर):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) साथ आए `models.json` में नहीं है (फ़ॉलबैक सूचियाँ Gemini 3.5 Flash-Lite लिखती हैं; इसका आधिकारिक बंद होना 2027-05-07 को या उसके बाद है)। अगर आप इसे अपने `models.json` में लिखते हैं, तो ऊपर की जाँच लागू होती है।

कुछ भी और (`none`, `xhigh`, `max`, या जहाँ समर्थित नहीं वहाँ `minimal`) शुरू होते समय की त्रुटि है। `effort` के बिना कोई `thinkingConfig` नहीं भेजा जाता और मॉडल का डिफ़ॉल्ट स्तर लागू होता है। `enabled` इस्तेमाल नहीं होता।

`thinkingLevel` नाम का कोई फ़ील्ड नहीं है (यह त्रुटि है)। `reasoning.effort` इस्तेमाल करें।

### 7.10 Meta (Muse Spark 1.3, 1.2)

- सामान्यतः Chat Completions, जिसमें `effort` को `reasoning_effort` के रूप में भेजा जाता है।
- वेब सर्च करते समय Responses, `"reasoning": { "effort": "..." }` के साथ। तब `none` की अनुमति नहीं है और `max` केवल Muse Spark 1.3 के साथ।
- `temperature` दोनों में भेजा जाता है। `enabled` इस्तेमाल नहीं होता।

`medium` मान्य है, लेकिन Yaori एक टर्न में मॉडल को कई बार कॉल करता है (SpeechIntent और संदेश, ...), इसलिए प्रतीक्षा जुड़ती जाती है। अगर जल्दी जवाब ज़रूरी हैं, तो `"reasoning": {}` (कुछ निर्दिष्ट नहीं) से शुरू करें और ज़रूरत पड़ने पर `low` आदि आज़माएँ।

### 7.11 xAI (Grok 4.3, Grok 4.7; एक नया प्रोवाइडर)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` और `temperature` त्रुटियाँ हैं।
- केवल `"reasoning": { "effort": "..." }` भेजा जाता है।

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (साथ आया: `low`)
- adaptive thinking डिफ़ॉल्ट रूप से चालू है। `enabled: false` और `temperature` त्रुटियाँ हैं।
- सोचना आउटपुट सीमा में गिना जाता है, इसलिए `maxTokens` 32768 है।
- यह Claude 5 और बाद के मॉडलों (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5) का `auxModel` है। जब यह इस्तेमाल न हो सके, तो इसका अपना `fallback` `claude-opus-4-8-aux` पर जाता है (7.6)।

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: केवल `low` `medium` `high` (`thinkingLevel` के रूप में भेजा जाता है)
- API `temperature` को अनदेखा करता है, इसलिए इसे लिखना त्रुटि है। `enabled` इस्तेमाल नहीं होता।
- `maxTokens` 32768 के साथ आता है (सोचना आउटपुट में गिना जाता है, इसलिए 8192 किसी जटिल जवाब को बीच में काट सकता है)।
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) भी ऐसा ही है, `effort` `low` `medium` `high` `xhigh` के साथ।
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) Hydrogen जैसा है।
- **Gemini Helium** (`apiModel: gemini-helium`) भी ऐसा ही है, `effort` `minimal` `low` `medium` `high` `xhigh` के साथ।

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (`none` नहीं; वेब सर्च करते समय भी `max`)
- इसका `temperature` समर्थन पुष्ट नहीं है, इसलिए इसे लिखना त्रुटि है।
- `"reasoning": {}` (मॉडल पर छोड़ा हुआ) के साथ आता है। इसकी लागत Muse Spark 1.3 की लगभग चार गुना है।
- **Muse Ember** (`apiModel: muse-ember-1.0`) भी ऐसा ही है (`effort` `minimal` से `max` तक, `none` नहीं, `temperature` त्रुटि)। effort के बिना API `max` पर सोचता है, इसलिए यह `"effort": "low"` के साथ आता है। Meta मॉडलों का Aux (`auxModel`) Muse Ember है (Muse Spark की क़ीमत का लगभग दसवाँ हिस्सा)।

### 7.15 लोकल LLM (`provider: local`)

- लोकल LLM पर भी संदेश मॉडल, और लोकल LLM के साथ भी वेब सर्च। OpenAI के Chat Completions की तरह जवाब देने वाला सर्वर (Ollama, llama.cpp का सर्वर, vLLM आदि) पात्र का AI मॉडल बन जाता है।
- `baseUrl`: सर्वर का /v1 URL (एक GPU पर साथ आया मॉडल, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`)। इसके बिना मॉडल पंजीकृत नहीं होता और बिना कॉल के छोड़ दिया जाता है (बिना API कुंजी वाले मॉडल की तरह)। पात्र का "संपादित करें" और Akane Chat की सेटिंग्स का डिफ़ॉल्ट AI मॉडल इसे "(URL सेट नहीं)" के साथ दिखाते हैं: इसे चुनें, फिर [विस्तृत सेटिंग्स] में URL दर्ज करें।
- `searchUrl`: वेब सर्च के लिए SearXNG का URL (`http://<address of that PC>:8888`)। लोकल LLM को सर्च टूल `web_search` तब मिलता है जब उसके पास सर्च करने की कोई जगह हो; जब वह इसे कॉल करता है, तो पात्र सर्च करके नतीजे लौटाता है (डिफ़ॉल्ट रूप से हर जवाब में 4 सर्च तक, जिसे पात्र के "संज्ञान / स्मृति" में "प्रति कथन खोजों की संख्या" से 1 से 20 तक बदला जा सकता है; जब और नतीजे मॉडल के संदर्भ (`contextWindowTokens`) में नहीं समाएँगे, तो सर्च वहीं रुकती है और जो मिला उसी से जवाब देता है; शीर्ष 5; स्रोत जवाब के बाद)। कहाँ सर्च होता है: `searchUrl` का SearXNG, या उसके बिना पात्र की API कुंजी "Brave Search (वेब सर्च)" (`BRAVE_SEARCH_API_KEY`) के साथ Brave Search API। दोनों न हों तो कोई सर्च नहीं। `setup-searxng` SearXNG इंस्टॉल करता है (json फ़ॉर्मैट चालू करके)।
- `apiKeyEnv`: वैकल्पिक, केवल उस सर्वर के लिए जो कुंजी माँगता है (इसके बिना `LOCAL_LLM_API_KEY` खोजा जाता है, और इसके बिना भी कॉल होता है)।
- `reasoning`: केवल `enabled`। `false` सोचना बंद करता है (`reasoning_effort: "none"` और `chat_template_kwargs.enable_thinking: false` भेजे जाते हैं)। `effort` त्रुटि है। `temperature` 0 से 2; `verbosity` त्रुटि है।
- दो साथ आते हैं (दोनों पंजीकृत नहीं): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) और `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`)। हर एक अपना Aux मॉडल है, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, और `fallback` में दूसरे मॉडलों की तरह हर प्रोवाइडर है (बिना कुंजी वाला छोड़ दिया जाता है; इसे क्लाउड से दूर रखने के लिए [विस्तृत सेटिंग्स] में फ़ॉलबैक हटाएँ)।
- Gemma 4 12B के दो: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) और उसका Aux `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`)। हर एक की [विस्तृत सेटिंग्स] में उसका URL जाता है। कई GPU बैलेंसर के एक URL से इस्तेमाल होते हैं (जब "लोकल AI मॉडल जोड़ें" ने इसे कई GPU पर सेट किया हो; `…:11434/v1`), इसलिए दोनों को एक ही URL मिलता है (अलग URL केवल तब जब Aux अपने अलग सर्वर पर चलता हो)।
- Qwen3.5 9B के दो: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) और उसका Aux `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`)। 11 से 12 GB वाले GPU के लिए। Gemma 4 12B की तरह इस्तेमाल होता है (`--multi-gpu` के साथ, दोनों के लिए बैलेंसर का एक URL)।
- इसे इस PC (या LAN के किसी दूसरे PC) पर इंस्टॉल करने के लिए, Yaori के सेटिंग्स पेज का "लोकल AI मॉडल जोड़ें" इस्तेमाल करें: एक GPU पर साथ आया मॉडल llama.cpp के llama-server पर चलता है (पोर्ट 8096, कॉन्टेक्स्ट लंबाई 32768); हर GPU पर रखा मॉडल और साथ न आया उम्मीदवार Ollama पर चलते हैं, जो कॉन्टेक्स्ट लंबाई बनाए रखता है (पोर्ट 11434, `OLLAMA_CONTEXT_LENGTH`, डिफ़ॉल्ट 32768)। किसी दूसरे मॉडल के लिए `apiModel` में उस मॉडल के नाम के साथ एक प्रविष्टि जोड़ें।

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Mistral AI के मॉडल। इन्हें `https://api.mistral.ai/v1/chat/completions` पर बुलाया जाता है, "API कुंजियाँ" की Mistral AI पंक्ति की कुंजी (`MISTRAL_API_KEY`) से। Mistral एक फ़्रांसीसी कंपनी है; बातचीत Mistral के सर्वरों पर जाती है।
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (साथ दिया: `medium`)। केवल `reasoning_effort` भेजा जाता है।
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (साथ दिया: `none`)। केवल `reasoning_effort` भेजा जाता है।
- `enabled` और `temperature` त्रुटि हैं।
- यह चित्र पढ़ता है (`vision: true`)। वेब खोज केवल तब, जब कैरेक्टर के पास Brave Search API कुंजी हो, लोकल LLM वाले उसी टूल (`web_search`) से।
- दो साथ दिए जाते हैं: `mistral-large-4` (इसका Aux मॉडल `mistral-small-4`, `contextWindowTokens` 1048576) और `mistral-small-4` (`apiModel: mistral-small-2603`; स्वयं अपना Aux मॉडल, `contextWindowTokens` 256000); दोनों का `maxTokens` 16384।

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- DeepSeek के मॉडल। इन्हें `https://api.deepseek.com/chat/completions` पर बुलाया जाता है, "API कुंजियाँ" की DeepSeek पंक्ति की कुंजी (`DEEPSEEK_API_KEY`) से। DeepSeek एक चीनी कंपनी है; बातचीत DeepSeek के सर्वरों पर जाती है।
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) और DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (साथ दिया: `high`; `none` सोचता नहीं)। केवल `reasoning_effort` भेजा जाता है।
- `enabled` और `temperature` त्रुटि हैं।
- Flash चित्र पढ़ता है (`vision: true`); Pro केवल पाठ। वेब खोज केवल तब, जब कैरेक्टर के पास Brave Search API कुंजी हो, लोकल LLM वाले उसी टूल (`web_search`) से।
- दो साथ दिए जाते हैं: `deepseek-v4-pro` (Aux मॉडल `deepseek-flash`) और `deepseek-flash` (स्वयं अपना Aux), `maxTokens` 16384, `contextWindowTokens` 1048576।

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Moonshot AI के Kimi मॉडल। इन्हें `https://api.moonshot.ai/v1/chat/completions` पर बुलाया जाता है, "API कुंजियाँ" की Moonshot AI Kimi पंक्ति की कुंजी (`MOONSHOT_API_KEY`) से। Moonshot AI एक चीनी कंपनी है; बातचीत Moonshot AI के सर्वरों पर जाती है।
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) हमेशा सोचता है। `effort`: `low` `high` `max` (साथ आता है: `high`)। केवल `reasoning_effort` भेजा जाता है।
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) भी हमेशा सोचता है। `effort`: `low` `medium` `high` `xhigh` `max` (साथ आता है: `high`)। यह दायरा उसकी प्रविष्टि के `capabilities` (7.19) में लिखा है।
- `enabled` और `temperature` लिखने पर त्रुटि है।
- दोनों चित्र पढ़ते हैं (`vision: true`)। वेब खोज केवल तब, जब कैरेक्टर के पास Brave Search API कुंजी हो, लोकल LLM वाले उसी टूल (`web_search`) से।
- दो साथ आते हैं: `kimi-k3.1-pro` और `kimi-k3.2-flash` (हर एक का Aux स्वयं), `maxTokens` 16384, `contextWindowTokens` 1048576।

### 7.19 मॉडल की प्रविष्टि जो बताती है कि वह क्या लेता है (`capabilities`)

- जिस नए मॉडल का नाम उत्पाद की तालिकाओं (7.1 से 7.18) में नहीं है, उसकी प्रविष्टि `capabilities` में बता सकती है कि वह क्या लेता है। ऐसे मॉडल के लिए विवरण (Details) उत्पाद की तालिका की जगह ये मान दिखाता है, और शुरू होने की जाँच और अनुरोध इन्हीं पर टिके रहते हैं (इनके बाहर का मान त्रुटि है)। साथ आने वाला Kimi K3.2 Flash (7.18) भी अपना दायरा इसी तरह लिखता है।
- ऐसे लिखा जाता है: `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`। चारों लिखे जाते हैं। `effortsWhenDisabled` और `effortsWhenEnabled` (`efforts` का हिस्सा) वैकल्पिक हैं: सोचना बंद या चालू होने पर स्तर।
- केवल वही बताया जा सकता है जो प्रदाता का अनुरोध भेजता है: `reasoningEnabled` `anthropic` और `sakana` के लिए, `temperature: true` `meta` के लिए; `verbosity` हर प्रदाता के लिए खाली (`[]`) है। `efforts` हर प्रदाता के लिए बताया जा सकता है। `local` और `router` कुछ नहीं लेते (त्रुटि)।
- दूसरे आकार की `capabilities` (अज्ञात फ़ील्ड या स्तर, दो बार लिखा मान, ऐसी सेटिंग जो बताई नहीं जा सकती) शुरू होने की त्रुटि है।
- अपडेट उत्पाद के साथ आने वाले मॉडल को उत्पाद की `capabilities` देता है (उत्पाद की प्रविष्टि में न हों तो हटा देता है, `pricing` की तरह)। आपके जोड़े मॉडल की अपनी बनी रहती हैं।

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high` में से एक, **केवल GPT 6 Sol के लिए**। किसी भी दूसरे मॉडल पर यह शुरू होते समय की त्रुटि है। इसे OpenAI Responses API के `"text": { "verbosity": "..." }` के रूप में भेजा जाता है।

## 9. Embedding मॉडल (`embeddingModels` और हर मॉडल का `embedding`)

दीर्घकालिक स्मृतियाँ और शोध स्मृति याद करने के लिए इस्तेमाल होने वाले Embedding मॉडल। वे `embeddingModels` में सूचीबद्ध होते हैं, और **हर AI मॉडल `embedding` से उन्हें लिखता है जिन्हें वह इस्तेमाल करता है** (AI मॉडल का एक गुण, उसके Aux मॉडल की तरह)। पात्र अपने AI मॉडल वाले इस्तेमाल करता है, और फ़ॉलबैक मॉडल के जवाब देते समय उन्हें नहीं बदलता। लिखा हुआ (चुना हुआ) मॉडल हर हाल में इस्तेमाल होता है; जो नहीं लिखा गया वह कभी इस्तेमाल नहीं होता (मुख्य रूप से बिलिंग के लिए)। `settings.json` में `longMemory` और `semanticKnowledge` सेक्शन नहीं हैं (उनके होने पर पात्र शुरू नहीं होता)।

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

| फ़ील्ड | अर्थ |
|---|---|
| `id` | आवश्यक। 1-80 अक्षर, अंक, `.`, `_`, `-`; सूची में अलग-अलग |
| `label` | आवश्यक। दिखाया जाने वाला नाम (1-120 वर्ण) |
| `provider` | आवश्यक। `openai` / `google` / `openai-compatible` (OpenAI-संगत सर्वर, जैसे लोकल LLM) / `sparse` (sparse embedding का सर्वर, कीवर्ड कुंजी; सर्वर POST `/embed_sparse` का जवाब देता है; `size` या `dimensions` नहीं) / `router` (OpenAI-संगत राउटर का Embedding मॉडल: `baseUrl` राउटर का URL है, `apiKeyEnv` `ROUTER_API_KEY` है; राउटर की विंडो लिखती है; पात्र `<baseUrl>/embeddings` से वैसे ही पूछता है जैसे OpenAI-संगत सर्वर से; यह लोकल सर्वर नहीं है, इसलिए लोकल डिफ़ॉल्ट इसे नहीं चुनता) |
| `model` | आवश्यक। 1-160 वर्ण |
| `size` | वैकल्पिक। मॉडल जितने आयाम बनाता है (दिखाया जाता है; पूर्णांक 1-65536) |
| `dimensions` | माँगे गए आयाम (पूर्णांक 1-65536)। Google Gemini के लिए आवश्यक; OpenAI, लोकल और राउटर वालों के लिए केवल लिखे जाने पर भेजा जाता है |
| `baseUrl` | `/v1` तक का URL (http या https)। openai का डिफ़ॉल्ट `https://api.openai.com/v1` है। लोकल वाला लिखे जाने पर "पंजीकृत" (इस्तेमाल लायक) हो जाता है। google के लिए नहीं। `router` के लिए आवश्यक (राउटर का URL) |
| `apiKeyEnv` | डिफ़ॉल्ट: openai के लिए `OPENAI_API_KEY`, google के लिए `GEMINI_API_KEY` और router के लिए `ROUTER_API_KEY` (राउटर की विंडो उस राउटर की कुंजी का नाम लिखती है: `ROUTER_2_API_KEY` …)। लोकल वालों के लिए वैकल्पिक |
| `pricing` | वैकल्पिक। प्रति 1M टोकन अमेरिकी डॉलर (`usdPer1MTokens`, आउटपुट 0; नीचे "pricing"), AI Model Activity के उपयोग CSV में लागत के लिए |
| `recallFloor` | वैकल्पिक। रिकॉल की निचली सीमा (0 से 1): इस मॉडल के अनुसार कम से कम इतनी समानता वाली स्मृतियाँ और ज्ञान इसके उम्मीदवार होते हैं (कोई इस तक न पहुँचे तो इसके आधे से)। न लिखे जाने पर: dense (`openai`, `google`, `openai-compatible`, `router`) के लिए 0.22, `sparse` के लिए 0 (sparse स्कोर साझा टोकनों के भारों के गुणनफलों का योग है, समानता नहीं, इसलिए 0 से ऊपर कुछ भी उम्मीदवार है)। मॉडल समानता अलग-अलग तरह से देते हैं, इसलिए हर एक की अपनी है। इसे स्क्रीन पर आयामों के बगल में भी बदला जा सकता है |
| `dense` | वैकल्पिक। केवल `sparse` मॉडल (बूलियन)। `true` होने पर उसके सर्वर से उसी अनुरोध में dense वेक्टर माँगा जाता है; यह भारों वाली उसी पंक्ति में रखा जाता है, और रिकॉल भारों की सूची और dense वेक्टरों की सूची को रैंक के अनुसार मिलाता है। बदलाव स्मृतियाँ और ज्ञान फिर से बनाता है। `false` जैसा लिखा है वैसा रहता है (अपडेट केवल वही जोड़ता है जो लिखा नहीं है)। स्क्रीन पर: विस्तृत सेटिंग्स में "डेंस वेक्टर (dense) भी इस्तेमाल करें" |
| `denseRecallFloor` | वैकल्पिक। केवल `sparse` मॉडल (0 से 1)। dense सूची की निचली सीमा; छोड़ने पर 0.22 |
| `vision` | वैकल्पिक। केवल `google` या `openai-compatible` मॉडल (true या false)। `true` होने पर मॉडल उन चित्रों के वेक्टर भी बनाता है जो Character याद रखता है (उसकी चैट में चिपकाए गए PNG); वे शब्दों वाले ही स्थान में होते हैं, इसलिए किसी चित्र को उसमें दिखी चीज़ से खोजा जा सकता है। न लिखा हो तो केवल शब्द |
| `visionLimits` | वैकल्पिक, केवल `vision` `true` होने पर। मॉडल को दिया जाने वाला सबसे बड़ा चित्र (नीचे "visionLimits" के अनुसार लिखा जाता है; Google मॉडल पर केवल `maxBytes` लागू होता है)। बड़ा चित्र भेजने से पहले उसका आकार-अनुपात रखते हुए पूरा छोटा किया जाता है। साथ आए दोनों Google मॉडलों में `maxBytes` 14000000 है, दोनों Qwen3-VL-Embedding मॉडलों में `patchSide` 32 और `maxPatches` 1800 (मॉडल का सबसे बड़ा चित्र) |
| `inputFormat` | वैकल्पिक। केवल `openai-compatible` मॉडल। `qwen3-vl-embedding`: हर पाठ और हर चित्र Qwen3-VL-Embedding के अपने रूप में लिखकर भेजा जाता है ("Represent the user's input." निर्देश के साथ उसका चैट टेम्पलेट), क्योंकि llama.cpp का llama-server जो भेजा जाए उसे वैसे ही मॉडल को देता है। चित्र भागों की एक वस्तु के रूप में जाता है जिसमें PNG data URL होता है (`{"content": [...]}`), हर चित्र का एक वेक्टर। न लिखने पर पाठ जैसा है वैसा भेजा जाता है |

साथ आने वाली सूची (`embeddingModels`) में चुनने के लिए ये मॉडल हैं: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B। पहले ये: OpenAI `text-embedding-3-small` (1536) और `text-embedding-3-large` (3072), 1536 और 3072 आयामों वाला Google `gemini-embedding-2`, और लोकल Qwen3-Embedding 0.6B (1024), 4B (2560) और 8B (4096) (Ollama के मॉडल नाम; `baseUrl` लिखे जाने तक इस्तेमाल लायक नहीं। इन्हें इस PC पर Ollama से चलाने के लिए, सेटिंग्स पेज पर "लोकल AI मॉडल जोड़ें" में "Embedding" के तहत इन्हें सेट करें (यह Ollama इंस्टॉल करता है, मॉडल डाउनलोड करता है, URL `http://127.0.0.1:11434/v1` जाँचता है और उसे सेट करता है)। LAN के किसी दूसरे PC पर Ollama हो तो: उस PC की विंडो में "दूसरे PC के Yaori से इस्तेमाल करने दें", Yaori वाले PC पर "लोकल AI मॉडल जोड़ें" के [लोकल सर्वर / दूसरा PC] में उसके पते के साथ [कनेक्शन जाँचें], और `baseUrl` `http://<that PC's address>:11434/v1` है)। कितने भी लोकल LLM जोड़े जा सकते हैं। लोकल मॉडल के आयाम (`dimensions`) स्क्रीन पर भी दर्ज किए जा सकते हैं। निचली सीमा (`recallFloor`) इन सभी के लिए 0.22 के साथ आती है। इसके अलावा `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` है (कीवर्ड कुंजी; आपके तैयार किए सर्वर का `baseUrl` लिखे जाने पर इस्तेमाल लायक; "लोकल AI मॉडल जोड़ें" में "Embedding" के तहत BGE-M3 इसे इस PC पर इंस्टॉल करता है (वह स्क्रीन `setup-bge-m3-sparse` चलाती है); कभी डिफ़ॉल्ट नहीं, केवल चुने जाने पर इस्तेमाल होता है; यह `"dense": true, "denseRecallFloor": 0.22` के साथ भी आता है, एक ही गणना से BGE-M3 के sparse भार और उसका dense वेक्टर इस्तेमाल करते हुए (ColBERT इस्तेमाल नहीं होता); `sparse` मॉडल का `recallFloor` न लिखे जाने पर 0 है)। स्थानीय Qwen3-VL-Embedding प्रविष्टियाँ, 2B (`qwen3-vl-embedding-2b`, 2048) और 8B (`qwen3-vl-embedding-8b`, 4096) (सीमा 0.22), `"vision": true` और `"inputFormat": "qwen3-vl-embedding"` के साथ आती हैं (चित्र और शब्द एक ही स्थान में)। ये Ollama पर नहीं, llama.cpp के llama-server पर चलती हैं और `baseUrl` लिखे जाने तक इस्तेमाल नहीं होतीं: "स्थानीय AI मॉडल जोड़ें" के "Embedding" में "चित्रों का Embedding (Qwen3-VL-Embedding)" इस PC पर एक स्थापित करता है (यह llama.cpp (बिल्ड: उपयोग गाइड का "GPU बिल्ड और CPU बिल्ड") और मॉडल का GGUF व चित्र वाला भाग डाउनलोड करता है, 2B के लिए लगभग 2.7 GB और 8B के लिए 9.2 GB, सर्वर को `http://127.0.0.1:8095/v1` पर शुरू करता है, जिसे उसके बाद start-all शुरू करता है, और उसे सेट करता है)।

**हर AI मॉडल का `embedding`**: सूची की IDs की सरणी (हर एक एक बार)। कई होने पर हर एक अपने वेक्टर बनाता है और याद करते समय सबसे एक साथ सर्च होता है (किसी से भी मिला, तो याद किया गया; समय और लागत संख्या के साथ बढ़ते हैं)। मॉडलों के नतीजे (हर एक अपनी निचली सीमा से कटा हुआ) और कीवर्ड सर्च (BM25) के नतीजे समानता से नहीं, रैंक (RRF) से मिलाए जाते हैं। `[]` कोई इस्तेमाल नहीं करता (केवल टेक्स्ट सर्च)। **इसके बिना, डिफ़ॉल्ट**:

1. उसी कंपनी का 1536 आयामों वाला मॉडल (OpenAI AI मॉडल: `openai-3-small`; Google AI मॉडल: `gemini-1536`; राउटर का AI मॉडल: राउटर का वह Embedding मॉडल जिसके 1536 आयाम ज्ञात हों (`dimensions`, वरना `size`, 1536 है; सूची में पहला))
2. वरना पंजीकृत लोकल LLM (`baseUrl` वाली लोकल प्रविष्टि; सूची में पहली)
3. वरना उस कंपनी का 1536 आयामों वाला मॉडल जिसकी API कुंजी पंजीकृत है (OpenAI, फिर Google)

डिफ़ॉल्ट सहेजा नहीं जाता बल्कि इस्तेमाल के समय तय होता है। जब तक कोई नहीं है, केवल टेक्स्ट सर्च इस्तेमाल होता है, और बाद में सहेजी गई कुंजी तुरंत इस्तेमाल होती है। Anthropic, Sakana, xAI और Meta का यहाँ कोई Embedding मॉडल नहीं है (उनका डिफ़ॉल्ट 2 या 3 है)।

वेक्टर प्रकार, मॉडल और माँगे गए आयामों के अनुसार रखे जाते हैं: दूसरा मॉडल पिछले वेक्टर छोड़ देता है, और वापस जाने पर कुछ फिर से नहीं बनता। बदलाव के बाद नए मॉडलों के वेक्टर बारी-बारी से बनाए जाते हैं। आमतौर पर मॉडल Akane Chat के पात्र "संपादित करें" की विस्तृत सेटिंग्स में सबसे नीचे चुने जाते हैं ("Embedding मॉडल": "डिफ़ॉल्ट इस्तेमाल करें", या उसे हटाकर सूची के चेक बॉक्स और लोकल LLM का पंजीकरण)।

**Embedding की विफलताएँ**: API कुंजी सेट होने के बावजूद embedding विफल हो (अमान्य कुंजी, सीमाएँ, सेवा में रुकावट), तो `[ERROR] [Embedding] ...` लॉग में लिखा जाता है (कुंजी के केवल आख़िरी 4 वर्ण; एक ही विफलता घंटे में अधिकतम एक बार)। इस बीच स्मृति सर्च टेक्स्ट सर्च से जारी रहता है। यह कभी दूसरे मॉडल पर नहीं जाता। जो मॉडल 5 मिनट में जवाब न दे, उसे छोड़ दिया जाता है और विफलता माना जाता है।

## 10. प्रोवाइडर के अनुसार त्वरित तालिका

| प्रोवाइडर / मॉडल | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | केवल बंद होने पर | इस्तेमाल होता है | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | त्रुटि | false त्रुटि है | low/medium/high/xhigh/max | त्रुटि |
| दूसरे OpenAI | नहीं भेजा जाता | इस्तेमाल नहीं होता | API पर निर्भर | त्रुटि |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | त्रुटि | false त्रुटि है | low/medium/high/xhigh/max | त्रुटि |
| Claude Sonnet 5.5 | त्रुटि | इस्तेमाल होता है | low/medium/high/xhigh/max (false होने पर low/medium/high) | त्रुटि |
| Claude Fable 5.2, Fable 5.1, Fable 5 | त्रुटि | false त्रुटि है | low/medium/high/xhigh/max | त्रुटि |
| Claude Opus 5 | त्रुटि | xhigh/max के साथ false नहीं | low/medium/high/xhigh/max | त्रुटि |
| Claude Haiku 4.5 (साथ आए models.json में नहीं) | नहीं भेजा जाता | true त्रुटि है | त्रुटि (कोई effort नहीं) | त्रुटि |
| दूसरे Anthropic | नहीं भेजा जाता | thinking.type के रूप में भेजा जाता है | API पर निर्भर | त्रुटि |
| Fugu (हर मॉडल) | नहीं भेजा जाता | त्रुटि | high/xhigh/max | त्रुटि |
| Namazu | नहीं भेजा जाता | chat_template_kwargs.thinking | त्रुटि (कोई effort नहीं) | त्रुटि |
| Gemini | नहीं भेजा जाता (Gemini 4: त्रुटि) | त्रुटि | मॉडल के अनुसार (7.9; छोड़ने पर: डिफ़ॉल्ट) | त्रुटि |
| Meta (Muse Spark) | भेजा जाता है | इस्तेमाल नहीं होता | API पर निर्भर (Responses: none नहीं, max केवल 1.3) | त्रुटि |
| Grok 4.3 | त्रुटि | त्रुटि | none/low/medium/high/xhigh | त्रुटि |
| Grok 4.7 | त्रुटि | त्रुटि | low/medium/high/xhigh | त्रुटि |
| Mistral Large 4 | त्रुटि | त्रुटि | low/medium/high | त्रुटि |
| Mistral Small 4 | त्रुटि | त्रुटि | none/high | त्रुटि |
| DeepSeek V4 Pro | त्रुटि | त्रुटि | none/low/high/max | त्रुटि |
| DeepSeek V4.1 Flash | त्रुटि | त्रुटि | none/low/high/max | त्रुटि |
| Kimi K3.1 Pro | त्रुटि | त्रुटि | low/high/max | त्रुटि |
| Kimi K3.2 Flash | त्रुटि | त्रुटि | low/medium/high/xhigh/max | त्रुटि |
| Claude Haiku 5.5 | त्रुटि | false त्रुटि है | low/medium/high/xhigh/max | त्रुटि |
| Gemini 4 Carbon | त्रुटि | त्रुटि | low/medium/high | त्रुटि |
| Muse Wonder, Muse Ember | त्रुटि | त्रुटि | minimal से max (none नहीं) | त्रुटि |
| Gemini 4 Hydrogen | त्रुटि | त्रुटि | low/medium/high/xhigh | त्रुटि |
| Gemini 4 Neon | त्रुटि | त्रुटि | low/medium/high/xhigh | त्रुटि |
| Gemini Helium | त्रुटि | त्रुटि | minimal/low/medium/high/xhigh | त्रुटि |

## 11. टेम्पलेट

### 11.1 बिना रीज़निंग वाला बातचीत मॉडल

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

### 11.2 रीज़निंग वाला मॉडल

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

केवल वही `effort` मान इस्तेमाल करें जिन्हें मॉडल स्वीकार करता है।

## 12. नया मॉडल जोड़ना

1. प्रोवाइडर चुनें (3. के आठ में से एक)।
2. प्रोवाइडर की मॉडल सूची में आधिकारिक API मॉडल ID जाँचें।
3. Yaori के लिए एक अद्वितीय `id` चुनें।
4. `apiModel` में API की आधिकारिक ID लिखें।
5. `auxModel` में Aux मॉडल लिखें, उसी प्रोवाइडर का कोई हल्का मॉडल (या मॉडल खुद)।
6. API कुंजी का वेरिएबल चुनें (मानक नाम के साथ, Akane Chat में "API कुंजियाँ" के तहत दर्ज की गई API कुंजी इस्तेमाल होती है)।
7. `maxTokens` को मॉडल के अधिकतम आउटपुट पर और `contextWindowTokens` को उसकी असली कॉन्टेक्स्ट विंडो पर सेट करें।
8. जाँचें कि वह कौन-से रीज़निंग मान स्वीकार करता है। रोज़मर्रा की बातचीत के लिए इसे ज़रूरत से ज़्यादा न बढ़ाएँ।
9. `fallback` मॉडल स्पष्ट रूप से सूचीबद्ध करें।
10. `selectable: true` केवल तब जब पात्र इसे चुन सकें; नए पात्रों का शुरुआती मॉडल बनाने के लिए `defaultCharacterModel: true`।
11. वही परिभाषा उन पात्रों के, जो इसे इस्तेमाल करते हैं, और IC-Source के `config\models.json` में रखें।
12. उन पात्रों को फिर से शुरू करें और त्रुटियों के लिए `console.txt` और "हाल की त्रुटियाँ" जाँचें।
13. AI Model Activity में असल में इस्तेमाल हुआ मॉडल, फ़ॉलबैक और जवाब के समय जाँचें।

## 13. आम ग़लतियाँ

### 13.1 `id` और `apiModel` को एक ही समझना

वे एक नहीं हैं। `id` Yaori का अपना नाम है; `apiModel` API का आधिकारिक नाम है।

### 13.2 कॉन्टेक्स्ट विंडो को `maxTokens` में लिखना

नहीं। `maxTokens` आउटपुट की सीमा है; `contextWindowTokens` इनपुट और आउटपुट दोनों की मिली हुई सीमा है।

### 13.3 फ़ॉलबैक के फ़ॉलबैक के इस्तेमाल की उम्मीद करना

वह इस्तेमाल नहीं होता। फ़ॉलबैक केवल पहले मॉडल में लिखा एक स्तर है। `auxModel` भी एक स्तर का है।

### 13.4 `auxModel` में दूसरे प्रोवाइडर का मॉडल लिखना

यह त्रुटि है। `auxModel` उसी प्रोवाइडर का मॉडल होना चाहिए।

### 13.5 `selectable: false` से मॉडल बंद होने की उम्मीद करना

ऐसा नहीं होता। यह केवल विकल्पों से हटाता है; वह तब भी फ़ॉलबैक का लक्ष्य या `auxModel` हो सकता है। इसे पूरी तरह रोकने के लिए `disabledProviders` इस्तेमाल करें।

### 13.6 सातों `reasoning.effort` मानों के हर जगह काम करने की उम्मीद करना

वे नहीं करते। साझा मान एक सुपरसेट हैं; हर मॉडल की सीमाएँ 7. में जाँचें।

### 13.7 `none` से Gemini का सोचना बंद होने की उम्मीद करना

ऐसा नहीं होता। Gemini के लिए `none` लिखा नहीं जा सकता: इसके साथ पात्र शुरू नहीं होता। लिखे जा सकने वाले मानों के लिए 7.9 देखें।

### 13.8 केवल IC-Source का `models.json` संपादित करना

मौजूदा पात्र नहीं बदलते। पात्र अपने फ़ोल्डर का `config\models.json` इस्तेमाल करता है।

### 13.9 `thinkingLevel` या `together` लिखना

दोनों में से कोई स्वीकार नहीं होता; दोनों शुरू होते समय की त्रुटियाँ हैं। अपडेट टूल इन्हें ठीक नहीं करता; इन्हें हाथ से हटाएँ।

## 14. `models.json` क्या सेट नहीं करता

- पात्र जो AI मॉडल इस्तेमाल करता है (पात्र कार्ड का `model`, "पात्र जोड़ें", Heaven's Door या Akane Chat के एडिटर में चुना जाता है)
- "डिफ़ॉल्ट AI मॉडल" (Akane Chat की एक सेटिंग, `config\settings.json` में `defaultModel` के रूप में सहेजी जाती है; तब इस्तेमाल होती है जब पात्र के अपने AI मॉडल की API कुंजी न हो या उसका प्रोवाइडर बंद हो)
- वेब सर्च चालू/बंद (पात्र कार्ड की सेटिंग)
- संज्ञान की सेटिंग्स, जैसे Active Context आइटमों की संख्या, और मनुष्य / कृत्रिम अंग / एंड्रॉइड (पात्र कार्ड)
- बातचीत API का URL, या कोई अनजान प्रोवाइडर

## 15. व्यवहार में इसे कैसे समझें

`models.json` केवल मॉडलों की सूची नहीं, बल्कि हर पात्र की **मॉडल रूटिंग तालिका** है। सबसे ज़्यादा मायने रखने वाले छह फ़ील्ड:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

नए मॉडल के लिए पहले जाँचें कि रीज़निंग ख़ाली रखकर सामान्य बातचीत काम करती है, फिर ज़रूरत होने पर ही रीज़निंग बढ़ाएँ; इस तरह समस्याएँ अलग करना आसान होता है।

रोज़मर्रा की बातचीत के लिए सबसे ऊँची रीज़निंग हमेशा सबसे अच्छी नहीं होती। एक टर्न मॉडलों को कई बार कॉल करता है (SpeechIntent → संदेश, ...), इसलिए हर कॉल का सोचने का समय बातचीत में जुड़ता जाता है। हल्के आंतरिक कार्य `auxModel` को जाते हैं, इसलिए वहाँ तेज़ मॉडल अच्छा विकल्प है।

## 16. मानों का संदर्भ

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

## 17. अंत में

इस मैनुअल में "सेट किया जा सकता है" तीन स्तरों में अंतर करता है:

1. **क्या Yaori इसे `models.json` में स्वीकार करता है** (शुरू होते समय की जाँच)
2. **क्या Yaori इसे असल में API अनुरोध में डालता है** (हर प्रोवाइडर को कैसे भेजा जाता है)
3. **क्या प्रोवाइडर / मॉडल उस मान को स्वीकार करता है** (API का अपना विनिर्देश)

मॉडल जोड़ते या बदलते समय इन तीनों को अलग रखने से सेटिंग की ग़लतियाँ अलग करना आसान होता है।

## 18. इमेज जनरेशन मॉडल (`imageModels`)

वे इमेज जनरेशन मॉडल जिनसे पात्र अपने कथन के भीतर से चित्र माँग सकता है (उपयोग गाइड का "PNG चित्र")। बातचीत मॉडलों (`models`) से अलग एक सूची, और **वैकल्पिक**। साथ आए models.json में OpenAI, Google, xAI और Meta की 23 प्रविष्टियाँ हैं (नीचे की तालिका)। पात्र Heaven's Door के एडिटर में या Gold Experience में बनाते समय, AI मॉडल की विस्तृत सेटिंग्स में (Embedding मॉडल के बाद की पंक्ति), इनमें से एक को अपने "इमेज मॉडल" के रूप में चुनता है (कार्ड का `imageModel`; "(कोई नहीं)" के साथ वह चित्र नहीं बनाता)। नए पात्र का डिफ़ॉल्ट इस सूची की वह **पहली** प्रविष्टि है जिसका `provider` उसके AI मॉडल का `provider` है (साथ आई सूची में सबसे नई पहले है; प्रविष्टियाँ जोड़ते समय, जिसे डिफ़ॉल्ट चाहते हैं उसे पहले रखें)। उस `provider` की कोई प्रविष्टि न हो (Anthropic, Sakana), या कुंजी न होने से कोई न दिखाई जाए, तो कुछ नहीं चुना जाता। Akane Chat की सेटिंग्स की विस्तृत सेटिंग्स में चुना गया इमेज मॉडल IC-Source के `config/settings.json` के `defaultImageModel` में जाता है, और नए पात्र उसी से शुरू होते हैं ("सभी पात्रों पर लागू करें" से भी दिया जाता है)। चुनी गई ID जो इस सूची में न हो, उस पात्र के शुरू होने की त्रुटि है।

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| फ़ील्ड | आवश्यक | प्रकार / सीमा | डिफ़ॉल्ट |
|---|---|---|---|
| `id` | हाँ | अक्षर, अंक, `.` `_` `-`, 1–80 वर्ण, अद्वितीय (इसका अपना नेमस्पेस, बातचीत मॉडलों के `id` से अलग) | — |
| `label` | हाँ | 1–120 वर्ण (स्क्रीन पर दिखने वाला नाम) | — |
| `provider` | हाँ | `openai` / `google` / `xai` / `meta` / `local` / `router` (OpenAI-संगत राउटर का इमेज मॉडल; राउटर की विंडो लिखती है) | — |
| `model` | हाँ | 1–160 वर्ण; सेवा को भेजा जाने वाला मॉडल नाम | — |
| `apiKeyEnv` | नहीं | `^[A-Z][A-Z0-9_]{1,79}$`; local के लिए केवल लिखे जाने पर Bearer टोकन के रूप में भेजा जाता है | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local कोई नहीं |
| `baseUrl` | local और router के लिए आवश्यक, google के लिए अनुमति नहीं | OpenAI-संगत `/v1` URL (http या https; अंत का `/` हटा दिया जाता है) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | नहीं | `WIDTHxHEIGHT` (हर एक 64–2048, जैसे `1024x1024`; `bestSize` सेट हो तो उसके क्षेत्रफल के भीतर, हर एक 64–4096) | `1024x1024` |
| `bestSize` | नहीं (केवल `local`) | `WIDTHxHEIGHT` (हर एक 64–4096): वह आकार जिसमें उसका मॉडल सबसे अच्छा है (इमेज सर्वर `/health` में जो बताता है, सेटिंग्स स्क्रीन के "कनेक्शन जाँचें" से भरा जाता है; हाथ से भी लिखा जा सकता है)। बनाया जाने वाला सबसे बड़ा आकार; सेटिंग्स स्क्रीनें इससे बड़ा नहीं दिखातीं | कोई नहीं (हर भुजा 2048 तक) |
| `promptStyle` | नहीं | `danbooru-tags` (यह अंग्रेज़ी Danbooru टैग पढ़ता है) या `tags-and-text` (टैग और वाक्य); पात्र चित्र का विवरण इसी तरह लिखता है (इमेज सर्वर के कैटलॉग मॉडलों के लिए "कनेक्शन जाँचें" इसे भरता है) | (कोई नहीं: वाक्य) |
| `comment` | नहीं | मॉडल कब इस्तेमाल करना है ("एनीमे शैली के चित्रों के लिए", "तस्वीरों के लिए" आदि)। एक पंक्ति, अधिकतम 200 वर्ण। पात्र चित्र बनाते समय इसी के आधार पर अपने AI मॉडल के इमेज मॉडल और इमेज फ़ॉलबैक में से चुनता है (इमेज मॉडल की [विस्तृत सेटिंग्स] में लिखा जाता है) | (कोई नहीं: मॉडल के नाम से चुना जाता है) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | नहीं | 1 या अधिक का पूर्णांक, कोई ऊपरी सीमा नहीं; एक चित्र के लिए सबसे लंबी प्रतीक्षा | 1800 (local: 7200) |
| `pricing` | नहीं | प्रति 1M टोकन अमेरिकी डॉलर (`usdPer1MTokens`: टेक्स्ट इनपुट, चित्र आउटपुट; नीचे "pricing"), AI Model Activity के उपयोग CSV में लागत के लिए (xAI और Meta के लिए नहीं, जिसकी क़ीमत प्रति चित्र है) | कोई नहीं (कोई लागत नहीं) |
| `referenceStrength` | नहीं (केवल `local`) | 0 से ऊपर, अधिकतम 1: जिस संदर्भ चित्र के ऊपर बनाया जाता है उसे कितना फिर से बनाया जाए (इमेज सर्वर का `strength`; क्लाउड मॉडल के लिए नहीं) | कोई नहीं (इमेज सर्वर का अपना 0.7) |
| `drawing` | नहीं (केवल `local`) | यह कैसे बनाता है (AI मॉडल की [विस्तृत सेटिंग्स] में इमेज सर्वर वाला भाग): `steps` (1–150), `cfgScale` (0–30), `seed` (0 या अधिक की पूर्ण संख्या; न हो तो हर बार अलग चित्र), `negativePrompt` (किसी भी लंबाई का)। हर एक वैकल्पिक; न हो तो इमेज सर्वर का अपना। चैट का [🎨] इन्हें एक चित्र के लिए बदलता है | कोई नहीं |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | लेबल | provider | भेजा जाने वाला मॉडल नाम |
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

सभी में `size` `1024x1024` और `timeoutSeconds` 1800 है। बातचीत मॉडलों की तरह, **केवल वे प्रविष्टियाँ दिखाई जाती हैं जिनकी API कुंजी `.env` (या एनवायरनमेंट) में है** (`disabledProviders` का प्रोवाइडर नहीं; लोकल वाले को अपना `baseUrl` चाहिए)।

इसे कैसे कॉल किया जाता है (`src/image-generation.ts`):
- `openai` और `local`: `POST {baseUrl}/images/generations` (OpenAI के Images API का रूप: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; लोकल वाले को साथ में `response_format: "b64_json"` मिलता है)। जवाब का `data[0].b64_json` PNG के रूप में लिया जाता है।
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, हेडर `x-goog-api-key`)। जवाब का `output_image.data` PNG के रूप में लिया जाता है। `size` को पहलू अनुपात (1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 आदि में से निकटतम) और रिज़ॉल्यूशन (1024 तक की लंबी भुजा के लिए `1K`, उससे ऊपर `2K`) के रूप में भेजा जाता है।
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`)। xAI JPEG में जवाब देता है, जिसे उत्पाद खुद PNG में डिकोड करता है (`src/jpeg-image.ts`)।
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: प्रविष्टि के `baseUrl` पर, यानी राउटर के URL पर, उस राउटर की कुंजी (प्रविष्टि का `apiKeyEnv`; पहले राउटर का `ROUTER_API_KEY`) के साथ OpenAI का `POST {baseUrl}/images/generations` (संदर्भ चित्रों के साथ `/images/edits`)। OpenAI के GPT इमेज मॉडलों में से किसी (ऐसा नाम जिसमें `gpt-image` या `chatgpt-image` हो, `openai/gpt-image-2` जैसे उपसर्ग के बाद भी) को `output_format: "png"` मिलता है, किसी भी दूसरे मॉडल को `response_format: "b64_json"` (base64 में जवाब देने को कहा जाता है; लिंक के रूप में दिया गया चित्र नहीं पढ़ा जाता)। `bestSize`, `referenceStrength` या `drawing` नहीं। राउटर की विंडो में जाँचा और सहेजा जाता है (उपयोग गाइड, "OpenAI-संगत राउटर")।
- संदर्भ चित्र (चित्र बनाने वाले विशेष पात्र को दिए गए, और पात्र द्वारा दिए जाने वाले; 3 तक, PNG या JPEG): `openai` और `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` `size` `auto` के साथ, `local` बिना `size` के: इमेज सर्वर पहले चित्र के आकार में बनाता है)। `google`: `input` के टेक्स्ट के बाद हर चित्र के लिए `{ type: "image", mime_type, data }`, कोई `aspect_ratio` नहीं (पहले चित्र का आकार)। `xai`: `POST {baseUrl}/images/edits` (एक के लिए `image: { type: "image_url", url }`, अधिक के लिए `images`; कोई `aspect_ratio` नहीं)। `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- ऐसा जवाब जो न PNG हो न JPEG, ऐसा JPEG जो पढ़ा न जा सके, `timeoutSeconds` से अधिक प्रतीक्षा (लोकल इमेज सर्वर के लिए, जब इतनी देर तक कुछ आगे न बढ़ा हो; उसकी कतार में प्रतीक्षा नहीं गिनी जाती और जिस चित्र के स्टेप चल रहे हों उसे काटा नहीं जाता; रुका हुआ या पहुँच से बाहर सर्वर इतनी देर प्रतीक्षा किए बिना कॉल ख़त्म कर देता है) और HTTP त्रुटि उस चित्र की विफलता हैं (कथन उसके बिना कहा जाता है और प्रोसेस लॉग में `image.failed` आता है; कोई दूसरा मॉडल नहीं आज़माया जाता)। API कुंजी `.env` से उसी क्रम में पढ़ी जाती है जैसे बातचीत मॉडलों के लिए (`apiKeyEnv`)।
- बनाए गए PNG में यह टिप्पणी होती है कि इसे इमेज मॉडल ने बनाया (tEXt `Software` और `Comment`)।

लोकल इमेज सर्वर सेट करने का वर्णन उपयोग गाइड के "लोकल सर्वरों की तैयारी" ("लोकल AI मॉडल जोड़ें") में है। एक बार सेट हुआ सर्वर Yaori में, दूसरे लोकल LLM की तरह, **AI मॉडल की विस्तृत सेटिंग्स** में पंजीकृत होता है (सेटिंग्स की विस्तृत सेटिंग्स IC-Source की यह फ़ाइल लिखती हैं; पात्र का "संपादित करें" और Heaven's Door एक अनुरोध लिखते हैं जो उस पात्र के अगली बार शुरू होने पर लागू होता है)। Embedding मॉडल के नीचे, "इमेज सर्वर (लोकल)": URL (`http://<server>:8070/v1`) टाइप करें और "कनेक्शन जाँचें" दबाएँ, जो मॉडल का नाम भर देता है (आकार टाइप किया जाता है, उस आकार तक जिसमें मॉडल सबसे अच्छा है, `bestSize`)। इस फ़ाइल में हाथ से `local` प्रविष्टि लिखना भी काम करता है। लोड बैलेंसर वाले PC के इमेज सर्वर का URL `http://<server>:11434/yaori-images/v1` है (लोड बैलेंसर के ज़रिए); "लोकल AI मॉडल जोड़ें" का [कनेक्शन जाँचें] PC के अनुकूल URL दर्ज करता है।

## pricing

`pricing` उत्पाद का है (उपयोगकर्ता इसे संपादित नहीं करता)। अपडेट इंस्टॉल किए गए models.json की उसी ID वाली प्रविष्टि का `pricing` उत्पाद वाले पर सेट करता है (प्रविष्टि का बाकी हिस्सा उपयोगकर्ता का रहता है)। साथ आई मूल्य सूची बिना अंत वाली क़ीमत की अवधि के साथ समाप्त होती है (केवल प्रमोशन हो तो उसके ख़त्म होने पर कोई क़ीमत नहीं बचती; एक टेस्ट इस पर नज़र रखता है)। जिस क़ीमत की सभी अवधियाँ समाप्त हो चुकी हों, वह पुल-डाउन में अपनी आख़िरी क़ीमत दिखाती है।

AI मॉडल पुल-डाउन में दिखने वाली क़ीमत। एक या दोनों लिखें (कोई दूसरा नाम शुरू होना रोकता है)।

- `usdPer1MTokens`: उपयोग-आधारित भुगतान, प्रति 1M टोकन अमेरिकी डॉलर। अवधियों की सरणी (1 से 8)। हर अवधि में `input` और `output` (0 या अधिक की संख्याएँ; दोनों या कोई नहीं) और `until` (अवधि कब ख़त्म होती है; ISO 8601) होते हैं। केवल आख़िरी अवधि में `until` नहीं होता। अभी के समय को शामिल करने वाली पहली अवधि दिखाई जाती है। `input` और `output` के बिना वाली अवधि कोई क़ीमत नहीं दिखाती (जैसे आधार मॉडल की क़ीमत पर लिया जाने वाला प्रमोशन)।
- `subscriptionUsdPerMonth`: फ़्लैट रेट (सब्सक्रिप्शन), मासिक सीमा `[least, most]` (अमेरिकी डॉलर, least ≤ most)।
- `usdPerImage` (इमेज मॉडल): प्रति चित्र क़ीमत, `[least, most]` अमेरिकी डॉलर (गुणवत्ता के अनुसार; जैसे xAI Grok Imagine Image 2.0: `[0.04, 0.06]`)।

उदाहरण: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

पुल-डाउन "नाम - इनपुट $x / आउटपुट $y" (उपयोग-आधारित भुगतान) या "नाम - मासिक $a – $b" (फ़्लैट रेट) दिखाता है; बिना क़ीमत वाला मॉडल "नाम - कीमत अज्ञात" दिखाता है, राउटर और लोकल मॉडल केवल नाम (Sakana के दो अनुबंध "नाम - उपयोग-आधारित भुगतान", "नाम - मासिक सब्सक्रिप्शन")। `imageModels` और `embeddingModels` भी `pricing` लेते हैं (केवल `usdPer1MTokens`): पुल-डाउन में नहीं दिखाया जाता, AI Model Activity के उपयोग CSV में `paygCostUsd` के लिए इस्तेमाल होता है (फ़्लैट रेट वाले मॉडल की क़ीमत उसी कंपनी और नाम के उपयोग-आधारित भुगतान मॉडल जैसी मानी जाती है)।

## visionLimits

चित्र देखने वाले मॉडल (`vision: true`) को दिया जाने वाला सबसे बड़ा चित्र। बड़ा चित्र अपना आकार बनाए रखते हुए पूरा छोटा किया जाता है (कभी काटा नहीं जाता; क्षेत्रफल औसत से, ताकि पतली रेखाएँ और छोटे अक्षर बने रहें)। इन सीमाओं के भीतर का चित्र भेजे गए बाइट्स के रूप में ही दिया जाता है। एक या अधिक लिखें।

- `maxSide`: सबसे लंबी भुजा (पिक्सेल, 64 से 65535)।
- `patchSide` और `maxPatches`: चित्र को ढकने वाले `patchSide`-पिक्सेल वर्गों की अधिकतम संख्या (⌈width/patchSide⌉ × ⌈height/patchSide⌉)। साथ में लिखे जाते हैं (1 से 1024, 1 से 10000000)।
- `maxBytes`: PNG फ़ाइल के अधिकतम बाइट्स (65536 से 1000000000)। जहाँ कंपनी base64 टेक्स्ट को सीमित करती है, वहाँ उसका 3/4 लिखें।

साथ आए मान (2026-11-14 को हर कंपनी के दस्तावेज़ों में जाँचे गए): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 और Sonnet 4.6, मानक रिज़ॉल्यूशन वाले, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`।
