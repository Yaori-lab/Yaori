# `models.json` yapılandırma kılavuzu

Geçerli sürüm: Yaori (geçici ad), eski adıyla AkaneChat v0.9.104.7

## 0. Başlamadan önce: ekranları kullanın

> **Temel ayarlar ürünün ekranlarından yapılabilir (1.1). Ayarları ekranlardan yapmanızı öneririz.**
>
> **`models.json` içindeki yanlış bir ayar, ürünün bir hatayla başlamamasına yol açabilir (örneğin o Karakter başlamaz).**

Bu belge `config\models.json` dosyasında nelerin ayarlanabileceğini, Yaori'nin hangi değerleri kabul ettiğini, her sağlayıcı ve model için hangi parametrelerin gerçekten gönderildiğini ve yedek modellerin ile API anahtarlarının nasıl belirlendiğini açıklar.

> Önemli: `models.json` dosyasının kabul ettiği bir değeri API'nin de kabul edeceği kesin değildir. Ortak ayarlar birden çok sağlayıcının üst kümesidir; bu nedenle her sağlayıcının ve modelin sınırlarını mutlaka denetleyin.

## 1. Dosyanın yeri ve değişikliklerin geçerli olması

**Her Karakterin** kendi dosyası vardır (bu bir Akane Chat ayarı değildir).

| Dosya | Görevi |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | o Karakterin gerçekten kullandığı dosya |
| `independent-character-source\config\models.json` (IC-Source) | yeni Karakterlerin şablonu; Akane Chat'in “Varsayılan AI modeli” de buradan seçilir |

- Karakter bu dosyayı başlarken okur. Düzenledikten sonra **o Karakteri yeniden başlatın** (`stop-all.cmd` → `start-all.cmd` de olur).
- Tüm Karakterleri aynı biçimde değiştirmek için IC-Source'u ve her Karakteri düzenleyin.
- Dosya sıkı biçimde denetlenir. Bilinmeyen bir alan ya da aralık dışı bir değer o Karakterin başlamasını engeller (hata `console.txt` dosyasında ve “Son hatalar” bölümünde görünür).
- Güncelleme aracı (deploy), kurulu değerlerinizi ve eklediğiniz modelleri koruyarak sürümün `models.json` dosyasını birleştirir.
  - `models` listesi: sürümün de getirdiği bir modelde sizin değerleriniz ve o modele eklediğiniz anahtarlar (örneğin `temperature`) olduğu gibi korunur, yalnızca sürümde yeni olan anahtarlar eklenir; hiçbir şey silinmez ya da değiştirilmez. Eklediğiniz modeller korunur. Sürümde yeni olan modeller eklenir (yeni AI modelleri sık çıktığından her sürüm yeni modelleri içeren bir `models.json` getirir).
  - `models` listesi dışındaki her şey (`disabledProviders`, Embedding modelleri vb.): sürümde artık bulunmayan anahtarlar silinir, yeni anahtarlar eklenir. Birleştirmeden sonra onarım yapılmaz ve değişen hazır değerler yeniden yazılmaz. Sürümün artık desteklemediği sağlayıcılar, alanlar ya da modeller kalırsa güncelleme programlar değiştirilmeden önce durur ve nedeni gösterir (hiçbir şey değişmez); `models.json` dosyasını düzeltin, sonra yeniden güncelleyin.

### 1.1 Ekranda düzenleme

Elle düzenleme bir Karakterin başlamasını engelleyebileceğinden, dosya Akane Chat'in ayarlarından da düzenlenebilir.

- “Varsayılan AI modeli”nin yanındaki **Gelişmiş ayarlar**: IC-Source'taki (yeni Karakterlerin şablonu) varsayılan AI modelinin girdisini düzenler. “Tüm Karakterlere uygula” bu ayarları her Karaktere de verir; **bir sonraki başlatmadan itibaren** kullanılır.
- Düzenlenebilenler: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Yalnızca modelin izin verdiği (5.–8. kurallar) ve gerçekten gönderilen değerler sunulur.** Kayıt, ancak dosyanın tamamı bir Karakterin başlarken yaptığı denetimin aynısından geçerse yapılır (aksi hâlde nedeni gösterilir ve dosya değiştirilmez).
- Akane Chat'te karakterin “Düzenle” ekranındaki **Gelişmiş ayarlar**: o Karakterin kendi `models.json` dosyasında seçili modelin girdisini düzenler. Karakter bunu kendisi kaydeder ve **bir sonraki başlatmadan itibaren** kullanılır (çalışırken `models.json` dosyasına yazmaz; ayarlar klasöründeki `character-pending-model-entry.json` dosyasında bekler — birden çok model bekleyebilir, bir sonraki başlatmada birlikte denetlenip uygulanır).
- **Aux modelinin Gelişmiş ayarları**: iletişim kutusundaki Aux modelinin sağındaki düğme o Aux modelinin girdisini de düzenler. Bir Karakterin AI modeli olamayan modeller (`selectable: false`) Aux modeli olarak seçilebilir. Varsayılan AI modelinin “Tüm Karakterlere uygula” işlemi Aux modelinin ayarlarını da birlikte verir.
- Heaven's Door'un düzenleyicisindeki **Gelişmiş ayarlar**: Akane Chat'te karakterin “Düzenle” ekranıyla aynıdır (kitaba dönüştürülmüş bir Karakter için kayıt, bir sonraki başlatmada uygulanan isteğe girer; Heaven's Door `models.json` dosyasına yazmaz).
- “Karakter ekle” ekranındaki **Gelişmiş ayarlar**: şablonun (IC-Source'un) ayarlarıyla başlar; kaydedilen ayarlar ekranda tutulur ve oluşturmayla birlikte gider (yeni Karakterin isteği olarak yerleştirilir, ilk başlatmasında uygulanır). Şablonun `models.json` dosyası değişmez.

## 2. Genel yapı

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

| Alan | Tür | Anlamı |
|---|---|---|
| `version` | sayı | yalnızca `1` |
| `disabledProviders` | string[] | tümüyle kapatılan sağlayıcılar (isteğe bağlı) |
| `embeddingModels` | object[] | Embedding modellerinin listesi (zorunlu; → 9.) |
| `imageModels` | object[] | resim üretme modellerinin listesi (isteğe bağlı; → 18.) |
| `models` | object[] | konuşmada kullanılan modeller |

## 3. `disabledProviders`

Şu on bir değer kabul edilir (`local` yerel LLM, `router` OpenAI uyumlu yönlendiricidir).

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

Örnek:

```json
"disabledProviders": ["sakana", "xai"]
```

Devre dışı bırakılan bir sağlayıcının modelleri:

- bir Karakterin AI modeli ya da Akane Chat'in “Varsayılan AI modeli” olarak sunulmaz;
- konuşmadaki yedek modellerden ve iç bilişten (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...) çıkarılır;
- hiçbir istekten önce atlanır, bu yüzden bekleme olmaz.

Model tanımlarının kendisi yerinde kalır.

## 4. Model alanları

Yalnızca şu 25 alan kabul edilir. Başka herhangi bir alan (`thinkingLevel` dahil) hatadır.

| Alan | Zorunlu | Tür / aralık | Varsayılan |
|---|---|---|---|
| `id` | evet | 1–80 harf, rakam, `.` `_` `-`; benzersiz | — |
| `label` | evet | 1–120 karakter | — |
| `provider` | evet | 3. bölümdeki sekiz değerden biri | — |
| `apiModel` | evet | 1–160 karakter | — |
| `auxModel` | evet | aynı sağlayıcıdaki bir modelin `id` değeri | — |
| `deliberationModel` | hayır | aynı sağlayıcıdaki bir modelin `id` değeri (iç kuruldan sonra yanıtı yazan model; yalnızca bir düzey; → 4.5; birlikte gelen OpenAI, Anthropic, Meta, xAI ve DeepSeek AI modellerinde üreticinin en üst modeli yazılıdır) | AI modelinin kendisi |
| `apiKeyEnv` | Sakana ve local dışında evet | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (anahtarsız da çağrılır) |
| `fallback` | evet | model `id` dizisi (boş olabilir) | — |
| `selectable` | hayır | true / false | true |
| `defaultCharacterModel` | hayır | true / false | yok |
| `maxTokens` | hayır | 512–131072 arası tam sayı | 8192 |
| `contextWindowTokens` | hayır | 2048–2000000 arası tam sayı | bütçe hesabı için 65536 |
| `vision` | hayır | yalnızca `true`. Model resimleri görür: USER'ın en yeni PNG'leri ona verilir (her sağlayıcının modeli için; modelin resimleri işleyip işlemediğini siz denetleyip yazarsınız; resim okuyan hazır modellerde (her Sakana modeli ile Muse Spark 1.2 ve 1.3 dahil) açıktır, Gelişmiş ayarlardaki “Resimleri görme” ile değiştirilir) | yok (görmez) |
| `visionLimits` | hayır | verilen en büyük resim (aşağıdaki “visionLimits”); `vision` kapalıyken kullanılmaz | yok (resim olduğu gibi gider; çözücünün de sınırı yoktur) |
| `idleTimeoutSeconds` | hayır | 1 veya daha büyük tam sayı, üst sınır yok | 900 |
| `temperature` | hayır | 0–2 arası sayı | yok |
| `reasoning` | hayır | `{ "enabled": bool, "effort": … }` | yok |
| `verbosity` | hayır | low / medium / high (yalnızca GPT 6 Sol) | yok |
| `embedding` | hayır | `embeddingModels` içindeki `id` dizisi (→ 9.; hazır OpenAI ve Google AI modelleri `auxModel` alanının yanında kendi üreticilerinin 1536 boyutlu modelini belirtir; diğerlerinde yazılmaz ve varsayılanları anahtarlara ve kayıtlı yerel sunuculara göre belirlenir) | varsayılan (9.) |
| `baseUrl` | yalnızca local, hayır | OpenAI uyumlu bir sunucunun /v1 URL'si (→ 7.15) | yok (kayıtlı değil) |
| `searchUrl` | yalnızca local, hayır | Web araması için SearXNG URL'si (→ 7.15) | yok (“Brave Search” API anahtarı varsa onunla aranır, yoksa arama yapılmaz) |
| `imageModel` | hayır | `imageModels` içindeki bir `id` (bu AI modelinin takımındaki resim modeli; hazır OpenAI, Google ve xAI AI modelleri `auxModel` alanının yanında kendi üreticilerinin ilk modelini belirtir) | `imageModels` içinde aynı `provider` değerine sahip ilk model (local: ilk yerel resim sunucusu; yoksa: çizmez) |
| `pricing` | hayır | açılır listelerde gösterilen ücret (aşağıdaki “pricing”). Yazılmazsa “Fiyat bilinmiyor” gösterilir |
| `capabilities` | hayır | modelin aldığı ayarlar (düşünme düzeyleri, düşünme açık ya da kapalı, `temperature`, `verbosity`); yazılırsa ürünün kendi tablosu yerine kullanılır (→ 7.19) | yok (ürünün tablosu) |
| `imageFallback` | hayır | `imageModels` içindeki `id` dizisi (resim modeli çizemediğinde baştan itibaren denenen resim modelleri; her `id` bir kez; boş dizi yedek yok demektir; API anahtarı olmayan bulut modeli ve URL'si olmayan yerel model atlanır; kaldırılan yerel resim sunucusu diziden çıkar) | varsayılan sıra: tüm yerel resim sunucuları (`imageModels` sırasıyla), ardından OpenAI, Google, xAI ve Meta'nın `imageModels` içindeki ilk (en yeni) modeli |
| `custom` | hayır | `true` (başka değer olmaz). Gelişmiş ayarlarda başka bir adla kaydedilen özel AI modeli; `label` değeri başka bir AI modelininkiyle aynı olmaz; silinebilir | yok |

### 4.1 `id`

Yaori'nin kendi model kimliğidir. Karakter kartının `model` alanı, `fallback`, `auxModel`, “Varsayılan AI modeli”, günlükler ve AI Model Activity tarafından kullanılır.

`id`, API'ye gönderilen model adı değildir: `"id": "namazu"` ile `"apiModel": "sakana-namazu"` geçerlidir. Aynı `apiModel` birden çok `id` altında kaydedilebilir (örneğin aynı Fugu, abonelik API anahtarı için `fugu`, kullandıkça öde API anahtarı için `fugu-payg` olarak).

Bir `id` değerini değiştirdiğinizde, ona başvuran Karakter kartlarının `model` alanını ve diğer modellerin `fallback` ile `auxModel` alanlarını da değiştirin.

### 4.2 `label`

Ekranlarda ve günlüklerde gösterilen addır. API'yi etkilemez. Birden çok model aynı adı paylaşabilir.

### 4.3 `provider`

Hangi API mekanizmasının kullanılacağını belirtir. Yalnızca bir etiket değildir: uç noktayı, istek biçimini, standart API anahtarı adını, reasoning'in nasıl gönderileceğini ve Web aramasının nasıl çalışacağını belirler.

Bu yüzden yalnızca `models.json` ile bilinmeyen bir sağlayıcı ya da rastgele bir uç nokta (URL) eklenemez.

| provider | Uç nokta |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (Web aramasında `/v1/responses`) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (yerel LLM; URL girdinin `baseUrl` değeridir; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (OpenAI uyumlu yönlendirici; URL girdinin `baseUrl` değeri (yönlendiricinin URL'si), anahtar o yönlendiricinin anahtarıdır (birincisi `ROUTER_API_KEY`, ikincisi `ROUTER_2_API_KEY` …: girdinin `apiKeyEnv` değeri); “API anahtarları / yerel LLM ayarları” içindeki “OpenAI uyumlu yönlendirici” penceresi işaretlenen her model için bir özel AI modeli yazar; `searchUrl` yoktur) |

### 4.4 `apiModel`

Sağlayıcının API'sine gerçekten gönderilen model kimliğidir.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

Resmî model kimliği yanlışsa API anahtarı doğru olsa bile `404 Model not found` ya da benzeri bir hata alınır. Bir model eklerken gerçek API model kimliğini sağlayıcının model listesinden denetleyin.

### 4.5 `auxModel`

Hafif iç biliş için kullanılan Aux modelinin `id` değeridir. Şu görevler AI modelini değil `auxModel` alanındaki modeli kullanır:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- **Aynı sağlayıcının** modeli olmalıdır (aksi hâlde hata). Bir model kendisini belirtebilir.
- Yalnızca bir düzey izlenir (bir `auxModel` modelinin kendi `auxModel` değeri kullanılmaz).
- Aux modelinin yolu, Aux modelinin kendi `fallback` değeridir.

### 4.6 `apiKeyEnv`

Bu modelin API anahtarı için öncelikle kullandığı ortam değişkenidir. Büyük harfle başlar, ardından büyük harfler, rakamlar ve `_` gelir (2–80 karakter).

| provider | Standart değişken |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (abonelik) / `NAMAZU_API_KEY` (kullandıkça öde) |
| `router` | `ROUTER_API_KEY` (pencerenin yazdığı girdiler bunu `apiKeyEnv` alanında belirtir; sonraki yönlendiricilerinki `ROUTER_2_API_KEY` … olur ve bir yönlendiricinin modelinin anahtarı yalnızca bu adla aranır: başka bir yönlendiricinin anahtarı asla kullanılmaz) |

Akane Chat menüsündeki “API anahtarları” bölümüne girilen API anahtarları IC-Source'un ve her Karakterin `.env` dosyasına yazılır. Sakana'nın iki girdisi vardır: abonelik (`SAKANA_API_KEY`) ve kullandıkça öde (`NAMAZU_API_KEY`).

**Arama sırası**, Kullanım Kılavuzu'ndaki “API anahtarlarının ayarlanması” bölümündekiyle aynıdır (yalnızca şu dört adım): 1. KarakterKimliği_`apiKeyEnv` → 2. `apiKeyEnv` → 3. KarakterKimliği_standart ad → 4. standart ad (her ad bir kez). Kimliği `chara-1` olan bir Karakter için (kimlik büyük harfe çevrilir ve `-` yerine `_` gelir):

`apiKeyEnv` standart addan farklıysa (örneğin `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

`apiKeyEnv` standart adın kendisiyse ya da yazılmamışsa (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Sakana'nın kullandıkça öde API anahtarı ayrıdır**: `"provider": "sakana"` ve `"apiKeyEnv": "NAMAZU_API_KEY"` olduğunda standart ad da `NAMAZU_API_KEY` olur; bu yüzden yalnızca `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` aranır ve abonelik anahtarı `SAKANA_API_KEY` **asla** kullanılmaz (böylece öbür sözleşmeye hiçbir ücret yansımaz). Sakana'nın başka herhangi bir `apiKeyEnv` değeri için standart ad `SAKANA_API_KEY` olur.

`apiKeyEnv` yalnızca Sakana'da yazılmayabilir (`SAKANA_API_KEY`). Başka bir sağlayıcıda yazılmaması Karakterde, Akane Chat'in “Varsayılan AI modeli”nde, Heaven's Door'da ve “Karakter ekle” ekranında aynı biçimde hatadır (ad sağlayıcıdan tahmin edilmez). Boş değer ve `PASTE_KEY_HERE` anahtar olarak sayılmaz.

Kullanılabilir API anahtarı olmayan bir model istek göndermez ve hemen bir sonraki yedek modele geçer.

### 4.7 `fallback`

İlk model kullanılamadığında onun yerine kullanılan modellerdir; tercih sırasına göre yazılır.

**Yedek modeller yalnızca bir düzeydir.** A'nın `fallback` alanında B, B'ninkinde C varsa, A'yı kullanan bir Karakter hiçbir zaman C'ye ulaşmaz.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Her kimlik `models` içinde bulunmalıdır.
- Birden çok kez yazılan bir kimlik, yazıldığı sayıda ve yazıldığı sırayla denenir (tekrarlar birleştirilmez). Sık başarısız olan bir modeli art arda birkaç kez yazmak, sonrakine geçmeden önce onu birkaç kez denetir (Gemini üç kez başarısız olup dördüncü ya da beşinci denemede yanıt verebilir).
- AI hizmetinin API anahtarınızla ücretsiz kullanımına hiç izin vermediği bir model, yaklaşık bir saatliğine sıranın sonuna geçer. Bu ilk modelse ve `auxModel`'i `fallback` içindeyse önce `auxModel` denenir.
- `selectable: false` olan modeller yedek model olabilir.
- `disabledProviders` içindeki sağlayıcıların modelleri gönderimden önce çıkarılır.
- İlk modelin kendisini yazmak onu yol içinde yeniden dener (aslında bir yeniden deneme).

Sonrakine geçmenin başlıca nedenleri:

- API anahtarının olmaması
- ağ hatası; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- veri gelmeme süresi sınırı (`idleTimeoutSeconds`)
- bozuk ya da boş yanıt (önce aynı modelle en fazla üç kez yeniden denenir; Gemini'de bir kez)

Bir sağlayıcının güvenlik politikası engeli (HTTP 451 ve benzerleri) konuşmada başka bir modelle aşılmaz. Yalnızca bellek oluşturma gibi hiçbir zaman konuşmaya dönüşmeyen iç işlemler bir sonraki modele geçer.

### 4.8 `selectable`

Modelin bir Karakterin AI modeli (“Karakter ekle”, Heaven's Door, Akane Chat'in düzenleyicisi) ve “Varsayılan AI modeli” olarak sunulup sunulmayacağını belirler. Yazılmazsa `true` sayılır.

Açılır listeler `models` sırasını izler (adları değil). Hazır models.json listede yer alır (üreticiye göre, en yeni ve en üst model önce); sunulmayan girdiler benzerlerinin yanındadır. Gelişmiş ayarlarda oluşturulan özel bir AI modeli, kaynaklandığı modelin (aynı `provider`, `apiModel` ve `apiKeyEnv` değerine sahip, özel olmayan ilk model) hemen ardından, oluşturulma sırasıyla gelir. `fugu-ultra` (Sakana Fugu Ultra) da sunulur.

`false` modeli devre dışı bırakmaz: model yine de yedek model, `auxModel` ve onu zaten kullanan Karakterlerin modeli olabilir.

Bir model şu koşulların tümü sağlandığında sunulur:

1. `selectable` değeri `false` değildir
2. sağlayıcısı `disabledProviders` içinde değildir
3. o Karakterin (ya da IC-Source'un) bu model için kullanılabilir bir API anahtarı vardır

### 4.9 `defaultCharacterModel` (yeni)

Yeni Karakterlerin başlangıç AI modelini işaretler.

- Akane Chat'in “Varsayılan AI modeli” ayarı seçilmiş ve kullanılabilirse başlangıç modeli odur.
- Aksi hâlde kullanılabilir modeller arasından `models.json` içinde önce gelen sağlayıcı seçilir ve onun `defaultCharacterModel: true` olan ilk modeli (yoksa ilk modeli) başlangıç modeli olur.

Birden çok model `true` olabilir (sıraları belirleyicidir).

Hazır işaretler: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), Sakana için Fugu Max (`fugu-max`, abonelik) ve Fugu Max (`fugu-max-payg`, kullandıkça öde), XAI Grok 4.7 (`grok-4.7`): her API anahtarı için bir tane. Karakter eklerken, bulunan ilk anahtarın modelleri arasından seçilir (yalnızca Sakana'nın kullandıkça öde anahtarı varsa: Fugu Max). Güncelleme, kurulu bir models.json dosyasındaki işaretleri değiştirmez.

### 4.10 `maxTokens`

Bir üretimdeki en fazla çıktı token sayısıdır. 512–131072 arası tam sayı, varsayılan 8192. `contextWindowTokens` değeri olan bir modelde, 1024 eklendiğinde `contextWindowTokens` değerine ulaşan bir değer reddedilir (girdiye yer kalmazdı).

Bu, bağlam penceresi değildir. Sağlayıcının gerçek sınırından büyük bir değer o sınırı aşamaz.

Hazır değerler (sağlayıcıya göre; çünkü düşünmeyi çıktıya sayan modeller 8192'de yanıtın ortasında kesilebilir):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

Kendi `models.json` dosyanızdaki değerler olduğu gibi kalır (0.8 kullanıcılarının verileri yalnızca taşıma aracıyla değişir).

### 4.11 `contextWindowTokens`

Modelin bağlam penceresidir; Yaori'nin ne kadar girdi (Karakter kartı, Active Context, Recent Episodic, LongMemory, bilgi, konuşma) sığdıracağına karar vermek için kullanılır. API'ye gönderilmez. 2048–2000000 arası tam sayı.

- Yazılmazsa bütçe hesabı için **65536** token varsayılır.
- Girdi bütçesi, yoldaki en küçük modelin “sınırın %80'i” ile “sınır − çıktı sınırı − 1024” değerlerinden küçük olanıdır.
- Bu yüzden gerçeğinden büyük bir değer, yedek bir modelde girdinin taşmasına yol açabilir. Girdi bütçesi aşıldığında Karakter yine hatasız konuşur: Karakter kartı, kurallar, edinilmiş kimlik, konuşulan kişi ve en son mesaj her zaman eksiksiz verilir; konuşma ve anılar sığdığı kadar verilir, sığmayan bir anı kayıt kayıt bütünüyle dışarıda bırakılır (Kullanım Kılavuzu'ndaki “Karakterin konuşmasını yerel LLM ile yapmak”). Çok küçük bir değer anılara daha az yer bırakır.

### 4.12 `idleTimeoutSeconds`

API'den hiçbir şey gelmezken kaç saniye bekleneceğidir. 1 veya daha büyük tam sayı, üst sınır yok, varsayılan 900 (zamanlayıcının 2147483 saniyesinden uzun bir değer o kadar bekler). Hazır değer 900 saniyedir (Sakana Fugu Ultra 1800 saniye). Vazgeçilen bir çağrının parası ve enerjisi boşa gider; bu yüzden çok kısa yapmayın.

Veri her geldiğinde yeniden başlar; yani isteğin tamamının sınırı değil, **sessizliğin sınırıdır**. Uzun süre düşünen modeller bu değer çok kısaysa kolayca zaman aşımına uğrar.

Yerel bir AI modelinde (`provider` `local`), isteğin yük dengeleyicinin kuyruğunda beklediği süre sayılmaz; durmuş ya da erişilemeyen bir sunucu da çağrıyı bu kadar beklemeden bitirir (15 saniye hiçbir şey gelmezse sunucuya sorulur ve art arda üç soru 5 saniye içinde yanıtlanmazsa çağrı biter; en az yaklaşık 40 saniye). Yük dengeleyicinin kendi 10 dakikalık sınırı bir Karakterin çağrısına uygulanmaz; bu yüzden 600 saniyeden uzun bir değer ayarlandığı gibi kullanılır.

## 5. `temperature`

```json
"temperature": 1
```

0 ile 2 arasında bir sayı yazılabilir, ancak **yazılabilmesi ile gönderilmesi farklı şeylerdir.**

| Sağlayıcı / model | `temperature` |
|---|---|
| Meta (Muse Spark) | gönderilir |
| GPT 6 Sol | yalnızca reasoning fiilen kapalıyken (`effort: none`) gönderilir |
| GPT 6.1 Sol | hata |
| Diğer OpenAI | gönderilmez |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | hata |
| Diğer Anthropic | gönderilmez |
| Grok 4.3, Grok 4.7 | hata |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | hata |
| Sakana | gönderilmez |
| Gemini | gönderilmez |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

İkisi de isteğe bağlıdır. `"reasoning": {}`, `reasoning` yazılmamasıyla aynıdır (hiçbir şey belirtilmemiştir).

- `enabled`: true / false
- `effort`: `none` `minimal` `low` `medium` `high` `xhigh` `max` yedi değerinden biri

**Her model yedi değerin hepsini kabul etmez.** Bkz. 7.

## 7. Modele göre reasoning

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (`minimal` değil)
- `enabled: false`, `effort: none` olarak gönderilir. `effort` olmadan `enabled: true`, `medium` demektir. `reasoning` yoksa sağlayıcının varsayılanı (medium) geçerlidir.
- `{ "enabled": false, "effort": "high" }` ve `{ "enabled": true, "effort": "none" }` hatadır.
- `temperature` yalnızca `effort: none` ile gönderilir.
- `verbosity` yalnızca bu modelde çalışır (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (`none` ya da `minimal` değil)
- `enabled: false` ve `temperature` hatadır.

### 7.3 Diğer OpenAI (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) ve GPT 6 Astra yalnızca `low` `medium` `high` `xhigh` `max` `effort` değerlerini alır (`none` ve `minimal` hatadır); `temperature` ve `enabled` hatadır.

Yedi değerin hepsi yazılabilir, ancak yalnızca `effort`, `"reasoning": { "effort": "..." }` olarak gönderilir. `enabled` kullanılmaz. Modelin değeri kabul edip etmediği modele bağlıdır.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- Düşünme her zaman açıktır. `enabled: false` ve `temperature` hatadır.
- `enabled: true`, Anthropic'in adaptive thinking özelliği olarak, `effort` ise `output_config.effort` olarak gönderilir.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` hatadır.
- `enabled: false` ile `between_tools` düşünmesi kullanılır ve yalnızca `low` `medium` `high` kullanılabilir (`xhigh` ve `max` hatadır).

### 7.6 Diğer Anthropic (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled`, `thinking.type` olarak (true: `adaptive`, false: `disabled`), `effort` ise `output_config.effort` olarak gönderilir. Modelin desteklemediği bir birleşim sağlayıcı tarafından reddedilebilir. Resmî belirtimlere göre başlangıçta şunlar denetlenir:

- Claude Fable 5.2 (hazır), Fable 5.1, Fable 5: adaptive thinking her zaman açıktır, bu yüzden `enabled: false` hatadır. `effort` değeri `low` `medium` `high` `xhigh` `max` olur. `temperature` hatadır.
- Claude Opus 5: `effort` değeri `xhigh` ya da `max` iken `enabled: false` hatadır (API bu birleşim için 400 döndürür).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): hazır `models.json` içinde yoktur (resmî kullanımdan kaldırılması 2026-10-15 veya sonrasındadır). Kendi `models.json` dosyanıza yazarsanız denetimler şunlardır: adaptive değil, manuel extended thinking modelidir (`budget_tokens` ile `thinking.type: "enabled"`) ve `output_config.effort` yoktur. Düşünme bütçesi uygulanmadığından `enabled: true` ve `effort` hatadır (`enabled: false` ya da yazılmamış). Bağlam penceresi 200K'dır.
- Hafif Claude Opus 4.8 girdisi `claude-opus-4-8-aux` (Claude Haiku 4.5'in yerine Claude 4.x'in `auxModel` modeli): sıradan `claude-opus-4-8` ile aynı `apiModel`, `selectable: false` (Karakterin modeli olarak sunulmaz; dışlama kodla değil `models.json` içindeki `selectable` ile yapılır), `maxTokens` 8192 ve `"reasoning": { "enabled": false, "effort": "low" }` (düşünme kapalı, en düşük effort). `claude-opus-4-8` ve `claude-opus-4-7` modellerinin `auxModel` modeli ve `claude-haiku-5-5` modelinin ilk `fallback` modelidir. Opus 4.8 olarak ücretlendirilir (MTok başına $5 / $25); bu yüzden iç işler Haiku 4.5'e ($1 / $5) göre daha pahalıya gelir.

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: yalnızca `high` `xhigh` `max` (resmî olarak: `high` ve `xhigh`; `max` kabul edilir ve `xhigh` olarak işlenir; her Fugu aynı biçimde denetlenir)
- Yalnızca `"reasoning": { "effort": "..." }` gönderilir. `enabled` yoktur; yazmak hatadır.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- Düşünme varsayılan olarak açıktır. `enabled` (true / false) ile değiştirilir ve `"chat_template_kwargs": { "thinking": true|false }` olarak gönderilir. `effort` resmî belirtimde yoktur, bu yüzden yazmak hatadır.
- `max_output_tokens` (`maxTokens`) düşünme token'larını da içerir (resmî varsayılan 65.536). Hazır `maxTokens` 32768'dir (4.10).
- Bağlam penceresi 256K'dır (hazır `contextWindowTokens` 256000).
- Süren konuşmalar: resmî belirtime göre API durumsuzdur ve önceki yanıtın `output` değeri (yürütülen bir Web aramasının `namazu_encrypted_content` değeri dahil) değiştirilmeden bir sonraki isteğin `input` değerine eklenir. Konuşma için (söz ve taslağın yeniden yazılması; SpeechIntent ya da bellek oluşturma değil) Karakter, sohbetin tamamlanan son `output` değerini bellekte tutar ve bir sonraki konuşma isteğinin `input` değerinin önüne koyar. Her sohbet için yalnızca en son yanıt, yalnızca aynı `apiModel` için ve yalnızca Karakterin süreci çalıştığı sürece tutulur (dosyaya hiçbir şey yazılmaz; yeniden başlatmadan sonraki ilk söz onsuz başlar). Başarısız bir istek tutulan çıktıyı bırakır ve bir sonraki istek temiz başlar. En fazla 64 sohbet tutulur (en eskisi önce bırakılır) ve bir girdi en fazla 2 MiB'dir (bunun üstü günlüğe yazılır ve yeniden gönderilmez). Fugu ve diğer sağlayıcılar etkilenmez.

### 7.9 Gemini

`thinkingConfig.thinkingLevel` olarak gönderilir; kabul edilen değerler modele göredir (resmî düşünme düzeyleri):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) hazır `models.json` içinde yoktur (yedek model listeleri Gemini 3.5 Flash-Lite'ı belirtir; resmî kapatılması 2027-05-07 veya sonrasındadır). Kendi `models.json` dosyanıza yazarsanız yukarıdaki denetimler uygulanır.

Bunların dışındaki her değer (`none`, `xhigh`, `max` ya da desteklenmediği yerde `minimal`) başlangıç hatasıdır. `effort` yoksa `thinkingConfig` gönderilmez ve modelin varsayılan düzeyi geçerli olur. `enabled` kullanılmaz.

`thinkingLevel` diye bir alan yoktur (hatadır). `reasoning.effort` kullanın.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Normalde Chat Completions kullanılır ve `effort`, `reasoning_effort` olarak gönderilir.
- Web aramasında Responses kullanılır ve `"reasoning": { "effort": "..." }` gönderilir. Bu durumda `none` kullanılamaz, `max` ise yalnızca Muse Spark 1.3 ile kullanılabilir.
- `temperature` iki durumda da gönderilir. `enabled` kullanılmaz.

`medium` geçerlidir, ancak Yaori bir turda modeli birkaç kez çağırır (SpeechIntent ve konuşma, ...), bu yüzden beklemeler birikir. Hızlı yanıtlar önemliyse `"reasoning": {}` (hiçbir şey belirtilmemiş) ile başlayın ve gerektiğinde `low` vb. değerleri deneyin.

### 7.11 xAI (Grok 4.3, Grok 4.7; yeni bir sağlayıcı)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` ve `temperature` hatadır.
- Yalnızca `"reasoning": { "effort": "..." }` gönderilir.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (hazır: `low`)
- Adaptive thinking varsayılan olarak açıktır. `enabled: false` ve `temperature` hatadır.
- Düşünme çıktı sınırına sayıldığından `maxTokens` 32768'dir.
- Claude 5 ve sonrasının (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5) `auxModel` modelidir. Kullanılamadığında kendi `fallback` değeri `claude-opus-4-8-aux` modeline gider (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: yalnızca `low` `medium` `high` (`thinkingLevel` olarak gönderilir)
- API `temperature` değerini yok saydığından yazmak hatadır. `enabled` kullanılmaz.
- `maxTokens` 32768 ile gelir (düşünme çıktıya sayıldığından 8192 karmaşık bir yanıtı kısa kesebilir).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) aynıdır; `effort` değerleri `low` `medium` `high` `xhigh` olur.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) Hydrogen gibidir.
- **Gemini Helium** (`apiModel: gemini-helium`) aynıdır; `effort` değerleri `minimal` `low` `medium` `high` `xhigh` olur.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (`none` yok; Web aramasında da `max`)
- `temperature` desteği doğrulanmadığından yazmak hatadır.
- `"reasoning": {}` ile gelir (modele bırakılır). Muse Spark 1.3'ün yaklaşık dört katı tutar.
- **Muse Ember** (`apiModel: muse-ember-1.0`) aynıdır (`effort` `minimal` ile `max` arası, `none` yok, `temperature` hata). Effort verilmezse API `max` düzeyinde düşündüğünden `"effort": "low"` ile gelir. Meta modellerinin Aux modeli (`auxModel`) Muse Ember'dir (Muse Spark'ın ücretinin yaklaşık onda biri).

### 7.15 Yerel LLM (`provider: local`)

- konuşma modeli de yerel LLM olabilir, Web araması da yerel LLM ile yapılabilir. OpenAI'ın Chat Completions'ı gibi yanıt veren bir sunucu (Ollama, llama.cpp sunucusu, vLLM ve benzerleri) bir Karakterin AI modeli olur.
- `baseUrl`: sunucunun /v1 URL'si (tek GPU'daki birlikte gelen model, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Yazılmazsa model kayıtlı olmaz ve çağrı yapılmadan atlanır (API anahtarı olmayan bir model gibi). Karakterin “Düzenle” ekranı ve Akane Chat ayarlarındaki varsayılan AI modeli onu “(URL ayarlanmadı)” ile gösterir: seçin, ardından URL'yi [Gelişmiş ayarlar] bölümüne girin.
- `searchUrl`: Web araması için SearXNG URL'si (`http://<address of that PC>:8888`). Yerel LLM, arayacak bir yeri olduğunda `web_search` arama aracını alır; onu çağırdığında Karakter arama yapar ve sonuçları döndürür (varsayılan olarak yanıt başına en fazla 4 arama; Karakterin “Biliş / bellek” bölümündeki “Konuşma başına arama sayısı” bunu 1 ile 20 arasında değiştirir; daha fazla sonuç modelin bağlamına (`contextWindowTokens`) sığmayacaksa arama orada durur ve bulduklarıyla yanıt verir; ilk 5 sonuç; kaynaklar yanıttan sonra). Aranan yer: `searchUrl` içindeki SearXNG ya da o yoksa Karakterin “Brave Search (Web araması)” API anahtarıyla (`BRAVE_SEARCH_API_KEY`) Brave Search API. İkisi de yoksa arama yapılmaz. `setup-searxng` SearXNG'yi kurar (json biçimi açık olarak).
- `apiKeyEnv`: isteğe bağlıdır, yalnızca anahtar isteyen bir sunucu için (yazılmazsa `LOCAL_LLM_API_KEY` aranır ve anahtarsız da çağrılır).
- `reasoning`: yalnızca `enabled`. `false` düşünmeyi kapatır (`reasoning_effort: "none"` ve `chat_template_kwargs.enable_thinking: false` gönderilir). `effort` hatadır. `temperature` 0 ile 2 arası; `verbosity` hatadır.
- İki tane hazır gelir (ikisi de kayıtlı değildir): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) ve `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Her biri kendi Aux modelidir; `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false'tur ve `fallback` diğer modeller gibi her sağlayıcıyı içerir (anahtarı olmayan atlanır; buluta gitmemesi için yedek modelleri [Gelişmiş ayarlar] içinden kaldırın).
- Gemma 4 12B için iki tane: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) ve onun Aux modeli `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). URL'si her birinin [Gelişmiş ayarlar] bölümüne girilir. Birden çok GPU, dengeleyicinin tek URL'si üzerinden kullanılır (“Yerel AI modeli ekle” onu birden çok GPU'ya kurduğunda; `…:11434/v1`), bu yüzden ikisi de aynı URL'yi alır (yalnızca Aux kendi sunucusunda çalışıyorsa farklı bir URL).
- Qwen3.5 9B için iki tane: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) ve onun Aux modeli `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). 11–12 GB'lık bir GPU içindir. Gemma 4 12B gibi kullanılır (`--multi-gpu` ile ikisi için de dengeleyicinin tek URL'si).
- Bu bilgisayara (ya da LAN'daki başka bir bilgisayara) kurmak için Yaori'nin Ayarlar sayfasındaki “Yerel AI modeli ekle”yi kullanın: tek GPU'daki birlikte gelen model llama.cpp'nin llama-server'ında çalışır (port 8096, bağlam uzunluğu 32768); her GPU'daki model ve birlikte gelmeyen aday, bağlam uzunluğunu ayarlayan Ollama'da çalışır (port 11434, `OLLAMA_CONTEXT_LENGTH`, varsayılan 32768). Başka bir model için `apiModel` alanında o modelin adını taşıyan bir girdi ekleyin.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Mistral AI'ın modelleri. `https://api.mistral.ai/v1/chat/completions` adresinde, "API anahtarları"ndaki Mistral AI satırının anahtarıyla (`MISTRAL_API_KEY`) çağrılır. Mistral bir Fransız şirketidir; konuşma Mistral'ın sunucularına gider.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (birlikte gelen: `medium`). Yalnızca `reasoning_effort` gönderilir.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (birlikte gelen: `none`). Yalnızca `reasoning_effort` gönderilir.
- `enabled` ve `temperature` hatadır.
- Görselleri okur (`vision: true`). Web araması yalnızca Karakter'in Brave Search API anahtarı varsa, yerel LLM ile aynı araçla (`web_search`) yapılır.
- İki tane birlikte gelir: `mistral-large-4` (Aux modeli `mistral-small-4`, `contextWindowTokens` 1048576) ve `mistral-small-4` (`apiModel: mistral-small-2603`; kendi Aux modeli kendisidir, `contextWindowTokens` 256000); ikisinde de `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- DeepSeek'in modelleri. `https://api.deepseek.com/chat/completions` adresinde, "API anahtarları"ndaki DeepSeek satırının anahtarıyla (`DEEPSEEK_API_KEY`) çağrılır. DeepSeek bir Çin şirketidir; konuşma DeepSeek'in sunucularına gider.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) ve DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (birlikte gelen: `high`; `none` düşünmez). Yalnızca `reasoning_effort` gönderilir.
- `enabled` ve `temperature` hatadır.
- Flash görselleri okur (`vision: true`); Pro yalnızca metin. Web araması yalnızca Karakter'in Brave Search API anahtarı varsa, yerel LLM ile aynı araçla (`web_search`) yapılır.
- İki tane birlikte gelir: `deepseek-v4-pro` (Aux modeli `deepseek-flash`) ve `deepseek-flash` (kendi Aux modeli kendisidir), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Moonshot AI'ın Kimi modelleri. `https://api.moonshot.ai/v1/chat/completions` adresinde, "API anahtarları"ndaki Moonshot AI Kimi satırının anahtarıyla (`MOONSHOT_API_KEY`) çağrılır. Moonshot AI bir Çin şirketidir; konuşma Moonshot AI'ın sunucularına gider.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) her zaman düşünür. `effort`: `low` `high` `max` (birlikte gelen: `high`). Yalnızca `reasoning_effort` gönderilir.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) da her zaman düşünür. `effort`: `low` `medium` `high` `xhigh` `max` (birlikte gelen: `high`). Bu aralık, girdisinin `capabilities` alanında (7.19) yazılıdır.
- `enabled` ve `temperature` hatadır.
- İkisi de görüntü okur (`vision: true`). Web araması yalnızca karakterin Brave Search API anahtarı varsa, yerel LLM ile aynı araçla (`web_search`) yapılır.
- İki tane gelir: `kimi-k3.1-pro` ve `kimi-k3.2-flash` (her birinin Aux'ı kendisi), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 Bir modelin girdisinin aldığını bildirdiği ayarlar (`capabilities`)

- Ürünün tablolarının (7.1–7.18) adını vermediği yeni bir model için, girdisi `capabilities` içinde ne aldığını bildirebilir. Bildiren bir modelde Ayrıntılar ürünün tablosu yerine bu değerleri sunar; başlangıç denetimi ve istekler de bunlara bağlı kalır (dışındaki bir değer hatadır). Birlikte gelen Kimi K3.2 Flash (7.18) da aralığını bu şekilde yazar.
- Şöyle yazılır: `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Dördü de yazılır. `effortsWhenDisabled` ve `effortsWhenEnabled` (`efforts` içinden) isteğe bağlıdır: düşünme kapalı ya da açıkken düzeyler.
- Yalnızca sağlayıcının isteğinin gönderdiği bildirilebilir: `reasoningEnabled` `anthropic` ve `sakana` için, `temperature: true` `meta` için; `verbosity` her sağlayıcı için boştur (`[]`). `efforts` her sağlayıcı için bildirilebilir. `local` ve `router` hiçbirini almaz (hata).
- Başka biçimde `capabilities` (bilinmeyen bir alan ya da düzey, iki kez yazılmış bir değer, bildirilemeyen bir ayar) bir başlangıç hatasıdır.
- Güncelleme, ürünle gelen bir modele ürünün `capabilities` değerini verir (ürünün girdisinde yoksa kaldırır, `pricing` gibi). Sizin eklediğiniz bir model kendininkini korur.

## 8. `verbosity`

```json
"verbosity": "medium"
```

`low` `medium` `high` değerlerinden biridir, **yalnızca GPT 6 Sol için**. Başka herhangi bir modelde başlangıçta hatadır. OpenAI Responses API'nin `"text": { "verbosity": "..." }` alanı olarak gönderilir.

## 9. Embedding modelleri (`embeddingModels` ve her modelin `embedding` alanı)

Uzun süreli anıları ve araştırma belleğini hatırlamak için kullanılan Embedding modelleridir. `embeddingModels` içinde listelenir ve **her AI modeli kullandıklarını `embedding` ile belirtir** (Aux modeli gibi, AI modelinin bir özelliğidir). Karakter, AI modelininkileri kullanır ve bir yedek model yanıt verirken bunları değiştirmez. Belirtilen (işaretlenen) model her durumda kullanılır; belirtilmeyen hiçbir zaman kullanılmaz (esas olarak ücretlendirme için). `settings.json` içinde `longMemory` ve `semanticKnowledge` bölümleri yoktur (bunlar varsa Karakter başlamaz).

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

| Alan | Anlamı |
|---|---|
| `id` | Zorunlu. 1-80 harf, rakam, `.`, `_`, `-`; listede benzersiz |
| `label` | Zorunlu. Gösterilen ad (1-120 karakter) |
| `provider` | Zorunlu. `openai` / `google` / `openai-compatible` (yerel LLM gibi OpenAI uyumlu bir sunucu) / `sparse` (seyrek Embedding sunucusu, anahtar sözcük anahtarı; sunucu POST `/embed_sparse` isteğini yanıtlar; `size` ya da `dimensions` yoktur) / `router` (OpenAI uyumlu yönlendiricinin Embedding modeli: `baseUrl` yönlendiricinin URL'si, `apiKeyEnv` ise `ROUTER_API_KEY`'dir; yönlendiricinin penceresi tarafından yazılır; Karakter, OpenAI uyumlu bir sunucuya sorduğu gibi `<baseUrl>/embeddings` adresine sorar; yerel sunucu olmadığından yerel varsayılan onu seçmez) |
| `model` | Zorunlu. 1-160 karakter |
| `size` | İsteğe bağlı. Modelin oluşturduğu boyut sayısı (gösterilir; 1-65536 arası tam sayı) |
| `dimensions` | İstenen boyut sayısı (1-65536 arası tam sayı). Google Gemini için zorunlu; OpenAI, yerel ve yönlendirici modelleri için yalnızca yazıldığında gönderilir |
| `baseUrl` | `/v1` dahil URL (http ya da https). openai için varsayılan `https://api.openai.com/v1`'dir. Yerel bir model yazıldığı anda “kayıtlı” (kullanılabilir) olur. google için kullanılmaz. `router` için zorunludur (yönlendiricinin URL'si) |
| `apiKeyEnv` | Varsayılan: openai için `OPENAI_API_KEY`, google için `GEMINI_API_KEY`, router için `ROUTER_API_KEY` (yönlendiricinin penceresi o yönlendiricinin anahtarının adını yazar: `ROUTER_2_API_KEY` …). Yerel modeller için isteğe bağlı |
| `pricing` | İsteğe bağlı. 1M token başına ABD doları (`usdPer1MTokens`, çıktı 0; aşağıdaki “pricing”); AI Model Activity'nin kullanım CSV'sindeki maliyet için |
| `recallFloor` | İsteğe bağlı. Hatırlama alt sınırı (0 ile 1 arası): bu modele göre en az bu benzerliğe sahip anılar ve bilgiler onun adaylarıdır (hiçbiri ulaşmazsa bunun yarısından itibaren). Yazılmazsa: yoğun modeller (`openai`, `google`, `openai-compatible`, `router`) için 0.22, `sparse` için 0 (seyrek puan bir benzerlik değil, ortak token'ların ağırlık çarpımlarının toplamıdır; bu yüzden 0'ın üstündeki her şey adaydır). Modeller benzerliği farklı biçimde verdiğinden her birinin kendi değeri vardır. Ekranda boyut sayısının yanında da değiştirilebilir |
| `dense` | İsteğe bağlı. Yalnızca `sparse` model (mantıksal değer). `true` olduğunda sunucusundan aynı istekte yoğun vektör de istenir; ağırlıklarla aynı satırda saklanır ve hatırlama, ağırlıkların listesi ile yoğun vektörlerin listesini sıralamaya göre birleştirir. Değiştirmek anıları ve bilgiyi yeniden oluşturur. `false` yazıldığı gibi kalır (güncelleme yalnızca yazılmamış olanı ekler). Ekranda: Gelişmiş ayarlardaki “Yoğun vektörü (dense) de kullan” |
| `denseRecallFloor` | İsteğe bağlı. Yalnızca `sparse` model (0 ile 1 arası). Yoğun listenin alt sınırı; yazılmazsa 0.22 |
| `vision` | İsteğe bağlı. Yalnızca bir `google` veya `openai-compatible` modeli (true veya false). `true` olduğunda model, Character'ın hatırladığı resimlerin (sohbetlerine yapıştırılan PNG'ler) vektörlerini de üretir; bunlar sözcüklerle aynı uzaydadır, böylece bir resim gösterdiği şeyle bulunabilir. Yazılmazsa yalnızca sözcükler |
| `visionLimits` | İsteğe bağlı, yalnızca `vision` `true` iken. Modele verilen en büyük resim (aşağıdaki "visionLimits" altındaki gibi yazılır; bir Google modeli yalnızca `maxBytes` ile sınırlanır). Daha büyük bir resim gönderilmeden önce biçimi korunarak bütün olarak küçültülür. Birlikte gelen iki Google modelinde `maxBytes` 14000000, iki Qwen3-VL-Embedding modelinde `patchSide` 32 ve `maxPatches` 1800'dür (modelin en büyük resmi) |
| `inputFormat` | İsteğe bağlı. Yalnızca bir `openai-compatible` modeli. `qwen3-vl-embedding`: her metin ve her resim Qwen3-VL-Embedding'in kendi biçiminde ("Represent the user's input." talimatıyla sohbet şablonu) yazılarak gönderilir; çünkü llama.cpp'nin llama-server'ı modele gönderileni olduğu gibi verir. Resim, PNG'si data URL olan parçalardan bir nesne olarak gider (`{"content": [...]}`), her biri için bir vektör. Yazılmazsa metin olduğu gibi gönderilir |

Hazır gelen liste (`embeddingModels`) şu modelleri seçime sunar: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. Önce şunlar: OpenAI `text-embedding-3-small` (1536) ve `text-embedding-3-large` (3072), 1536 ve 3072 boyutlu Google `gemini-embedding-2` ve yerel Qwen3-Embedding 0.6B (1024), 4B (2560) ve 8B (4096) (Ollama'nın model adları; `baseUrl` yazılana kadar kullanılamaz. Bunları bu bilgisayarda Ollama ile çalıştırmak için Ayarlar sayfasındaki “Yerel AI modeli ekle” içinde “Embedding” altında kurun (Ollama'yı kurar, modeli indirir, `http://127.0.0.1:11434/v1` URL'sini denetler ve ayarlar). LAN'daki başka bir bilgisayarda Ollama varsa: o bilgisayarın penceresinde “Diğer bilgisayarlardaki Yaori kullanabilsin (LAN'a aç)”, Yaori bilgisayarındaki “Yerel AI modeli ekle” içinde [Yerel sunucu / başka bilgisayar] altında o bilgisayarın adresiyle [Bağlantıyı denetle], ve `baseUrl` `http://<that PC's address>:11434/v1` olur). İstenildiği kadar yerel LLM eklenebilir. Yerel bir modelin boyut sayısı (`dimensions`) ekranda da girilebilir. Alt sınır (`recallFloor`) hepsinde 0.22 olarak gelir. Ayrıca `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` girdisi de vardır (anahtar sözcük anahtarı; hazırladığınız sunucunun `baseUrl` değeri yazıldığında kullanılabilir; “Yerel AI modeli ekle” içinde “Embedding” altındaki BGE-M3 bu bilgisayara bir tane kurar (o ekran `setup-bge-m3-sparse` çalıştırır); hiçbir zaman varsayılan olmaz, yalnızca işaretlendiğinde kullanılır; `"dense": true, "denseRecallFloor": 0.22` ile de gelir ve aynı hesaplamadan çıkan BGE-M3 seyrek ağırlıklarını ve yoğun vektörünü kullanır (ColBERT kullanılmaz); bir `sparse` modelin `recallFloor` değeri yazılmazsa 0'dır). Yerel Qwen3-VL-Embedding kayıtları, 2B (`qwen3-vl-embedding-2b`, 2048) ve 8B (`qwen3-vl-embedding-8b`, 4096) (eşik 0,22), `"vision": true` ve `"inputFormat": "qwen3-vl-embedding"` ile gelir (resimler ve sözcükler tek bir uzayda). Ollama'da değil llama.cpp'nin llama-server'ında çalışırlar ve `baseUrl` yazılana kadar kullanılamazlar: "Yerel AI modelleri ekle" penceresinin "Embedding" bölümündeki "Görsellerin Embedding'i (Qwen3-VL-Embedding)" bu PC'ye birini kurar (llama.cpp'yi (sürümü: kullanım kılavuzundaki “GPU sürümü ve CPU sürümü”) ve modelin GGUF'unu ve görsel parçasını indirir, 2B için yaklaşık 2,7 GB, 8B için 9,2 GB; sunucuyu `http://127.0.0.1:8095/v1` adresinde başlatır, bundan sonra onu start-all başlatır, ve ayarlar).

**Her AI modelinin `embedding` alanı**: listedeki kimliklerin dizisi (her biri bir kez). Birden çok olduğunda her biri kendi vektörlerini oluşturur ve hatırlama hepsiyle aynı anda arar (herhangi birinin bulduğu hatırlanır; süre ve maliyet sayıyla artar). Modellerin sonuçları (her biri kendi alt sınırıyla kesilir) ve anahtar sözcük aramasının (BM25) sonuçları benzerliğe göre değil, sıralamaya göre (RRF) birleştirilir. `[]` hiçbirini kullanmaz (yalnızca metin araması). **Yazılmazsa varsayılan**:

1. aynı şirketin 1536 boyutlu modeli (OpenAI AI modelleri: `openai-3-small`; Google AI modelleri: `gemini-1536`; yönlendiricinin bir AI modeli: yönlendiricinin 1536 boyutlu olduğu bilinen Embedding modeli (`dimensions`, yoksa `size` 1536 olan; listedeki ilki))
2. yoksa kayıtlı bir yerel LLM (`baseUrl` değeri olan yerel bir girdi; listedeki ilki)
3. yoksa API anahtarı kayıtlı bir şirketin 1536 boyutlu modeli (önce OpenAI, sonra Google)

Varsayılan kaydedilmez, kullanıldığı anda belirlenir. Hiçbiri yokken yalnızca metin araması kullanılır ve sonradan kaydedilen bir anahtar hemen kullanılır. Anthropic, Sakana, xAI ve Meta'nın burada Embedding modeli yoktur (varsayılanları 2 ya da 3'tür).

Vektörler tür, model ve istenen boyut sayısına göre ayrı tutulur: başka bir modele geçmek önceki vektörleri bırakır, geri dönmek de hiçbir şeyi yeniden oluşturmaz. Değişiklikten sonra yeni modellerin vektörleri sırayla oluşturulur. Modeller genellikle Akane Chat'te karakterin “Düzenle” ekranındaki Gelişmiş ayarların en altında seçilir (“Embedding modeli”: “Varsayılanı kullan” ya da işaret kaldırılınca listenin onay kutuları ve yerel LLM'lerin kaydı).

**Embedding hataları**: API anahtarı ayarlı olduğu hâlde Embedding başarısız olursa (geçersiz anahtar, sınırlar, hizmet kesintisi) `[ERROR] [Embedding] ...` günlüğe yazılır (anahtarın yalnızca son 4 karakteri; aynı hata saatte en fazla bir kez). Bu sırada bellek araması metin aramasıyla sürer. Hiçbir zaman başka bir modele geçmez. 5 dakika içinde yanıt vermeyen bir modelden vazgeçilir ve hata sayılır.

## 10. Sağlayıcıya göre hızlı tablo

| Sağlayıcı / model | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | yalnızca kapalıyken | kullanılır | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | hata | false hatadır | low/medium/high/xhigh/max | hata |
| Diğer OpenAI | gönderilmez | kullanılmaz | API'ye bağlı | hata |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | hata | false hatadır | low/medium/high/xhigh/max | hata |
| Claude Sonnet 5.5 | hata | kullanılır | low/medium/high/xhigh/max (false iken low/medium/high) | hata |
| Claude Fable 5.2, Fable 5.1, Fable 5 | hata | false hatadır | low/medium/high/xhigh/max | hata |
| Claude Opus 5 | hata | false, xhigh/max ile olmaz | low/medium/high/xhigh/max | hata |
| Claude Haiku 4.5 (hazır models.json içinde yok) | gönderilmez | true hatadır | hata (effort yok) | hata |
| Diğer Anthropic | gönderilmez | thinking.type olarak gönderilir | API'ye bağlı | hata |
| Fugu (her model) | gönderilmez | hata | high/xhigh/max | hata |
| Namazu | gönderilmez | chat_template_kwargs.thinking | hata (effort yok) | hata |
| Gemini | gönderilmez (Gemini 4: hata) | hata | modele göre (7.9; yazılmazsa: varsayılan) | hata |
| Meta (Muse Spark) | gönderilir | kullanılmaz | API'ye bağlı (Responses: none yok, max yalnızca 1.3) | hata |
| Grok 4.3 | hata | hata | none/low/medium/high/xhigh | hata |
| Grok 4.7 | hata | hata | low/medium/high/xhigh | hata |
| Mistral Large 4 | hata | hata | low/medium/high | hata |
| Mistral Small 4 | hata | hata | none/high | hata |
| DeepSeek V4 Pro | hata | hata | none/low/high/max | hata |
| DeepSeek V4.1 Flash | hata | hata | none/low/high/max | hata |
| Kimi K3.1 Pro | hata | hata | low/high/max | hata |
| Kimi K3.2 Flash | hata | hata | low/medium/high/xhigh/max | hata |
| Claude Haiku 5.5 | hata | false hatadır | low/medium/high/xhigh/max | hata |
| Gemini 4 Carbon | hata | hata | low/medium/high | hata |
| Muse Wonder, Muse Ember | hata | hata | minimal'den max'a (none yok) | hata |
| Gemini 4 Hydrogen | hata | hata | low/medium/high/xhigh | hata |
| Gemini 4 Neon | hata | hata | low/medium/high/xhigh | hata |
| Gemini Helium | hata | hata | minimal/low/medium/high/xhigh | hata |

## 11. Şablonlar

### 11.1 Reasoning'siz bir konuşma modeli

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

### 11.2 Reasoning'li bir model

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

Yalnızca modelin kabul ettiği `effort` değerlerini kullanın.

## 12. Yeni bir model ekleme

1. Sağlayıcıyı seçin (3. bölümdeki sekiz değerden biri).
2. Resmî API model kimliğini sağlayıcının model listesinden denetleyin.
3. Yaori için benzersiz bir `id` seçin.
4. API'nin resmî kimliğini `apiModel` alanına yazın.
5. Aux modelini, yani aynı sağlayıcının hafif bir modelini (ya da modelin kendisini) `auxModel` alanına yazın.
6. API anahtarı değişkenini seçin (standart adla, Akane Chat'te “API anahtarları” bölümüne girilen API anahtarı kullanılır).
7. `maxTokens` değerini modelin en fazla çıktısına, `contextWindowTokens` değerini gerçek bağlam penceresine ayarlayın.
8. Hangi reasoning değerlerini kabul ettiğini denetleyin. Günlük konuşma için gerekenden fazla yükseltmeyin.
9. `fallback` modellerini açıkça listeleyin.
10. Yalnızca Karakterler seçebilsin istiyorsanız `selectable: true`; yeni Karakterlerin başlangıç modeli yapmak için `defaultCharacterModel: true`.
11. Aynı tanımı onu kullanan Karakterlerin ve IC-Source'un `config\models.json` dosyasına koyun.
12. O Karakterleri yeniden başlatın ve hatalar için `console.txt` dosyasını ve “Son hatalar” bölümünü denetleyin.
13. AI Model Activity'de gerçekten kullanılan modeli, yedek modelleri ve yanıt sürelerini denetleyin.

## 13. Sık yapılan hatalar

### 13.1 `id` ile `apiModel` değerinin aynı olduğunu düşünmek

Aynı değildir. `id` Yaori'nin kendi adıdır; `apiModel` API'nin resmî adıdır.

### 13.2 Bağlam penceresini `maxTokens` alanına yazmak

Hayır. `maxTokens` çıktı sınırıdır; `contextWindowTokens` girdi ve çıktının birlikte sınırıdır.

### 13.3 Bir yedek modelin yedek modelinin kullanılmasını beklemek

Kullanılmaz. Yedek modeller yalnızca ilk modelde yazılan tek düzeydir. `auxModel` de tek düzeydir.

### 13.4 `auxModel` alanına başka bir sağlayıcının modelini yazmak

Bu bir hatadır. `auxModel` aynı sağlayıcının modeli olmalıdır.

### 13.5 `selectable: false` değerinin modeli devre dışı bırakmasını beklemek

Bırakmaz. Yalnızca seçeneklerden çıkarır; model yine de yedek model ya da `auxModel` olabilir. Tamamen durdurmak için `disabledProviders` kullanın.

### 13.6 Yedi `reasoning.effort` değerinin her yerde çalışmasını beklemek

Çalışmaz. Ortak değerler bir üst kümedir; her modelin sınırlarını 7. bölümde denetleyin.

### 13.7 `none` değerinin Gemini'nin düşünmesini kapatmasını beklemek

Kapatmaz. Gemini için `none` yazılamaz: Karakter bu değerle başlamaz. Yazılabilecek değerler için bkz. 7.9.

### 13.8 Yalnızca IC-Source'un `models.json` dosyasını düzenlemek

Mevcut Karakterler değişmez. Bir Karakter kendi klasöründeki `config\models.json` dosyasını kullanır.

### 13.9 `thinkingLevel` ya da `together` yazmak

İkisi de kabul edilmez; ikisi de başlangıçta hatadır. Güncelleme aracı bunları onarmaz; elle kaldırın.

## 14. `models.json` dosyasının ayarlamadıkları

- bir Karakterin kullandığı AI modeli (Karakter kartının `model` alanı; “Karakter ekle”, Heaven's Door ya da Akane Chat'in düzenleyicisinde seçilir)
- “Varsayılan AI modeli” (bir Akane Chat ayarıdır, `config\settings.json` içinde `defaultModel` olarak saklanır; bir Karakterin kendi AI modelinin API anahtarı olmadığında ya da sağlayıcısı devre dışıyken onun yerine kullanılır)
- Web aramasının açık/kapalı olması (bir Karakter kartı ayarı)
- Active Context öğelerinin sayısı gibi biliş ayarları ve insan / protez / android (Karakter kartı)
- konuşma API'sinin URL'si ya da bilinmeyen bir sağlayıcı

## 15. Uygulamada nasıl düşünmeli

`models.json` yalnızca bir model listesi değil, her Karakterin **model yönlendirme tablosudur**. En önemli altı alan:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Yeni bir model için önce reasoning boşken sıradan konuşmanın çalıştığını denetleyin, ardından reasoning'i yalnızca gerektiğinde yükseltin; sorunları bu şekilde ayırmak daha kolaydır.

Günlük konuşma için en yüksek reasoning her zaman en iyisi değildir. Bir tur modelleri birkaç kez çağırır (SpeechIntent → konuşma, ...), bu yüzden her çağrının düşünme süresi konuşma boyunca birikir. Hafif iç görevler `auxModel` modeline gider; bu yüzden orada hızlı bir model iyi bir seçimdir.

## 16. Değer başvurusu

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

## 17. Son olarak

Bu kılavuzdaki “ayarlanabilir” ifadesi üç düzeyi birbirinden ayırır:

1. **Yaori bunu `models.json` içinde kabul ediyor mu** (başlangıçtaki denetim)
2. **Yaori bunu gerçekten API isteğine koyuyor mu** (her sağlayıcıya nasıl gönderildiği)
3. **Sağlayıcı / model bu değeri kabul ediyor mu** (API'nin kendi belirtimi)

Model eklerken ya da değiştirirken bu üçünü ayrı tutmak yapılandırma hatalarını ayırmayı kolaylaştırır.

## 18. Resim üretme modelleri (`imageModels`)

Bir Karakterin sözünün içinden resim isteyebileceği resim üretme modelleridir (Kullanım Kılavuzu'ndaki “PNG resimler”). Konuşma modellerinden (`models`) ayrı bir listedir ve **isteğe bağlıdır**. Hazır models.json, OpenAI, Google, xAI ve Meta'ya ait 23 girdi içerir (aşağıdaki tablo). Karakter bunlardan birini Heaven's Door'un düzenleyicisinde ya da Gold Experience'ın oluşturma ekranında, AI modelinin Gelişmiş ayarlarında (Embedding modelinden sonraki satır) “Resim modeli” olarak seçer (kartın `imageModel` alanı; “Yok” seçilirse resim yapmaz). Yeni bir Karakterin varsayılanı, bu listede `provider` değeri AI modelinin `provider` değeriyle aynı olan **ilk** girdidir (hazır liste en yeniden başlar; girdi eklediğinizde varsayılan olmasını istediğinizi başa koyun). O `provider` için girdi yoksa (Anthropic, Sakana) ya da anahtar olmadığı için hiçbiri sunulmuyorsa hiçbir şey seçilmez. Akane Chat ayarlarının Gelişmiş ayarlarında seçilen resim modeli IC-Source'un `config/settings.json` dosyasındaki `defaultImageModel` alanına girer ve yeni Karakterler onunla başlar (“Tüm Karakterlere uygula” ile de dağıtılır). Bu listede olmayan seçili bir kimlik o Karakterin başlangıç hatasıdır.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Alan | Zorunlu | Tür / aralık | Varsayılan |
|---|---|---|---|
| `id` | evet | harf, rakam, `.` `_` `-`, 1–80 karakter, benzersiz (konuşma modellerinin `id` değerlerinden ayrı, kendi ad alanı) | — |
| `label` | evet | 1–120 karakter (ekranda gösterilen ad) | — |
| `provider` | evet | `openai` / `google` / `xai` / `meta` / `local` / `router` (OpenAI uyumlu yönlendiricinin resim modeli; yönlendiricinin penceresi tarafından yazılır) | — |
| `model` | evet | 1–160 karakter; hizmete gönderilen model adı | — |
| `apiKeyEnv` | hayır | `^[A-Z][A-Z0-9_]{1,79}$`; local için yalnızca yazıldığında Bearer token olarak gönderilir | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local yok |
| `baseUrl` | local ve router için zorunlu, google için kullanılamaz | OpenAI uyumlu `/v1` URL'si (http ya da https; sondaki `/` atılır) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | hayır | `WIDTHxHEIGHT` (her biri 64–2048, ör. `1024x1024`; `bestSize` ayarlıysa onun alanı içinde, her biri 64–4096) | `1024x1024` |
| `bestSize` | hayır (yalnızca `local`) | `WIDTHxHEIGHT` (her biri 64–4096): modelinin en iyi olduğu boyut (resim sunucusunun `/health` içinde bildirdiği; ayarlar ekranındaki “Bağlantıyı denetle” ile doldurulur; elle de yazılabilir). Çizilen en büyük boyuttur; ayarlar ekranları daha büyüğünü sunmaz | yok (her kenar en fazla 2048) |
| `promptStyle` | hayır | `danbooru-tags` (İngilizce Danbooru etiketlerini okur) ya da `tags-and-text` (etiketler ve cümleler); Karakter resmin açıklamasını buna göre yazar (resim sunucusunun katalog modelleri için “Bağlantıyı denetle” doldurur) | (yok: cümleler) |
| `comment` | hayır | Modelin ne zaman kullanılacağı (“anime tarzı resimler için”, “fotoğraflar için” vb.). Tek satır, en fazla 200 karakter. Karakter çizerken AI modelinin resim modeli ve resim yedek modelleri arasından buna göre seçer (resim modelinin [Gelişmiş ayarlar] bölümüne yazılır) | (yok: modelin adına göre seçilir) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | hayır | 1 veya daha büyük tam sayı, üst sınır yok; bir resim için en uzun bekleme | 1800 (local: 7200) |
| `pricing` | hayır | 1M token başına ABD doları (`usdPer1MTokens`: girdi metin, çıktı resim; aşağıdaki “pricing”); AI Model Activity'nin kullanım CSV'sindeki maliyet için (resim başına ücretlendirilen xAI ve Meta için yok) | yok (maliyet yok) |
| `referenceStrength` | hayır (yalnızca `local`) | 0'dan büyük, en fazla 1: üzerine çizilen bir referans resmin ne kadar yeniden çizileceği (resim sunucusunun `strength` değeri; bulut modeli için değil) | yok (resim sunucusunun kendi 0.7 değeri) |
| `drawing` | hayır (yalnızca `local`) | nasıl çizeceği (AI modelinin [Gelişmiş ayarlar] bölümündeki resim sunucusu kısmı): `steps` (1–150), `cfgScale` (0–30), `seed` (0 veya daha büyük tam sayı; yazılmazsa her seferinde farklı resim), `negativePrompt` (herhangi uzunlukta). Her biri isteğe bağlı; yazılmazsa resim sunucusunun kendi değeri. Bir sohbetteki [🎨] bunları tek bir resim için değiştirir | yok |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Ad | provider | Gönderilen model adı |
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

Hepsinde `size` `1024x1024` ve `timeoutSeconds` 1800'dür. Konuşma modellerinde olduğu gibi **yalnızca API anahtarı `.env` dosyasında (ya da ortamda) bulunan girdiler sunulur** (`disabledProviders` içindeki bir sağlayıcınınkiler sunulmaz; yerel bir girdi için `baseUrl` gerekir).

Nasıl çağrıldığı (`src/image-generation.ts`):
- `openai` ve `local`: `POST {baseUrl}/images/generations` (OpenAI Images API biçiminde: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; yerel olana ayrıca `response_format: "b64_json"` verilir). Yanıttaki `data[0].b64_json` PNG olarak alınır.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, `x-goog-api-key` başlığı). Yanıttaki `output_image.data` PNG olarak alınır. `size`, en-boy oranı (1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4 vb. arasından en yakını) ve çözünürlük (uzun kenar 1024'e kadar `1K`, üstü `2K`) olarak gönderilir.
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI JPEG döndürür; ürün bunu kendisi çözüp PNG'ye dönüştürür (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: girdinin `baseUrl` değerinde, yani yönlendiricinin URL'sinde, o yönlendiricinin anahtarıyla (girdinin `apiKeyEnv` değeri; ilk yönlendiricininki `ROUTER_API_KEY`) OpenAI'ın `POST {baseUrl}/images/generations` isteği (referans resimlerle `/images/edits`). OpenAI'ın GPT resim modellerinden biri (`gpt-image` ya da `chatgpt-image` içeren bir ad; `openai/gpt-image-2` gibi bir önekten sonra da) `output_format: "png"`, diğer her model `response_format: "b64_json"` alır (base64 ile yanıt vermesi istenir; bağlantı olarak döndürülen resim okunmaz). `bestSize`, `referenceStrength` ya da `drawing` yoktur. Yönlendiricinin penceresinde denetlenir ve kaydedilir (Kullanım Kılavuzu, “OpenAI uyumlu yönlendirici”).
- Referans resimler (resim üretmeye özel bir Karaktere verilenler ve bir Karakterin verdikleri; en fazla 3, PNG ya da JPEG): `openai` ve `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` `size` `auto` ile, `local` `size` olmadan: resim sunucusu ilk resmin biçiminde çizer). `google`: `input` metninden sonra her resim için `{ type: "image", mime_type, data }`, `aspect_ratio` yok (ilk resmin biçimi). `xai`: `POST {baseUrl}/images/edits` (bir resim için `image: { type: "image_url", url }`, daha fazlası için `images`; `aspect_ratio` yok). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- PNG ya da JPEG olmayan bir yanıt, okunamayan bir JPEG, `timeoutSeconds` süresini aşan bir bekleme (yerel resim sunucusunda bu kadar süre hiçbir ilerleme olmadığında; kuyruktaki bekleme sayılmaz ve adımları süren bir resim kesilmez; durmuş ya da erişilemeyen bir sunucu çağrıyı bu kadar beklemeden bitirir) ve bir HTTP hatası o resmin başarısızlığıdır (söz resimsiz söylenir ve süreç günlüğüne `image.failed` yazılır; başka model denenmez). API anahtarı `.env` dosyasından konuşma modelleriyle aynı sırayla okunur (`apiKeyEnv`).
- Üretilen bir PNG, onu bir resim modelinin yaptığını belirten bir not taşır (tEXt `Software` ve `Comment`).

Yerel bir resim sunucusunun kurulması Kullanım Kılavuzu'ndaki “Yerel sunucuların hazırlanması” (“Yerel AI modeli ekle”) bölümünde anlatılır. Kurulan bir sunucu, diğer yerel LLM'ler gibi **AI modelinin Gelişmiş ayarlarında** Yaori'ye kaydedilir (ayarlardaki Gelişmiş ayarlar IC-Source'un bu dosyasına yazar; Karakterin “Düzenle” ekranı ve Heaven's Door, o Karakterin bir sonraki başlatmasında uygulanan bir istek yazar). Embedding modelinin altında, “Resim sunucusu (yerel)” bölümünde: URL'yi (`http://<server>:8070/v1`) yazıp model adını dolduran “Bağlantıyı denetle” düğmesine basın (boyut, modelin en iyi olduğu boyuta, `bestSize`, kadar elle yazılır). Bu dosyaya elle bir `local` girdisi yazmak da işe yarar. Yük dengeleyicili bir bilgisayardaki resim sunucusunun URL'si `http://<server>:11434/yaori-images/v1` olur (yük dengeleyici üzerinden); “Yerel AI modeli ekle” içindeki [Bağlantıyı denetle] bilgisayara uygun olanı girer.

## pricing

`pricing` ürüne aittir (kullanıcı düzenlemez). Güncelleme, kurulu bir models.json dosyasında aynı kimliğe sahip girdinin `pricing` değerini ürününkine ayarlar (girdinin geri kalanı kullanıcınınki olarak kalır). Hazır bir ücret listesi, bitişi olmayan ücretli bir dönemle biter (yalnızca bir kampanya olursa kampanya bitince ücret kalmazdı; bunu bir test denetler). Tüm dönemleri bitmiş bir ücret, açılır listelerde son ücretini gösterir.

AI modeli açılır listelerinde gösterilen ücrettir. Birini ya da ikisini yazın (başka herhangi bir ad başlatmayı durdurur).

- `usdPer1MTokens`: kullandıkça öde, 1M token başına ABD doları. Dönemlerden oluşan bir dizi (1 ile 8 arası). Her dönemde `input` ve `output` (0 veya daha büyük sayılar; ikisi birden ya da hiçbiri) ve `until` (dönemin bittiği an; ISO 8601) bulunur. Yalnızca son dönemde `until` yoktur. Şu anı içeren ilk dönem gösterilir. `input` ve `output` içermeyen bir dönem ücret göstermez (ör. temel modelin ücretiyle ücretlendirilen bir kampanya).
- `subscriptionUsdPerMonth`: sabit ücret (abonelik), aylık aralık `[least, most]` (ABD doları, least ≤ most).
- `usdPerImage` (resim modeli): resim başına ücret, `[least, most]` ABD doları (kaliteye göre; ör. xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Örnek: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Açılır liste “ad - Girdi $x / Çıktı $y” (kullandıkça öde) ya da “ad - Aylık $a – $b” (sabit ücret) gösterir; ücreti olmayan bir model “ad - Fiyat bilinmiyor” gösterir, yönlendirici modelleri ve yerel modeller yalnızca adı gösterir (Sakana'nın iki sözleşmesi “ad - Kullandıkça öde”, “ad - Aylık abonelik”). `imageModels` ve `embeddingModels` de `pricing` alır (yalnızca `usdPer1MTokens`): açılır listelerde gösterilmez, AI Model Activity'nin kullanım CSV'sindeki `paygCostUsd` için kullanılır (sabit ücretli bir model, aynı üreticinin aynı adlı kullandıkça öde modeli olarak ücretlendirilir).

## visionLimits

Resimleri gören bir modele (`vision: true`) verilen en büyük resimdir. Daha büyük bir resim, biçimi korunarak bütünüyle küçültülür (asla kırpılmaz; alan ortalamasıyla küçültüldüğünden ince çizgiler ve küçük harfler korunur). Bu sınırlar içindeki bir resim gönderildiği baytlarla verilir. Bir ya da daha fazlasını yazın.

- `maxSide`: en uzun kenar (piksel, 64 ile 65535 arası).
- `patchSide` ve `maxPatches`: resmi kaplayan `patchSide` piksellik karelerin en fazla sayısı (⌈genişlik/patchSide⌉ × ⌈yükseklik/patchSide⌉). Birlikte yazılır (1 ile 1024, 1 ile 10000000 arası).
- `maxBytes`: PNG dosyasının en fazla bayt sayısı (65536 ile 1000000000 arası). Üreticinin base64 metnini sınırladığı yerde onun 3/4'ünü yazın.

Hazır değerler (2026-11-14'te her üreticinin belgelerinde denetlendi): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (standart çözünürlükteki Claude Opus 4.6, Opus 4.5 ve Sonnet 4.6 için `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
