# Hướng dẫn cấu hình `models.json`

Áp dụng cho: Yaori (tên tạm), tên cũ AkaneChat, v0.9.104.9

## 0. Trước khi bắt đầu: dùng màn hình

> **Các cài đặt cơ bản có thể thực hiện trên màn hình của sản phẩm (1.1). Chúng tôi khuyên bạn nên cài đặt ở đó.**
>
> **Cài đặt sai trong `models.json` có thể khiến sản phẩm báo lỗi và không khởi động được (ví dụ: nhân vật đó không khởi động).**

Tài liệu này mô tả những gì có thể đặt trong `config\models.json`, những giá trị Yaori chấp nhận, những tham số thực sự được gửi cho từng nhà cung cấp và mô hình, cũng như cách xác định mô hình dự phòng và khóa API.

> Quan trọng: một giá trị mà `models.json` chấp nhận chưa chắc đã là giá trị API chấp nhận. Các cài đặt chung là tập hợp bao trùm của nhiều nhà cung cấp, vì vậy hãy luôn kiểm tra giới hạn của từng nhà cung cấp và mô hình.

## 1. Vị trí tệp và khi nào thay đổi có hiệu lực

**Mỗi nhân vật** có tệp riêng (đây không phải là cài đặt của Akane Chat).

| Tệp | Vai trò |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | tệp mà nhân vật đó thực sự dùng |
| `independent-character-source\config\models.json` (IC-Source) | mẫu cho nhân vật mới; “Mô hình AI mặc định” của Akane Chat cũng được chọn từ tệp này |

- Nhân vật đọc tệp khi khởi động. Sau khi sửa, hãy **khởi động lại nhân vật đó** (`stop-all.cmd` → `start-all.cmd` cũng được).
- Để thay đổi mọi nhân vật như nhau, hãy sửa IC-Source và từng nhân vật.
- Tệp được kiểm tra nghiêm ngặt. Một trường không xác định hoặc một giá trị ngoài phạm vi sẽ khiến nhân vật đó không khởi động được (lỗi có trong `console.txt` và trong “Lỗi gần đây”).
- Công cụ cập nhật (deploy) hợp nhất `models.json` của bản phát hành, đồng thời giữ các giá trị đã cài và các mô hình bạn đã thêm.
  - Danh sách `models`: với mô hình mà bản phát hành cũng có, các giá trị của bạn và các khóa bạn đã thêm vào mô hình đó (ví dụ `temperature`) được giữ nguyên, chỉ các khóa mới trong bản phát hành được thêm vào; không có gì bị xóa hay thay thế. Các mô hình bạn thêm được giữ lại. Các mô hình mới trong bản phát hành được thêm vào (mô hình AI mới ra mắt thường xuyên, nên mỗi bản phát hành đều kèm một `models.json` có các mô hình mới).
  - Mọi thứ ngoài danh sách `models` (`disabledProviders`, các mô hình Embedding, v.v.): các khóa mà bản phát hành không còn có sẽ bị xóa, các khóa mới được thêm vào. Sau khi hợp nhất không có bước sửa chữa nào và các giá trị kèm sẵn đã thay đổi cũng không được ghi lại. Nếu còn sót nhà cung cấp, trường hoặc mô hình mà bản phát hành không còn hỗ trợ, bản cập nhật sẽ dừng trước khi thay chương trình và hiển thị lý do (không thay đổi gì); hãy sửa `models.json` rồi cập nhật lại.

### 1.1 Chỉnh sửa trên màn hình

Sửa tay có thể khiến nhân vật không khởi động được, vì vậy có thể sửa tệp này từ phần cài đặt của Akane Chat.

- **Cài đặt chi tiết** bên cạnh “Mô hình AI mặc định”: sửa mục của mô hình AI mặc định trong IC-Source (mẫu cho nhân vật mới). “Đặt cho mọi nhân vật” cũng trao các cài đặt này cho mọi nhân vật, được dùng **từ lần khởi động tiếp theo**.
- Có thể sửa: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Chỉ những giá trị mô hình cho phép (các quy tắc ở mục 5 đến 8) và thực sự được gửi mới được đưa ra để chọn.** Việc lưu chỉ được thực hiện khi toàn bộ tệp vượt qua đúng phép kiểm tra như khi nhân vật khởi động (nếu không, lý do sẽ được hiển thị và tệp không bị thay đổi).
- **Cài đặt chi tiết** trong màn hình “Sửa” nhân vật của Akane Chat: sửa mục của mô hình đang chọn trong `models.json` riêng của nhân vật đó. Nhân vật tự lưu và dùng **từ lần khởi động tiếp theo** (khi đang chạy, nhân vật không ghi `models.json`; các cài đặt chờ trong `character-pending-model-entry.json` trong thư mục của nó — có thể có nhiều mô hình cùng chờ, chúng được kiểm tra và áp dụng cùng lúc ở lần khởi động tiếp theo).
- **Cài đặt chi tiết của mô hình Aux**: nút ở bên phải mô hình Aux trong hộp thoại cũng sửa mục của mô hình Aux đó. Các mô hình không thể làm mô hình AI của nhân vật (`selectable: false`) vẫn có thể được chọn làm mô hình Aux. “Đặt cho mọi nhân vật” của mô hình AI mặc định trao luôn cả cài đặt của mô hình Aux.
- **Cài đặt chi tiết** trong trình chỉnh sửa của Heaven's Door: giống như màn hình “Sửa” nhân vật của Akane Chat (với nhân vật đã được biến thành sách, khi lưu thì nội dung được đưa vào yêu cầu áp dụng ở lần khởi động tiếp theo; Heaven's Door không ghi `models.json`).
- **Cài đặt chi tiết** trong “Thêm nhân vật”: bắt đầu từ cài đặt của mẫu (IC-Source); cài đặt đã lưu được màn hình giữ lại và đi cùng việc tạo nhân vật (được đặt làm yêu cầu của nhân vật mới, áp dụng ở lần khởi động đầu tiên). `models.json` của mẫu không thay đổi.

## 2. Cấu trúc tổng thể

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

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `version` | số | chỉ `1` |
| `disabledProviders` | string[] | các nhà cung cấp bị tắt toàn bộ (không bắt buộc) |
| `embeddingModels` | object[] | danh sách mô hình Embedding (bắt buộc; → 9.) |
| `imageModels` | object[] | danh sách mô hình tạo ảnh (không bắt buộc; → 18.) |
| `models` | object[] | các mô hình dùng cho hội thoại |

## 3. `disabledProviders`

Chấp nhận mười một giá trị sau (`local` là LLM cục bộ, `router` là router tương thích OpenAI).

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

Ví dụ:

```json
"disabledProviders": ["sakana", "xai"]
```

Các mô hình của nhà cung cấp bị tắt:

- không được đưa ra làm mô hình AI của nhân vật hay làm “Mô hình AI mặc định” của Akane Chat;
- bị loại khỏi mô hình dự phòng của hội thoại và khỏi nhận thức nội bộ (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...);
- bị bỏ qua trước mọi yêu cầu, nên không phải chờ.

Bản thân định nghĩa mô hình vẫn được giữ lại.

## 4. Các trường của mô hình

Chỉ chấp nhận 25 trường sau. Mọi trường khác (kể cả `thinkingLevel`) đều là lỗi.

| Trường | Bắt buộc | Kiểu / phạm vi | Mặc định |
|---|---|---|---|
| `id` | có | 1–80 chữ cái, chữ số, `.` `_` `-`; không trùng | — |
| `label` | có | 1–120 ký tự | — |
| `provider` | có | một trong tám giá trị ở mục 3 | — |
| `apiModel` | có | 1–160 ký tự | — |
| `auxModel` | có | `id` của một mô hình cùng nhà cung cấp | — |
| `deliberationModel` | không | `id` của một mô hình cùng nhà cung cấp (mô hình viết câu trả lời sau cuộc họp trong tâm trí; chỉ một cấp; → 4.5; các mô hình AI đi kèm của OpenAI, Anthropic, Meta, xAI và DeepSeek ghi mô hình cao nhất của hãng) | chính mô hình AI đó |
| `apiKeyEnv` | có, trừ Sakana và local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (cũng được gọi khi không có khóa) |
| `fallback` | có | mảng các `id` mô hình (có thể rỗng) | — |
| `selectable` | không | true / false | true |
| `defaultCharacterModel` | không | true / false | không có |
| `maxTokens` | không | số nguyên 512–131072 | 8192 |
| `contextWindowTokens` | không | số nguyên 2048–2000000 | 65536 khi tính ngân sách |
| `vision` | không | chỉ `true`. Mô hình xem được hình ảnh: các ảnh PNG mới nhất của USER được đưa cho nó (cho mô hình của bất kỳ nhà cung cấp nào; bạn tự kiểm tra mô hình có xử lý được ảnh không rồi ghi vào; bật sẵn cho các mô hình kèm theo có đọc ảnh (gồm mọi mô hình Sakana và Muse Spark 1.2, 1.3), chuyển bằng “Xem hình ảnh” trong Cài đặt chi tiết) | không có (không xem) |
| `visionLimits` | không | ảnh lớn nhất được đưa vào (“visionLimits” bên dưới); không dùng khi `vision` tắt | không có (ảnh được gửi nguyên trạng; bộ giải mã cũng không có giới hạn) |
| `idleTimeoutSeconds` | không | số nguyên từ 1 trở lên, không có giới hạn trên | 900 |
| `temperature` | không | số 0–2 | không có |
| `reasoning` | không | `{ "enabled": bool, "effort": … }` | không có |
| `verbosity` | không | low / medium / high (chỉ GPT 6 Sol) | không có |
| `embedding` | không | mảng các `id` của `embeddingModels` (→ 9.; các mô hình AI OpenAI và Google kèm sẵn ghi mô hình 1536 chiều của hãng mình bên cạnh `auxModel`; các mô hình khác không ghi, mặc định của chúng tùy vào khóa và các máy chủ cục bộ đã đăng ký) | mặc định (9.) |
| `baseUrl` | chỉ local, không | URL /v1 của máy chủ tương thích OpenAI (→ 7.15) | không có (chưa đăng ký) |
| `searchUrl` | chỉ local, không | URL SearXNG cho tìm kiếm Web (→ 7.15) | không có (nếu có khóa API “Brave Search” thì tìm bằng nó, nếu không thì không tìm) |
| `imageModel` | không | một `id` của `imageModels` (mô hình hình ảnh trong bộ của mô hình AI này; các mô hình AI OpenAI, Google và xAI kèm sẵn ghi mô hình đầu tiên của hãng mình bên cạnh `auxModel`) | mô hình đầu tiên trong `imageModels` có cùng `provider` (local: máy chủ hình ảnh cục bộ đầu tiên; không có: không vẽ) |
| `pricing` | không | giá hiển thị trong các danh sách thả xuống (“pricing” bên dưới). Không ghi thì hiện “Không rõ giá” |
| `capabilities` | không | những gì mô hình nhận (mức suy luận, bật hay tắt suy luận, `temperature`, `verbosity`); nếu có ghi thì dùng thay cho bảng riêng của sản phẩm (→ 7.19) | không có (bảng của sản phẩm) |
| `imageFallback` | không | mảng các `id` của `imageModels` (các mô hình hình ảnh được thử từ trên xuống khi mô hình hình ảnh không vẽ được; mỗi `id` một lần; mảng rỗng là không có dự phòng; mô hình đám mây thiếu khóa API và mô hình cục bộ thiếu URL bị bỏ qua; máy chủ hình ảnh cục bộ đã gỡ bỏ sẽ rời khỏi mảng) | thứ tự mặc định: mọi máy chủ hình ảnh cục bộ (theo thứ tự trong `imageModels`), rồi mô hình đầu tiên (mới nhất) của OpenAI, Google, xAI và Meta trong `imageModels` |
| `custom` | không | `true` (không giá trị nào khác). Mô hình AI tùy chỉnh được lưu dưới tên khác trong Cài đặt chi tiết; `label` của nó không trùng với mô hình AI khác; có thể xóa | không có |

### 4.1 `id`

ID mô hình riêng của Yaori. Được dùng bởi `model` của thẻ nhân vật, `fallback`, `auxModel`, “Mô hình AI mặc định”, nhật ký và AI Model Activity.

`id` không phải là tên mô hình gửi tới API: `"id": "namazu"` với `"apiModel": "sakana-namazu"` là hợp lệ. Cùng một `apiModel` có thể được đăng ký dưới nhiều `id` (ví dụ cùng một Fugu là `fugu` cho khóa API trả theo tháng và `fugu-payg` cho khóa API trả theo mức dùng).

Khi đổi một `id`, hãy đổi luôn `model` của các thẻ nhân vật cũng như `fallback` và `auxModel` của các mô hình khác có tham chiếu đến nó.

### 4.2 `label`

Tên hiển thị trên màn hình và trong nhật ký. Không ảnh hưởng tới API. Nhiều mô hình có thể dùng chung một tên.

### 4.3 `provider`

Cơ chế API nào được dùng. Đây không chỉ là một nhãn: nó quyết định điểm cuối, định dạng yêu cầu, tên khóa API tiêu chuẩn, cách gửi reasoning và cách hoạt động của tìm kiếm Web.

Vì vậy chỉ với `models.json` thì không thể thêm một nhà cung cấp không xác định hay một điểm cuối (URL) tùy ý.

| provider | Điểm cuối |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` khi tìm kiếm Web) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (LLM cục bộ; URL là `baseUrl` của mục; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (router tương thích OpenAI; URL là `baseUrl` của mục (URL của router), khóa là khóa của router đó (router thứ nhất `ROUTER_API_KEY`, thứ hai `ROUTER_2_API_KEY` …: `apiKeyEnv` của mục); cửa sổ “Router tương thích OpenAI” trong “Khóa API / cài đặt LLM cục bộ” ghi một mô hình AI tùy chỉnh cho mỗi mô hình được đánh dấu; không có `searchUrl`) |

### 4.4 `apiModel`

ID mô hình thực sự được gửi tới API của nhà cung cấp.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

Nếu ID mô hình chính thức sai, bạn sẽ nhận `404 Model not found` hoặc lỗi tương tự dù khóa API đúng. Khi thêm mô hình, hãy kiểm tra ID mô hình API thật trong danh sách mô hình của nhà cung cấp.

### 4.5 `auxModel`

`id` của mô hình Aux dùng cho nhận thức nội bộ nhẹ. Các tác vụ sau dùng `auxModel` chứ không dùng mô hình AI:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- Phải là mô hình của **cùng nhà cung cấp** (nếu không sẽ lỗi). Một mô hình có thể chỉ định chính nó.
- Chỉ đi theo một cấp (`auxModel` của chính `auxModel` không được dùng).
- Đường đi của mô hình Aux là `fallback` riêng của mô hình Aux.

### 4.6 `apiKeyEnv`

Biến môi trường mà mô hình này ưu tiên dùng cho khóa API. Bắt đầu bằng chữ in hoa, tiếp theo là chữ in hoa, chữ số và `_` (2–80 ký tự).

| provider | Biến tiêu chuẩn |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (trả theo tháng) / `NAMAZU_API_KEY` (trả theo mức dùng) |
| `router` | `ROUTER_API_KEY` (các mục do cửa sổ ghi sẽ chỉ định tên này trong `apiKeyEnv`; của các router tiếp theo là `ROUTER_2_API_KEY` …, và khóa cho mô hình của một router chỉ được tìm theo đúng tên đó: không bao giờ dùng khóa của router khác) |

Khóa API nhập trong “Khóa API” ở menu của Akane Chat được ghi vào `.env` của IC-Source và của mọi nhân vật. Sakana có hai mục: trả theo tháng (`SAKANA_API_KEY`) và trả theo mức dùng (`NAMAZU_API_KEY`).

**Thứ tự tìm** giống như trong mục “Cài đặt khóa API” của Hướng dẫn sử dụng (chỉ bốn bước sau): 1. IDNhânVật_`apiKeyEnv` → 2. `apiKeyEnv` → 3. IDNhânVật_tên tiêu chuẩn → 4. tên tiêu chuẩn (mỗi tên một lần). Với nhân vật có ID `chara-1` (ID được viết hoa và `-` đổi thành `_`):

Khi `apiKeyEnv` khác tên tiêu chuẩn (ví dụ `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

Khi `apiKeyEnv` chính là tên tiêu chuẩn, hoặc bị bỏ trống (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Khóa API trả theo mức dùng của Sakana là riêng biệt**: với `"provider": "sakana"` và `"apiKeyEnv": "NAMAZU_API_KEY"`, tên tiêu chuẩn cũng là `NAMAZU_API_KEY`, nên chỉ tìm `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY`, và khóa trả theo tháng `SAKANA_API_KEY` **không bao giờ** được dùng (nhờ đó không phát sinh phí cho hợp đồng còn lại). Với mọi `apiKeyEnv` khác của Sakana, tên tiêu chuẩn là `SAKANA_API_KEY`.

Chỉ Sakana mới được bỏ trống `apiKeyEnv` (`SAKANA_API_KEY`). Bỏ trống ở nhà cung cấp khác là lỗi, như nhau ở nhân vật, ở “Mô hình AI mặc định” của Akane Chat, ở Heaven's Door và ở “Thêm nhân vật” (tên không được đoán từ nhà cung cấp). Giá trị rỗng và `PASTE_KEY_HERE` không được coi là khóa.

Mô hình không có khóa API dùng được sẽ không gửi yêu cầu và chuyển ngay sang mô hình dự phòng tiếp theo.

### 4.7 `fallback`

Các mô hình được dùng thay khi mô hình đầu tiên không dùng được, theo thứ tự ưu tiên.

**Mô hình dự phòng chỉ có một cấp.** Nếu `fallback` của A có B và của B có C, thì nhân vật dùng A không bao giờ đến được C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Mọi ID phải tồn tại trong `models`.
- Một ID được viết nhiều lần sẽ được thử đúng bấy nhiêu lần, theo thứ tự đã viết (các lần lặp không được gộp lại). Viết một mô hình hay lỗi nhiều lần liên tiếp sẽ thử nó vài lần trước khi chuyển tiếp (Gemini có thể lỗi ba lần rồi trả lời ở lần thứ tư hoặc thứ năm).
- Mô hình mà dịch vụ AI hoàn toàn không cho khóa API của bạn dùng miễn phí sẽ chuyển xuống cuối thứ tự trong khoảng một giờ. Nếu đó là mô hình đầu tiên và `auxModel` của nó có trong `fallback`, `auxModel` được thử trước.
- Các mô hình có `selectable: false` có thể làm mô hình dự phòng.
- Mô hình của `disabledProviders` bị loại bỏ trước khi gửi.
- Viết chính mô hình đầu tiên sẽ thử lại nó trong đường đi (thực chất là một lần thử lại).

Các lý do chính để chuyển tiếp:

- không có khóa API
- lỗi mạng; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- giới hạn thời gian không có dữ liệu (`idleTimeoutSeconds`)
- câu trả lời hỏng hoặc rỗng (trước tiên thử lại tối đa ba lần với cùng mô hình; Gemini một lần)

Việc bị chặn theo chính sách an toàn của nhà cung cấp (HTTP 451 và tương tự) không được lách bằng mô hình khác trong hội thoại. Chỉ các xử lý nội bộ không bao giờ trở thành lời nói, như tạo ký ức, mới chuyển sang mô hình tiếp theo.

### 4.8 `selectable`

Mô hình có được đưa ra làm mô hình AI của nhân vật (“Thêm nhân vật”, Heaven's Door, trình chỉnh sửa của Akane Chat) và làm “Mô hình AI mặc định” hay không. Bỏ trống nghĩa là `true`.

Các danh sách thả xuống theo thứ tự của `models` (không theo tên). models.json kèm sẵn có trong danh sách (theo hãng, mới nhất và cao cấp nhất trước), các mục không được đưa ra nằm cạnh các mô hình cùng loại. Mô hình AI tùy chỉnh tạo trong Cài đặt chi tiết đứng ngay sau mô hình gốc của nó (mô hình không tùy chỉnh đầu tiên có cùng `provider`, `apiModel` và `apiKeyEnv`), theo thứ tự tạo. `fugu-ultra` (Sakana Fugu Ultra) cũng được đưa ra.

`false` không vô hiệu hóa mô hình: nó vẫn có thể là mô hình dự phòng, là `auxModel`, và là mô hình của các nhân vật đang dùng nó.

Một mô hình được đưa ra khi thỏa tất cả các điều kiện sau:

1. `selectable` không phải `false`
2. nhà cung cấp của nó không nằm trong `disabledProviders`
3. nhân vật đó (hoặc IC-Source) có khóa API dùng được cho nó

### 4.9 `defaultCharacterModel` (mới)

Đánh dấu mô hình AI ban đầu của nhân vật mới.

- Khi cài đặt “Mô hình AI mặc định” của Akane Chat đã được chọn và dùng được, đó là mô hình ban đầu.
- Nếu không, trong số các mô hình dùng được, nhà cung cấp xuất hiện trước trong `models.json` được chọn, và mô hình đầu tiên có `defaultCharacterModel: true` của nó (hoặc nếu không có thì mô hình đầu tiên của nó) là mô hình ban đầu.

Nhiều mô hình có thể cùng là `true` (thứ tự của chúng quyết định).

Các dấu kèm sẵn: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), với Sakana là Fugu Max (`fugu-max`, trả theo tháng) và Fugu Max (`fugu-max-payg`, trả theo mức dùng), XAI Grok 4.7 (`grok-4.7`): mỗi khóa API một mô hình. Khi thêm nhân vật, mô hình được chọn trong số các mô hình của khóa đầu tiên tìm thấy (nếu chỉ có khóa trả theo mức dùng của Sakana: Fugu Max). Bản cập nhật không thay đổi các dấu trong models.json đã cài.

### 4.10 `maxTokens`

Số token đầu ra tối đa của một lần sinh. Số nguyên 512–131072, mặc định 8192. Với mô hình có `contextWindowTokens`, giá trị mà cộng thêm 1024 sẽ chạm tới `contextWindowTokens` bị từ chối (sẽ không còn chỗ cho đầu vào).

Đây không phải là cửa sổ ngữ cảnh. Giá trị lớn hơn giới hạn thật của nhà cung cấp cũng không thể vượt quá giới hạn đó.

Giá trị kèm sẵn (theo nhà cung cấp, vì các mô hình tính phần suy nghĩ vào đầu ra có thể bị cắt giữa câu trả lời ở mức 8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

Các giá trị trong `models.json` của chính bạn được giữ nguyên (dữ liệu của người dùng 0.8 chỉ thay đổi qua công cụ di chuyển dữ liệu).

### 4.11 `contextWindowTokens`

Cửa sổ ngữ cảnh của mô hình, dùng để quyết định Yaori đưa vào bao nhiêu đầu vào (thẻ nhân vật, Active Context, Recent Episodic, LongMemory, kiến thức, hội thoại). Không được gửi tới API. Số nguyên 2048–2000000.

- Bỏ trống thì giả định **65536** token khi tính ngân sách.
- Ngân sách đầu vào là giá trị nhỏ hơn giữa “80% giới hạn” và “giới hạn − giới hạn đầu ra − 1024” của mô hình nhỏ nhất trên đường đi.
- Vì vậy, giá trị lớn hơn thực tế có thể làm tràn đầu vào ở mô hình dự phòng. Khi vượt ngân sách đầu vào, nhân vật vẫn nói mà không báo lỗi: thẻ nhân vật, các quy tắc, tự nhận thức tích lũy, người đang được nói chuyện và tin nhắn mới nhất luôn được đưa đầy đủ; hội thoại và ký ức được đưa trong phạm vi vừa, ký ức không vừa sẽ bị bỏ nguyên vẹn, từng bản ghi một (“Cho nhân vật phát ngôn bằng LLM cục bộ” trong Hướng dẫn sử dụng). Giá trị quá nhỏ sẽ để lại ít chỗ hơn cho ký ức.

### 4.12 `idleTimeoutSeconds`

Số giây chờ khi không có gì đến từ API. Số nguyên từ 1 trở lên, không có giới hạn trên, mặc định 900 (giá trị dài hơn 2147483 giây của bộ hẹn giờ thì sẽ chờ đúng chừng ấy). Giá trị kèm sẵn là 900 giây (Sakana Fugu Ultra 1800 giây). Tiền và điện năng của một lần gọi bị bỏ dở sẽ lãng phí, vì vậy đừng đặt quá ngắn.

Bộ đếm bắt đầu lại mỗi khi có dữ liệu đến, nên đây là **giới hạn của sự im lặng**, không phải giới hạn của toàn bộ yêu cầu. Các mô hình suy nghĩ lâu dễ bị hết thời gian chờ khi giá trị quá ngắn.

Với mô hình AI cục bộ (`provider` `local`), thời gian yêu cầu chờ trong hàng đợi của bộ cân bằng tải không được tính, và máy chủ đã dừng hoặc không kết nối được sẽ kết thúc lần gọi mà không chờ lâu đến thế (khi 15 giây không có gì đến, máy chủ được hỏi, và ba lần hỏi liên tiếp không được trả lời trong 5 giây thì kết thúc; ít nhất khoảng 40 giây). Giới hạn 10 phút của chính bộ cân bằng tải không áp dụng cho lần gọi của nhân vật, nên giá trị dài hơn 600 giây được dùng đúng như đã đặt.

## 5. `temperature`

```json
"temperature": 1
```

Có thể ghi một số từ 0 đến 2, nhưng **ghi được và được gửi đi là hai chuyện khác nhau.**

| Nhà cung cấp / mô hình | `temperature` |
|---|---|
| Meta (Muse Spark) | được gửi |
| GPT 6 Sol | chỉ được gửi khi reasoning thực tế tắt (`effort: none`) |
| GPT 6.1 Sol | lỗi |
| OpenAI khác | không gửi |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | lỗi |
| Anthropic khác | không gửi |
| Grok 4.3, Grok 4.7 | lỗi |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | lỗi |
| Sakana | không gửi |
| Gemini | không gửi |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Cả hai đều không bắt buộc. `"reasoning": {}` giống như bỏ trống `reasoning` (không chỉ định gì).

- `enabled`: true / false
- `effort`: một trong bảy giá trị `none` `minimal` `low` `medium` `high` `xhigh` `max`

**Không phải mô hình nào cũng chấp nhận cả bảy giá trị.** Xem mục 7.

## 7. Reasoning theo từng mô hình

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (không có `minimal`)
- `enabled: false` được gửi như `effort: none`. `enabled: true` không có `effort` là `medium`. Không có `reasoning` thì áp dụng mặc định của nhà cung cấp (medium).
- `{ "enabled": false, "effort": "high" }` và `{ "enabled": true, "effort": "none" }` là lỗi.
- `temperature` chỉ được gửi khi `effort: none`.
- `verbosity` chỉ có tác dụng với mô hình này (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (không có `none` hay `minimal`)
- `enabled: false` và `temperature` là lỗi.

### 7.3 OpenAI khác (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`) và GPT 6 Astra chỉ nhận `effort` `low` `medium` `high` `xhigh` `max` (`none` và `minimal` là lỗi); `temperature` và `enabled` là lỗi.

Có thể ghi cả bảy giá trị, nhưng chỉ `effort` được gửi, dưới dạng `"reasoning": { "effort": "..." }`. `enabled` không được dùng. Mô hình có chấp nhận giá trị hay không tùy vào mô hình.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- Suy nghĩ luôn bật. `enabled: false` và `temperature` là lỗi.
- `enabled: true` được gửi dưới dạng adaptive thinking của Anthropic, còn `effort` dưới dạng `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` là lỗi.
- Với `enabled: false`, kiểu suy nghĩ `between_tools` được dùng, và chỉ cho phép `low` `medium` `high` (`xhigh` và `max` là lỗi).

### 7.6 Anthropic khác (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` được gửi dưới dạng `thinking.type` (true: `adaptive`, false: `disabled`) và `effort` dưới dạng `output_config.effort`. Tổ hợp mà mô hình không hỗ trợ có thể bị nhà cung cấp từ chối. Những điều sau được kiểm tra khi khởi động, theo đặc tả chính thức:

- Claude Fable 5.2 (kèm sẵn), Fable 5.1, Fable 5: adaptive thinking luôn bật, nên `enabled: false` là lỗi. `effort` là `low` `medium` `high` `xhigh` `max`. `temperature` là lỗi.
- Claude Opus 5: `enabled: false` là lỗi khi `effort` là `xhigh` hoặc `max` (API trả về 400 cho tổ hợp đó).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): không có trong `models.json` kèm sẵn (ngừng hoạt động chính thức vào hoặc sau 2026-10-15). Nếu bạn ghi nó vào `models.json` của mình, các phép kiểm tra là: mô hình extended thinking thủ công (`thinking.type: "enabled"` với `budget_tokens`), không phải adaptive, và không có `output_config.effort`. Ngân sách suy nghĩ chưa được triển khai, nên `enabled: true` và `effort` là lỗi (`enabled: false` hoặc bỏ trống). Cửa sổ ngữ cảnh là 200K.
- Mục Claude Opus 4.8 nhẹ `claude-opus-4-8-aux` (`auxModel` của Claude 4.x thay cho Claude Haiku 4.5): cùng `apiModel` với `claude-opus-4-8` thông thường, `selectable: false` (không được đưa ra làm mô hình của nhân vật; việc loại trừ do `selectable` trong `models.json` quyết định, không phải mã), `maxTokens` 8192 và `"reasoning": { "enabled": false, "effort": "low" }` (tắt suy nghĩ, effort thấp nhất). Đây là `auxModel` của `claude-opus-4-8` và `claude-opus-4-7`, và là `fallback` đầu tiên của `claude-haiku-5-5`. Giá tính như Opus 4.8 ($5 / $25 mỗi MTok), nên các tác vụ nội bộ tốn hơn so với Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: chỉ `high` `xhigh` `max` (chính thức: `high` và `xhigh`; `max` được chấp nhận và xử lý như `xhigh`; mọi Fugu được kiểm tra như nhau)
- Chỉ `"reasoning": { "effort": "..." }` được gửi. Không có `enabled`; ghi vào là lỗi.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- Suy nghĩ bật theo mặc định. Chuyển bằng `enabled` (true / false), được gửi dưới dạng `"chat_template_kwargs": { "thinking": true|false }`. `effort` không có trong đặc tả chính thức, nên ghi vào là lỗi.
- `max_output_tokens` (`maxTokens`) bao gồm cả token suy nghĩ (mặc định chính thức là 65.536). `maxTokens` kèm sẵn là 32768 (4.10).
- Cửa sổ ngữ cảnh là 256K (`contextWindowTokens` kèm sẵn là 256000).
- Hội thoại tiếp nối: theo đặc tả chính thức, API không giữ trạng thái và `output` của phản hồi trước (gồm cả `namazu_encrypted_content` của lần tìm kiếm Web đã thực hiện) được nối nguyên vẹn vào `input` của yêu cầu kế tiếp. Với lời nói (phát ngôn và việc viết lại bản nháp; không phải SpeechIntent hay tạo ký ức), nhân vật giữ `output` hoàn tất cuối cùng của cuộc trò chuyện trong bộ nhớ và đặt nó trước `input` của yêu cầu lời nói tiếp theo. Mỗi cuộc trò chuyện chỉ giữ phản hồi mới nhất, chỉ cho cùng `apiModel`, và chỉ khi tiến trình của nhân vật đang chạy (không ghi gì ra tệp; phát ngôn đầu tiên sau khi khởi động lại bắt đầu mà không có nó). Yêu cầu thất bại sẽ bỏ phần đầu ra đang giữ, và yêu cầu tiếp theo bắt đầu sạch. Giữ tối đa 64 cuộc trò chuyện (bỏ cái cũ nhất trước) và mỗi mục tối đa 2 MiB (vượt quá sẽ được ghi nhật ký và không gửi lại). Fugu và các nhà cung cấp khác không bị ảnh hưởng.

### 7.9 Gemini

Được gửi dưới dạng `thinkingConfig.thinkingLevel`; các giá trị được chấp nhận tùy theo mô hình (các mức suy nghĩ chính thức):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) không có trong `models.json` kèm sẵn (các danh sách dự phòng ghi Gemini 3.5 Flash-Lite; ngừng chính thức vào hoặc sau 2027-05-07). Nếu bạn ghi nó vào `models.json` của mình, các phép kiểm tra ở trên được áp dụng.

Mọi giá trị khác (`none`, `xhigh`, `max`, hoặc `minimal` ở nơi không hỗ trợ) là lỗi khi khởi động. Không có `effort` thì không gửi `thinkingConfig` và mức mặc định của mô hình được áp dụng. `enabled` không được dùng.

Không có trường `thinkingLevel` (đó là lỗi). Hãy dùng `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Thông thường dùng Chat Completions, với `effort` được gửi dưới dạng `reasoning_effort`.
- Khi tìm kiếm Web thì dùng Responses, với `"reasoning": { "effort": "..." }`. Khi đó không được dùng `none`, và `max` chỉ dùng được với Muse Spark 1.3.
- `temperature` được gửi ở cả hai trường hợp. `enabled` không được dùng.

`medium` hợp lệ, nhưng Yaori gọi mô hình nhiều lần trong một lượt (SpeechIntent và lời nói, ...), nên thời gian chờ cộng dồn lại. Nếu cần trả lời nhanh, hãy bắt đầu với `"reasoning": {}` (không chỉ định gì) và thử `low`, v.v. khi cần.

### 7.11 xAI (Grok 4.3, Grok 4.7; một nhà cung cấp mới)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` và `temperature` là lỗi.
- Chỉ `"reasoning": { "effort": "..." }` được gửi.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (kèm sẵn: `low`)
- Adaptive thinking bật theo mặc định. `enabled: false` và `temperature` là lỗi.
- Phần suy nghĩ được tính vào giới hạn đầu ra, nên `maxTokens` là 32768.
- Đây là `auxModel` của Claude 5 trở về sau (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). Khi không dùng được, `fallback` riêng của nó chuyển sang `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: chỉ `low` `medium` `high` (gửi dưới dạng `thinkingLevel`)
- API bỏ qua `temperature`, nên ghi vào là lỗi. `enabled` không được dùng.
- Kèm sẵn với `maxTokens` 32768 (phần suy nghĩ được tính vào đầu ra, nên 8192 có thể cắt ngắn một câu trả lời phức tạp).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) cũng vậy, với `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) giống Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) cũng vậy, với `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (không có `none`; `max` cũng dùng được khi tìm kiếm Web)
- Việc hỗ trợ `temperature` chưa được xác nhận, nên ghi vào là lỗi.
- Kèm sẵn với `"reasoning": {}` (để mô hình tự quyết). Chi phí khoảng gấp bốn lần Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) cũng vậy (`effort` từ `minimal` đến `max`, không có `none`, `temperature` là lỗi). Nếu không có effort, API suy nghĩ ở mức `max`, nên nó được kèm sẵn với `"effort": "low"`. Mô hình Aux (`auxModel`) của các mô hình Meta là Muse Ember (khoảng một phần mười giá của Muse Spark).

### 7.15 LLM cục bộ (`provider: local`)

- mô hình lời nói cũng có thể là LLM cục bộ, và tìm kiếm Web cũng có thể dùng LLM cục bộ. Máy chủ trả lời theo kiểu Chat Completions của OpenAI (Ollama, máy chủ của llama.cpp, vLLM và tương tự) có thể làm mô hình AI của nhân vật.
- `baseUrl`: URL /v1 của máy chủ (mô hình đi kèm trên một GPU, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Không có thì mô hình chưa được đăng ký và bị bỏ qua mà không gọi (như mô hình không có khóa API). Màn hình “Sửa” nhân vật và mô hình AI mặc định trong cài đặt của Akane Chat hiển thị nó kèm “(chưa đặt URL)”: hãy chọn nó, rồi nhập URL trong [Cài đặt chi tiết].
- `searchUrl`: URL của SearXNG cho tìm kiếm Web (`http://<address of that PC>:8888`). LLM cục bộ được cấp công cụ tìm kiếm `web_search` khi có nơi để tìm; khi nó gọi công cụ này, nhân vật thực hiện tìm kiếm và trả kết quả (mặc định tối đa 4 lần tìm mỗi câu trả lời, có thể đổi thành 1 đến 20 ở “Số lần tìm kiếm mỗi lượt nói” trong “Nhận thức · Ký ức” của nhân vật; khi kết quả thêm không còn vừa ngữ cảnh của mô hình (`contextWindowTokens`), việc tìm kiếm dừng ở đó và nhân vật trả lời bằng những gì đã tìm được; 5 kết quả đầu; nguồn ở sau câu trả lời). Nơi tìm: SearXNG của `searchUrl`, hoặc nếu không có thì Brave Search API với khóa API “Brave Search (tìm kiếm Web)” của nhân vật (`BRAVE_SEARCH_API_KEY`). Không có cả hai thì không tìm. `setup-searxng` cài SearXNG (bật định dạng json).
- `apiKeyEnv`: không bắt buộc, chỉ dành cho máy chủ yêu cầu khóa (không có thì tìm `LOCAL_LLM_API_KEY`, và cũng gọi khi không có khóa).
- `reasoning`: chỉ `enabled`. `false` tắt suy nghĩ (gửi `reasoning_effort: "none"` và `chat_template_kwargs.enable_thinking: false`). `effort` là lỗi. `temperature` từ 0 đến 2; `verbosity` là lỗi.
- Kèm sẵn hai mô hình (cả hai chưa đăng ký): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) và `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Mỗi mô hình là mô hình Aux của chính nó, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, và `fallback` gồm mọi nhà cung cấp như các mô hình khác (mô hình không có khóa bị bỏ qua; xóa mô hình dự phòng trong [Cài đặt chi tiết] để không đi lên đám mây).
- Hai mô hình Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) và mô hình Aux của nó `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). URL được nhập trong [Cài đặt chi tiết] của từng mô hình. Nhiều GPU được dùng qua một URL duy nhất của bộ cân bằng tải (khi “Thêm mô hình AI cục bộ” cài nó trên nhiều GPU; `…:11434/v1`), nên cả hai nhận cùng một URL (chỉ khác khi mô hình Aux chạy trên máy chủ riêng).
- Hai mô hình Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) và mô hình Aux của nó `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). Dành cho GPU 11 đến 12 GB. Dùng như Gemma 4 12B (với `--multi-gpu`, một URL của bộ cân bằng tải cho cả hai).
- Để cài trên máy này (hoặc một máy khác trong mạng LAN), hãy dùng “Thêm mô hình AI cục bộ” trên trang Cài đặt của Yaori: mô hình đi kèm trên một GPU chạy trên llama-server của llama.cpp (cổng 8096, độ dài ngữ cảnh 32768); mô hình trên mọi GPU và ứng viên không đi kèm chạy trên Ollama, nơi đặt độ dài ngữ cảnh (cổng 11434, `OLLAMA_CONTEXT_LENGTH`, mặc định 32768). Với mô hình khác, hãy thêm một mục có tên của mô hình đó trong `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Các mô hình của Mistral AI. Được gọi tại `https://api.mistral.ai/v1/chat/completions`, bằng khóa của hàng Mistral AI trong "Khóa API" (`MISTRAL_API_KEY`). Mistral là công ty của Pháp; cuộc trò chuyện được gửi đến máy chủ của Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (kèm theo: `medium`). Chỉ gửi `reasoning_effort`.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (kèm theo: `none`). Chỉ gửi `reasoning_effort`.
- `enabled` và `temperature` là lỗi.
- Mô hình đọc được hình ảnh (`vision: true`). Tìm kiếm web chỉ khi nhân vật có khóa API Brave Search, bằng cùng công cụ (`web_search`) như LLM cục bộ.
- Kèm theo hai mô hình: `mistral-large-4` (mô hình Aux của nó là `mistral-small-4`, `contextWindowTokens` 1048576) và `mistral-small-4` (`apiModel: mistral-small-2603`; mô hình Aux của chính nó, `contextWindowTokens` 256000); cả hai đều `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- Các mô hình của DeepSeek. Được gọi tại `https://api.deepseek.com/chat/completions`, bằng khóa của hàng DeepSeek trong "Khóa API" (`DEEPSEEK_API_KEY`). DeepSeek là công ty của Trung Quốc; cuộc trò chuyện được gửi đến máy chủ của DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) và DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (kèm theo: `high`; `none` thì không suy luận). Chỉ gửi `reasoning_effort`.
- `enabled` và `temperature` là lỗi.
- Flash đọc được hình ảnh (`vision: true`); Pro chỉ đọc văn bản. Tìm kiếm web chỉ khi nhân vật có khóa API Brave Search, bằng cùng công cụ (`web_search`) như LLM cục bộ.
- Kèm theo hai mô hình: `deepseek-v4-pro` (mô hình Aux là `deepseek-flash`) và `deepseek-flash` (mô hình Aux của chính nó), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Các mô hình Kimi của Moonshot AI. Được gọi tại `https://api.moonshot.ai/v1/chat/completions`, bằng khóa của hàng Moonshot AI Kimi trong "Khóa API" (`MOONSHOT_API_KEY`). Moonshot AI là công ty của Trung Quốc; cuộc trò chuyện được gửi đến máy chủ của Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) luôn suy luận. `effort`: `low` `high` `max` (kèm theo: `high`). Chỉ gửi `reasoning_effort`.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) cũng luôn suy luận. `effort`: `low` `medium` `high` `xhigh` `max` (kèm theo: `high`). Phạm vi này được ghi trong `capabilities` của mục của nó (7.19).
- `enabled` và `temperature` là lỗi.
- Cả hai đều đọc được hình ảnh (`vision: true`). Tìm kiếm web chỉ khi nhân vật có khóa API Brave Search, bằng cùng công cụ (`web_search`) như LLM cục bộ.
- Kèm theo hai mô hình: `kimi-k3.1-pro` và `kimi-k3.2-flash` (Aux của mỗi mô hình là chính nó), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 Những gì mục của mô hình khai báo là nhận được (`capabilities`)

- Với một mô hình mới mà các bảng của sản phẩm (7.1 đến 7.18) không nêu tên, mục của nó có thể khai báo trong `capabilities` những gì nó nhận. Với mô hình đã khai báo, Chi tiết đưa ra các giá trị này thay cho bảng của sản phẩm, và việc kiểm tra khi khởi động cũng như các yêu cầu đều tuân theo chúng (giá trị ngoài chúng là lỗi). Kimi K3.2 Flash kèm theo (7.18) cũng ghi phạm vi của nó theo cách này.
- Viết như sau: `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Ghi cả bốn. `effortsWhenDisabled` và `effortsWhenEnabled` (một phần của `efforts`) là tùy chọn: các mức khi tắt hoặc bật suy luận.
- Chỉ khai báo được những gì yêu cầu của nhà cung cấp gửi đi: `reasoningEnabled` cho `anthropic` và `sakana`, `temperature: true` cho `meta`; `verbosity` để trống (`[]`) với mọi nhà cung cấp. `efforts` khai báo được cho mọi nhà cung cấp. `local` và `router` không nhận gì (lỗi).
- `capabilities` có dạng khác (trường hoặc mức không biết, giá trị ghi hai lần, thiết lập không khai báo được) là lỗi khi khởi động.
- Bản cập nhật đặt `capabilities` của mô hình đi kèm sản phẩm thành của sản phẩm (gỡ bỏ khi mục của sản phẩm không có, như `pricing`). Mô hình bạn tự thêm giữ nguyên của nó.

## 8. `verbosity`

```json
"verbosity": "medium"
```

Một trong `low` `medium` `high`, **chỉ dành cho GPT 6 Sol**. Ở bất kỳ mô hình nào khác đều là lỗi khi khởi động. Được gửi dưới dạng `"text": { "verbosity": "..." }` của OpenAI Responses API.

## 9. Mô hình Embedding (`embeddingModels` và `embedding` của từng mô hình)

Các mô hình Embedding dùng để gợi lại ký ức dài hạn và ký ức nghiên cứu. Chúng được liệt kê trong `embeddingModels`, và **mỗi mô hình AI chỉ định các mô hình nó dùng bằng `embedding`** (một thuộc tính của mô hình AI, giống như mô hình Aux). Nhân vật dùng các mô hình của mô hình AI của mình, và không thay đổi chúng khi một mô hình dự phòng trả lời. Mô hình được chỉ định (được đánh dấu) luôn được dùng dù thế nào; mô hình không được chỉ định không bao giờ được dùng (chủ yếu vì chi phí). Trong `settings.json` không có các phần `longMemory` và `semanticKnowledge` (nếu có, nhân vật không khởi động).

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

| Trường | Ý nghĩa |
|---|---|
| `id` | Bắt buộc. 1-80 chữ cái, chữ số, `.`, `_`, `-`; không trùng trong danh sách |
| `label` | Bắt buộc. Tên hiển thị (1-120 ký tự) |
| `provider` | Bắt buộc. `openai` / `google` / `openai-compatible` (máy chủ tương thích OpenAI như LLM cục bộ) / `sparse` (máy chủ embedding thưa, khóa theo từ khóa; máy chủ trả lời POST `/embed_sparse`; không có `size` hay `dimensions`) / `router` (mô hình Embedding của router tương thích OpenAI: `baseUrl` là URL của router, `apiKeyEnv` là `ROUTER_API_KEY`; do cửa sổ của router ghi; nhân vật hỏi `<baseUrl>/embeddings` giống như hỏi máy chủ tương thích OpenAI; đây không phải máy chủ cục bộ, nên mặc định cục bộ không chọn nó) |
| `model` | Bắt buộc. 1-160 ký tự |
| `size` | Không bắt buộc. Số chiều mà mô hình tạo ra (để hiển thị; số nguyên 1-65536) |
| `dimensions` | Số chiều yêu cầu (số nguyên 1-65536). Bắt buộc với Google Gemini; với OpenAI, cục bộ và router chỉ được gửi khi có ghi |
| `baseUrl` | URL đến hết `/v1` (http hoặc https). Mặc định của openai là `https://api.openai.com/v1`. Mô hình cục bộ được “đăng ký” (dùng được) ngay khi ghi giá trị này. Không dùng cho google. Bắt buộc với `router` (URL của router) |
| `apiKeyEnv` | Mặc định `OPENAI_API_KEY` cho openai, `GEMINI_API_KEY` cho google và `ROUTER_API_KEY` cho router (cửa sổ của router ghi tên khóa của router đó: `ROUTER_2_API_KEY` …). Không bắt buộc với mô hình cục bộ |
| `pricing` | Không bắt buộc. Đô la Mỹ cho mỗi 1 triệu token (`usdPer1MTokens`, đầu ra 0; “pricing” bên dưới), dùng cho chi phí trong CSV mức sử dụng của AI Model Activity |
| `recallFloor` | Không bắt buộc. Ngưỡng gợi nhớ (0 đến 1): ký ức và kiến thức có độ tương đồng theo mô hình này từ mức này trở lên là ứng viên của nó (từ một nửa mức này khi không cái nào đạt). Khi không ghi: 0.22 cho mô hình dày (`openai`, `google`, `openai-compatible`, `router`), 0 cho `sparse` (điểm thưa là tổng tích trọng số của các token chung, không phải độ tương đồng, nên mọi giá trị trên 0 đều là ứng viên). Các mô hình cho độ tương đồng khác nhau, nên mỗi mô hình có giá trị riêng. Cũng có thể thay đổi trên màn hình, bên cạnh số chiều |
| `dense` | Không bắt buộc. Chỉ cho mô hình `sparse` (giá trị boolean). Khi là `true`, máy chủ của nó được yêu cầu trả cả vectơ dày trong cùng một yêu cầu; vectơ được lưu cùng hàng với các trọng số, và khi gợi nhớ, danh sách theo trọng số và danh sách theo vectơ dày được gộp theo thứ hạng. Thay đổi giá trị này sẽ tạo lại ký ức và kiến thức. `false` được giữ như đã ghi (bản cập nhật chỉ thêm những gì chưa được ghi). Trên màn hình: “Dùng cả vectơ dày (dense)” trong Cài đặt chi tiết |
| `denseRecallFloor` | Không bắt buộc. Chỉ cho mô hình `sparse` (0 đến 1). Ngưỡng của danh sách dày; bỏ trống là 0.22 |
| `vision` | Không bắt buộc. Chỉ cho mô hình `google` hoặc `openai-compatible` (true hoặc false). Khi là `true`, mô hình cũng tạo vectơ cho các hình ảnh mà Character ghi nhớ (các PNG được dán trong các cuộc trò chuyện của nó); chúng nằm trong cùng không gian với từ ngữ, nên có thể tìm một hình ảnh theo nội dung nó thể hiện. Bỏ trống thì chỉ có từ ngữ |
| `visionLimits` | Không bắt buộc, chỉ khi `vision` là `true`. Hình ảnh lớn nhất được đưa cho mô hình (viết như trong "visionLimits" bên dưới; mô hình Google chỉ bị giới hạn bởi `maxBytes`). Hình ảnh lớn hơn được thu nhỏ toàn bộ, giữ nguyên tỉ lệ, trước khi gửi. Hai mô hình Google đi kèm có `maxBytes` 14000000, hai mô hình Qwen3-VL-Embedding có `patchSide` 32 và `maxPatches` 1800 (hình lớn nhất của mô hình) |
| `inputFormat` | Không bắt buộc. Chỉ cho mô hình `openai-compatible`. `qwen3-vl-embedding`: mỗi văn bản và mỗi hình được gửi theo dạng riêng của Qwen3-VL-Embedding (mẫu trò chuyện của nó với chỉ dẫn "Represent the user's input."), vì llama-server của llama.cpp đưa cho mô hình đúng những gì được gửi. Một hình được gửi dưới dạng một đối tượng gồm các phần với PNG là data URL (`{"content": [...]}`), mỗi hình một vectơ. Khi không ghi, văn bản được gửi nguyên như vậy |

Danh sách kèm sẵn (`embeddingModels`) cho chọn các mô hình sau: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. Trước hết là các mô hình này: OpenAI `text-embedding-3-small` (1536) và `text-embedding-3-large` (3072), Google `gemini-embedding-2` với 1536 và 3072 chiều, và Qwen3-Embedding cục bộ 0.6B (1024), 4B (2560) và 8B (4096) (tên mô hình của Ollama; chưa dùng được cho đến khi ghi `baseUrl`. Để chạy chúng bằng Ollama trên máy này, hãy cài trong “Embedding” của “Thêm mô hình AI cục bộ” trên trang Cài đặt (nó cài Ollama, tải mô hình, kiểm tra URL `http://127.0.0.1:11434/v1` và đặt URL đó). Với Ollama trên một máy khác trong mạng LAN: bật “Cho Yaori trên các máy khác dùng (mở ra mạng LAN)” trong cửa sổ của máy đó, dùng [Kiểm tra kết nối] với địa chỉ của máy đó trong [Máy chủ cục bộ / máy khác] của “Thêm mô hình AI cục bộ” trên máy chạy Yaori, và `baseUrl` là `http://<that PC's address>:11434/v1`). Có thể thêm bao nhiêu LLM cục bộ cũng được. Số chiều (`dimensions`) của mô hình cục bộ cũng có thể nhập trên màn hình. Ngưỡng (`recallFloor`) được kèm sẵn là 0.22 cho tất cả các mô hình này. Ngoài ra còn có `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (khóa theo từ khóa; dùng được khi ghi `baseUrl` của máy chủ bạn chuẩn bị; BGE-M3 trong “Embedding” của “Thêm mô hình AI cục bộ” cài một máy chủ trên máy này (màn hình đó chạy `setup-bge-m3-sparse`); không bao giờ là mặc định, chỉ dùng khi được đánh dấu; cũng được kèm sẵn với `"dense": true, "denseRecallFloor": 0.22`, dùng trọng số thưa và vectơ dày của BGE-M3 từ cùng một lần tính (không dùng ColBERT); `recallFloor` của mô hình `sparse` là 0 khi không ghi). Các mục Qwen3-VL-Embedding cục bộ, 2B (`qwen3-vl-embedding-2b`, 2048) và 8B (`qwen3-vl-embedding-8b`, 4096) (ngưỡng 0,22), đi kèm với `"vision": true` và `"inputFormat": "qwen3-vl-embedding"` (hình và từ ngữ trong cùng một không gian). Chúng chạy trên llama-server của llama.cpp, không phải Ollama, và chỉ dùng được khi đã ghi `baseUrl`: "Embedding hình ảnh (Qwen3-VL-Embedding)" trong mục "Embedding" của "Thêm mô hình AI cục bộ" cài một mô hình lên PC này (tải llama.cpp (bản dùng: “Bản GPU và bản CPU” trong hướng dẫn sử dụng) cùng GGUF và phần thị giác của mô hình, khoảng 2,7 GB cho 2B và 9,2 GB cho 8B, khởi động máy chủ tại `http://127.0.0.1:8095/v1`, từ đó start-all sẽ khởi động nó, và thiết lập nó).

**`embedding` của từng mô hình AI**: một mảng các ID trong danh sách (mỗi ID một lần). Khi có nhiều mô hình, mỗi mô hình tạo vectơ riêng và khi gợi nhớ sẽ tìm bằng tất cả cùng lúc (cái nào tìm thấy thì được gợi lại; thời gian và chi phí tăng theo số lượng). Kết quả của các mô hình (mỗi kết quả được cắt theo ngưỡng riêng) và của tìm kiếm từ khóa (BM25) được gộp theo thứ hạng (RRF), không theo độ tương đồng. `[]` không dùng mô hình nào (chỉ tìm kiếm văn bản). **Khi không ghi, mặc định là**:

1. mô hình 1536 chiều của cùng hãng (mô hình AI OpenAI: `openai-3-small`; mô hình AI Google: `gemini-1536`; mô hình AI của router: mô hình Embedding của router được biết là có 1536 chiều (`dimensions`, nếu không có thì `size`, bằng 1536; mô hình đầu tiên trong danh sách))
2. nếu không, một LLM cục bộ đã đăng ký (mục cục bộ có `baseUrl`; mục đầu tiên trong danh sách)
3. nếu không, mô hình 1536 chiều của hãng đã đăng ký khóa API (OpenAI, rồi Google)

Mặc định không được lưu mà được quyết định khi dùng. Khi chưa có mô hình nào, chỉ dùng tìm kiếm văn bản, và khóa lưu sau đó sẽ được dùng ngay. Anthropic, Sakana, xAI và Meta không có mô hình Embedding ở đây (mặc định của chúng là 2 hoặc 3).

Vectơ được giữ riêng theo loại, mô hình và số chiều yêu cầu: đổi sang mô hình khác thì các vectơ cũ vẫn còn, và quay lại thì không phải tạo lại gì. Sau khi thay đổi, vectơ của các mô hình mới được tạo lần lượt. Thông thường, mô hình được chọn ở cuối Cài đặt chi tiết trong màn hình “Sửa” nhân vật của Akane Chat (“Mô hình Embedding”: “Dùng mặc định”, hoặc khi bỏ đánh dấu thì là các ô chọn của danh sách và việc đăng ký LLM cục bộ).

**Lỗi Embedding**: khi embedding thất bại dù đã đặt khóa API (khóa không hợp lệ, vượt giới hạn, dịch vụ gián đoạn), `[ERROR] [Embedding] ...` được ghi vào nhật ký (chỉ 4 ký tự cuối của khóa; cùng một lỗi tối đa một lần mỗi giờ). Trong lúc đó, tìm kiếm ký ức tiếp tục bằng tìm kiếm văn bản. Không bao giờ chuyển sang mô hình khác. Mô hình không trả lời trong 5 phút sẽ bị bỏ và tính là lỗi.

## 10. Bảng tra nhanh theo nhà cung cấp

| Nhà cung cấp / mô hình | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | chỉ khi tắt | được dùng | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | lỗi | false là lỗi | low/medium/high/xhigh/max | lỗi |
| OpenAI khác | không gửi | không dùng | tùy API | lỗi |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | lỗi | false là lỗi | low/medium/high/xhigh/max | lỗi |
| Claude Sonnet 5.5 | lỗi | được dùng | low/medium/high/xhigh/max (low/medium/high khi false) | lỗi |
| Claude Fable 5.2, Fable 5.1, Fable 5 | lỗi | false là lỗi | low/medium/high/xhigh/max | lỗi |
| Claude Opus 5 | lỗi | false không đi cùng xhigh/max | low/medium/high/xhigh/max | lỗi |
| Claude Haiku 4.5 (không có trong models.json kèm sẵn) | không gửi | true là lỗi | lỗi (không có effort) | lỗi |
| Anthropic khác | không gửi | gửi dưới dạng thinking.type | tùy API | lỗi |
| Fugu (mọi mô hình) | không gửi | lỗi | high/xhigh/max | lỗi |
| Namazu | không gửi | chat_template_kwargs.thinking | lỗi (không có effort) | lỗi |
| Gemini | không gửi (Gemini 4: lỗi) | lỗi | theo mô hình (7.9; bỏ trống: mặc định) | lỗi |
| Meta (Muse Spark) | được gửi | không dùng | tùy API (Responses: không có none, max chỉ 1.3) | lỗi |
| Grok 4.3 | lỗi | lỗi | none/low/medium/high/xhigh | lỗi |
| Grok 4.7 | lỗi | lỗi | low/medium/high/xhigh | lỗi |
| Mistral Large 4 | lỗi | lỗi | low/medium/high | lỗi |
| Mistral Small 4 | lỗi | lỗi | none/high | lỗi |
| DeepSeek V4 Pro | lỗi | lỗi | none/low/high/max | lỗi |
| DeepSeek V4.1 Flash | lỗi | lỗi | none/low/high/max | lỗi |
| Kimi K3.1 Pro | lỗi | lỗi | low/high/max | lỗi |
| Kimi K3.2 Flash | lỗi | lỗi | low/medium/high/xhigh/max | lỗi |
| Claude Haiku 5.5 | lỗi | false là lỗi | low/medium/high/xhigh/max | lỗi |
| Gemini 4 Carbon | lỗi | lỗi | low/medium/high | lỗi |
| Muse Wonder, Muse Ember | lỗi | lỗi | minimal đến max (không có none) | lỗi |
| Gemini 4 Hydrogen | lỗi | lỗi | low/medium/high/xhigh | lỗi |
| Gemini 4 Neon | lỗi | lỗi | low/medium/high/xhigh | lỗi |
| Gemini Helium | lỗi | lỗi | minimal/low/medium/high/xhigh | lỗi |

## 11. Mẫu

### 11.1 Mô hình hội thoại không có reasoning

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

### 11.2 Mô hình có reasoning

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

Chỉ dùng các giá trị `effort` mà mô hình chấp nhận.

## 12. Thêm mô hình mới

1. Chọn nhà cung cấp (một trong tám giá trị ở mục 3).
2. Kiểm tra ID mô hình API chính thức trong danh sách mô hình của nhà cung cấp.
3. Chọn một `id` không trùng cho Yaori.
4. Ghi ID chính thức của API vào `apiModel`.
5. Ghi mô hình Aux, một mô hình nhẹ của cùng nhà cung cấp (hoặc chính mô hình đó), vào `auxModel`.
6. Chọn biến khóa API (với tên tiêu chuẩn, khóa API nhập trong “Khóa API” của Akane Chat sẽ được dùng).
7. Đặt `maxTokens` theo đầu ra tối đa của mô hình và `contextWindowTokens` theo cửa sổ ngữ cảnh thật của nó.
8. Kiểm tra mô hình chấp nhận những giá trị reasoning nào. Với hội thoại hằng ngày, đừng nâng cao hơn mức cần thiết.
9. Liệt kê rõ ràng các mô hình `fallback`.
10. Chỉ đặt `selectable: true` khi muốn nhân vật có thể chọn nó; đặt `defaultCharacterModel: true` để biến nó thành mô hình ban đầu của nhân vật mới.
11. Đưa cùng định nghĩa vào `config\models.json` của các nhân vật dùng nó và của IC-Source.
12. Khởi động lại các nhân vật đó và kiểm tra lỗi trong `console.txt` và “Lỗi gần đây”.
13. Trong AI Model Activity, kiểm tra mô hình thực sự được dùng, các mô hình dự phòng và thời gian phản hồi.

## 13. Những lỗi thường gặp

### 13.1 Nghĩ rằng `id` và `apiModel` là một

Không phải. `id` là tên riêng của Yaori; `apiModel` là tên chính thức của API.

### 13.2 Ghi cửa sổ ngữ cảnh vào `maxTokens`

Không. `maxTokens` là giới hạn đầu ra; `contextWindowTokens` là giới hạn của đầu vào và đầu ra cộng lại.

### 13.3 Mong đợi mô hình dự phòng của mô hình dự phòng được dùng

Không được dùng. Mô hình dự phòng chỉ là một cấp được ghi trong mô hình đầu tiên. `auxModel` cũng chỉ một cấp.

### 13.4 Ghi mô hình của nhà cung cấp khác vào `auxModel`

Đó là lỗi. `auxModel` phải là mô hình của cùng nhà cung cấp.

### 13.5 Mong đợi `selectable: false` vô hiệu hóa mô hình

Không. Nó chỉ bỏ mô hình khỏi các lựa chọn; mô hình vẫn có thể là mô hình dự phòng hoặc `auxModel`. Để dừng hẳn, hãy dùng `disabledProviders`.

### 13.6 Mong đợi cả bảy giá trị `reasoning.effort` dùng được ở mọi nơi

Không. Các giá trị chung là một tập hợp bao trùm; hãy kiểm tra giới hạn của từng mô hình ở mục 7.

### 13.7 Mong đợi `none` tắt suy nghĩ của Gemini

Không. Với Gemini không thể ghi `none`: nhân vật sẽ không khởi động với giá trị đó. Xem 7.9 để biết các giá trị có thể ghi.

### 13.8 Chỉ sửa `models.json` của IC-Source

Các nhân vật hiện có không thay đổi. Nhân vật dùng `config\models.json` trong thư mục của chính nó.

### 13.9 Ghi `thinkingLevel` hoặc `together`

Cả hai đều không được chấp nhận; cả hai đều là lỗi khi khởi động. Công cụ cập nhật không sửa chúng; hãy xóa bằng tay.

## 14. Những gì `models.json` không thiết lập

- mô hình AI mà nhân vật dùng (`model` của thẻ nhân vật, chọn trong “Thêm nhân vật”, Heaven's Door hoặc trình chỉnh sửa của Akane Chat)
- “Mô hình AI mặc định” (một cài đặt của Akane Chat, lưu dưới dạng `defaultModel` trong `config\settings.json`; được dùng thay khi mô hình AI riêng của nhân vật không có khóa API hoặc thuộc nhà cung cấp bị tắt)
- bật/tắt tìm kiếm Web (một cài đặt của thẻ nhân vật)
- các cài đặt nhận thức như số mục Active Context, và người / cơ thể nhân tạo / android (thẻ nhân vật)
- URL của API hội thoại, hoặc một nhà cung cấp không xác định

## 15. Cách nghĩ trong thực tế

`models.json` không chỉ là một danh sách mô hình mà là **bảng định tuyến mô hình** của từng nhân vật. Sáu trường quan trọng nhất:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Với mô hình mới, trước tiên hãy kiểm tra hội thoại thông thường hoạt động khi reasoning để trống, rồi chỉ nâng reasoning khi cần; làm như vậy sẽ dễ khoanh vùng sự cố hơn.

Với hội thoại hằng ngày, reasoning cao nhất không phải lúc nào cũng tốt nhất. Một lượt gọi mô hình nhiều lần (SpeechIntent → lời nói, ...), nên thời gian suy nghĩ của mỗi lần gọi cộng dồn suốt cuộc hội thoại. Các tác vụ nội bộ nhẹ được giao cho `auxModel`, nên chọn một mô hình nhanh ở đó là hợp lý.

## 16. Tra cứu giá trị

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

## 17. Lời kết

“Có thể đặt” trong tài liệu này phân biệt ba cấp độ:

1. **Yaori có chấp nhận nó trong `models.json` không** (phép kiểm tra khi khởi động)
2. **Yaori có thực sự đưa nó vào yêu cầu API không** (cách gửi tới từng nhà cung cấp)
3. **Nhà cung cấp / mô hình có chấp nhận giá trị đó không** (đặc tả riêng của API)

Khi thêm hoặc thay đổi mô hình, tách riêng ba cấp độ này sẽ giúp khoanh vùng lỗi cấu hình dễ hơn.

## 18. Mô hình tạo ảnh (`imageModels`)

Các mô hình tạo ảnh mà nhân vật có thể nhờ vẽ tranh từ trong phát ngôn của mình (“Ảnh PNG” trong Hướng dẫn sử dụng). Đây là danh sách riêng với các mô hình hội thoại (`models`), và **không bắt buộc**. models.json kèm sẵn có 23 mục của OpenAI, Google, xAI và Meta (bảng bên dưới). Nhân vật chọn một trong số đó làm “Mô hình hình ảnh” trong trình chỉnh sửa của Heaven's Door hoặc màn hình tạo của Gold Experience, trong Cài đặt chi tiết của mô hình AI (hàng sau mô hình Embedding) (`imageModel` của thẻ; với “Không có” thì không vẽ). Mặc định của nhân vật mới là mục **đầu tiên** trong danh sách này có `provider` trùng với `provider` của mô hình AI của nó (danh sách kèm sẵn xếp mới nhất trước; khi thêm mục, hãy đặt mục bạn muốn làm mặc định lên đầu). Khi không có mục nào của `provider` đó (Anthropic, Sakana), hoặc không mục nào được đưa ra vì thiếu khóa, thì không chọn gì. Mô hình hình ảnh chọn trong Cài đặt chi tiết của phần cài đặt Akane Chat được ghi vào `defaultImageModel` trong `config/settings.json` của IC-Source, và nhân vật mới bắt đầu với nó (cũng được trao bằng “Đặt cho mọi nhân vật”). ID đã chọn mà không có trong danh sách này là lỗi khởi động của nhân vật đó.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Trường | Bắt buộc | Kiểu / phạm vi | Mặc định |
|---|---|---|---|
| `id` | có | chữ cái, chữ số, `.` `_` `-`, 1–80 ký tự, không trùng (không gian tên riêng, tách khỏi `id` của mô hình hội thoại) | — |
| `label` | có | 1–120 ký tự (tên hiển thị trên màn hình) | — |
| `provider` | có | `openai` / `google` / `xai` / `meta` / `local` / `router` (mô hình hình ảnh của router tương thích OpenAI; do cửa sổ của router ghi) | — |
| `model` | có | 1–160 ký tự; tên mô hình gửi tới dịch vụ | — |
| `apiKeyEnv` | không | `^[A-Z][A-Z0-9_]{1,79}$`; với local chỉ được gửi dưới dạng Bearer token khi có ghi | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local không có |
| `baseUrl` | bắt buộc với local và router, không dùng cho google | URL `/v1` tương thích OpenAI (http hoặc https; dấu `/` ở cuối bị bỏ) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | không | `WIDTHxHEIGHT` (mỗi chiều 64–2048, ví dụ `1024x1024`; khi có `bestSize` thì trong diện tích của nó, mỗi chiều 64–4096) | `1024x1024` |
| `bestSize` | không (chỉ `local`) | `WIDTHxHEIGHT` (mỗi chiều 64–4096): kích thước mô hình vẽ tốt nhất (máy chủ hình ảnh cho biết trong `/health`, được điền bằng “Kiểm tra kết nối” trên màn hình cài đặt; có thể ghi tay). Là kích thước lớn nhất được vẽ; các màn hình cài đặt không đưa ra kích thước lớn hơn | không có (mỗi cạnh tối đa 2048) |
| `promptStyle` | không | `danbooru-tags` (đọc thẻ Danbooru tiếng Anh) hoặc `tags-and-text` (thẻ và câu); nhân vật viết mô tả bức tranh theo cách đó (với các mô hình trong danh mục của máy chủ hình ảnh, “Kiểm tra kết nối” sẽ điền) | (không có: câu) |
| `comment` | không | Khi nào dùng mô hình (“cho tranh phong cách anime”, “cho ảnh chụp”, v.v.). Một dòng, tối đa 200 ký tự. Khi vẽ, nhân vật dựa vào đây để chọn giữa mô hình hình ảnh và các mô hình hình ảnh dự phòng của mô hình AI (ghi trong [Cài đặt chi tiết] của mô hình hình ảnh) | (không có: chọn theo tên mô hình) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | không | số nguyên từ 1 trở lên, không có giới hạn trên; thời gian chờ lâu nhất cho một bức tranh | 1800 (local: 7200) |
| `pricing` | không | đô la Mỹ cho mỗi 1 triệu token (`usdPer1MTokens`: văn bản vào, tranh ra; “pricing” bên dưới), dùng cho chi phí trong CSV mức sử dụng của AI Model Activity (không có cho xAI và Meta, vốn tính giá theo từng bức) | không có (không tính chi phí) |
| `referenceStrength` | không (chỉ `local`) | lớn hơn 0, tối đa 1: mức vẽ lại ảnh tham chiếu được vẽ đè lên (`strength` của máy chủ hình ảnh; không dành cho mô hình đám mây) | không có (giá trị 0.7 riêng của máy chủ hình ảnh) |
| `drawing` | không (chỉ `local`) | cách vẽ (phần máy chủ hình ảnh trong [Cài đặt chi tiết] của mô hình AI): `steps` (1–150), `cfgScale` (0–30), `seed` (số nguyên từ 0 trở lên; bỏ trống: mỗi lần một bức khác), `negativePrompt` (độ dài bất kỳ). Mỗi mục đều không bắt buộc; bỏ trống: giá trị riêng của máy chủ hình ảnh. [🎨] của cuộc trò chuyện thay đổi chúng cho một bức tranh | không có |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Tên | provider | Tên mô hình được gửi |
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

Tất cả đều có `size` `1024x1024` và `timeoutSeconds` 1800. Cũng như với mô hình hội thoại, **chỉ các mục có khóa API trong `.env` (hoặc trong môi trường) mới được đưa ra** (mục của nhà cung cấp trong `disabledProviders` thì không; mục cục bộ cần có `baseUrl`).

Cách gọi (`src/image-generation.ts`):
- `openai` và `local`: `POST {baseUrl}/images/generations` (theo dạng Images API của OpenAI: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; mục cục bộ được gửi thêm `response_format: "b64_json"`). `data[0].b64_json` của câu trả lời được lấy làm PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, header `x-goog-api-key`). `output_image.data` của câu trả lời được lấy làm PNG. `size` được gửi dưới dạng tỉ lệ khung hình (gần nhất trong 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4, v.v.) và độ phân giải (`1K` khi cạnh dài đến 1024, `2K` khi lớn hơn).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI trả về JPEG, sản phẩm tự giải mã thành PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` của OpenAI (`/images/edits` khi có ảnh tham chiếu) tại `baseUrl` của mục, tức URL của router, với khóa của router đó (`apiKeyEnv` của mục; router đầu tiên là `ROUTER_API_KEY`). Các mô hình ảnh GPT của OpenAI (tên có `gpt-image` hoặc `chatgpt-image`, kể cả sau tiền tố như `openai/gpt-image-2`) được gửi `output_format: "png"`, mọi mô hình khác được gửi `response_format: "b64_json"` (yêu cầu trả về base64; tranh trả về dưới dạng liên kết sẽ không được đọc). Không có `bestSize`, `referenceStrength` hay `drawing`. Được kiểm tra và lưu trong cửa sổ của router (Hướng dẫn sử dụng, “Router tương thích OpenAI”).
- Ảnh tham chiếu (ảnh đưa cho nhân vật chuyên tạo ảnh, và ảnh mà nhân vật đưa; tối đa 3, PNG hoặc JPEG): `openai` và `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` với `size` `auto`, `local` không có `size`: máy chủ hình ảnh vẽ theo hình dạng của bức đầu tiên). `google`: sau văn bản của `input`, mỗi bức là một `{ type: "image", mime_type, data }`, không có `aspect_ratio` (hình dạng của bức đầu tiên). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` cho một bức, `images` cho nhiều hơn; không có `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- Câu trả lời không phải PNG cũng không phải JPEG, JPEG không đọc được, thời gian chờ vượt `timeoutSeconds` (với máy chủ hình ảnh cục bộ, là khi không có tiến triển nào trong khoảng thời gian đó; thời gian chờ trong hàng đợi không được tính và bức tranh vẫn đang tiến hành các bước thì không bị cắt; máy chủ đã dừng hoặc không kết nối được sẽ kết thúc lần gọi mà không chờ lâu đến thế) và lỗi HTTP đều là thất bại của bức tranh đó (phát ngôn được nói mà không có tranh và nhật ký tiến trình ghi `image.failed`; không thử mô hình khác). Khóa API được đọc từ `.env` theo cùng thứ tự như mô hình hội thoại (`apiKeyEnv`).
- PNG được tạo ra mang ghi chú rằng nó do một mô hình hình ảnh tạo (tEXt `Software` và `Comment`).

Việc cài đặt máy chủ hình ảnh cục bộ được mô tả trong “Chuẩn bị máy chủ cục bộ” (“Thêm mô hình AI cục bộ”) của Hướng dẫn sử dụng. Máy chủ đã cài được đăng ký vào Yaori, như các LLM cục bộ khác, trong **Cài đặt chi tiết của mô hình AI** (Cài đặt chi tiết trong phần cài đặt ghi vào tệp này của IC-Source; màn hình “Sửa” của nhân vật và Heaven's Door ghi một yêu cầu được áp dụng ở lần khởi động tiếp theo của nhân vật đó). Dưới mô hình Embedding, ở “Máy chủ hình ảnh (cục bộ)”: nhập URL (`http://<server>:8070/v1`) rồi nhấn “Kiểm tra kết nối”, tên mô hình sẽ được điền (kích thước thì tự nhập, tối đa bằng kích thước mô hình vẽ tốt nhất, `bestSize`). Tự ghi một mục `local` vào tệp này cũng được. URL của máy chủ hình ảnh trên máy có bộ cân bằng tải là `http://<server>:11434/yaori-images/v1` (qua bộ cân bằng tải); [Kiểm tra kết nối] trong “Thêm mô hình AI cục bộ” sẽ nhập URL phù hợp với máy đó.

## pricing

`pricing` thuộc về sản phẩm (người dùng không sửa). Bản cập nhật đặt `pricing` của mục cùng ID trong models.json đã cài theo giá trị của sản phẩm (phần còn lại của mục vẫn là của người dùng). Bảng giá kèm sẵn kết thúc bằng một giai đoạn có giá không có ngày kết thúc (nếu chỉ có khuyến mãi thì khi khuyến mãi hết sẽ không còn giá; một bài kiểm thử theo dõi điều này). Giá mà mọi giai đoạn đều đã kết thúc sẽ hiển thị giá cuối cùng của nó trong các danh sách thả xuống.

Giá hiển thị trong các danh sách thả xuống của mô hình AI. Ghi một hoặc cả hai (bất kỳ tên nào khác sẽ khiến không khởi động được).

- `usdPer1MTokens`: trả theo mức dùng, đô la Mỹ cho mỗi 1 triệu token. Một mảng các giai đoạn (1 đến 8). Mỗi giai đoạn có `input` và `output` (số từ 0 trở lên; cả hai hoặc không có cái nào) và `until` (thời điểm giai đoạn kết thúc; ISO 8601). Chỉ giai đoạn cuối không có `until`. Giai đoạn đầu tiên bao gồm thời điểm hiện tại được hiển thị. Giai đoạn không có `input` và `output` thì không hiển thị giá (ví dụ: khuyến mãi tính theo giá của mô hình nền).
- `subscriptionUsdPerMonth`: giá cố định (trả theo tháng), khoảng giá mỗi tháng `[least, most]` (đô la Mỹ, least ≤ most).
- `usdPerImage` (mô hình hình ảnh): giá mỗi bức tranh, `[least, most]` đô la Mỹ (tùy chất lượng; ví dụ xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Ví dụ: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Danh sách thả xuống hiển thị “tên - Vào $x / Ra $y” (trả theo mức dùng) hoặc “tên - Hằng tháng $a – $b” (giá cố định); mô hình không có giá hiển thị “tên - Không rõ giá”, còn mô hình của bộ định tuyến và mô hình cục bộ chỉ hiển thị tên (hai hợp đồng của Sakana là “tên - Trả theo mức dùng”, “tên - Trả theo tháng”). `imageModels` và `embeddingModels` cũng nhận `pricing` (chỉ `usdPer1MTokens`): không hiển thị trong danh sách thả xuống, dùng cho `paygCostUsd` trong CSV mức sử dụng của AI Model Activity (mô hình giá cố định được tính giá như mô hình trả theo mức dùng cùng hãng và cùng tên).

## visionLimits

Ảnh lớn nhất được đưa cho mô hình xem được hình ảnh (`vision: true`). Ảnh lớn hơn được thu nhỏ toàn bộ, giữ nguyên tỉ lệ (không bao giờ cắt xén; thu nhỏ theo trung bình diện tích nên nét mảnh và chữ nhỏ vẫn còn). Ảnh nằm trong giới hạn được đưa vào đúng như các byte đã gửi. Ghi một hoặc nhiều mục.

- `maxSide`: cạnh dài nhất (pixel, 64 đến 65535).
- `patchSide` và `maxPatches`: số ô vuông `patchSide` pixel tối đa phủ lên ảnh (⌈rộng/patchSide⌉ × ⌈cao/patchSide⌉). Ghi cùng nhau (1 đến 1024, 1 đến 10000000).
- `maxBytes`: số byte tối đa của tệp PNG (65536 đến 1000000000). Khi hãng giới hạn văn bản base64, hãy ghi 3/4 giới hạn đó.

Giá trị kèm sẵn (đã kiểm tra trong tài liệu của từng hãng vào 2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5 và Sonnet 4.6, ở độ phân giải tiêu chuẩn, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
