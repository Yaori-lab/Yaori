# מדריך הגדרות `models.json`

חל על: Yaori (שם זמני), לשעבר AkaneChat v0.9.104.3

## 0. לפני שמתחילים: השתמשו במסכים

> **את ההגדרות הבסיסיות אפשר לבצע במסכי המוצר (1.1). אנו ממליצים להגדיר שם.**
>
> **הגדרה שגויה ב-`models.json` עלולה למנוע מהמוצר לעלות בגלל שגיאה (למשל, הדמות הזאת לא עולה).**

מסמך זה מתאר מה אפשר להגדיר ב-`config\models.json`, אילו ערכים Yaori מקבל, אילו פרמטרים נשלחים בפועל לכל ספק ולכל מודל, ואיך נקבעים הגיבוי (fallback) ומפתחות ה-API.

> חשוב: ערך ש-`models.json` מקבל אינו בהכרח ערך שה-API מקבל. ההגדרות המשותפות הן קבוצת-על של כמה ספקים, לכן בדקו תמיד את המגבלות של כל ספק ושל כל מודל.

## 1. היכן נמצא הקובץ ומתי שינויים נכנסים לתוקף

ל**כל דמות** יש קובץ משלה (זו אינה הגדרה של Akane Chat).

| קובץ | תפקיד |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | מה שהדמות הזאת משתמשת בו בפועל |
| `independent-character-source\config\models.json` (IC-Source) | התבנית לדמויות חדשות; גם "מודל AI ברירת מחדל" של Akane Chat נבחר מתוכה |

- דמות קוראת את הקובץ כשהיא עולה. אחרי עריכה, **הפעילו מחדש את הדמות הזאת** (גם `stop-all.cmd` ← `start-all.cmd` עובד).
- כדי לשנות את כל הדמויות באותו אופן, ערכו את IC-Source ואת כל הדמויות.
- הקובץ נבדק בקפדנות. שדה לא מוכר או ערך מחוץ לטווח מונעים מהדמות הזאת לעלות (השגיאה מופיעה ב-`console.txt` וב"שגיאות אחרונות").
- כלי העדכון (deploy) ממזג את `models.json` של הגרסה החדשה תוך שמירה על הערכים המותקנים שלכם ועל המודלים שהוספתם.
  - רשימת `models`: במודל שגם הגרסה החדשה כוללת, הערכים שלכם והמפתחות שהוספתם למודל הזה (למשל `temperature`) נשמרים כמו שהם, ורק מפתחות חדשים בגרסה מתווספים; שום דבר לא נמחק ולא מוחלף. מודלים שהוספתם נשמרים. מודלים חדשים בגרסה מתווספים (מודלי AI חדשים יוצאים לעיתים קרובות, לכן כל גרסה מגיעה עם `models.json` שכולל את המודלים החדשים).
  - כל מה שמחוץ לרשימת `models` (`disabledProviders`, ה-Embedding וכן הלאה): מפתחות שכבר אינם בגרסה נמחקים, מפתחות חדשים מתווספים. אין תיקון אחרי המיזוג ואין שכתוב של ערכים מובנים ששונו. אם נשארו ספקים, שדות או מודלים שהגרסה כבר אינה תומכת בהם, העדכון נעצר לפני שהתוכניות מוחלפות ומציג את הסיבה (שום דבר לא משתנה); תקנו את `models.json`, ואז עדכנו שוב.

### 1.1 עריכה במסך

עריכה ידנית עלולה למנוע מדמות לעלות, ולכן אפשר לערוך את הקובץ בהגדרות של Akane Chat.

- **[פרטים]** ליד "מודל AI ברירת מחדל": עורך את הרשומה של מודל ה-AI המוגדר כברירת מחדל ב-IC-Source (התבנית לדמויות חדשות). "הגדרה לכל הדמויות" מעביר את ההגדרות האלה גם לכל דמות, והן בשימוש **מהעלייה הבאה שלה**.
- ניתנים לעריכה: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **מוצעים רק הערכים שהמודל מתיר (הכללים של 5. עד 8.) ושנשלחים בפועל.** השמירה מתבצעת רק כשהקובץ כולו עובר את אותה בדיקה כמו בעליית דמות (אחרת מוצגת הסיבה והקובץ לא משתנה).
- **[פרטים]** ב"עריכה" של דמות ב-Akane Chat: עורך את הרשומה של המודל הנבחר ב-`models.json` של הדמות עצמה. הדמות שומרת אותה בעצמה, והיא בשימוש **מהעלייה הבאה שלה** (בזמן ריצה היא לא כותבת את `models.json`; ההגדרות ממתינות ב-`character-pending-model-entry.json` בתיקייה שלה — כמה מודלים יכולים להמתין, והם נבדקים ומוחלים יחד בעלייה הבאה).
- **[פרטים] של מודל ה-Aux**: הכפתור מימין למודל ה-Aux בחלון עורך גם את הרשומה של מודל ה-Aux הזה. מודלים שאינם יכולים להיות מודל ה-AI של דמות (`selectable: false`) ניתנים לבחירה כמודל Aux. "הגדרה לכל הדמויות" של מודל ה-AI המוגדר כברירת מחדל מעביר יחד איתו גם את הגדרות מודל ה-Aux.
- **[פרטים]** בעורך של Heaven's Door: כמו ב"עריכה" של דמות ב-Akane Chat (בדמות שהפכה לספר, השמירה נכנסת לבקשה שמוחלת בעלייה הבאה שלה; Heaven's Door לא כותב את `models.json`).
- **[פרטים]** ב"הוספת דמות": מתחיל מההגדרות של התבנית (IC-Source); ההגדרות שנשמרו נשמרות במסך ועוברות יחד עם היצירה (הן מוצבות כבקשה של הדמות החדשה ומוחלות בעלייה הראשונה שלה). ה-`models.json` של התבנית לא משתנה.

## 2. המבנה הכללי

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

| שדה | סוג | משמעות |
|---|---|---|
| `version` | מספר | `1` בלבד |
| `disabledProviders` | string[] | ספקים שכובו כולם (אופציונלי) |
| `embeddingModels` | object[] | רשימת מודלי ה-Embedding (חובה; ← 9.) |
| `imageModels` | object[] | רשימת מודלי יצירת התמונות (אופציונלי; ← 18.) |
| `models` | object[] | המודלים שמשמשים לשיחה |

## 3. `disabledProviders`

אחד-עשר הערכים האלה מתקבלים (`local` הוא ה-LLM המקומי, `router` הוא הנתב התואם ל-OpenAI).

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

דוגמה:

```json
"disabledProviders": ["sakana", "xai"]
```

המודלים של ספק מכובה:

- אינם מוצעים כמודל ה-AI של דמות או כ"מודל AI ברירת מחדל" של Akane Chat;
- מוצאים מהגיבוי של השיחה ומהקוגניציה הפנימית (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...);
- מדולגים לפני כל בקשה, כך שאין המתנה.

הגדרות המודלים עצמן נשארות.

## 4. שדות המודל

רק 25 השדות האלה מתקבלים. כל שדה אחר (כולל `thinkingLevel`) הוא שגיאה.

| שדה | חובה | סוג / טווח | ברירת מחדל |
|---|---|---|---|
| `id` | כן | 1–80 אותיות, ספרות, `.` `_` `-`; ייחודי | — |
| `label` | כן | 1–120 תווים | — |
| `provider` | כן | אחד מהשמונה שב-3. | — |
| `apiModel` | כן | 1–160 תווים | — |
| `auxModel` | כן | ה-`id` של מודל מאותו ספק | — |
| `deliberationModel` | לא | ה-`id` של מודל מאותו ספק (מודל ההתלבטות שכותב את התשובה אחרי המועצה הפנימית; רמה אחת; ← 4.5; מודלי ה-AI המובנים של OpenAI, Anthropic, Meta, xAI ו-DeepSeek מציינים את מודל הדגל של היצרן שלהם) | מודל ה-AI עצמו |
| `apiKeyEnv` | כן, פרט ל-Sakana ול-local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (נקרא גם בלי מפתח) |
| `fallback` | כן | מערך של `id` של מודלים (יכול להיות ריק) | — |
| `selectable` | לא | true / false | true |
| `defaultCharacterModel` | לא | true / false | אין |
| `maxTokens` | לא | מספר שלם 512–131072 | 8192 |
| `contextWindowTokens` | לא | מספר שלם 2048–2000000 | 65536 לצורך תקצוב |
| `vision` | לא | `true` בלבד. המודל רואה תמונות: קובצי ה-PNG החדשים ביותר של ה-USER נמסרים לו (במודל של כל ספק; אתם בודקים אם המודל מטפל בתמונות וכותבים זאת; מופעל במודלים המצורפים שקוראים תמונות (כולל כל מודלי Sakana ו-Muse Spark 1.2 ו-1.3), ומתחלף באמצעות "רואה תמונות" ב[פרטים]) | אין (הוא לא רואה) |
| `visionLimits` | לא | התמונה הגדולה ביותר שנמסרת ("visionLimits" בהמשך); לא בשימוש כש-`vision` כבוי | אין (התמונה נשלחת כמו שהיא; גם למפענח אין מגבלה) |
| `idleTimeoutSeconds` | לא | מספר שלם של 1 ומעלה, ללא גבול עליון | 900 |
| `temperature` | לא | מספר 0–2 | אין |
| `reasoning` | לא | `{ "enabled": bool, "effort": … }` | אין |
| `verbosity` | לא | low / medium / high (GPT 6 Sol בלבד) | אין |
| `embedding` | לא | מערך של `id` של `embeddingModels` (← 9.; מודלי ה-AI המובנים של OpenAI ו-Google מציינים את מודל ה-1536 של היצרן שלהם ליד `auxModel`; האחרים מושמטים, וברירת המחדל שלהם תלויה במפתחות ובשרתים המקומיים הרשומים) | ברירת המחדל (9.) |
| `baseUrl` | local בלבד, לא | כתובת ה-/v1 של שרת תואם ל-OpenAI (← 7.15) | אין (לא רשום) |
| `searchUrl` | local בלבד, לא | כתובת ה-SearXNG לחיפוש באינטרנט (← 7.15) | אין (עם מפתח ה-API "Brave Search" החיפוש נעשה בו, אחרת אין חיפוש) |
| `imageModel` | לא | `id` של `imageModels` (מודל התמונות של הסט של מודל ה-AI הזה; מודלי ה-AI המובנים של OpenAI, Google ו-xAI מציינים את הראשון של היצרן שלהם, ליד `auxModel`) | הראשון ב-`imageModels` עם אותו `provider` (local: שרת התמונות המקומי הראשון; אין: הוא לא מצייר) |
| `pricing` | לא | המחיר שמוצג ברשימות הנפתחות ("pricing" בהמשך). בלעדיו מוצג "המחיר לא ידוע" |
| `capabilities` | לא | מה המודל מקבל (רמות חשיבה, חשיבה פועלת או כבויה, `temperature`, `verbosity`); כשהוא כתוב, הוא משמש במקום הטבלה של המוצר עצמו (← 7.19) | אין (הטבלה של המוצר עצמו) |
| `imageFallback` | לא | מערך של `id` של `imageModels` (מודלי התמונות שמנסים מלמעלה כשמודל התמונות אינו יכול לצייר; כל `id` פעם אחת; מערך ריק פירושו אין גיבוי; מודל ענן בלי מפתח ה-API שלו, ומודל מקומי בלי הכתובת שלו, מדולגים; שרת תמונות מקומי שהוסר יוצא מהמערך) | סדר ברירת המחדל: כל שרתי התמונות המקומיים (בסדר של `imageModels`), ואחריהם הראשון (החדש ביותר) ב-`imageModels` של OpenAI, Google, xAI ו-Meta |
| `custom` | לא | `true` (שום דבר אחר). מודל AI מותאם אישית שנשמר בשם אחר ב[פרטים]; ה-`label` שלו אינו של מודל AI אחר; אפשר למחוק אותו | אין |

### 4.1 `id`

מזהה המודל של Yaori עצמו. הוא משמש ב-`model` של כרטיס הדמות, ב-`fallback`, ב-`auxModel`, ב"מודל AI ברירת מחדל", ביומנים וב-AI Model Activity.

`id` אינו שם המודל שנשלח ל-API: `"id": "namazu"` עם `"apiModel": "sakana-namazu"` זה בסדר. אותו `apiModel` יכול להירשם תחת כמה `id` (למשל אותו Fugu בתור `fugu` למפתח ה-API של המנוי ובתור `fugu-payg` למפתח ה-API של התשלום לפי שימוש).

כשמשנים `id`, שנו גם את `model` של כרטיסי הדמויות ואת `fallback` ו-`auxModel` של המודלים האחרים שמפנים אליו.

### 4.2 `label`

השם שמוצג במסכים וביומנים. הוא לא משפיע על ה-API. כמה מודלים יכולים לחלוק אותו שם.

### 4.3 `provider`

איזה מנגנון API משמש. זו לא סתם תווית: הוא קובע את נקודת הקצה, את פורמט הבקשה, את שם מפתח ה-API הסטנדרטי, את אופן שליחת החשיבה ואת אופן פעולת החיפוש באינטרנט.

לכן `models.json` לבדו אינו יכול להוסיף ספק לא מוכר או נקודת קצה (URL) שרירותית.

| provider | נקודת קצה |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` בחיפוש באינטרנט) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (LLM מקומי; הכתובת היא ה-`baseUrl` של הרשומה; ← 7.15) |
| `router` | `{baseUrl}/chat/completions` (נתב תואם ל-OpenAI; הכתובת היא ה-`baseUrl` של הרשומה (של הנתב), והמפתח הוא של הנתב הזה (לראשון `ROUTER_API_KEY`, לשני `ROUTER_2_API_KEY` …: ה-`apiKeyEnv` של הרשומה); החלון "נתב תואם ל-OpenAI" של "מפתחות API / הגדרות LLM מקומי" כותב מודל AI מותאם אישית אחד לכל מודל שסומן; אין `searchUrl`) |

### 4.4 `apiModel`

מזהה המודל שנשלח בפועל ל-API של הספק.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

מזהה מודל רשמי שגוי מחזיר `404 Model not found` או שגיאה דומה, גם עם מפתח API נכון. כשמוסיפים מודל, בדקו את מזהה מודל ה-API האמיתי ברשימת המודלים של הספק.

### 4.5 `auxModel`

ה-`id` של מודל ה-Aux לקוגניציה פנימית קלה. המשימות האלה משתמשות ב-`auxModel`, ולא במודל ה-AI:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- הוא חייב להיות מודל של **אותו ספק** (אחרת זו שגיאה). מודל יכול לציין את עצמו.
- רק רמה אחת נעקבת (ה-`auxModel` של `auxModel` אינו בשימוש).
- המסלול של מודל ה-Aux הוא ה-`fallback` של מודל ה-Aux עצמו.
- בצ'אט 1:1 מודל ה-Aux קורא קודם את הפרומפט של התשובה עצמה ובוחר איך לענות: לא לומר דבר, לענות כשיחת יומיום (מודל ה-Aux כותב את התשובה באותה קריאה אחת), לענות בתשומת לב (מודל ה-AI כותב אותה עם אותו פרומפט), או לחשוב על כך קודם (אחרי המועצה הפנימית, ה-`deliberationModel` כותב אותה). כשה-`auxModel` הוא המודל עצמו, מודל ה-AI עונה בקריאה אחת.
- בצ'אט קבוצתי הוא בוחר איך לענות באותו אופן: Speech Intent בוחר זאת כשהוא מחליט לדבר (שיחת יומיום: מודל ה-Aux כותב את האמירה), וקבוצה שפונים אליה ישירות (`groupDirectReply`) בוחרת בקריאה אחת, כמו בצ'אט 1:1.

`deliberationModel` (אופציונלי) הוא ה-`id` של המודל שכותב תשובה אחרי שהדמות דנה בה בתוך עצמה (המועצה הפנימית). אותם כללים כמו `auxModel`: מודל של **אותו ספק**, רמה אחת. בלעדיו, מודל ה-AI עצמו כותב את התשובה הזאת (ההתלבטות נשארת אפשרות: למשל במודלי ה-AI המובנים של Google ושל Sakana). מודלי ה-AI המובנים של OpenAI, Anthropic, Meta, xAI ו-DeepSeek מציינים את מודל הדגל של היצרן שלהם (GPT 6.3 Astra, Claude Fable 5.2, Muse Wonder, Grok 4.7, DeepSeek V4 Pro); למודל הדגל עצמו ול-`claude-opus-4-8-aux` הקל אין כזה.

### 4.6 `apiKeyEnv`

משתנה הסביבה שהמודל הזה מעדיף עבור מפתח ה-API שלו. אות גדולה בהתחלה, ואחריה אותיות גדולות, ספרות ו-`_` (2–80 תווים).

| provider | משתנה סטנדרטי |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (מנוי) / `NAMAZU_API_KEY` (תשלום לפי שימוש) |
| `router` | `ROUTER_API_KEY` (הרשומות שהחלון כותב מציינות אותו ב-`apiKeyEnv`; של הנתבים הבאים הם `ROUTER_2_API_KEY` …, ומפתח של מודל של נתב מחופש רק בשם הזה: מפתח של נתב אחר לעולם אינו בשימוש) |

מפתחות API שהוזנו תחת "מפתחות API" בתפריט של Akane Chat נכתבים לקובץ `.env` של IC-Source ושל כל דמות. ל-Sakana יש שתי רשומות: מנוי (`SAKANA_API_KEY`) ותשלום לפי שימוש (`NAMAZU_API_KEY`).

**סדר החיפוש** הוא זה שב"הגדרת מפתחות API" במדריך המשתמש (רק ארבעת השלבים האלה): 1. CharacterID_`apiKeyEnv` ← 2. `apiKeyEnv` ← 3. CharacterID_השם הסטנדרטי ← 4. השם הסטנדרטי (כל שם פעם אחת). לדמות עם המזהה `chara-1` (המזהה מומר לאותיות גדולות ו-`-` הופך ל-`_`):

כש-`apiKeyEnv` שונה מהשם הסטנדרטי (למשל `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

כש-`apiKeyEnv` הוא השם הסטנדרטי עצמו, או מושמט (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**מפתח ה-API של Sakana לתשלום לפי שימוש הוא נפרד**: עם `"provider": "sakana"` ו-`"apiKeyEnv": "NAMAZU_API_KEY"`, גם השם הסטנדרטי הוא `NAMAZU_API_KEY`, ולכן מחופשים רק `CHARA_1_NAMAZU_API_KEY` ← `NAMAZU_API_KEY`, ו-`SAKANA_API_KEY` של המנוי **לעולם** אינו בשימוש (כך ששום דבר לא מחויב על החוזה השני). לכל `apiKeyEnv` אחר של Sakana, השם הסטנדרטי הוא `SAKANA_API_KEY`.

רק Sakana רשאי להשמיט את `apiKeyEnv` (`SAKANA_API_KEY`). השמטה אצל ספק אחר היא שגיאה בדמות, ב"מודל AI ברירת מחדל" של Akane Chat, ב-Heaven's Door וב"הוספת דמות" כאחד (השם אינו מנוחש מהספק). ערך ריק ו-`PASTE_KEY_HERE` אינם נחשבים למפתחות.

מודל ללא מפתח API שמיש אינו שולח בקשה ועובר מיד לגיבוי הבא.

### 4.7 `fallback`

המודלים שמשמשים במקום הראשון כשאי אפשר להשתמש בו, לפי סדר העדפה.

**הגיבוי הוא ברמה אחת בלבד.** אם ב-`fallback` של A יש B וב-`fallback` של B יש C, דמות שמשתמשת ב-A לעולם לא מגיעה ל-C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- כל מזהה חייב להתקיים ב-`models`.
- מזהה שנכתב יותר מפעם אחת נוסה כמספר הפעמים שנכתב, בסדר שנכתב (חזרות אינן מאוחדות). כתיבת מודל שנכשל לעיתים קרובות כמה פעמים ברצף מנסה אותו כמה פעמים לפני שממשיכים (Gemini יכול להיכשל שלוש פעמים ולענות בניסיון הרביעי או החמישי).
- מודל ששירות ה-AI אינו מאפשר למפתח ה-API שלכם שום שימוש חינמי בו עובר לסוף הסדר למשך כשעה. אם זהו המודל הראשון וה-`auxModel` שלו נמצא ב-`fallback`, ה-`auxModel` מנוסה תחילה.
- מודלים עם `selectable: false` יכולים להיות יעדי גיבוי.
- מודלים של `disabledProviders` מוסרים לפני השליחה.
- כתיבת המודל הראשון עצמו מנסה אותו שוב בתוך המסלול (בפועל, ניסיון חוזר).

הסיבות העיקריות למעבר הלאה:

- אין מפתח API
- כשל רשת; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- מגבלת הזמן ללא נתונים (`idleTimeoutSeconds`)
- תשובה שבורה או ריקה (קודם מנוסה שוב עד שלוש פעמים עם אותו מודל; פעם אחת ב-Gemini)

חסימה של מדיניות הבטיחות של ספק (HTTP 451 וכדומה) אינה נעקפת במודל אחר בשיחה. רק עיבוד פנימי שלעולם אינו הופך לדיבור, כמו יצירת זיכרונות, עובר למודל הבא.

### 4.8 `selectable`

האם המודל מוצע כמודל ה-AI של דמות ("הוספת דמות", Heaven's Door, העורך של Akane Chat) וכ"מודל AI ברירת מחדל". השמטה פירושה `true`.

הרשימות הנפתחות עוקבות אחר הסדר של `models` (לא אחר השמות). ה-models.json המובנה נמצא ברשימה (לפי יצרן, החדש והגבוה ביותר קודם), והרשומות שאינן מוצעות נמצאות ליד בני משפחתן. מודל AI מותאם אישית שנוצר ב[פרטים] בא מיד אחרי המודל שממנו נוצר (הראשון שאינו מותאם אישית עם אותם `provider`, `apiModel` ו-`apiKeyEnv`), לפי סדר היצירה. גם `fugu-ultra` (Sakana Fugu Ultra) מוצע.

`false` אינו משבית את המודל: הוא עדיין יכול להיות יעד גיבוי, `auxModel`, והמודל של דמויות שכבר משתמשות בו.

`selectable` שייך למוצר (המשתמש אינו עורך אותו). עדכון מגדיר את ה-`selectable` של רשומה ב-models.json המותקן עם אותו מזהה לזה של המוצר (ומוסר כשברשומה של המוצר אין כזה, כך שהמודל מוצע).

מודל מוצע כשכל אלה מתקיימים:

1. `selectable` אינו `false`
2. הספק שלו אינו ב-`disabledProviders`
3. לדמות הזאת (או ל-IC-Source) יש מפתח API שמיש עבורו

### 4.9 `defaultCharacterModel` (חדש)

מסמן את מודל ה-AI ההתחלתי של דמויות חדשות.

- כשההגדרה "מודל AI ברירת מחדל" של Akane Chat נבחרה והיא שמישה, זה המודל ההתחלתי.
- אחרת, מבין המודלים השמישים נבחר הספק שמופיע ראשון ב-`models.json`, והמודל הראשון שלו עם `defaultCharacterModel: true` (או, אם אין, המודל הראשון שלו) הוא המודל ההתחלתי.

לכמה מודלים יכול להיות `true` (הסדר שלהם מכריע).

הסימונים המובנים: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), עבור Sakana Fugu Max (`fugu-max`, מנוי) ו-Fugu Max (`fugu-max-payg`, תשלום לפי שימוש), XAI Grok 4.7 (`grok-4.7`): אחד לכל מפתח API. הוספת דמות בוחרת מבין המודלים של המפתח הראשון שנמצא (עם מפתח התשלום לפי שימוש של Sakana בלבד: Fugu Max). עדכון אינו משנה את הסימונים של models.json מותקן.

### 4.10 `maxTokens`

מספר טוקני הפלט המרבי של יצירה אחת. מספר שלם 512–131072, ברירת מחדל 8192. במודל עם `contextWindowTokens`, ערך שבתוספת 1024 מגיע ל-`contextWindowTokens` נדחה (לא היה נשאר מקום לקלט).

זה לא חלון ההקשר. ערך שמעל המגבלה האמיתית של הספק אינו יכול לחרוג מהמגבלה הזאת.

ערכים מובנים (לפי ספק, כי מודלים שסופרים את החשיבה כחלק מהפלט עלולים להיקטע באמצע תשובה ב-8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

הערכים ב-`models.json` שלכם נשארים כמו שהם (הנתונים של משתמשי 0.8 משתנים רק דרך כלי ההגירה).

### 4.11 `contextWindowTokens`

חלון ההקשר של המודל, שמשמש להחלטה כמה קלט (כרטיס הדמות, Active Context, Recent Episodic, LongMemory, ידע, שיחה) Yaori דוחס פנימה. הוא לא נשלח ל-API. מספר שלם 2048–2000000.

- כשהוא מושמט, מניחים **65536** טוקנים לצורך תקצוב.
- תקציב הקלט הוא הקטן מבין "80% מהמגבלה" ו"מגבלה − מגבלת פלט − 1024" של המודל הקטן ביותר במסלול.
- לכן ערך גדול מהאמיתי עלול לגרום לקלט לגלוש במודל גיבוי. מעבר לתקציב הקלט הדמות עדיין מדברת, ללא שגיאה: כרטיס הדמות, הכללים, ה-Acquired Identity, האדם שאליו פונים וההודעה האחרונה נמסרים תמיד במלואם, השיחה והזיכרונות ככל שהם נכנסים, וזיכרון שאינו נכנס מושמט כולו, רשומה אחת בכל פעם ("הדיבור של דמות עם LLM מקומי" במדריך המשתמש). ערך קטן מדי משאיר פחות מקום לזיכרונות.

### 4.12 `idleTimeoutSeconds`

כמה שניות להמתין כששום דבר לא מגיע מה-API. מספר שלם של 1 ומעלה, ללא גבול עליון, ברירת מחדל 900 (ערך ארוך מ-2147483 השניות של טיימר ממתין זמן כזה). הערך המובנה הוא 900 שניות (Sakana Fugu Ultra 1800 שניות). הכסף והחשמל של קריאה שננטשה מתבזבזים, לכן אל תקצרו אותו יותר מדי.

הוא מתאפס בכל פעם שמגיעים נתונים, כך שזו **מגבלת השתיקה**, ולא המגבלה של הבקשה כולה. מודלים שחושבים זמן רב חורגים מהזמן בקלות כשהוא קצר מדי.

במודל AI מקומי (`provider` `local`) הזמן שבקשה ממתינה בתור של מאזן העומסים אינו נספר, ושרת שנעצר או שאי אפשר להגיע אליו מסיים את הקריאה בלי להמתין זמן כזה (כששום דבר לא מגיע במשך 15 שניות השרת נשאל, ושלוש שאלות ברצף ללא תשובה בתוך 5 שניות מסיימות אותה; לפחות כ-40 שניות). המגבלה של 10 דקות של מאזן העומסים עצמו אינה חלה על קריאה של דמות, ולכן ערך ארוך מ-600 שניות משמש כפי שהוגדר.

## 5. `temperature`

```json
"temperature": 1
```

אפשר לכתוב מספר מ-0 עד 2, אבל **האפשרות לכתוב והשליחה בפועל הם שני דברים שונים.**

| ספק / מודל | `temperature` |
|---|---|
| Meta (Muse Spark) | נשלח |
| GPT 6 Sol | נשלח רק כשהחשיבה כבויה בפועל (`effort: none`) |
| GPT 6.1 Sol | שגיאה |
| OpenAI אחרים | לא נשלח |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | שגיאה |
| Anthropic אחרים | לא נשלח |
| Grok 4.3, Grok 4.7 | שגיאה |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | שגיאה |
| Sakana | לא נשלח |
| Gemini | לא נשלח |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

שניהם אופציונליים. `"reasoning": {}` זהה להשמטת `reasoning` (לא צוין דבר).

- `enabled`: true / false
- `effort`: אחד משבעת הערכים `none` `minimal` `low` `medium` `high` `xhigh` `max`

**לא כל מודל מקבל את כל השבעה.** ראו 7.

## 7. חשיבה לפי מודל

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (לא `minimal`)
- `enabled: false` נשלח כ-`effort: none`. `enabled: true` בלי `effort` הוא `medium`. בלי `reasoning`, חלה ברירת המחדל של הספק (medium).
- `{ "enabled": false, "effort": "high" }` ו-`{ "enabled": true, "effort": "none" }` הם שגיאות.
- `temperature` נשלח רק עם `effort: none`.
- `verbosity` עובד רק במודל הזה (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (לא `none` ולא `minimal`)
- `enabled: false` ו-`temperature` הם שגיאות.

### 7.3 OpenAI אחרים (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) ו-GPT 6 Astra מקבלים `effort` `low` `medium` `high` `xhigh` `max` בלבד (`none` ו-`minimal` הם שגיאות); `temperature` ו-`enabled` הם שגיאות.

אפשר לכתוב את כל שבעת הערכים, אבל רק `effort` נשלח, בתור `"reasoning": { "effort": "..." }`. `enabled` אינו בשימוש. אם המודל מקבל את הערך תלוי במודל.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- החשיבה תמיד פועלת. `enabled: false` ו-`temperature` הם שגיאות.
- `enabled: true` נשלח כחשיבה אדפטיבית של Anthropic, ו-`effort` בתור `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` הוא שגיאה.
- עם `enabled: false`, משמשת חשיבת `between_tools`, ורק `low` `medium` `high` מותרים (`xhigh` ו-`max` הם שגיאות).

### 7.6 Anthropic אחרים (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` נשלח בתור `thinking.type` (true: `adaptive`, false: `disabled`) ו-`effort` בתור `output_config.effort`. צירוף שהמודל אינו תומך בו עלול להידחות על ידי הספק. הדברים הבאים נבדקים בעלייה, לפי המפרטים הרשמיים:

- Claude Fable 5.2 (מובנה), Fable 5.1, Fable 5: החשיבה האדפטיבית תמיד פועלת, ולכן `enabled: false` הוא שגיאה. `effort` הוא `low` `medium` `high` `xhigh` `max`. `temperature` הוא שגיאה.
- Claude Opus 5: `enabled: false` הוא שגיאה עם `effort` `xhigh` או `max` (ה-API מחזיר 400 על הצירוף הזה).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): לא נמצא ב-`models.json` המובנה (הפרישה הרשמית שלו היא ב-2026-10-15 או אחריו). אם תכתבו אותו ב-`models.json` שלכם, הבדיקות הן: מודל חשיבה מורחבת ידנית (`thinking.type: "enabled"` עם `budget_tokens`), לא אדפטיבי, וללא `output_config.effort`. תקציב חשיבה לא מומש, ולכן `enabled: true` ו-`effort` הם שגיאות (`enabled: false` או השמטה). חלון ההקשר שלו הוא 200K.
- הרשומה הקלה של Claude Opus 4.8, `claude-opus-4-8-aux` (ה-`auxModel` של Claude 4.x במקום Claude Haiku 4.5): אותו `apiModel` כמו `claude-opus-4-8` הרגיל, `selectable: false` (לא מוצע כמודל של דמות; ההחרגה היא `selectable` ב-`models.json`, לא קוד), `maxTokens` 8192 ו-`"reasoning": { "enabled": false, "effort": "low" }` (חשיבה כבויה, המאמץ הנמוך ביותר). זהו ה-`auxModel` של `claude-opus-4-8` ושל `claude-opus-4-7` וה-`fallback` הראשון של `claude-haiku-5-5`. התמחור שלו הוא כמו של Opus 4.8 ($5 / $25 ל-MTok), כך שעבודה פנימית עולה יותר מאשר ב-Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: `high` `xhigh` `max` בלבד (רשמית: `high` ו-`xhigh`; `max` מתקבל ומטופל כ-`xhigh`; כל Fugu נבדק באותו אופן)
- רק `"reasoning": { "effort": "..." }` נשלח. אין `enabled`; כתיבתו היא שגיאה.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- החשיבה פועלת כברירת מחדל. מחליפים אותה עם `enabled` (true / false), שנשלח בתור `"chat_template_kwargs": { "thinking": true|false }`. `effort` אינו במפרט הרשמי, ולכן כתיבתו היא שגיאה.
- `max_output_tokens` (`maxTokens`) כולל את טוקני החשיבה (ברירת המחדל הרשמית היא 65,536). ה-`maxTokens` המובנה הוא 32768 (4.10).
- חלון ההקשר הוא 256K (ה-`contextWindowTokens` המובנה הוא 256000).
- שיחות מתמשכות: לפי המפרט הרשמי ה-API הוא חסר מצב (stateless), וה-`output` של התשובה הקודמת (כולל ה-`namazu_encrypted_content` של חיפוש באינטרנט שבוצע) מצורף ללא שינוי ל-`input` של הבקשה הבאה. לדיבור (האמירה ושכתוב הטיוטה; לא SpeechIntent ולא יצירת זיכרונות), הדמות שומרת בזיכרון את ה-`output` האחרון שהושלם בצ'אט ומציבה אותו לפני ה-`input` של בקשת הדיבור הבאה. נשמרת רק התשובה האחרונה לכל צ'אט, רק לאותו `apiModel`, ורק כל עוד התהליך של הדמות רץ (שום דבר לא נכתב לקובץ; האמירה הראשונה אחרי הפעלה מחדש מתחילה בלעדיו). בקשה שנכשלה מבטלת את הפלט השמור, והבקשה הבאה מתחילה נקייה. נשמרים לכל היותר 64 צ'אטים (הישן ביותר נזרק ראשון) ורשומה אחת היא לכל היותר 2 MiB (מעבר לכך היא נרשמת ביומן ואינה משוחזרת). Fugu והספקים האחרים אינם מושפעים.

### 7.9 Gemini

החשיבה נשלחת בתור `thinkingConfig.thinkingLevel`; הערכים המתקבלים הם לפי מודל (רמות החשיבה הרשמיות):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) לא נמצא ב-`models.json` המובנה (רשימות הגיבוי מציינות את Gemini 3.5 Flash-Lite; הכיבוי הרשמי שלו הוא ב-2027-05-07 או אחריו). אם תכתבו אותו ב-`models.json` שלכם, הבדיקות שלמעלה חלות.

כל ערך אחר (`none`, `xhigh`, `max`, או `minimal` היכן שאינו נתמך) הוא שגיאת עלייה. בלי `effort`, לא נשלח `thinkingConfig` וחלה רמת ברירת המחדל של המודל. `enabled` אינו בשימוש.

אין שדה `thinkingLevel` (הוא שגיאה). השתמשו ב-`reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- בדרך כלל Chat Completions, כש-`effort` נשלח בתור `reasoning_effort`.
- בחיפוש באינטרנט, Responses, עם `"reasoning": { "effort": "..." }`. אז `none` אינו מותר, ו-`max` רק עם Muse Spark 1.3.
- `temperature` נשלח בשני המקרים. `enabled` אינו בשימוש.

`medium` תקף, אבל Yaori קורא למודל כמה פעמים בתור אחד (SpeechIntent ודיבור, ...), כך שזמני ההמתנה מצטברים. אם תשובות מהירות חשובות, התחילו עם `"reasoning": {}` (לא צוין דבר) ונסו `low` וכן הלאה כשצריך.

### 7.11 xAI (Grok 4.3, Grok 4.7; ספק חדש)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` ו-`temperature` הם שגיאות.
- רק `"reasoning": { "effort": "..." }` נשלח.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (מובנה: `low`)
- החשיבה האדפטיבית פועלת כברירת מחדל. `enabled: false` ו-`temperature` הם שגיאות.
- החשיבה נספרת כחלק ממגבלת הפלט, ולכן `maxTokens` הוא 32768.
- זהו ה-`auxModel` של Claude 5 ואילך (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). כשאי אפשר להשתמש בו, ה-`fallback` שלו עצמו עובר ל-`claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: `low` `medium` `high` בלבד (נשלח בתור `thinkingLevel`)
- ה-API מתעלם מ-`temperature`, ולכן כתיבתו היא שגיאה. `enabled` אינו בשימוש.
- מגיע עם `maxTokens` 32768 (החשיבה נספרת כחלק מהפלט, ולכן 8192 עלול לקטוע תשובה מורכבת).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) זהה, עם `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) כמו Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) זהה, עם `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (אין `none`; `max` גם בחיפוש באינטרנט)
- התמיכה שלו ב-`temperature` לא אושרה, ולכן כתיבתו היא שגיאה.
- מגיע עם `"reasoning": {}` (בהחלטת המודל). הוא עולה בערך פי ארבעה מ-Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) זהה (`effort` מ-`minimal` עד `max`, אין `none`, `temperature` הוא שגיאה). בלי מאמץ ה-API חושב ב-`max`, ולכן הוא מגיע עם `"effort": "low"`. ה-Aux (`auxModel`) של מודלי Meta הוא Muse Ember (בערך עשירית מהמחיר של Muse Spark).

### 7.15 LLM מקומי (`provider: local`)

- מודל הדיבור גם ב-LLM מקומי, וחיפוש באינטרנט גם עם LLM מקומי. שרת שעונה כמו Chat Completions של OpenAI (Ollama, השרת של llama.cpp, vLLM וכדומה) הופך למודל ה-AI של דמות.
- `baseUrl`: כתובת ה-/v1 של השרת (מודל מובנה על GPU אחד, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). בלעדיה המודל אינו רשום ומדולג בלי קריאה (כמו מודל בלי מפתח ה-API שלו). ה"עריכה" של דמות ומודל ה-AI המוגדר כברירת מחדל בהגדרות של Akane Chat מציגים אותו עם "(לא הוגדרה כתובת)": בחרו בו, ואז הזינו את הכתובת ב[פרטים].
- `searchUrl`: כתובת ה-SearXNG לחיפוש באינטרנט (`http://<address of that PC>:8888`). LLM מקומי מקבל את כלי החיפוש `web_search` כשיש לו היכן לחפש; כשהוא קורא לו, הדמות מחפשת ומחזירה את התוצאות (עד 4 חיפושים לתשובה כברירת מחדל, ש"חיפושים לכל אמירה" של הדמות ב"קוגניציה / זיכרון" משנה ל-1 עד 20; כשתוצאות נוספות לא ייכנסו להקשר של המודל (`contextWindowTokens`), החיפושים נעצרים שם והוא עונה במה שמצא; 5 המובילות; המקורות אחרי התשובה). היכן הוא מחפש: ב-SearXNG של `searchUrl`, או בלעדיו ב-Brave Search API עם מפתח ה-API של הדמות "Brave Search (חיפוש באינטרנט)" (`BRAVE_SEARCH_API_KEY`). בלי אף אחד מהם אין חיפוש. `setup-searxng` מתקין את SearXNG (עם פורמט ה-json מופעל).
- `apiKeyEnv`: אופציונלי, רק לשרת שדורש מפתח (בלעדיו מחפשים את `LOCAL_LLM_API_KEY`, והוא נקרא גם בלי מפתח).
- `reasoning`: `enabled` בלבד. `false` מכבה את החשיבה (נשלחים `reasoning_effort: "none"` ו-`chat_template_kwargs.enable_thinking: false`). `effort` הוא שגיאה. `temperature` מ-0 עד 2; `verbosity` הוא שגיאה.
- שניים מובנים (שניהם לא רשומים): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) ו-`local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). כל אחד הוא מודל ה-Aux של עצמו, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, וב-`fallback` יש את כל הספקים כמו במודלים האחרים (ספק בלי המפתח שלו מדולג; הסירו את הגיבוי ב[פרטים] כדי להרחיק אותו מהענן).
- שניים של Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) ומודל ה-Aux שלו `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). כל [פרטים] מקבל את הכתובת שלו. כמה GPU משמשים דרך הכתובת היחידה של מאזן העומסים (כש"הוספת מודלי AI מקומיים" הגדיר אותו על כמה GPU; `…:11434/v1`), ולכן שניהם מקבלים את אותה כתובת (כתובת שונה רק כשה-Aux רץ על שרת משלו).
- שניים של Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) ומודל ה-Aux שלו `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). ל-GPU של 11 עד 12 GB. משמשים כמו Gemma 4 12B (עם `--multi-gpu`, הכתובת היחידה של מאזן העומסים לשניהם).
- כדי להתקין אותו במחשב הזה (או במחשב אחר ב-LAN), השתמשו ב"הוספת מודלי AI מקומיים" בדף ההגדרות של Yaori: מודל מובנה על GPU אחד רץ על llama-server של llama.cpp (פורט 8096, אורך הקשר 32768); מודל על כל ה-GPU ומועמד שאינו מובנה רצים על Ollama, ששומר על אורך ההקשר (פורט 11434, `OLLAMA_CONTEXT_LENGTH`, ברירת מחדל 32768). למודל אחר, הוסיפו רשומה עם שם המודל הזה ב-`apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- המודלים של Mistral AI. הם נקראים ב-`https://api.mistral.ai/v1/chat/completions`, עם המפתח של השורה Mistral AI ב"מפתחות API" (`MISTRAL_API_KEY`). Mistral היא חברה צרפתית; השיחה עוברת לשרתים של Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (מובנה: `medium`). רק `reasoning_effort` נשלח.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (מובנה: `none`). רק `reasoning_effort` נשלח.
- `enabled` ו-`temperature` הם שגיאות.
- הוא קורא תמונות (`vision: true`). חיפוש באינטרנט רק כשלדמות יש מפתח Brave Search API, עם אותו כלי (`web_search`) כמו של LLM מקומי.
- שניים מובנים: `mistral-large-4` (מודל ה-Aux שלו הוא `mistral-small-4`, `contextWindowTokens` 1048576) ו-`mistral-small-4` (`apiModel: mistral-small-2603`; מודל ה-Aux של עצמו, `contextWindowTokens` 256000); לשניהם `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- המודלים של DeepSeek. הם נקראים ב-`https://api.deepseek.com/chat/completions`, עם המפתח של השורה DeepSeek ב"מפתחות API" (`DEEPSEEK_API_KEY`). DeepSeek היא חברה סינית; השיחה עוברת לשרתים של DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) ו-DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (מובנה: `high`; `none` אינו חושב). רק `reasoning_effort` נשלח.
- `enabled` ו-`temperature` הם שגיאות.
- Flash קורא תמונות (`vision: true`); Pro קורא טקסט בלבד. חיפוש באינטרנט רק כשלדמות יש מפתח Brave Search API, עם אותו כלי (`web_search`) כמו של LLM מקומי.
- שניים מובנים: `deepseek-v4-pro` (מודל ה-Aux שלו `deepseek-flash`) ו-`deepseek-flash` (מודל ה-Aux של עצמו), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- מודלי Kimi של Moonshot AI. הם נקראים ב-`https://api.moonshot.ai/v1/chat/completions`, עם המפתח של השורה Moonshot AI Kimi ב"מפתחות API" (`MOONSHOT_API_KEY`). Moonshot AI היא חברה סינית; השיחה עוברת לשרתים של Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) תמיד חושב. `effort`: `low` `high` `max` (מובנה: `high`). רק `reasoning_effort` נשלח.
- גם Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) תמיד חושב. `effort`: `low` `medium` `high` `xhigh` `max` (מובנה: `high`). הטווח הזה כתוב ב-`capabilities` של הרשומה שלו (7.19).
- `enabled` ו-`temperature` הם שגיאות.
- שניהם קוראים תמונות (`vision: true`). חיפוש באינטרנט רק כשלדמות יש מפתח Brave Search API, עם אותו כלי (`web_search`) כמו של LLM מקומי.
- שניים מובנים: `kimi-k3.1-pro` ו-`kimi-k3.2-flash` (כל אחד מודל ה-Aux של עצמו), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 מה שהרשומה של מודל מצהירה שהוא מקבל (`capabilities`)

- למודל חדש שהטבלאות של המוצר (7.1 עד 7.18) אינן מזכירות, הרשומה שלו יכולה להצהיר ב-`capabilities` מה הוא מקבל. במודל שמצהיר עליהם, [פרטים] מציע את הערכים האלה במקום הטבלה של המוצר, ובדיקת העלייה והבקשות כפופות להם (ערך שמחוץ להם הוא שגיאה). גם Kimi K3.2 Flash המובנה (7.18) כותב כך את הטווח שלו.
- נכתב כ-`{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. כותבים את כל הארבעה. `effortsWhenDisabled` ו-`effortsWhenEnabled` (חלק מ-`efforts`) אופציונליים: הרמות כשהחשיבה כבויה או פועלת.
- אפשר להצהיר רק על מה שהבקשה של הספק שולחת: `reasoningEnabled` ל-`anthropic` ול-`sakana`, `temperature: true` ל-`meta`; `verbosity` ריק (`[]`) לכל ספק. על `efforts` אפשר להצהיר לכל ספק. `local` ו-`router` אינם מקבלים אף אחד (שגיאה).
- `capabilities` בצורה אחרת (שדה או רמה לא מוכרים, ערך שנכתב פעמיים, הגדרה שאי אפשר להצהיר עליה) היא שגיאת עלייה.
- עדכון נותן למודל שהמוצר מספק את ה-`capabilities` של המוצר (ומסיר אותן כשברשומה של המוצר אין כאלה, כמו `pricing`). מודל שהוספתם שומר על שלו.

## 8. `verbosity`

```json
"verbosity": "medium"
```

אחד מ-`low` `medium` `high`, **ל-GPT 6 Sol בלבד**. בכל מודל אחר זו שגיאה בעלייה. הוא נשלח בתור `"text": { "verbosity": "..." }` של OpenAI Responses API.

## 9. מודלי Embedding (`embeddingModels` וה-`embedding` של כל מודל)

מודלי ה-Embedding שמשמשים לשליפת זיכרונות לטווח ארוך ושל זיכרון המחקר. הם רשומים ב-`embeddingModels`, ו**כל מודל AI מציין באמצעות `embedding` את אלה שהוא משתמש בהם** (מאפיין של מודל ה-AI, כמו מודל ה-Aux שלו). דמות משתמשת באלה של מודל ה-AI שלה, ואינה מחליפה אותם בזמן שמודל גיבוי עונה. מודל שצוין (סומן) משמש בכל מקרה; מודל שלא צוין לעולם אינו בשימוש (בעיקר בגלל החיוב). אין חלקים `longMemory` ו-`semanticKnowledge` ב-`settings.json` (איתם הדמות לא עולה).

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

| שדה | משמעות |
|---|---|
| `id` | חובה. 1-80 אותיות, ספרות, `.`, `_`, `-`; שונה מהאחרים ברשימה |
| `label` | חובה. השם שמוצג (1-120 תווים) |
| `provider` | חובה. `openai` / `google` / `openai-compatible` (שרת תואם ל-OpenAI, כמו LLM מקומי) / `sparse` (שרת של embeddings דלילים, מפתח מילות המפתח; השרת עונה ל-POST `/embed_sparse`; ללא `size` או `dimensions`) / `router` (מודל Embedding של הנתב התואם ל-OpenAI: `baseUrl` הוא הכתובת של הנתב, `apiKeyEnv` הוא `ROUTER_API_KEY`; נכתב על ידי החלון של הנתב; הדמות פונה ל-`<baseUrl>/embeddings` כפי שהיא פונה לשרת תואם ל-OpenAI; זה אינו שרת מקומי, ולכן ברירת המחדל המקומית לא בוחרת בו) |
| `model` | חובה. 1-160 תווים |
| `size` | אופציונלי. מספר הממדים שהמודל מייצר (מוצג; מספר שלם 1-65536) |
| `dimensions` | מספר הממדים המבוקש (מספר שלם 1-65536). חובה ב-Google Gemini; נשלח במודלים של OpenAI, מקומיים ונתבים רק כשהוא כתוב |
| `baseUrl` | הכתובת עד `/v1` (http או https). ברירת המחדל של openai היא `https://api.openai.com/v1`. מודל מקומי הופך ל"רשום" (שמיש) ברגע שהיא כתובה. לא עבור google. חובה ב-`router` (הכתובת של הנתב) |
| `apiKeyEnv` | ברירת מחדל `OPENAI_API_KEY` ב-openai, `GEMINI_API_KEY` ב-google ו-`ROUTER_API_KEY` ב-router (החלון של הנתב כותב את שם המפתח של הנתב הזה: `ROUTER_2_API_KEY` …). אופציונלי במודלים מקומיים |
| `pricing` | אופציונלי. דולר אמריקאי ל-1M טוקנים (`usdPer1MTokens`, פלט 0; "pricing" בהמשך), לחישוב העלות בקובץ ה-CSV של השימוש ב-AI Model Activity |
| `recallFloor` | אופציונלי. סף השליפה (0 עד 1): זיכרונות וידע עם דמיון של לפחות הסף הזה לפי המודל הזה הם המועמדים שלו (מחצי ממנו כששום דבר לא מגיע אליו). כשהוא לא כתוב: 0.22 ב-dense (`openai`, `google`, `openai-compatible`, `router`), ו-0 ב-`sparse` (ציון דליל הוא סכום מכפלות המשקלים של הטוקנים המשותפים, לא דמיון, ולכן כל דבר מעל 0 הוא מועמד). מודלים נותנים ערכי דמיון בצורה שונה, ולכן לכל אחד יש סף משלו. אפשר לשנות אותו גם במסך, ליד הממדים |
| `dense` | אופציונלי. מודל `sparse` בלבד (בוליאני). כשהוא `true`, השרת שלו מתבקש גם את הווקטור הצפוף (dense) באותה בקשה; הוא נשמר באותה שורה כמו המשקלים, והשליפה מצרפת את רשימת המשקלים ואת רשימת הווקטורים הצפופים לפי דירוג. שינוי מייצר מחדש את הזיכרונות והידע. `false` נשאר כפי שנכתב (עדכון מוסיף רק את מה שלא כתוב). במסך: "השתמש גם בווקטור הצפוף שלו" ב[פרטים] |
| `denseRecallFloor` | אופציונלי. מודל `sparse` בלבד (0 עד 1). הסף של הרשימה הצפופה; 0.22 כשמושמט |
| `vision` | אופציונלי. מודל `google` או `openai-compatible` בלבד (true או false). כשהוא `true`, המודל מייצר גם וקטורים של התמונות שהדמות זוכרת (קובצי ה-PNG שהודבקו בצ'אטים שלה); הם באותו מרחב כמו המילים, כך שאפשר למצוא תמונה לפי מה שהיא מראה. מילים בלבד כשמושמט |
| `visionLimits` | אופציונלי, רק עם `vision` `true`. התמונה הגדולה ביותר שהמודל מקבל (נכתב כמו תחת "visionLimits" בהמשך; מודל של Google כפוף ל-`maxBytes` בלבד). תמונה גדולה יותר מוקטנת כולה, תוך שמירה על צורתה, לפני שהיא נשלחת. לשני המודלים המובנים של Google יש `maxBytes` 14000000, ולשני מודלי Qwen3-VL-Embedding יש `patchSide` 32 ו-`maxPatches` 1800 (התמונה הגדולה ביותר של המודל) |
| `inputFormat` | אופציונלי. מודל `openai-compatible` בלבד. `qwen3-vl-embedding`: כל טקסט וכל תמונה נשלחים כשהם כתובים בצורה הייחודית של Qwen3-VL-Embedding (תבנית הצ'אט שלו עם ההוראה "Represent the user's input."), כי llama-server של llama.cpp מוסר למודל את מה שנשלח אליו כמו שהוא. תמונה נשלחת כאובייקט של חלקים עם ה-PNG ככתובת data URL (`{"content": [...]}`), וקטור אחד לכל אחת. בלעדיו, טקסט נשלח כמו שהוא |

הרשימה המובנית (`embeddingModels`) מציעה את המודלים האלה: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B (BGE-M3 sparse מיועד למילות מפתח; האחרים הם וקטורים של המשמעות של מילים או של תמונות). תחילה אלה: OpenAI `text-embedding-3-small` (1536) ו-`text-embedding-3-large` (3072), Google `gemini-embedding-2` עם 1536 ועם 3072 ממדים, ו-Qwen3-Embedding המקומיים 0.6B (1024), 4B (2560) ו-8B (4096) (שמות המודלים של Ollama; אינם שמישים עד ש-`baseUrl` נכתב. כדי להריץ אותם עם Ollama במחשב הזה, הגדירו אותם תחת "Embedding" ב"הוספת מודלי AI מקומיים" בדף ההגדרות (הוא מתקין את Ollama, מוריד את המודל, בודק את הכתובת `http://127.0.0.1:11434/v1` ומגדיר אותה). עם Ollama במחשב אחר ב-LAN: "אפשר ל-Yaori במחשבים אחרים להשתמש בשרתים האלה" בחלון של המחשב ההוא, [בדיקת החיבור] עם הכתובת שלו תחת [שרת מקומי / מחשב אחר] של "הוספת מודלי AI מקומיים" במחשב של Yaori, ו-`baseUrl` הוא `http://<that PC's address>:11434/v1`). אפשר להוסיף כל מספר של LLM מקומיים. את מספר הממדים של מודל מקומי (`dimensions`) אפשר להזין גם במסך. הסף (`recallFloor`) של כל אלה מגיע כ-0.22. BGE-M3 sparse הוא `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (מפתח מילות המפתח; שמיש ברגע שה-`baseUrl` של השרת שאתם מכינים נכתב; BGE-M3 תחת "Embedding" ב"הוספת מודלי AI מקומיים" מתקין אחד במחשב הזה (המסך הזה מריץ את `setup-bge-m3-sparse`); לעולם אינו ברירת מחדל, ומשמש רק כשהוא מסומן; הוא מגיע גם עם `"dense": true, "denseRecallFloor": 0.22`, ומשתמש במשקלים הדלילים של BGE-M3 ובווקטור הצפוף שלו מאותו חישוב (ColBERT אינו בשימוש); ה-`recallFloor` של מודל `sparse` הוא 0 כשהוא לא כתוב). הרשומות של Google `gemini-embedding-2` (בכל אחד מהממדים) מגיעות עם `"vision": true` (המודל מקבל גם תמונות). רשומות Qwen3-VL-Embedding המקומיות, 2B (`qwen3-vl-embedding-2b`, 2048) ו-8B (`qwen3-vl-embedding-8b`, 4096) (סף 0.22), מגיעות עם `"vision": true` ו-`"inputFormat": "qwen3-vl-embedding"` (תמונות ומילים במרחב אחד). הן רצות על llama-server של llama.cpp, לא על Ollama, ואינן שמישות עד ש-`baseUrl` נכתב: "Embedding של תמונות (Qwen3-VL-Embedding)" תחת "Embedding" ב"הוספת מודלי AI מקומיים" מגדיר אחד במחשב הזה (הוא מוריד את llama.cpp (הגרסה: "גרסת GPU וגרסת CPU" במדריך המשתמש) ואת קובץ ה-GGUF של המודל ואת חלק הראייה, כ-2.7 GB ל-2B ו-9.2 GB ל-8B, מפעיל את השרת ב-`http://127.0.0.1:8095/v1`, ש-start-all מפעיל מאז ואילך, ומגדיר אותו).

**ה-`embedding` של כל מודל AI**: מערך של מזהים מהרשימה (כל אחד פעם אחת). כשיש כמה, כל אחד מייצר וקטורים משלו והשליפה מחפשת בכולם בבת אחת (מה שנמצא באחד מהם נשלף; הזמן והעלות גדלים עם המספר). התוצאות של המודלים (כל אחת נחתכת לפי הסף שלה) ושל חיפוש מילות המפתח (BM25) מצורפות לפי דירוג (RRF), לא לפי דמיון. `[]` אינו משתמש באף אחד (חיפוש טקסט בלבד). **בלעדיו, ברירת המחדל**:

1. המודל של אותה חברה עם 1536 ממדים (מודלי AI של OpenAI: `openai-3-small`; מודלי AI של Google: `gemini-1536`; מודל AI של הנתב: מודל ה-Embedding של הנתב שידוע שיש לו 1536 ממדים (`dimensions`, ואם אין אז `size`, הוא 1536; הראשון ברשימה))
2. אחרת LLM מקומי רשום (רשומה מקומית עם `baseUrl`; הראשונה ברשימה)
3. אחרת מודל ה-1536 ממדים של חברה שמפתח ה-API שלה רשום (OpenAI, ואחריה Google)

ברירת המחדל אינה נשמרת, אלא נקבעת בזמן השימוש. כל עוד אין כזו, משמש חיפוש טקסט בלבד, ומפתח שנשמר מאוחר יותר נכנס לשימוש מיד. ל-Anthropic, ל-Sakana, ל-xAI ול-Meta אין כאן מודל Embedding (ברירת המחדל שלהם היא 2 או 3).

הווקטורים נשמרים לפי סוג, מודל ומספר הממדים המבוקש: מודל אחר משאיר את הווקטורים הקודמים, וחזרה אינה מייצרת שום דבר מחדש. אחרי שינוי, הווקטורים של המודלים החדשים מיוצרים בתורם. בדרך כלל בוחרים את המודלים בתחתית [פרטים] ב"עריכה" של דמות ב-Akane Chat ("מודל Embedding": "השתמש בברירת המחדל", או, כשזה לא מסומן, תיבות הסימון של הרשימה ורישום של LLM מקומיים).

**כשלי Embedding**: כשה-Embedding נכשל למרות שמפתח API מוגדר (מפתח לא תקף, מגבלות, השבתה של השירות), נרשם ביומן `[ERROR] [Embedding] ...` (רק 4 התווים האחרונים של המפתח; אותו כשל לכל היותר פעם בשעה). בינתיים חיפוש הזיכרון ממשיך בחיפוש טקסט. הוא לעולם אינו עובר למודל אחר. מודל שאינו עונה בתוך 5 דקות ננטש ונחשב לכשל.

## 10. טבלה מהירה לפי ספק

| ספק / מודל | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | רק כשכבוי | בשימוש | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | שגיאה | false הוא שגיאה | low/medium/high/xhigh/max | שגיאה |
| OpenAI אחרים | לא נשלח | לא בשימוש | תלוי ב-API | שגיאה |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | שגיאה | false הוא שגיאה | low/medium/high/xhigh/max | שגיאה |
| Claude Sonnet 5.5 | שגיאה | בשימוש | low/medium/high/xhigh/max (low/medium/high כש-false) | שגיאה |
| Claude Fable 5.2, Fable 5.1, Fable 5 | שגיאה | false הוא שגיאה | low/medium/high/xhigh/max | שגיאה |
| Claude Opus 5 | שגיאה | false לא עם xhigh/max | low/medium/high/xhigh/max | שגיאה |
| Claude Haiku 4.5 (לא ב-models.json המובנה) | לא נשלח | true הוא שגיאה | שגיאה (אין effort) | שגיאה |
| Anthropic אחרים | לא נשלח | נשלח בתור thinking.type | תלוי ב-API | שגיאה |
| Fugu (כל מודל) | לא נשלח | שגיאה | high/xhigh/max | שגיאה |
| Namazu | לא נשלח | chat_template_kwargs.thinking | שגיאה (אין effort) | שגיאה |
| Gemini | לא נשלח (Gemini 4: שגיאה) | שגיאה | לפי מודל (7.9; מושמט: ברירת המחדל) | שגיאה |
| Meta (Muse Spark) | נשלח | לא בשימוש | תלוי ב-API (Responses: אין none, max רק ב-1.3) | שגיאה |
| Grok 4.3 | שגיאה | שגיאה | none/low/medium/high/xhigh | שגיאה |
| Grok 4.7 | שגיאה | שגיאה | low/medium/high/xhigh | שגיאה |
| Mistral Large 4 | שגיאה | שגיאה | low/medium/high | שגיאה |
| Mistral Small 4 | שגיאה | שגיאה | none/high | שגיאה |
| DeepSeek V4 Pro | שגיאה | שגיאה | none/low/high/max | שגיאה |
| DeepSeek V4.1 Flash | שגיאה | שגיאה | none/low/high/max | שגיאה |
| Kimi K3.1 Pro | שגיאה | שגיאה | low/high/max | שגיאה |
| Kimi K3.2 Flash | שגיאה | שגיאה | low/medium/high/xhigh/max | שגיאה |
| Claude Haiku 5.5 | שגיאה | false הוא שגיאה | low/medium/high/xhigh/max | שגיאה |
| Gemini 4 Carbon | שגיאה | שגיאה | low/medium/high | שגיאה |
| Muse Wonder, Muse Ember | שגיאה | שגיאה | מ-minimal עד max (אין none) | שגיאה |
| Gemini 4 Hydrogen | שגיאה | שגיאה | low/medium/high/xhigh | שגיאה |
| Gemini 4 Neon | שגיאה | שגיאה | low/medium/high/xhigh | שגיאה |
| Gemini Helium | שגיאה | שגיאה | minimal/low/medium/high/xhigh | שגיאה |

## 11. תבניות

### 11.1 מודל שיחה בלי חשיבה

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

### 11.2 מודל עם חשיבה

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

השתמשו רק בערכי `effort` שהמודל מקבל.

## 12. הוספת מודל חדש

1. בחרו את הספק (אחד מהשמונה שב-3.).
2. בדקו את מזהה מודל ה-API הרשמי ברשימת המודלים של הספק.
3. בחרו `id` ייחודי עבור Yaori.
4. כתבו את המזהה הרשמי של ה-API ב-`apiModel`.
5. כתבו את מודל ה-Aux, מודל קל מאותו ספק (או המודל עצמו), ב-`auxModel`.
6. בחרו את משתנה מפתח ה-API (עם השם הסטנדרטי, משמש מפתח ה-API שהוזן תחת "מפתחות API" ב-Akane Chat).
7. הגדירו את `maxTokens` לפלט המרבי של המודל ואת `contextWindowTokens` לחלון ההקשר האמיתי שלו.
8. בדקו אילו ערכי חשיבה הוא מקבל. לשיחת יומיום, אל תעלו אותה יותר מהנדרש.
9. פרטו במפורש את מודלי ה-`fallback`.
10. `selectable: true` רק כשדמויות אמורות להיות מסוגלות לבחור בו; `defaultCharacterModel: true` כדי להפוך אותו למודל ההתחלתי של דמויות חדשות.
11. הכניסו את אותה הגדרה ל-`config\models.json` של הדמויות שמשתמשות בו ושל IC-Source.
12. הפעילו מחדש את הדמויות האלה ובדקו ב-`console.txt` וב"שגיאות אחרונות" אם יש שגיאות.
13. ב-AI Model Activity, בדקו את המודל שבו נעשה שימוש בפועל, את הגיבויים ואת זמני התגובה.

## 13. טעויות נפוצות

### 13.1 לחשוב ש-`id` ו-`apiModel` הם אותו דבר

הם לא. `id` הוא השם של Yaori עצמו; `apiModel` הוא השם הרשמי של ה-API.

### 13.2 לכתוב את חלון ההקשר ב-`maxTokens`

לא. `maxTokens` הוא מגבלת הפלט; `contextWindowTokens` הוא המגבלה של הקלט והפלט יחד.

### 13.3 לצפות שהגיבוי של גיבוי ישמש

הוא לא ישמש. הגיבוי הוא רק הרמה האחת שכתובה במודל הראשון. גם `auxModel` הוא ברמה אחת.

### 13.4 לכתוב ב-`auxModel` מודל של ספק אחר

זו שגיאה. `auxModel` חייב להיות מודל של אותו ספק.

### 13.5 לצפות ש-`selectable: false` ישבית מודל

הוא לא משבית. הוא רק מוציא אותו מהאפשרויות; הוא עדיין יכול להיות יעד גיבוי או `auxModel`. כדי לעצור אותו לגמרי, השתמשו ב-`disabledProviders`.

### 13.6 לצפות שכל שבעת ערכי `reasoning.effort` יעבדו בכל מקום

הם לא. הערכים המשותפים הם קבוצת-על; בדקו את המגבלות של כל מודל ב-7.

### 13.7 לצפות ש-`none` יכבה את החשיבה של Gemini

הוא לא. אי אפשר לכתוב `none` ב-Gemini: איתו הדמות לא עולה. ראו 7.9 לערכים שאפשר לכתוב.

### 13.8 לערוך רק את `models.json` של IC-Source

דמויות קיימות לא משתנות. דמות משתמשת ב-`config\models.json` שבתיקייה שלה.

### 13.9 לכתוב `thinkingLevel` או `together`

אף אחד מהם אינו מתקבל; שניהם שגיאות בעלייה. כלי העדכון אינו מתקן אותם; הסירו אותם ידנית.

## 14. מה `models.json` אינו מגדיר

- את מודל ה-AI שדמות משתמשת בו (ה-`model` של כרטיס הדמות, שנבחר ב"הוספת דמות", ב-Heaven's Door או בעורך של Akane Chat)
- את "מודל AI ברירת מחדל" (הגדרה של Akane Chat, שנשמרת בתור `defaultModel` ב-`config\settings.json`; משמש במקום כשלמודל ה-AI של הדמות עצמה אין מפתח API או שהספק שלו מכובה)
- הפעלה/כיבוי של חיפוש באינטרנט (הגדרה של כרטיס הדמות)
- הגדרות קוגניציה כמו מספר הפריטים של Active Context, וכן אדם / גוף תותב / אנדרואיד (כרטיס הדמות)
- את הכתובת של API השיחה, או ספק לא מוכר

## 15. איך לחשוב על זה בפועל

`models.json` אינו רק רשימת מודלים, אלא **טבלת הניתוב של המודלים** של כל דמות. ששת השדות החשובים ביותר:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

במודל חדש, בדקו קודם ששיחה רגילה עובדת כש-reasoning ריק, ורק אז העלו את החשיבה כשצריך; כך קל יותר לבודד בעיות.

לשיחת יומיום, החשיבה הגבוהה ביותר אינה תמיד הטובה ביותר. תור אחד קורא למודלים כמה פעמים (SpeechIntent ← דיבור, ...), כך שזמן החשיבה של כל קריאה מצטבר לאורך השיחה. משימות פנימיות קלות עוברות ל-`auxModel`, ולכן מודל מהיר הוא בחירה טובה שם.

## 16. מדריך ערכים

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

## 17. לסיום

"ניתן להגדרה" במדריך הזה מבחין בין שלוש רמות:

1. **האם Yaori מקבל את זה ב-`models.json`** (הבדיקה בעלייה)
2. **האם Yaori מכניס את זה בפועל לבקשת ה-API** (איך נשלחים הנתונים לכל ספק)
3. **האם הספק / המודל מקבל את הערך** (המפרט של ה-API עצמו)

כשמוסיפים או משנים מודלים, הפרדה בין שלוש הרמות האלה מקלה לבודד טעויות הגדרה.

## 18. מודלים ליצירת תמונות (`imageModels`)

מודלי יצירת התמונות שדמות יכולה לבקש מהם תמונה מתוך האמירה שלה ("תמונות PNG" במדריך המשתמש). רשימה נפרדת ממודלי השיחה (`models`), ו**אופציונלית**. ב-models.json המובנה יש 23 רשומות של OpenAI, Google, xAI ו-Meta (הטבלה בהמשך). דמות בוחרת אחת מהן כ"מודל התמונה" שלה בעורך של Heaven's Door או ביצירה של Gold Experience, ב[פרטים] של מודל ה-AI (השורה שאחרי מודל ה-Embedding) (ה-`imageModel` של הכרטיס; עם "(ללא)" היא לא מייצרת תמונות). ברירת המחדל של דמות חדשה היא הרשומה **הראשונה** ברשימה הזאת שה-`provider` שלה הוא ה-`provider` של מודל ה-AI שלה (הרשימה המובנית מסודרת מהחדש לישן; כשמוסיפים רשומות, שימו ראשונה את זו שאתם רוצים כברירת מחדל). כשאין רשומה של ה-`provider` הזה (Anthropic, Sakana), או כששום רשומה אינה מוצעת מחוסר מפתח, שום דבר לא נבחר. מודל תמונות שנבחר ב[פרטים] של ההגדרות של Akane Chat נכנס ל-`defaultImageModel` ב-`config/settings.json` של IC-Source, ודמויות חדשות מתחילות איתו (הוא מועבר גם דרך "הגדרה לכל הדמויות"). מזהה שנבחר ואינו ברשימה הזאת הוא שגיאת עלייה של הדמות הזאת.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| שדה | חובה | סוג / טווח | ברירת מחדל |
|---|---|---|---|
| `id` | כן | אותיות, ספרות, `.` `_` `-`, 1–80 תווים, ייחודי (מרחב שמות משלו, נפרד מה-`id` של מודלי השיחה) | — |
| `label` | כן | 1–120 תווים (השם שמוצג במסך) | — |
| `provider` | כן | `openai` / `google` / `xai` / `meta` / `local` / `router` (מודל תמונות של הנתב התואם ל-OpenAI; נכתב על ידי החלון של הנתב) | — |
| `model` | כן | 1–160 תווים; שם המודל שנשלח לשירות | — |
| `apiKeyEnv` | לא | `^[A-Z][A-Z0-9_]{1,79}$`; ב-local הוא נשלח כטוקן Bearer רק כשהוא כתוב | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local אין |
| `baseUrl` | חובה ב-local וב-router, אסור ב-google | כתובת `/v1` התואמת ל-OpenAI (http או https; `/` בסוף מושמט) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | לא | `WIDTHxHEIGHT` (כל אחד 64–2048, למשל `1024x1024`; בתוך השטח של `bestSize` כשהוא מוגדר, כל אחד 64–4096) | `1024x1024` |
| `bestSize` | לא (`local` בלבד) | `WIDTHxHEIGHT` (כל אחד 64–4096): הגודל שהמודל שלו טוב בו ביותר (מה ששרת התמונות מדווח ב-`/health`, ממולא על ידי "בדיקת חיבור" במסך ההגדרות; אפשר לכתוב אותו ידנית). הגודל הגדול ביותר שמצויר; מסכי ההגדרות אינם מציעים גדול יותר | אין (כל צלע עד 2048) |
| `promptStyle` | לא | `danbooru-tags` (הוא קורא תגיות Danbooru באנגלית) או `tags-and-text` (תגיות ומשפטים); הדמות כותבת כך את התיאור של התמונה (למודלי הקטלוג של שרת התמונות, "בדיקת חיבור" ממלא אותו) | (אין: משפטים) |
| `comment` | לא | מתי להשתמש במודל ("לתמונות בסגנון אנימה", "לצילומים" וכדומה). שורה אחת, לכל היותר 200 תווים. כשדמות מציירת, היא בוחרת לפי זה בין מודל התמונות של מודל ה-AI שלה לבין גיבויי התמונות (נכתב ב[הגדרות מפורטות] של מודל התמונות) | (אין: נבחר לפי שם המודל) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | לא | מספר שלם של 1 ומעלה, ללא גבול עליון; ההמתנה הארוכה ביותר לתמונה אחת | 1800 (local: 7200) |
| `pricing` | לא | דולר אמריקאי ל-1M טוקנים (`usdPer1MTokens`: טקסט נכנס, תמונה יוצאת; "pricing" בהמשך), לחישוב העלות בקובץ ה-CSV של השימוש ב-AI Model Activity (אין ל-xAI ול-Meta, שמתומחרים לפי תמונה) | אין (ללא עלות) |
| `referenceStrength` | לא (`local` בלבד) | מעל 0, לכל היותר 1: עד כמה תמונת ייחוס שמציירים עליה מצוירת מחדש (ה-`strength` של שרת התמונות; לא למודל ענן) | אין (0.7 של שרת התמונות עצמו) |
| `drawing` | לא (`local` בלבד) | איך הוא מצייר (החלק של שרת התמונות ב[פרטים] של מודל ה-AI): `steps` (1–150), `cfgScale` (0–30), `seed` (מספר שלם, 0 ומעלה; כשמושמט: תמונה שונה בכל פעם), `negativePrompt` (בכל אורך). כל אחד אופציונלי; כשמושמט: של שרת התמונות עצמו. [🎨] של צ'אט משנה אותם לתמונה אחת | אין |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | תווית | provider | שם המודל שנשלח |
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

לכולם יש `size` `1024x1024` ו-`timeoutSeconds` 1800. כמו במודלי השיחה, **מוצעות רק הרשומות שמפתח ה-API שלהן נמצא ב-`.env` (או בסביבה)** (ספק שב-`disabledProviders` אינו מוצע; מודל מקומי צריך את ה-`baseUrl` שלו).

איך הוא נקרא (`src/image-generation.ts`):
- `openai` ו-`local`: `POST {baseUrl}/images/generations` (המבנה של Images API של OpenAI: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; מודל מקומי מקבל איתו `response_format: "b64_json"`). ה-`data[0].b64_json` של התשובה נלקח כקובץ ה-PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: ה-Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, הכותרת `x-goog-api-key`). ה-`output_image.data` של התשובה נלקח כקובץ ה-PNG. `size` נשלח כיחס גובה-רוחב (הקרוב ביותר מבין 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 וכן הלאה) וכרזולוציה (`1K` עד צלע ארוכה של 1024, `2K` מעל לכך).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI עונה ב-JPEG, שהמוצר מפענח בעצמו ל-PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` של OpenAI (`/images/edits` עם תמונות ייחוס) ב-`baseUrl` של הרשומה, הכתובת של הנתב, עם המפתח של הנתב הזה (ה-`apiKeyEnv` של הרשומה; של הנתב הראשון `ROUTER_API_KEY`). אחד ממודלי התמונות GPT של OpenAI (שם עם `gpt-image` או `chatgpt-image`, גם אחרי קידומת כמו ב-`openai/gpt-image-2`) מקבל `output_format: "png"`, וכל מודל אחר `response_format: "b64_json"` (מתבקש לענות ב-base64; תמונה שנשלחת כקישור אינה נקראת). אין `bestSize`, `referenceStrength` או `drawing`. נבדק ונשמר בחלון של הנתב (מדריך המשתמש, "נתב תואם ל-OpenAI").
- תמונות ייחוס (אלה שניתנות לדמות שמייצרת תמונות, ואלה שדמות נותנת; עד 3, PNG או JPEG): `openai` ו-`local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` עם `size` `auto`, `local` בלי `size`: שרת התמונות מצייר בצורה של התמונה הראשונה). `google`: אחרי הטקסט של `input`, `{ type: "image", mime_type, data }` לכל תמונה, בלי `aspect_ratio` (הצורה של התמונה הראשונה). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` לתמונה אחת, `images` ליותר; בלי `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; בלי `size` כשלא הוגדר: הצורה של התמונה הראשונה).
- תשובה שאינה PNG ואינה JPEG, JPEG שאי אפשר לקרוא, המתנה מעבר ל-`timeoutSeconds` (בשרת תמונות מקומי, כששום דבר לא התקדם במשך זמן כזה; ההמתנה בתור שלו אינה נספרת ותמונה שהשלבים שלה נמשכים אינה נקטעת; שרת שנעצר או שאי אפשר להגיע אליו מסיים את הקריאה בלי להמתין זמן כזה) ושגיאת HTTP הן כשל של התמונה הזאת (האמירה נאמרת בלעדיה ויומן התהליך מקבל `image.failed`; לא מנסים מודל אחר). מפתח ה-API נקרא מ-`.env` באותו סדר כמו במודלי השיחה (`apiKeyEnv`).
- קובץ PNG שנוצר נושא הערה שמודל תמונות יצר אותו (tEXt `Software` ו-`Comment`).

הגדרת שרת תמונות מקומי מתוארת ב"הגדרת השרתים המקומיים" במדריך המשתמש ("הוספת מודלי AI מקומיים"). שרת שהוגדר נרשם ב-Yaori, כמו ה-LLM המקומיים האחרים, ב**[פרטים] של מודל ה-AI** (ה[פרטים] של ההגדרות כותבים את הקובץ הזה של IC-Source; ה"עריכה" של דמות ו-Heaven's Door כותבים בקשה שמוחלת בעלייה הבאה של הדמות הזאת). מתחת למודל ה-Embedding, "שרת תמונות (מקומי)": הקלידו את הכתובת (`http://<server>:8070/v1`) ולחצו על "בדיקת חיבור", שממלא את שם המודל (את הגודל מקלידים, עד הגודל שהמודל טוב בו ביותר, `bestSize`). גם כתיבה ידנית של רשומת `local` לקובץ הזה עובדת. הכתובת של שרת התמונות של מחשב עם מאזן העומסים היא `http://<server>:11434/yaori-images/v1` (דרך מאזן העומסים); [בדיקת החיבור] ב"הוספת מודלי AI מקומיים" מזין את הכתובת שמתאימה למחשב.

## pricing

`pricing` שייך למוצר (המשתמש אינו עורך אותו). עדכון מגדיר את ה-`pricing` של רשומה ב-models.json המותקן עם אותו מזהה לזה של המוצר (ומוסר כשברשומה של המוצר אין כזה; כך גם `selectable`, 4.8; שאר הרשומה נשארת של המשתמש). רשימת מחירים מובנית מסתיימת בתקופה מתומחרת ללא סוף (מבצע לבדו לא משאיר מחיר אחרי שהוא נגמר; בדיקה אוטומטית מוודאת זאת). מחיר שכל התקופות שלו הסתיימו מציג את המחיר האחרון שלו ברשימות הנפתחות.

המחיר שמוצג ברשימות הנפתחות של מודלי ה-AI. כתבו אחד מהם או את שניהם (כל שם אחר עוצר את העלייה).

- `usdPer1MTokens`: תשלום לפי שימוש, דולר אמריקאי ל-1M טוקנים. מערך של תקופות (1 עד 8). לכל תקופה יש `input` ו-`output` (מספרים של 0 ומעלה; שניהם או אף אחד) ו-`until` (מתי התקופה מסתיימת; ISO 8601). רק לתקופה האחרונה אין `until`. מוצגת התקופה הראשונה שכוללת את הרגע הנוכחי. תקופה בלי `input` ו-`output` אינה מציגה מחיר (למשל מבצע שמחויב לפי המחיר של המודל שבבסיסו).
- `subscriptionUsdPerMonth`: תעריף קבוע (מנוי), הטווח החודשי `[least, most]` (דולר אמריקאי, least ≤ most).
- `usdPerImage` (מודל תמונות): המחיר לתמונה, `[least, most]` דולר אמריקאי (לפי איכות; למשל xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

דוגמה: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

רשימה נפתחת מציגה "שם - In $x / Out $y" (תשלום לפי שימוש) או "שם - חודשי $a – $b" (תעריף קבוע); מודל בלי מחיר מציג "שם - המחיר לא ידוע", ומודלים של נתב ומודלים מקומיים מציגים את השם בלבד (שני החוזים של Sakana: "שם - תשלום לפי שימוש", "שם - מנוי"). גם `imageModels` ו-`embeddingModels` מקבלים `pricing` (`usdPer1MTokens` בלבד): לא מוצג ברשימות הנפתחות, ומשמש ל-`paygCostUsd` בקובץ ה-CSV של השימוש ב-AI Model Activity (מודל בתעריף קבוע מתומחר כמו מודל התשלום לפי שימוש של אותו יצרן ובאותו שם).

## visionLimits

התמונה הגדולה ביותר שנמסרת למודל שרואה תמונות (`vision: true`). תמונה גדולה יותר מוקטנת כולה, תוך שמירה על צורתה (לעולם לא נחתכת; לפי ממוצע שטח, כך שקווים דקים ואותיות קטנות נשארים). תמונה שבתוך המגבלות נמסרת כבתים שנשלחו. כתבו אחד או יותר.

- `maxSide`: הצלע הארוכה ביותר (פיקסלים, 64 עד 65535).
- `patchSide` ו-`maxPatches`: המספר המרבי של ריבועים בני `patchSide` פיקסלים שמכסים את התמונה (⌈width/patchSide⌉ × ⌈height/patchSide⌉). נכתבים יחד (1 עד 1024, 1 עד 10000000).
- `maxBytes`: המספר המרבי של בתים בקובץ ה-PNG (65536 עד 1000000000). כשיצרן מגביל את טקסט ה-base64, כתבו 3/4 ממנו.

ערכים מצורפים (נבדקו בתיעוד של כל יצרן ב-2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 ו-Sonnet 4.6, ברזולוציה הסטנדרטית, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
