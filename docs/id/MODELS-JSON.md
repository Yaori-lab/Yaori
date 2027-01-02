# Manual pengaturan `models.json`

Berlaku untuk: Yaori (nama sementara), sebelumnya AkaneChat, v0.9.104.8

## 0. Sebelum mulai: gunakan layar

> **Pengaturan dasar dapat dilakukan di layar produk (1.1). Kami menyarankan mengaturnya di layar.**
>
> **Pengaturan yang salah di `models.json` dapat membuat produk tidak bisa mulai karena galat (misalnya, Karakter itu tidak mulai).**

Dokumen ini menjelaskan apa yang bisa diatur di `config\models.json`, nilai mana yang diterima Yaori, parameter mana yang benar-benar dikirim untuk setiap penyedia dan model, serta bagaimana fallback dan kunci API ditentukan.

> Penting: nilai yang diterima `models.json` belum tentu diterima API. Pengaturan bersama adalah gabungan (superset) dari beberapa penyedia, jadi selalu periksa batasan setiap penyedia dan model.

## 1. Letak berkas dan kapan perubahan berlaku

**Setiap Karakter** memiliki berkasnya sendiri (ini bukan pengaturan Akane Chat).

| Berkas | Peran |
|---|---|
| `independent-characters\<Character ID>\config\models.json` | yang benar-benar dipakai Karakter itu |
| `independent-character-source\config\models.json` (IC-Source) | templat untuk Karakter baru; "Model AI bawaan" Akane Chat juga dipilih dari sini |

- Karakter membacanya saat mulai. Setelah mengedit, **jalankan ulang Karakter itu** (`stop-all.cmd` → `start-all.cmd` juga bisa).
- Untuk mengubah semua Karakter secara sama, edit IC-Source dan setiap Karakter.
- Berkas diperiksa dengan ketat. Field yang tidak dikenal atau nilai di luar rentang membuat Karakter itu tidak bisa mulai (galatnya ada di `console.txt` dan di "Galat terbaru").
- Alat pembaruan (deploy) menggabungkan `models.json` rilis sambil mempertahankan nilai yang sudah terpasang dan model yang Anda tambahkan.
  - Daftar `models`: untuk model yang juga dibawa rilis, nilai Anda dan kunci yang Anda tambahkan ke model itu (misalnya `temperature`) dipertahankan apa adanya, dan hanya kunci yang baru di rilis yang ditambahkan; tidak ada yang dihapus atau diganti. Model yang Anda tambahkan dipertahankan. Model yang baru di rilis ditambahkan (model AI baru sering muncul, jadi setiap rilis membawa `models.json` berisi model-model baru).
  - Semua selain daftar `models` (`disabledProviders`, Embedding, dan sebagainya): kunci yang tidak lagi ada di rilis dihapus, kunci baru ditambahkan. Tidak ada perbaikan setelah penggabungan dan tidak ada penulisan ulang nilai bawaan yang berubah. Bila masih tersisa penyedia, field, atau model yang tidak lagi didukung rilis, pembaruan berhenti sebelum program diganti dan menampilkan alasannya (tidak ada yang diubah); perbaiki `models.json`, lalu perbarui lagi.

### 1.1 Mengedit di layar

Mengedit secara manual bisa membuat Karakter tidak bisa mulai, jadi pengaturan Akane Chat bisa mengeditnya.

- **Pengaturan lanjutan** di sebelah "Model AI bawaan": mengedit entri model AI bawaan di IC-Source (templat untuk Karakter baru). "Terapkan ke semua Karakter" juga memberikan pengaturan ini ke setiap Karakter, dipakai **mulai saat berikutnya Karakter dijalankan**.
- Yang bisa diedit: `reasoning` (`enabled`, `effort`), `temperature`, `verbosity`, `maxTokens`, `idleTimeoutSeconds`, `contextWindowTokens`, `auxModel`, `fallback`.
- **Hanya nilai yang diizinkan model (aturan bagian 5. sampai 8.) dan yang benar-benar dikirim yang ditawarkan.** Penyimpanan hanya dilakukan bila seluruh berkas lolos pemeriksaan yang sama dengan saat Karakter mulai (bila tidak, alasannya ditampilkan dan berkas tidak diubah).
- **Pengaturan lanjutan** di "Edit" Karakter pada Akane Chat: mengedit entri model yang dipilih di `models.json` milik Karakter itu sendiri. Karakter menyimpannya sendiri, dipakai **mulai saat berikutnya Karakter dijalankan** (saat berjalan, Karakter tidak menulis `models.json`; pengaturannya menunggu di `character-pending-model-entry.json` di foldernya — beberapa model bisa menunggu, lalu diperiksa dan diterapkan bersama saat mulai berikutnya).
- **Pengaturan lanjutan model Aux**: tombol di sebelah kanan Model Aux pada dialog juga mengedit entri model Aux itu. Model yang tidak bisa menjadi model AI Karakter (`selectable: false`) bisa dipilih sebagai model Aux. "Terapkan ke semua Karakter" pada model AI bawaan ikut memberikan pengaturan model Aux.
- **Pengaturan lanjutan** di editor Heaven's Door: sama dengan "Edit" Karakter pada Akane Chat (untuk Karakter yang sudah dijadikan buku, penyimpanan masuk ke permintaan yang diterapkan saat ia mulai berikutnya; Heaven's Door tidak menulis `models.json`).
- **Pengaturan lanjutan** di Tambah Karakter: dimulai dari pengaturan templat (IC-Source); pengaturan yang disimpan dipegang oleh layar dan ikut saat pembuatan (ditempatkan sebagai permintaan Karakter baru, diterapkan saat ia pertama kali mulai). `models.json` templat tidak berubah.

## 2. Struktur keseluruhan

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

| Field | Tipe | Arti |
|---|---|---|
| `version` | number | hanya `1` |
| `disabledProviders` | string[] | penyedia yang dimatikan seluruhnya (opsional) |
| `embeddingModels` | object[] | daftar model Embedding (wajib; → 9.) |
| `imageModels` | object[] | daftar model pembuat gambar (opsional; → 18.) |
| `models` | object[] | model yang dipakai untuk percakapan |

## 3. `disabledProviders`

Sebelas nilai ini diterima (`local` adalah LLM lokal, `router` adalah router yang kompatibel dengan OpenAI).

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

Contoh:

```json
"disabledProviders": ["sakana", "xai"]
```

Model dari penyedia yang dimatikan:

- tidak ditawarkan sebagai model AI Karakter atau sebagai "Model AI bawaan" Akane Chat;
- dikeluarkan dari fallback percakapan dan dari kognisi internal (SpeechIntent, Active Context, Recent Episodic, LongMemory, ...);
- dilewati sebelum permintaan apa pun, jadi tidak ada waktu tunggu.

Definisi modelnya sendiri tetap ada.

## 4. Field model

Hanya 25 field ini yang diterima. Field lain apa pun (termasuk `thinkingLevel`) adalah galat.

| Field | Wajib | Tipe / rentang | Bawaan |
|---|---|---|---|
| `id` | ya | 1–80 huruf, angka, `.` `_` `-`; unik | — |
| `label` | ya | 1–120 karakter | — |
| `provider` | ya | salah satu dari delapan di bagian 3. | — |
| `apiModel` | ya | 1–160 karakter | — |
| `auxModel` | ya | `id` model dari penyedia yang sama | — |
| `deliberationModel` | tidak | `id` model dari penyedia yang sama (model yang menulis balasan setelah rapat batin; hanya satu tingkat; → 4.5; model AI bawaan OpenAI, Anthropic, Meta, xAI, dan DeepSeek menuliskan model teratas pembuatnya) | model AI itu sendiri |
| `apiKeyEnv` | ya, kecuali Sakana dan local | `^[A-Z][A-Z0-9_]{1,79}$` | Sakana: `SAKANA_API_KEY`; local: `LOCAL_LLM_API_KEY` (juga dipanggil tanpa kunci) |
| `fallback` | ya | array `id` model (boleh kosong) | — |
| `selectable` | tidak | true / false | true |
| `defaultCharacterModel` | tidak | true / false | tidak ada |
| `maxTokens` | tidak | bilangan bulat 512–131072 | 8192 |
| `contextWindowTokens` | tidak | bilangan bulat 2048–2000000 | 65536 untuk penganggaran |
| `vision` | tidak | hanya `true`. Model melihat gambar: PNG terbaru dari USER diberikan kepadanya (untuk model penyedia mana pun; Anda sendiri yang memeriksa apakah model menangani gambar lalu menuliskannya; aktif untuk model bawaan yang membaca gambar (termasuk setiap model Sakana serta Muse Spark 1.2 dan 1.3), diubah dengan "Melihat gambar (vision)" di Pengaturan lanjutan) | tidak ada (tidak melihat) |
| `visionLimits` | tidak | gambar terbesar yang diberikan ("visionLimits" di bawah); tidak dipakai selama `vision` mati | tidak ada (gambar dikirim apa adanya; dekodernya juga tanpa batas) |
| `idleTimeoutSeconds` | tidak | bilangan bulat 1 atau lebih, tanpa batas atas | 900 |
| `temperature` | tidak | angka 0–2 | tidak ada |
| `reasoning` | tidak | `{ "enabled": bool, "effort": … }` | tidak ada |
| `verbosity` | tidak | low / medium / high (hanya GPT 6 Sol) | tidak ada |
| `embedding` | tidak | array `id` dari `embeddingModels` (→ 9.; model AI OpenAI dan Google bawaan menyebut model 1536 dari pembuatnya di sebelah `auxModel`; yang lain tidak memilikinya, bawaannya bergantung pada kunci dan server lokal yang terdaftar) | bawaan (9.) |
| `baseUrl` | hanya local, tidak | URL /v1 dari server yang kompatibel dengan OpenAI (→ 7.15) | tidak ada (tidak terdaftar) |
| `searchUrl` | hanya local, tidak | URL SearXNG untuk pencarian web (→ 7.15) | tidak ada (dengan kunci API "Brave Search", pencarian memakainya; bila tidak, tanpa pencarian) |
| `imageModel` | tidak | sebuah `id` dari `imageModels` (model gambar dalam set model AI ini; model AI OpenAI, Google, dan xAI bawaan menyebut yang pertama dari pembuatnya, di sebelah `auxModel`) | yang pertama di `imageModels` dengan `provider` yang sama (local: server gambar lokal pertama; tidak ada: tidak menggambar) |
| `pricing` | tidak | harga yang ditampilkan di menu tarik-turun ("pricing" di bawah). Tanpanya "Harga tidak diketahui" ditampilkan |
| `capabilities` | tidak | apa yang diterima model (tingkat penalaran, penalaran aktif atau tidak, `temperature`, `verbosity`); jika ditulis, dipakai sebagai ganti tabel milik produk (→ 7.19) | tidak ada (tabel produk) |
| `imageFallback` | tidak | array `id` dari `imageModels` (model gambar yang dicoba dari atas bila model gambar tidak bisa menggambar; setiap `id` sekali; array kosong berarti tanpa fallback; model cloud tanpa kunci API dan model lokal tanpa URL dilewati; server gambar lokal yang dihapus keluar dari array) | urutan bawaan: setiap server gambar lokal (sesuai urutan `imageModels`), lalu yang pertama (terbaru) di `imageModels` dari OpenAI, Google, xAI, dan Meta |
| `custom` | tidak | `true` (tidak ada nilai lain). Model AI kustom yang disimpan dengan nama lain di Pengaturan lanjutan; `label`-nya bukan milik model AI lain; bisa dihapus | tidak ada |

### 4.1 `id`

ID model milik Yaori sendiri. Dipakai oleh `model` di Kartu Karakter, `fallback`, `auxModel`, "Model AI bawaan", log, dan AI Model Activity.

`id` bukan nama model yang dikirim ke API: `"id": "namazu"` dengan `"apiModel": "sakana-namazu"` tidak masalah. `apiModel` yang sama boleh didaftarkan dengan beberapa `id` (misalnya Fugu yang sama sebagai `fugu` untuk kunci API langganan dan `fugu-payg` untuk kunci API bayar sesuai pemakaian).

Saat Anda mengubah sebuah `id`, ubah juga `model` di Kartu Karakter serta `fallback` dan `auxModel` model lain yang merujuk kepadanya.

### 4.2 `label`

Nama yang ditampilkan di layar dan di log. Tidak memengaruhi API. Beberapa model boleh memakai label yang sama.

### 4.3 `provider`

Mekanisme API mana yang dipakai. Ini bukan sekadar label: ini menentukan endpoint, format permintaan, nama kunci API standar, cara reasoning dikirim, dan cara pencarian web bekerja.

Jadi `models.json` saja tidak bisa menambahkan penyedia yang tidak dikenal atau endpoint (URL) sembarang.

| provider | Endpoint |
|---|---|
| `openai` | `https://api.openai.com/v1/responses` |
| `anthropic` | `https://api.anthropic.com/v1/messages` |
| `google` | `https://generativelanguage.googleapis.com/v1beta/models/<apiModel>:streamGenerateContent` |
| `sakana` | `https://api.sakana.ai/v1/responses` |
| `meta` | `https://api.meta.ai/v1/chat/completions` (`/v1/responses` saat mencari di web) |
| `xai` | `https://api.x.ai/v1/responses` |
| `mistral` | `https://api.mistral.ai/v1/chat/completions` (Mistral AI; → 7.16) |
| `deepseek` | `https://api.deepseek.com/chat/completions` (DeepSeek; → 7.17) |
| `moonshot` | `https://api.moonshot.ai/v1/chat/completions` (Moonshot AI; → 7.18) |
| `local` | `{baseUrl}/chat/completions` (LLM lokal; URL-nya adalah `baseUrl` entri; → 7.15) |
| `router` | `{baseUrl}/chat/completions` (router yang kompatibel dengan OpenAI; URL-nya adalah `baseUrl` entri (milik router), kuncinya milik router itu (yang pertama `ROUTER_API_KEY`, yang kedua `ROUTER_2_API_KEY` …: `apiKeyEnv` entri); jendela "Router yang kompatibel dengan OpenAI" di "Kunci API / pengaturan LLM lokal" menulis satu model AI kustom untuk setiap model yang dicentang; tanpa `searchUrl`) |

### 4.4 `apiModel`

ID model yang benar-benar dikirim ke API penyedia.

```text
id       = Yaori's own name
apiModel = the real model name sent to the API
```

ID model resmi yang salah menghasilkan `404 Model not found` atau yang serupa, meski kunci API-nya benar. Saat menambahkan model, periksa ID model API yang sebenarnya di daftar model penyedia.

### 4.5 `auxModel`

`id` model Aux untuk kognisi internal yang ringan. Tugas-tugas ini memakai `auxModel`, bukan model AI:

```text
speech_intent / recent_episodic / active_context / long_memory_extract
semantic_revalidation / semantic_extract / research_interest / research_discovery
```

- Harus model dari **penyedia yang sama** (bila tidak, galat). Model boleh menyebut dirinya sendiri.
- Hanya satu tingkat yang diikuti (`auxModel` milik sebuah `auxModel` tidak dipakai).
- Rute model Aux adalah `fallback` milik model Aux itu sendiri.

### 4.6 `apiKeyEnv`

Variabel lingkungan yang diutamakan model ini untuk kunci API-nya. Diawali huruf kapital, lalu huruf kapital, angka, dan `_` (2–80 karakter).

| provider | Variabel standar |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GEMINI_API_KEY` |
| `meta` | `META_API_KEY` |
| `xai` | `XAI_API_KEY` |
| `mistral` | `MISTRAL_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `moonshot` | `MOONSHOT_API_KEY` |
| `sakana` | `SAKANA_API_KEY` (langganan) / `NAMAZU_API_KEY` (bayar sesuai pemakaian) |
| `router` | `ROUTER_API_KEY` (entri yang ditulis jendela itu menyebutnya di `apiKeyEnv`; router berikutnya memakai `ROUTER_2_API_KEY` …, dan kunci model sebuah router hanya dicari dengan nama itu: kunci router lain tidak pernah dipakai) |

Kunci API yang dimasukkan di "Kunci API" pada menu Akane Chat ditulis ke `.env` milik IC-Source dan setiap Karakter. Sakana memiliki dua entri: langganan (`SAKANA_API_KEY`) dan bayar sesuai pemakaian (`NAMAZU_API_KEY`).

**Urutan pencarian** sama dengan yang ada di "Mengatur kunci API" pada Panduan Pengguna (hanya empat langkah ini): 1. CharacterID_`apiKeyEnv` → 2. `apiKeyEnv` → 3. CharacterID_nama standar → 4. nama standar (setiap nama sekali). Untuk Karakter dengan ID `chara-1` (ID diubah ke huruf kapital dan `-` menjadi `_`):

Bila `apiKeyEnv` berbeda dari nama standar (misalnya `MY_OPENAI_KEY`):

```text
1. CHARA_1_MY_OPENAI_KEY
2. MY_OPENAI_KEY
3. CHARA_1_OPENAI_API_KEY
4. OPENAI_API_KEY
```

Bila `apiKeyEnv` adalah nama standar itu sendiri, atau dihilangkan (Sakana):

```text
1. CHARA_1_OPENAI_API_KEY
2. OPENAI_API_KEY
```

**Kunci API bayar sesuai pemakaian Sakana terpisah**: dengan `"provider": "sakana"` dan `"apiKeyEnv": "NAMAZU_API_KEY"`, nama standarnya juga `NAMAZU_API_KEY`, jadi hanya `CHARA_1_NAMAZU_API_KEY` → `NAMAZU_API_KEY` yang dicari, dan `SAKANA_API_KEY` untuk langganan **tidak pernah** dipakai (jadi tidak ada tagihan ke kontrak yang lain). Untuk `apiKeyEnv` Sakana lainnya, nama standarnya `SAKANA_API_KEY`.

Hanya Sakana yang boleh menghilangkan `apiKeyEnv` (`SAKANA_API_KEY`). Menghilangkannya untuk penyedia lain adalah galat, baik di Karakter, di "Model AI bawaan" Akane Chat, di Heaven's Door, maupun di Tambah Karakter (nama tidak ditebak dari penyedia). Nilai kosong dan `PASTE_KEY_HERE` tidak dianggap sebagai kunci.

Model tanpa kunci API yang bisa dipakai tidak mengirim permintaan dan langsung beralih ke fallback berikutnya.

### 4.7 `fallback`

Model yang dipakai sebagai gantinya bila model pertama tidak bisa dipakai, sesuai urutan prioritas.

**Fallback hanya satu tingkat.** Bila `fallback` milik A berisi B dan milik B berisi C, Karakter yang memakai A tidak pernah sampai ke C.

```text
A -> A.fallback[0] -> A.fallback[1] -> ...
```

- Setiap ID harus ada di `models`.
- ID yang ditulis lebih dari sekali dicoba sebanyak ia ditulis, sesuai urutan penulisan (pengulangan tidak digabung). Menulis model yang sering gagal beberapa kali berturut-turut membuatnya dicoba beberapa kali sebelum beralih (Gemini bisa gagal tiga kali lalu menjawab pada percobaan keempat atau kelima).
- Model yang sama sekali tidak diberi pemakaian gratis oleh layanan AI untuk kunci API Anda dipindahkan ke akhir urutan selama kira-kira satu jam. Jika itu model pertama dan `auxModel`-nya ada di `fallback`, `auxModel` dicoba lebih dulu.
- Model dengan `selectable: false` bisa menjadi tujuan fallback.
- Model dari `disabledProviders` dihapus sebelum pengiriman.
- Menulis model pertama itu sendiri membuatnya dicoba lagi di dalam rute (pada dasarnya percobaan ulang).

Alasan utama untuk beralih:

- tidak ada kunci API
- kegagalan jaringan; HTTP 401, 402, 403, 408, 409, 425, 429, 5xx
- batas waktu tanpa data (`idleTimeoutSeconds`)
- jawaban yang rusak atau kosong (dicoba ulang dulu hingga tiga kali dengan model yang sama; sekali untuk Gemini)

Pemblokiran oleh kebijakan keamanan penyedia (HTTP 451 dan sejenisnya) tidak diakali dengan model lain dalam percakapan. Hanya pemrosesan internal yang tidak pernah menjadi ucapan, seperti pembuatan memori, yang beralih ke model berikutnya.

### 4.8 `selectable`

Apakah model ditawarkan sebagai model AI Karakter (“Tambah Karakter”, Heaven's Door, editor Akane Chat) dan sebagai "Model AI bawaan". Bila dihilangkan berarti `true`.

Menu tarik-turun mengikuti urutan `models` (bukan nama). models.json bawaan disusun sebagai daftar (per pembuat, yang terbaru dan tertinggi lebih dulu), entri yang tidak ditawarkan diletakkan di dekat kerabatnya. Model AI kustom yang dibuat di Pengaturan lanjutan muncul tepat setelah model asalnya (model non-kustom pertama dengan `provider`, `apiModel`, dan `apiKeyEnv` yang sama), sesuai urutan pembuatan. `fugu-ultra` (Sakana Fugu Ultra) juga ditawarkan.

`false` tidak mematikan model: model tetap bisa menjadi tujuan fallback, `auxModel`, dan model bagi Karakter yang sudah memakainya.

Model ditawarkan bila semua ini terpenuhi:

1. `selectable` bukan `false`
2. penyedianya tidak ada di `disabledProviders`
3. Karakter itu (atau IC-Source) memiliki kunci API yang bisa dipakai untuknya

### 4.9 `defaultCharacterModel` (baru)

Menandai model AI awal untuk Karakter baru.

- Bila pengaturan "Model AI bawaan" Akane Chat dipilih dan bisa dipakai, itulah model awalnya.
- Bila tidak, di antara model yang bisa dipakai, penyedia yang muncul pertama di `models.json` dipilih, dan model pertamanya dengan `defaultCharacterModel: true` (atau, bila tidak ada, model pertamanya) menjadi model awal.

Beberapa model boleh bernilai `true` (urutannya yang menentukan).

Tanda bawaan: ChatGPT 5.6 Sol (`gpt-5.6-sol`), Claude Sonnet 5.5 (`claude-sonnet-5-5`), Gemini 4 Neon (`gemini-4-neon`), Muse Spark 1.2 (`muse-spark-1.2`), untuk Sakana Fugu Max (`fugu-max`, langganan) dan Fugu Max (`fugu-max-payg`, bayar sesuai pemakaian), XAI Grok 4.7 (`grok-4.7`): satu per kunci API. Menambah Karakter memilih di antara model dari kunci pertama yang ditemukan (bila hanya ada kunci bayar sesuai pemakaian Sakana: Fugu Max). Pembaruan tidak mengubah tanda di models.json yang sudah terpasang.

### 4.10 `maxTokens`

Token keluaran maksimum dalam satu kali pembuatan. Bilangan bulat 512–131072, bawaan 8192. Untuk model yang memiliki `contextWindowTokens`, nilai yang bila ditambah 1024 mencapai `contextWindowTokens` ditolak (tidak akan tersisa ruang untuk masukan).

Ini bukan jendela konteks. Nilai di atas batas nyata penyedia tidak bisa melampaui batas itu.

Nilai bawaan (per penyedia, karena model yang menghitung proses berpikir sebagai keluaran bisa terpotong di tengah jawaban pada 8192):

```text
OpenAI, Google, Sakana (Fugu, Namazu): 32768
Anthropic: 32768 (Claude Opus 4.8 and 4.7: 16384; the light AuxModel entry claude-opus-4-8-aux: 8192)
Meta, xAI: 16384
```

Nilai di `models.json` Anda sendiri tetap apa adanya (data pengguna 0.8 hanya berubah melalui alat migrasi).

### 4.11 `contextWindowTokens`

Jendela konteks model, dipakai untuk menentukan seberapa banyak masukan (Kartu Karakter, Active Context, Recent Episodic, LongMemory, pengetahuan, percakapan) yang dimuat Yaori. Tidak dikirim ke API. Bilangan bulat 2048–2000000.

- Bila dihilangkan, **65536** token diasumsikan untuk penganggaran.
- Anggaran masukan adalah yang lebih kecil antara "80% dari batas" dan "batas − batas keluaran − 1024" dari model terkecil di rute.
- Jadi nilai yang lebih besar dari yang sebenarnya bisa membuat masukan meluap pada model fallback. Di atas anggaran masukan, Karakter tetap berbicara tanpa galat: Kartu Karakter, aturan, Acquired Identity, orang yang diajak bicara, dan pesan terbaru selalu diberikan utuh, percakapan dan memori sebanyak yang muat, dan memori yang tidak muat ditinggalkan utuh, satu catatan demi satu catatan ("Ucapan Karakter dengan LLM lokal" di Panduan Pengguna). Nilai yang terlalu kecil menyisakan lebih sedikit ruang untuk memori.

### 4.12 `idleTimeoutSeconds`

Berapa detik menunggu selama tidak ada apa pun yang datang dari API. Bilangan bulat 1 atau lebih, tanpa batas atas, bawaan 900 (nilai yang lebih panjang dari 2147483 detik milik timer akan menunggu selama itu). Nilai bawaannya 900 detik (Sakana Fugu Ultra 1800 detik). Uang dan daya dari panggilan yang ditinggalkan terbuang, jadi jangan membuatnya terlalu pendek.

Ia dimulai ulang setiap kali data datang, jadi ini adalah **batas keheningan**, bukan batas seluruh permintaan. Model yang berpikir lama mudah kehabisan waktu bila nilainya terlalu pendek.

Untuk model AI lokal (`provider` `local`), waktu permintaan menunggu di antrean load balancer tidak dihitung, dan server yang berhenti atau tidak bisa dijangkau mengakhiri panggilan tanpa menunggu selama ini (bila tidak ada yang datang selama 15 detik, server ditanya, dan tiga pertanyaan berturut-turut tanpa jawaban dalam 5 detik mengakhirinya; paling sedikit sekitar 40 detik). Batas 10 menit milik load balancer sendiri tidak berlaku untuk panggilan Karakter, jadi nilai lebih dari 600 detik dipakai sesuai yang diatur.

## 5. `temperature`

```json
"temperature": 1
```

Angka 0 sampai 2 bisa ditulis, tetapi **bisa ditulis dan benar-benar dikirim adalah dua hal yang berbeda.**

| Penyedia / model | `temperature` |
|---|---|
| Meta (Muse Spark) | dikirim |
| GPT 6 Sol | dikirim hanya bila reasoning pada dasarnya mati (`effort: none`) |
| GPT 6.1 Sol | galat |
| OpenAI lainnya | tidak dikirim |
| Claude Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5 | galat |
| Anthropic lainnya | tidak dikirim |
| Grok 4.3, Grok 4.7 | galat |
| Claude Haiku 5.5, Gemini 4 Carbon, Muse Wonder | galat |
| Sakana | tidak dikirim |
| Gemini | tidak dikirim |

## 6. `reasoning`

```json
"reasoning": {
  "enabled": true,
  "effort": "medium"
}
```

Keduanya opsional. `"reasoning": {}` sama dengan menghilangkan `reasoning` (tidak ada yang ditentukan).

- `enabled`: true / false
- `effort`: salah satu dari tujuh nilai `none` `minimal` `low` `medium` `high` `xhigh` `max`

**Tidak setiap model menerima ketujuhnya.** Lihat 7.

## 7. Reasoning per model

### 7.1 GPT 6 Sol (`apiModel: gpt-6-sol`)

- `effort`: `none` `low` `medium` `high` `xhigh` `max` (bukan `minimal`)
- `enabled: false` dikirim sebagai `effort: none`. `enabled: true` tanpa `effort` berarti `medium`. Tanpa `reasoning`, bawaan penyedia (medium) yang berlaku.
- `{ "enabled": false, "effort": "high" }` dan `{ "enabled": true, "effort": "none" }` adalah galat.
- `temperature` hanya dikirim dengan `effort: none`.
- `verbosity` hanya berfungsi untuk model ini (8.).

### 7.2 GPT 6.1 Sol (`apiModel: gpt-6.1-sol`)

- `effort`: `low` `medium` `high` `xhigh` `max` (bukan `none` atau `minimal`)
- `enabled: false` dan `temperature` adalah galat.

### 7.3 OpenAI lainnya (GPT 6.2 Astra, 6.2 Sol, 6 Astra, Terra, Luna, GPT 5.x, ...)

GPT 6.3 Astra (`gpt-6.3-astra`), GPT 6.2 Astra, 6.2 Sol (`gpt-6.2-astra`, `gpt-6.2-sol`), dan GPT 6 Astra hanya menerima `effort` `low` `medium` `high` `xhigh` `max` (`none` dan `minimal` adalah galat); `temperature` dan `enabled` adalah galat.

Ketujuh nilai bisa ditulis, tetapi hanya `effort` yang dikirim, sebagai `"reasoning": { "effort": "..." }`. `enabled` tidak dipakai. Apakah model menerima nilainya bergantung pada model.

### 7.4 Claude Opus 5.6, Sonnet 5.6, Opus 5.5 (`apiModel: claude-opus-5-6` / `claude-sonnet-5-6` / `claude-opus-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- Proses berpikir selalu aktif. `enabled: false` dan `temperature` adalah galat.
- `enabled: true` dikirim sebagai adaptive thinking Anthropic, dan `effort` sebagai `output_config.effort`.

### 7.5 Claude Sonnet 5.5 (`apiModel: claude-sonnet-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max`
- `temperature` adalah galat.
- Dengan `enabled: false`, thinking `between_tools` dipakai, dan hanya `low` `medium` `high` yang diizinkan (`xhigh` dan `max` adalah galat).

### 7.6 Anthropic lainnya (Claude Fable 5.2, Fable 5.1, Fable 5, Opus 5, Opus 4.x, ...)

`enabled` dikirim sebagai `thinking.type` (true: `adaptive`, false: `disabled`) dan `effort` sebagai `output_config.effort`. Kombinasi yang tidak didukung model bisa ditolak oleh penyedia. Hal berikut diperiksa saat mulai, mengikuti spesifikasi resmi:

- Claude Fable 5.2 (bawaan), Fable 5.1, Fable 5: adaptive thinking selalu aktif, jadi `enabled: false` adalah galat. `effort` adalah `low` `medium` `high` `xhigh` `max`. `temperature` adalah galat.
- Claude Opus 5: `enabled: false` adalah galat bila `effort` bernilai `xhigh` atau `max` (API mengembalikan 400 untuk kombinasi itu).
- Claude Haiku 4.5 (`apiModel: claude-haiku-4-5`): tidak ada di `models.json` bawaan (penghentian resminya pada atau setelah 2026-10-15). Bila Anda menuliskannya di `models.json` Anda sendiri, pemeriksaannya: model extended-thinking manual (`thinking.type: "enabled"` dengan `budget_tokens`), bukan adaptive, dan tanpa `output_config.effort`. Anggaran thinking tidak diimplementasikan, jadi `enabled: true` dan `effort` adalah galat (`enabled: false` atau dihilangkan). Jendela konteksnya 200K.
- Entri Claude Opus 4.8 ringan `claude-opus-4-8-aux` (`auxModel` Claude 4.x sebagai pengganti Claude Haiku 4.5): `apiModel` sama dengan `claude-opus-4-8` biasa, `selectable: false` (tidak ditawarkan sebagai model Karakter; pengecualiannya adalah `selectable` di `models.json`, bukan kode), `maxTokens` 8192 dan `"reasoning": { "enabled": false, "effort": "low" }` (berpikir mati, effort terendah). Ini adalah `auxModel` dari `claude-opus-4-8` dan `claude-opus-4-7` serta `fallback` pertama dari `claude-haiku-5-5`. Harganya sama dengan Opus 4.8 ($5 / $25 per MTok), jadi pekerjaan internal lebih mahal daripada di Haiku 4.5 ($1 / $5).

### 7.7 Sakana Fugu (`apiModel: fugu` / `fugu-max` / `fugu-ultra` / `fugu-ultra-v2.0` / `fugu-ultra-v1.1` / `fugu-ultra-v1.0` / `fugu-max-v2.0` / `fugu-max-v1.0`)

- `effort`: hanya `high` `xhigh` `max` (resmi: `high` dan `xhigh`; `max` diterima dan diperlakukan sebagai `xhigh`; setiap Fugu diperiksa dengan cara yang sama)
- Hanya `"reasoning": { "effort": "..." }` yang dikirim. Tidak ada `enabled`; menuliskannya adalah galat.

### 7.8 Sakana Namazu (`apiModel: sakana-namazu`)

- Proses berpikir aktif secara bawaan. Diubah dengan `enabled` (true / false), dikirim sebagai `"chat_template_kwargs": { "thinking": true|false }`. `effort` tidak ada di spesifikasi resmi, jadi menuliskannya adalah galat.
- `max_output_tokens` (`maxTokens`) mencakup token thinking (bawaan resminya 65.536). `maxTokens` bawaan adalah 32768 (4.10).
- Jendela konteksnya 256K (`contextWindowTokens` bawaan adalah 256000).
- Percakapan berlanjut: spesifikasi resmi menyatakan bahwa API bersifat stateless dan `output` dari respons sebelumnya (termasuk `namazu_encrypted_content` dari pencarian web yang dijalankan) ditambahkan tanpa diubah ke `input` permintaan berikutnya. Untuk ucapan (ujaran dan penulisan ulang draf; bukan SpeechIntent atau pembuatan memori), Karakter menyimpan `output` terakhir yang selesai dari chat itu di memori dan menaruhnya di depan `input` permintaan ucapan berikutnya. Hanya respons terbaru per chat yang disimpan, hanya untuk `apiModel` yang sama, dan hanya selama proses Karakter berjalan (tidak ada yang ditulis ke berkas; ujaran pertama setelah dijalankan ulang dimulai tanpanya). Permintaan yang gagal membuang keluaran yang disimpan, dan permintaan berikutnya dimulai bersih. Paling banyak 64 chat disimpan (yang terlama dibuang lebih dulu) dan satu entri paling besar 2 MiB (di atasnya dicatat di log dan tidak diputar ulang). Fugu dan penyedia lain tidak terpengaruh.

### 7.9 Gemini

Dikirim sebagai `thinkingConfig.thinkingLevel`; nilai yang diterima bergantung pada model (tingkat thinking resmi):

```text
Gemini 4 Carbon / 3.8 Flash / 3.1 Pro: low / medium / high
the other 3.x (3.6 Flash, 3.5 Flash-Lite, 3 Flash preview, 3.1 Flash-Lite): minimal / low / medium / high
```

Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) tidak ada di `models.json` bawaan (daftar fallback menyebut Gemini 3.5 Flash-Lite; penghentian resminya pada atau setelah 2027-05-07). Bila Anda menuliskannya di `models.json` Anda sendiri, pemeriksaan di atas berlaku.

Nilai lain apa pun (`none`, `xhigh`, `max`, atau `minimal` bila tidak didukung) adalah galat saat mulai. Tanpa `effort`, tidak ada `thinkingConfig` yang dikirim dan tingkat bawaan model yang berlaku. `enabled` tidak dipakai.

Tidak ada field `thinkingLevel` (itu galat). Gunakan `reasoning.effort`.

### 7.10 Meta (Muse Spark 1.3, 1.2)

- Biasanya Chat Completions, dengan `effort` dikirim sebagai `reasoning_effort`.
- Saat mencari di web, Responses, dengan `"reasoning": { "effort": "..." }`. Saat itu `none` tidak diizinkan dan `max` hanya dengan Muse Spark 1.3.
- `temperature` dikirim pada keduanya. `enabled` tidak dipakai.

`medium` valid, tetapi Yaori memanggil model beberapa kali dalam satu giliran (SpeechIntent dan ucapan, ...), sehingga waktu tunggunya bertambah. Bila jawaban cepat penting, mulailah dengan `"reasoning": {}` (tidak ada yang ditentukan) lalu coba `low` dan seterusnya bila perlu.

### 7.11 xAI (Grok 4.3, Grok 4.7; penyedia baru)

- Grok 4.3 (`apiModel: grok-4.3`) `effort`: `none` `low` `medium` `high` `xhigh`
- Grok 4.7 (`apiModel: grok-4.7`) `effort`: `low` `medium` `high` `xhigh`
- `enabled` dan `temperature` adalah galat.
- Hanya `"reasoning": { "effort": "..." }` yang dikirim.

### 7.12 Claude Haiku 5.5 (`apiModel: claude-haiku-5-5`)

- `effort`: `low` `medium` `high` `xhigh` `max` (bawaan: `low`)
- Adaptive thinking aktif secara bawaan. `enabled: false` dan `temperature` adalah galat.
- Proses berpikir dihitung ke dalam batas keluaran, jadi `maxTokens` adalah 32768.
- Ini adalah `auxModel` untuk Claude 5 dan sesudahnya (Fable 5.2, Fable 5.1, Fable 5, Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, Opus 5). Bila tidak bisa dipakai, `fallback`-nya sendiri beralih ke `claude-opus-4-8-aux` (7.6).

### 7.13 Gemini 4 Carbon (`apiModel: gemini-4-carbon`)

- `effort`: hanya `low` `medium` `high` (dikirim sebagai `thinkingLevel`)
- API mengabaikan `temperature`, jadi menuliskannya adalah galat. `enabled` tidak dipakai.
- Dibawa dengan `maxTokens` 32768 (proses berpikir dihitung ke dalam keluaran, jadi 8192 bisa memotong jawaban yang rumit).
- **Gemini 4 Hydrogen** (`apiModel: gemini-4-hydrogen`) sama, dengan `effort` `low` `medium` `high` `xhigh`.
- **Gemini 4 Neon** (`apiModel: gemini-4-neon`) sama seperti Hydrogen.
- **Gemini Helium** (`apiModel: gemini-helium`) sama, dengan `effort` `minimal` `low` `medium` `high` `xhigh`.

### 7.14 Muse Wonder (`apiModel: muse-wonder-1.0`)

- `effort`: `minimal` `low` `medium` `high` `xhigh` `max` (tanpa `none`; `max` juga saat mencari di web)
- Dukungan `temperature`-nya belum dipastikan, jadi menuliskannya adalah galat.
- Dibawa dengan `"reasoning": {}` (diserahkan ke model). Biayanya sekitar empat kali Muse Spark 1.3.
- **Muse Ember** (`apiModel: muse-ember-1.0`) sama (`effort` `minimal` sampai `max`, tanpa `none`, `temperature` galat). Tanpa effort, API berpikir pada `max`, jadi ia dibawa dengan `"effort": "low"`. Aux (`auxModel`) untuk model Meta adalah Muse Ember (sekitar sepersepuluh harga Muse Spark).

### 7.15 LLM lokal (`provider: local`)

- model ucapan juga di LLM lokal, dan pencarian web juga dengan LLM lokal. Server yang menjawab seperti Chat Completions OpenAI (Ollama, server llama.cpp, vLLM, dan sejenisnya) menjadi model AI Karakter.
- `baseUrl`: URL /v1 server (model bawaan di satu GPU, llama-server: `http://<address of that PC>:8096/v1`; Ollama: `http://<address of that PC>:11434/v1`). Tanpanya model tidak terdaftar dan dilewati tanpa panggilan (seperti model tanpa kunci API). "Edit" Karakter dan model AI bawaan di pengaturan Akane Chat menampilkannya dengan "(URL belum diatur)": pilih, lalu masukkan URL di [Pengaturan lanjutan].
- `searchUrl`: URL SearXNG untuk pencarian web (`http://<address of that PC>:8888`). LLM lokal mendapat alat pencarian `web_search` bila ada tempat untuk mencari; saat ia memanggilnya, Karakter mencari dan mengembalikan hasilnya (bawaannya hingga 4 pencarian per jawaban, yang dapat diubah menjadi 1 sampai 20 lewat "Pencarian per ucapan" di "Kognisi & memori" Karakter; bila hasil berikutnya tidak lagi muat dalam konteks model (`contextWindowTokens`), pencarian berhenti di situ dan ia menjawab dengan yang sudah ditemukan; 5 teratas; sumber setelah jawaban). Tempat pencarian: SearXNG dari `searchUrl`, atau tanpanya API Brave Search dengan kunci API Karakter "Brave Search (pencarian web)" (`BRAVE_SEARCH_API_KEY`). Tanpa keduanya, tidak ada pencarian. `setup-searxng` memasang SearXNG (dengan format json aktif).
- `apiKeyEnv`: opsional, hanya untuk server yang meminta kunci (tanpanya `LOCAL_LLM_API_KEY` dicari, dan juga dipanggil tanpa kunci).
- `reasoning`: hanya `enabled`. `false` mematikan proses berpikir (`reasoning_effort: "none"` dan `chat_template_kwargs.enable_thinking: false` dikirim). `effort` adalah galat. `temperature` 0 sampai 2; `verbosity` adalah galat.
- Dua dibawa (keduanya belum terdaftar): `local-qwen3.5-35b-a3b` (Qwen3.5 35B-A3B (local), `qwen3.5:35b-a3b`) dan `local-qwen3.5-27b` (Qwen3.5 27B (local), `qwen3.5:27b`). Masing-masing adalah model Aux bagi dirinya sendiri, `maxTokens` 8192, `contextWindowTokens` 32768, `idleTimeoutSeconds` 300, `reasoning.enabled` false, dan `fallback` berisi setiap penyedia seperti model lain (yang tanpa kunci dilewati; hapus fallback di [Pengaturan lanjutan] agar tidak pernah ke cloud).
- Dua untuk Gemma 4 12B: `local-gemma4-12b` (Gemma 4 12B (local), `gemma4:12b`) dan Aux-nya `local-gemma4-12b-aux` (Gemma 4 12B (local, aux), `selectable: false`). [Pengaturan lanjutan] masing-masing mendapat URL-nya. Beberapa GPU dipakai melalui satu URL balancer (bila "Tambah model AI lokal" memasangnya di beberapa GPU; `…:11434/v1`), jadi keduanya mendapat URL yang sama (URL berbeda hanya bila Aux berjalan di server tersendiri).
- Dua untuk Qwen3.5 9B: `local-qwen3.5-9b` (Qwen3.5 9B (local), `qwen3.5:9b`) dan Aux-nya `local-qwen3.5-9b-aux` (Qwen3.5 9B (local, aux), `selectable: false`). Untuk GPU 11 sampai 12 GB. Dipakai seperti Gemma 4 12B (dengan `--multi-gpu`, satu URL balancer untuk keduanya).
- Untuk memasangnya di PC ini (atau PC lain di LAN), gunakan "Tambah model AI lokal" di halaman Pengaturan Yaori: model bawaan di satu GPU berjalan di llama-server dari llama.cpp (port 8096, panjang konteks 32768); model di setiap GPU dan kandidat yang bukan bawaan berjalan di Ollama, yang mempertahankan panjang konteks (port 11434, `OLLAMA_CONTEXT_LENGTH`, bawaan 32768). Untuk model lain, tambahkan entri dengan nama model itu di `apiModel`.

### 7.16 Mistral (Mistral Large 4, Mistral Small 4; `provider: mistral`)

- Model-model Mistral AI. Dipanggil di `https://api.mistral.ai/v1/chat/completions`, dengan kunci baris Mistral AI pada "Kunci API" (`MISTRAL_API_KEY`). Mistral adalah perusahaan Prancis; percakapan dikirim ke server Mistral.
- Mistral Large 4 (`apiModel: mistral-large-4`) `effort`: `low` `medium` `high` (bawaan: `medium`). Hanya `reasoning_effort` yang dikirim.
- Mistral Small 4 (`apiModel: mistral-small-2603`) `effort`: `none` `high` (bawaan: `none`). Hanya `reasoning_effort` yang dikirim.
- `enabled` dan `temperature` adalah kesalahan.
- Model ini membaca gambar (`vision: true`). Pencarian web hanya jika Karakter punya kunci API Brave Search, dengan alat yang sama (`web_search`) seperti LLM lokal.
- Dua disertakan: `mistral-large-4` (model Aux-nya `mistral-small-4`, `contextWindowTokens` 1048576) dan `mistral-small-4` (`apiModel: mistral-small-2603`; model Aux-nya sendiri, `contextWindowTokens` 256000); keduanya `maxTokens` 16384.

### 7.17 DeepSeek (DeepSeek V4 Pro, V4.1 Flash; `provider: deepseek`)

- Model-model DeepSeek. Dipanggil di `https://api.deepseek.com/chat/completions`, dengan kunci baris DeepSeek pada "Kunci API" (`DEEPSEEK_API_KEY`). DeepSeek adalah perusahaan Tiongkok; percakapan dikirim ke server DeepSeek.
- DeepSeek V4 Pro (`apiModel: deepseek-v4-pro`) dan DeepSeek V4.1 Flash (`apiModel: deepseek-flash`) `effort`: `none` `low` `high` `max` (bawaan: `high`; `none` tidak bernalar). Hanya `reasoning_effort` yang dikirim.
- `enabled` dan `temperature` adalah kesalahan.
- Flash membaca gambar (`vision: true`); Pro hanya teks. Pencarian web hanya jika Karakter punya kunci API Brave Search, dengan alat yang sama (`web_search`) seperti LLM lokal.
- Dua disertakan: `deepseek-v4-pro` (model Aux-nya `deepseek-flash`) dan `deepseek-flash` (model Aux-nya sendiri), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.18 Moonshot AI (Kimi K3.1 Pro, K3.2 Flash; `provider: moonshot`)

- Model Kimi dari Moonshot AI. Dipanggil di `https://api.moonshot.ai/v1/chat/completions`, dengan kunci baris Moonshot AI Kimi pada "Kunci API" (`MOONSHOT_API_KEY`). Moonshot AI adalah perusahaan Tiongkok; percakapan dikirim ke server Moonshot AI.
- Kimi K3.1 Pro (`apiModel: kimi-k3.1-pro`) selalu bernalar. `effort`: `low` `high` `max` (bawaan: `high`). Hanya `reasoning_effort` yang dikirim.
- Kimi K3.2 Flash (`apiModel: kimi-k3.2-flash`) juga selalu bernalar. `effort`: `low` `medium` `high` `xhigh` `max` (bawaan: `high`). Rentang ini tertulis di `capabilities` entrinya (7.19).
- `enabled` dan `temperature` adalah kesalahan.
- Keduanya dapat membaca gambar (`vision: true`). Pencarian web hanya bila karakter punya kunci API Brave Search, dengan alat yang sama (`web_search`) seperti LLM lokal.
- Dua disertakan: `kimi-k3.1-pro` dan `kimi-k3.2-flash` (masing-masing model Aux-nya sendiri), `maxTokens` 16384, `contextWindowTokens` 1048576.

### 7.19 Apa yang dinyatakan entri model dapat diterimanya (`capabilities`)

- Untuk model baru yang tidak disebut tabel produk (7.1 sampai 7.18), entrinya dapat menyatakan di `capabilities` apa yang diterimanya. Untuk model yang menyatakannya, Detail menawarkan nilai-nilai ini sebagai ganti tabel produk, dan pemeriksaan saat mulai serta permintaan berpegang padanya (nilai di luar itu adalah galat). Kimi K3.2 Flash bawaan (7.18) juga menulis rentangnya dengan cara ini.
- Ditulis sebagai `{ "reasoningEnabled": [true, false], "efforts": ["low", "medium", "high"], "temperature": false, "verbosity": [] }`. Keempatnya ditulis. `effortsWhenDisabled` dan `effortsWhenEnabled` (sebagian dari `efforts`) opsional: tingkat saat penalaran mati atau hidup.
- Hanya yang dikirim permintaan penyedia yang dapat dinyatakan: `reasoningEnabled` untuk `anthropic` dan `sakana`, `temperature: true` untuk `meta`; `verbosity` kosong (`[]`) untuk setiap penyedia. `efforts` dapat dinyatakan untuk semua. `local` dan `router` tidak menerima apa pun (galat).
- `capabilities` dengan bentuk lain (bidang atau tingkat yang tidak dikenal, nilai yang ditulis dua kali, pengaturan yang tidak dapat dinyatakan) adalah galat saat mulai.
- Pembaruan memberi model bawaan produk `capabilities` milik produk (dihapus bila entri produk tidak memilikinya, seperti `pricing`). Model yang Anda tambahkan tetap memakai miliknya sendiri.

## 8. `verbosity`

```json
"verbosity": "medium"
```

Salah satu dari `low` `medium` `high`, **hanya untuk GPT 6 Sol**. Pada model lain mana pun ini adalah galat saat mulai. Dikirim sebagai `"text": { "verbosity": "..." }` dari OpenAI Responses API.

## 9. Model Embedding (`embeddingModels` dan `embedding` setiap model)

Model Embedding yang dipakai untuk mengingat memori jangka panjang dan memori riset. Model ini didaftarkan di `embeddingModels`, dan **setiap model AI menyebut model yang dipakainya dengan `embedding`** (atribut model AI, seperti model Aux-nya). Karakter memakai yang dimiliki model AI-nya, dan tidak menggantinya saat model fallback menjawab. Model yang disebut (dicentang) dipakai apa pun yang terjadi; yang tidak disebut tidak pernah dipakai (terutama demi penagihan). Tidak ada bagian `longMemory` dan `semanticKnowledge` di `settings.json` (bila ada, Karakter tidak bisa mulai).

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

| Field | Arti |
|---|---|
| `id` | Wajib. 1-80 huruf, angka, `.`, `_`, `-`; berbeda-beda dalam daftar |
| `label` | Wajib. Nama yang ditampilkan (1-120 karakter) |
| `provider` | Wajib. `openai` / `google` / `openai-compatible` (server yang kompatibel dengan OpenAI, seperti LLM lokal) / `sparse` (server sparse embedding, kunci kata kunci; server menjawab POST `/embed_sparse`; tanpa `size` atau `dimensions`) / `router` (model Embedding dari router yang kompatibel dengan OpenAI: `baseUrl` adalah URL router, `apiKeyEnv` adalah `ROUTER_API_KEY`; ditulis oleh jendela router; Karakter bertanya ke `<baseUrl>/embeddings` seperti ke server yang kompatibel dengan OpenAI; ini bukan server lokal, jadi bawaan lokal tidak memilihnya) |
| `model` | Wajib. 1-160 karakter |
| `size` | Opsional. Dimensi yang dihasilkan model (ditampilkan; bilangan bulat 1-65536) |
| `dimensions` | Dimensi yang diminta (bilangan bulat 1-65536). Wajib untuk Google Gemini; untuk OpenAI, lokal, dan router hanya dikirim bila ditulis |
| `baseUrl` | URL sampai `/v1` (http atau https). Bawaan openai adalah `https://api.openai.com/v1`. Model lokal menjadi "terdaftar" (bisa dipakai) begitu URL ditulis. Tidak untuk google. Wajib untuk `router` (URL router) |
| `apiKeyEnv` | Bawaan `OPENAI_API_KEY` untuk openai, `GEMINI_API_KEY` untuk google, dan `ROUTER_API_KEY` untuk router (jendela router menulis nama kunci router itu: `ROUTER_2_API_KEY` …). Opsional untuk model lokal |
| `pricing` | Opsional. Dolar AS per 1M token (`usdPer1MTokens`, keluaran 0; "pricing" di bawah), untuk biaya di CSV penggunaan AI Model Activity |
| `recallFloor` | Opsional. Batas bawah pengingatan (0 sampai 1): memori dan pengetahuan dengan kemiripan setidaknya sebesar ini menurut model ini menjadi kandidatnya (mulai dari setengahnya bila tidak ada yang mencapainya). Bila tidak ditulis: 0.22 untuk dense (`openai`, `google`, `openai-compatible`, `router`), 0 untuk `sparse` (skor sparse adalah jumlah hasil kali bobot token yang sama, bukan kemiripan, jadi apa pun di atas 0 adalah kandidat). Model memberi kemiripan dengan cara berbeda, jadi masing-masing punya nilainya sendiri. Bisa juga diubah di layar di sebelah dimensi |
| `dense` | Opsional. Hanya model `sparse` (boolean). Bila `true`, servernya diminta vektor padat (dense) dalam permintaan yang sama; vektor itu disimpan di baris yang sama dengan bobotnya, dan pengingatan menggabungkan daftar bobot dan daftar vektor padat berdasarkan peringkat. Perubahan membuat ulang memori dan pengetahuan. `false` tetap seperti yang ditulis (pembaruan hanya menambahkan yang belum ditulis). Di layar: "Pakai juga vektor padat (dense)" di Pengaturan lanjutan |
| `denseRecallFloor` | Opsional. Hanya model `sparse` (0 sampai 1). Batas bawah daftar dense; 0.22 bila dihilangkan |
| `vision` | Opsional. Hanya model `google` atau `openai-compatible` (true atau false). Jika `true`, model juga membuat vektor dari gambar yang diingat Character (PNG yang ditempel di obrolannya); vektor itu berada di ruang yang sama dengan kata, sehingga gambar bisa ditemukan dari apa yang ditampilkannya. Hanya kata jika tidak ditulis |
| `visionLimits` | Opsional, hanya dengan `vision` `true`. Gambar terbesar yang diberikan ke model (ditulis seperti di bawah "visionLimits"; model Google hanya dibatasi `maxBytes`). Gambar yang lebih besar diperkecil utuh, dengan bentuk tetap, sebelum dikirim. Dua model Google yang disertakan memiliki `maxBytes` 14000000, dua model Qwen3-VL-Embedding `patchSide` 32 dan `maxPatches` 1800 (gambar terbesar model itu) |
| `inputFormat` | Opsional. Hanya model `openai-compatible`. `qwen3-vl-embedding`: setiap teks dan setiap gambar dikirim dalam bentuk khas Qwen3-VL-Embedding (templat obrolannya dengan instruksi "Represent the user's input."), karena llama-server dari llama.cpp memberikan apa yang dikirim kepada model apa adanya. Gambar dikirim sebagai objek bagian-bagian dengan PNG sebagai data URL (`{"content": [...]}`), satu vektor per gambar. Tanpa ini, teks dikirim apa adanya |

Daftar bawaan (`embeddingModels`) menawarkan model-model berikut untuk dipilih: OpenAI text-embedding-3-small, OpenAI text-embedding-3-large, Google gemini-embedding-2, Qwen3-Embedding 0.6B, Qwen3-Embedding 4B, Qwen3-Embedding 8B, BGE-M3 sparse, Qwen3-VL-Embedding 2B, Qwen3-VL-Embedding 8B. Pertama, yang berikut: OpenAI `text-embedding-3-small` (1536) dan `text-embedding-3-large` (3072), Google `gemini-embedding-2` dengan 1536 dan 3072 dimensi, serta Qwen3-Embedding lokal 0.6B (1024), 4B (2560), dan 8B (4096) (nama model Ollama; tidak bisa dipakai sampai `baseUrl` ditulis. Untuk menjalankannya dengan Ollama di PC ini, pasang di "Embedding" pada "Tambah model AI lokal" di halaman Pengaturan (memasang Ollama, mengunduh model, memeriksa URL `http://127.0.0.1:11434/v1` dan mengaturnya). Dengan Ollama di PC lain di LAN: "Dipakai dari Yaori di PC lain" di jendela PC itu, [Periksa koneksi] dengan alamatnya di [Server lokal / PC lain] pada "Tambah model AI lokal" di PC Yaori, dan `baseUrl` adalah `http://<that PC's address>:11434/v1`). LLM lokal bisa ditambahkan berapa pun banyaknya. Dimensi (`dimensions`) model lokal juga bisa dimasukkan di layar. Batas bawah (`recallFloor`) dibawa dengan nilai 0.22 untuk semuanya. Selain itu ada `{"id": "bge-m3-sparse", "label": "BGE-M3 sparse", "provider": "sparse", "model": "bge-m3", "recallFloor": 0}` (kunci kata kunci; bisa dipakai begitu `baseUrl` server yang Anda siapkan ditulis; BGE-M3 di "Embedding" pada "Tambah model AI lokal" memasangnya di PC ini (layar itu menjalankan `setup-bge-m3-sparse`); tidak pernah menjadi bawaan, hanya dipakai bila dicentang; ia juga dibawa dengan `"dense": true, "denseRecallFloor": 0.22`, memakai bobot sparse BGE-M3 dan vektor padatnya dari komputasi yang sama (ColBERT tidak dipakai); `recallFloor` model `sparse` bernilai 0 bila tidak ditulis). Entri lokal Qwen3-VL-Embedding, 2B (`qwen3-vl-embedding-2b`, 2048) dan 8B (`qwen3-vl-embedding-8b`, 4096) (ambang 0,22), disertakan dengan `"vision": true` dan `"inputFormat": "qwen3-vl-embedding"` (gambar dan kata dalam satu ruang). Keduanya berjalan di llama-server dari llama.cpp, bukan di Ollama, dan belum bisa dipakai sampai `baseUrl` ditulis: "Embedding gambar (Qwen3-VL-Embedding)" di bagian "Embedding" pada "Tambah model AI lokal" memasang salah satunya di PC ini (mengunduh llama.cpp (versinya: "Versi GPU dan versi CPU" di panduan pengguna), serta GGUF dan bagian visual model, sekitar 2,7 GB untuk 2B dan 9,2 GB untuk 8B, menjalankan server di `http://127.0.0.1:8095/v1`, yang sejak itu dijalankan start-all, dan menyetelnya).

**`embedding` setiap model AI**: array ID dari daftar (masing-masing sekali). Bila ada beberapa, masing-masing membuat vektornya sendiri dan pengingatan mencari dengan semuanya sekaligus (ditemukan oleh salah satu, diingat; waktu dan biaya bertambah sesuai jumlahnya). Hasil model-model itu (masing-masing dipotong oleh batas bawahnya sendiri) dan hasil pencarian kata kunci (BM25) digabungkan berdasarkan peringkat (RRF), bukan kemiripan. `[]` tidak memakai satu pun (hanya pencarian teks). **Tanpanya, bawaannya**:

1. model 1536 dimensi dari perusahaan yang sama (model AI OpenAI: `openai-3-small`; model AI Google: `gemini-1536`; model AI dari router: model Embedding router yang diketahui berdimensi 1536 (`dimensions`, atau bila tidak ada `size`, bernilai 1536; yang pertama di daftar))
2. bila tidak ada, LLM lokal yang terdaftar (entri lokal dengan `baseUrl`; yang pertama di daftar)
3. bila tidak ada, model 1536 dimensi dari perusahaan yang kunci API-nya terdaftar (OpenAI, lalu Google)

Bawaan tidak disimpan, melainkan ditentukan saat dipakai. Selama belum ada, hanya pencarian teks yang dipakai, dan kunci yang disimpan kemudian langsung dipakai. Anthropic, Sakana, xAI, dan Meta tidak memiliki model Embedding di sini (bawaannya 2 atau 3).

Vektor disimpan per jenis, model, dan dimensi yang diminta: model lain membiarkan vektor sebelumnya, dan kembali ke model lama tidak membuat apa pun lagi. Setelah perubahan, vektor model baru dibuat secara bergiliran. Biasanya model dipilih di bagian bawah Pengaturan lanjutan pada "Edit" Karakter di Akane Chat ("Model Embedding": "Pakai bawaan", atau bila tidak dicentang, kotak centang daftar dan pendaftaran LLM lokal).

**Kegagalan Embedding**: bila embedding gagal meski kunci API sudah diatur (kunci tidak valid, batas, gangguan layanan), `[ERROR] [Embedding] ...` dicatat di log (hanya 4 karakter terakhir kunci; kegagalan yang sama paling banyak sekali per jam). Sementara itu pencarian memori berlanjut dengan pencarian teks. Tidak pernah beralih ke model lain. Model yang tidak menjawab dalam 5 menit ditinggalkan dan dianggap gagal.

## 10. Tabel ringkas per penyedia

| Penyedia / model | temperature | reasoning.enabled | reasoning.effort | verbosity |
|---|---|---|---|---|
| GPT 6 Sol | hanya saat mati | dipakai | none/low/medium/high/xhigh/max | low/medium/high |
| GPT 6.1 Sol | galat | false adalah galat | low/medium/high/xhigh/max | galat |
| OpenAI lainnya | tidak dikirim | tidak dipakai | bergantung pada API | galat |
| Claude Opus 5.6, Sonnet 5.6, Opus 5.5 | galat | false adalah galat | low/medium/high/xhigh/max | galat |
| Claude Sonnet 5.5 | galat | dipakai | low/medium/high/xhigh/max (low/medium/high bila false) | galat |
| Claude Fable 5.2, Fable 5.1, Fable 5 | galat | false adalah galat | low/medium/high/xhigh/max | galat |
| Claude Opus 5 | galat | false tidak dengan xhigh/max | low/medium/high/xhigh/max | galat |
| Claude Haiku 4.5 (tidak ada di models.json bawaan) | tidak dikirim | true adalah galat | galat (tanpa effort) | galat |
| Anthropic lainnya | tidak dikirim | dikirim sebagai thinking.type | bergantung pada API | galat |
| Fugu (setiap model) | tidak dikirim | galat | high/xhigh/max | galat |
| Namazu | tidak dikirim | chat_template_kwargs.thinking | galat (tanpa effort) | galat |
| Gemini | tidak dikirim (Gemini 4: galat) | galat | per model (7.9; dihilangkan: bawaan) | galat |
| Meta (Muse Spark) | dikirim | tidak dipakai | bergantung pada API (Responses: tanpa none, max hanya 1.3) | galat |
| Grok 4.3 | galat | galat | none/low/medium/high/xhigh | galat |
| Grok 4.7 | galat | galat | low/medium/high/xhigh | galat |
| Mistral Large 4 | galat | galat | low/medium/high | galat |
| Mistral Small 4 | galat | galat | none/high | galat |
| DeepSeek V4 Pro | galat | galat | none/low/high/max | galat |
| DeepSeek V4.1 Flash | galat | galat | none/low/high/max | galat |
| Kimi K3.1 Pro | galat | galat | low/high/max | galat |
| Kimi K3.2 Flash | galat | galat | low/medium/high/xhigh/max | galat |
| Claude Haiku 5.5 | galat | false adalah galat | low/medium/high/xhigh/max | galat |
| Gemini 4 Carbon | galat | galat | low/medium/high | galat |
| Muse Wonder, Muse Ember | galat | galat | minimal sampai max (tanpa none) | galat |
| Gemini 4 Hydrogen | galat | galat | low/medium/high/xhigh | galat |
| Gemini 4 Neon | galat | galat | low/medium/high/xhigh | galat |
| Gemini Helium | galat | galat | minimal/low/medium/high/xhigh | galat |

## 11. Templat

### 11.1 Model percakapan tanpa reasoning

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

### 11.2 Model dengan reasoning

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

Gunakan hanya nilai `effort` yang diterima model.

## 12. Menambahkan model baru

1. Pilih penyedia (salah satu dari delapan di bagian 3.).
2. Periksa ID model API resmi di daftar model penyedia.
3. Pilih `id` yang unik untuk Yaori.
4. Tulis ID resmi API di `apiModel`.
5. Tulis model Aux, yaitu model ringan dari penyedia yang sama (atau model itu sendiri), di `auxModel`.
6. Pilih variabel kunci API (dengan nama standar, kunci API yang dimasukkan di "Kunci API" pada Akane Chat yang dipakai).
7. Atur `maxTokens` ke keluaran maksimum model dan `contextWindowTokens` ke jendela konteks sebenarnya.
8. Periksa nilai reasoning mana yang diterimanya. Untuk percakapan sehari-hari, jangan menaikkannya lebih dari yang diperlukan.
9. Cantumkan model `fallback` secara eksplisit.
10. `selectable: true` hanya bila Karakter boleh memilihnya; `defaultCharacterModel: true` untuk menjadikannya model awal Karakter baru.
11. Masukkan definisi yang sama ke `config\models.json` milik Karakter yang memakainya dan milik IC-Source.
12. Jalankan ulang Karakter-Karakter itu dan periksa `console.txt` serta "Galat terbaru" untuk melihat galat.
13. Di AI Model Activity, periksa model yang benar-benar dipakai, fallback, dan waktu respons.

## 13. Kesalahan umum

### 13.1 Mengira `id` dan `apiModel` sama

Keduanya tidak sama. `id` adalah nama milik Yaori sendiri; `apiModel` adalah nama resmi API.

### 13.2 Menulis jendela konteks di `maxTokens`

Bukan. `maxTokens` adalah batas keluaran; `contextWindowTokens` adalah batas masukan dan keluaran bersama-sama.

### 13.3 Mengharapkan fallback dari fallback dipakai

Tidak dipakai. Fallback hanya satu tingkat yang ditulis di model pertama. `auxModel` juga satu tingkat.

### 13.4 Menulis model dari penyedia lain di `auxModel`

Itu galat. `auxModel` harus model dari penyedia yang sama.

### 13.5 Mengharapkan `selectable: false` mematikan model

Tidak. Itu hanya mengeluarkannya dari pilihan; model tetap bisa menjadi tujuan fallback atau `auxModel`. Untuk menghentikannya sepenuhnya, gunakan `disabledProviders`.

### 13.6 Mengharapkan ketujuh nilai `reasoning.effort` berfungsi di mana saja

Tidak. Nilai bersama adalah superset; periksa batasan setiap model di bagian 7.

### 13.7 Mengharapkan `none` mematikan proses berpikir Gemini

Tidak. `none` tidak bisa ditulis untuk Gemini: Karakter tidak bisa mulai dengannya. Lihat 7.9 untuk nilai yang bisa ditulis.

### 13.8 Hanya mengedit `models.json` milik IC-Source

Karakter yang sudah ada tidak berubah. Karakter memakai `config\models.json` di foldernya sendiri.

### 13.9 Menulis `thinkingLevel` atau `together`

Keduanya tidak diterima; keduanya adalah galat saat mulai. Alat pembaruan tidak memperbaikinya; hapus secara manual.

## 14. Yang tidak diatur oleh `models.json`

- model AI yang dipakai Karakter (`model` di Kartu Karakter, dipilih di “Tambah Karakter”, Heaven's Door, atau editor Akane Chat)
- "Model AI bawaan" (pengaturan Akane Chat, disimpan sebagai `defaultModel` di `config\settings.json`; dipakai sebagai gantinya bila model AI milik Karakter tidak memiliki kunci API atau penyedianya dimatikan)
- pencarian web aktif/nonaktif (pengaturan Kartu Karakter)
- pengaturan kognisi seperti jumlah item Active Context, serta manusia / prostetik / android (Kartu Karakter)
- URL API percakapan, atau penyedia yang tidak dikenal

## 15. Cara memikirkannya dalam praktik

`models.json` bukan sekadar daftar model, melainkan **tabel rute model** setiap Karakter. Enam field yang paling penting:

```text
apiModel
auxModel
apiKeyEnv
fallback
contextWindowTokens
reasoning
```

Untuk model baru, periksa dulu bahwa percakapan biasa berjalan dengan reasoning kosong, lalu naikkan reasoning hanya bila perlu; dengan begitu masalah lebih mudah dipisahkan.

Untuk percakapan sehari-hari, reasoning tertinggi tidak selalu yang terbaik. Satu giliran memanggil model beberapa kali (SpeechIntent → ucapan, ...), sehingga waktu berpikir setiap panggilan bertambah sepanjang percakapan. Tugas internal yang ringan diserahkan ke `auxModel`, jadi model yang cepat adalah pilihan yang baik di sana.

## 16. Referensi nilai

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

## 17. Penutup

"Bisa diatur" dalam manual ini membedakan tiga tingkat:

1. **Apakah Yaori menerimanya di `models.json`** (pemeriksaan saat mulai)
2. **Apakah Yaori benar-benar memasukkannya ke permintaan API** (cara pengiriman ke setiap penyedia)
3. **Apakah penyedia / model menerima nilainya** (spesifikasi API itu sendiri)

Saat menambah atau mengubah model, memisahkan ketiga hal ini membuat kesalahan pengaturan lebih mudah dipisahkan.

## 18. Model pembuat gambar (`imageModels`)

Model pembuat gambar yang bisa diminta Karakter untuk membuat gambar dari dalam ujarannya ("Gambar PNG" di Panduan Pengguna). Daftar yang terpisah dari model percakapan (`models`), dan **opsional**. models.json bawaan berisi 23 entri dari OpenAI, Google, xAI, dan Meta (tabel di bawah). Karakter memilih salah satunya sebagai "Model gambar" di editor Heaven's Door atau saat pembuatan di Gold Experience, di Pengaturan lanjutan model AI (baris setelah model Embedding) (`imageModel` di kartu; dengan "(tidak dipilih)" ia tidak membuat gambar). Bawaan untuk Karakter baru adalah entri **pertama** di daftar ini yang `provider`-nya sama dengan `provider` model AI-nya (daftar bawaan menaruh yang terbaru lebih dulu; saat menambah entri, taruh yang ingin dijadikan bawaan paling depan). Bila tidak ada entri dengan `provider` itu (Anthropic, Sakana), atau tidak ada yang ditawarkan karena tidak ada kunci, tidak ada yang dipilih. Model gambar yang dipilih di Pengaturan lanjutan pada pengaturan Akane Chat masuk ke `defaultImageModel` di `config/settings.json` milik IC-Source, dan Karakter baru dimulai dengannya (juga diberikan lewat "Terapkan ke semua Karakter"). ID terpilih yang tidak ada di daftar ini adalah galat saat mulai bagi Karakter itu.

```json
"imageModels": [
  { "id": "img-local", "label": "Local SD", "provider": "local", "model": "sd", "baseUrl": "http://127.0.0.1:8070/v1", "size": "768x768" },
  { "id": "img-gpt", "label": "GPT Image", "provider": "openai", "model": "gpt-image-1" },
  { "id": "img-gemini", "label": "Gemini image", "provider": "google", "model": "gemini-2.5-flash-image" }
]
```

| Field | Wajib | Tipe / rentang | Bawaan |
|---|---|---|---|
| `id` | ya | huruf, angka, `.` `_` `-`, 1–80 karakter, unik (ruang namanya sendiri, terpisah dari `id` model percakapan) | — |
| `label` | ya | 1–120 karakter (nama yang ditampilkan di layar) | — |
| `provider` | ya | `openai` / `google` / `xai` / `meta` / `local` / `router` (model gambar dari router yang kompatibel dengan OpenAI; ditulis oleh jendela router) | — |
| `model` | ya | 1–160 karakter; nama model yang dikirim ke layanan | — |
| `apiKeyEnv` | tidak | `^[A-Z][A-Z0-9_]{1,79}$`; untuk local dikirim sebagai token Bearer hanya bila ditulis | openai `OPENAI_API_KEY`, google `GEMINI_API_KEY`, xai `XAI_API_KEY`, meta `META_API_KEY`, router `ROUTER_API_KEY`, local tidak ada |
| `baseUrl` | wajib untuk local dan router, tidak diizinkan untuk google | URL `/v1` yang kompatibel dengan OpenAI (http atau https; `/` di akhir dibuang) | openai `https://api.openai.com/v1`, xai `https://api.x.ai/v1`, meta `https://api.meta.ai/v1` |
| `size` | tidak | `WIDTHxHEIGHT` (masing-masing 64–2048, mis. `1024x1024`; dalam luas `bestSize` bila diatur, masing-masing 64–4096) | `1024x1024` |
| `bestSize` | tidak (hanya `local`) | `WIDTHxHEIGHT` (masing-masing 64–4096): ukuran terbaik bagi modelnya (yang dilaporkan server gambar di `/health`, diisi oleh "Periksa koneksi" di layar pengaturan; boleh ditulis manual). Ukuran terbesar yang digambar; layar pengaturan tidak menawarkan yang lebih besar | tidak ada (setiap sisi hingga 2048) |
| `promptStyle` | tidak | `danbooru-tags` (membaca tag Danbooru berbahasa Inggris) atau `tags-and-text` (tag dan kalimat); Karakter menulis deskripsi gambar dengan cara itu (untuk model katalog server gambar, "Periksa koneksi" mengisinya) | (tidak ada: kalimat) |
| `comment` | tidak | Kapan model dipakai ("untuk gambar bergaya anime", "untuk foto", dan sejenisnya). Satu baris, paling banyak 200 karakter. Saat Karakter menggambar, ia memilih di antara model gambar dan fallback gambar milik model AI-nya berdasarkan ini (ditulis di [Pengaturan lanjutan] model gambar) | (tidak ada: dipilih berdasarkan nama model) |
| `moderation` | no (`openai` and `meta` only) | `auto` (the standard filtering) or `low` (less restrictive filtering), sent as it is as the `moderation` of the service's Images API (for drawing and for drawing from reference images). With `low` the service still checks the prompt and the picture against its usage policies (it does not turn the filtering off) | (none: not sent; the service's own, `auto`) |
| `timeoutSeconds` | tidak | bilangan bulat 1 atau lebih, tanpa batas atas; waktu tunggu terlama untuk satu gambar | 1800 (local: 7200) |
| `pricing` | tidak | dolar AS per 1M token (`usdPer1MTokens`: teks masuk, gambar keluar; "pricing" di bawah), untuk biaya di CSV penggunaan AI Model Activity (tidak untuk xAI dan Meta, yang harganya per gambar) | tidak ada (tanpa biaya) |
| `referenceStrength` | tidak (hanya `local`) | di atas 0, paling banyak 1: seberapa banyak gambar referensi yang ditimpa digambar ulang (`strength` server gambar; tidak untuk model cloud) | tidak ada (0.7 milik server gambar) |
| `drawing` | tidak (hanya `local`) | cara menggambar (bagian server gambar di [Pengaturan lanjutan] model AI): `steps` (1–150), `cfgScale` (0–30), `seed` (bilangan bulat, 0 atau lebih; bila tidak ada: gambar berbeda setiap kali), `negativePrompt` (panjang berapa pun). Masing-masing opsional; bila tidak ada: milik server gambar. [🎨] di chat mengubahnya untuk satu gambar | tidak ada |

The 23 entries in the shipped models.json (the names were checked against each company's official documentation on 2026-11-07, and Meta's Muse Image 2 on 2026-12-17):

| ID | Label | provider | Nama model yang dikirim |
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

Semuanya memiliki `size` `1024x1024` dan `timeoutSeconds` 1800. Seperti model percakapan, **hanya entri yang kunci API-nya ada di `.env` (atau lingkungan) yang ditawarkan** (penyedia di `disabledProviders` tidak; model lokal memerlukan `baseUrl`-nya).

Cara pemanggilannya (`src/image-generation.ts`):
- `openai` dan `local`: `POST {baseUrl}/images/generations` (bentuk Images API OpenAI: `model`, `prompt`, `n: 1`, `size`; `output_format: "png"`; model lokal juga mendapat `response_format: "b64_json"`). `data[0].b64_json` dari jawaban diambil sebagai PNG.
- An entry with `moderation` (in the shipped file, the 7 "moderation low" entries of OpenAI's GPT Image): the Images API request carries it as it is (`/images/generations` and `/images/edits`). No service offers an uncensored version of its image models; the only less restrictive filtering their official documentation gives is the `moderation: "low"` of OpenAI's GPT Image (checked on 2026-12-18).
- `google`: Interactions API (`POST https://generativelanguage.googleapis.com/v1beta/interactions`, `response_format: { type: "image", mime_type: "image/png", aspect_ratio, image_size }`, header `x-goog-api-key`). `output_image.data` dari jawaban diambil sebagai PNG. `size` dikirim sebagai rasio aspek (yang terdekat dari 1:1, 3:2, 2:3, 16:9, 9:16, 4:3, 3:4, dan seterusnya) dan resolusi (`1K` untuk sisi panjang hingga 1024, `2K` di atasnya).
- `xai`: `POST {baseUrl}/images/generations` (`model`, `prompt`, `n: 1`, `aspect_ratio`, `resolution` (`1k`/`2k`), `response_format: "b64_json"`). xAI menjawab dengan JPEG, yang didekode sendiri oleh produk menjadi PNG (`src/jpeg-image.ts`).
- `meta`: `POST {baseUrl}/images/generations` at `https://api.meta.ai/v1` with `META_API_KEY` (the shape of OpenAI's Images API: `model`, `prompt`, `n: 1`, `size`, `output_format: "png"`; Meta uses the aspect ratio of `size`). The answer's `data[0].b64_json` is taken as the PNG.
- `router`: `POST {baseUrl}/images/generations` milik OpenAI (`/images/edits` dengan gambar referensi) di `baseUrl` entri, yaitu URL router, dengan kunci router itu (`apiKeyEnv` entri; `ROUTER_API_KEY` untuk router pertama). Model gambar GPT dari OpenAI (nama yang mengandung `gpt-image` atau `chatgpt-image`, juga setelah awalan seperti `openai/gpt-image-2`) mendapat `output_format: "png"`, model lain mana pun `response_format: "b64_json"` (diminta menjawab dalam base64; gambar yang dijawab sebagai tautan tidak dibaca). Tanpa `bestSize`, `referenceStrength`, atau `drawing`. Diperiksa dan disimpan di jendela router (Panduan Pengguna, "Router yang kompatibel dengan OpenAI").
- Gambar referensi (yang diberikan ke Karakter khusus pembuat gambar, dan yang diberikan oleh Karakter; hingga 3, PNG atau JPEG): `openai` dan `local` `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; `openai` dengan `size` `auto`, `local` tanpa `size`: server gambar menggambar dalam bentuk gambar pertama). `google`: setelah teks `input`, `{ type: "image", mime_type, data }` per gambar, tanpa `aspect_ratio` (bentuk gambar pertama). `xai`: `POST {baseUrl}/images/edits` (`image: { type: "image_url", url }` untuk satu, `images` untuk lebih; tanpa `aspect_ratio`). `meta`: `POST {baseUrl}/images/edits` (JSON, `images: [{ image_url: <data URL> }]`; no `size` when none is set: the first picture's shape).
- Jawaban yang bukan PNG maupun JPEG, JPEG yang tidak bisa dibaca, waktu tunggu melebihi `timeoutSeconds` (untuk server gambar lokal, bila tidak ada kemajuan selama itu; waktu tunggu di antreannya tidak dihitung dan gambar yang langkahnya masih berjalan tidak dipotong; server yang berhenti atau tidak bisa dijangkau mengakhiri panggilan tanpa menunggu selama itu), dan galat HTTP adalah kegagalan gambar itu (ujaran disampaikan tanpanya dan log proses mendapat `image.failed`; tidak ada model lain yang dicoba). Kunci API dibaca dari `.env` dengan urutan yang sama seperti model percakapan (`apiKeyEnv`).
- PNG yang dihasilkan membawa catatan bahwa gambar itu dibuat oleh model gambar (tEXt `Software` dan `Comment`).

Memasang server gambar lokal dijelaskan di "Menyiapkan server lokal" pada Panduan Pengguna ("Tambah model AI lokal"). Server yang sudah dipasang didaftarkan di Yaori, seperti LLM lokal lainnya, di **Pengaturan lanjutan model AI** (Pengaturan lanjutan di pengaturan menulis berkas IC-Source ini; "Edit" Karakter dan Heaven's Door menulis permintaan yang diterapkan saat Karakter itu mulai berikutnya). Di bawah model Embedding, "Server gambar (lokal)": ketik URL (`http://<server>:8070/v1`) lalu tekan Periksa koneksi, yang mengisi nama model (ukurannya diketik, hingga ukuran terbaik bagi model, `bestSize`). Menulis entri `local` ke berkas ini secara manual juga bisa. URL server gambar di PC yang memakai load balancer adalah `http://<server>:11434/yaori-images/v1` (melalui load balancer); [Periksa koneksi] di "Tambah model AI lokal" memasukkan URL yang sesuai untuk PC itu.

## pricing

`pricing` adalah milik produk (pengguna tidak mengeditnya). Pembaruan mengatur `pricing` pada entri models.json terpasang dengan ID yang sama menjadi milik produk (bagian lain entri tetap milik pengguna). Daftar harga bawaan diakhiri dengan periode berharga tanpa akhir (promosi saja tidak menyisakan harga begitu berakhir; sebuah tes mengawasinya). Harga yang semua periodenya sudah berakhir menampilkan harga terakhirnya di menu tarik-turun.

Harga yang ditampilkan di menu tarik-turun model AI. Tulis salah satu atau keduanya (nama lain apa pun menghentikan proses mulai).

- `usdPer1MTokens`: bayar sesuai pemakaian, dolar AS per 1M token. Array periode (1 sampai 8). Setiap periode memiliki `input` dan `output` (angka 0 atau lebih; keduanya atau tidak sama sekali) dan `until` (kapan periode berakhir; ISO 8601). Hanya periode terakhir yang tidak memiliki `until`. Periode pertama yang mencakup saat ini yang ditampilkan. Periode tanpa `input` dan `output` tidak menampilkan harga (mis. promosi yang ditagih dengan harga model dasarnya).
- `subscriptionUsdPerMonth`: tarif tetap (langganan), rentang bulanan `[least, most]` (dolar AS, least ≤ most).
- `usdPerImage` (model gambar): harga per gambar, `[least, most]` dolar AS (bergantung kualitas; mis. xAI Grok Imagine Image 2.0: `[0.04, 0.06]`).

Contoh: `"pricing": { "usdPer1MTokens": [{ "input": 0.95, "output": 4, "until": "2026-12-01T01:00:00Z" }, { "input": 1.9, "output": 6 }] }`

Menu tarik-turun menampilkan "nama - Masukan $x / Keluaran $y" (bayar sesuai pemakaian) atau "nama - Bulanan $a – $b" (tarif tetap); model tanpa harga menampilkan "nama - Harga tidak diketahui", model router dan model lokal hanya namanya (dua kontrak Sakana "nama - Bayar sesuai pemakaian", "nama - Langganan bulanan"). `imageModels` dan `embeddingModels` juga menerima `pricing` (hanya `usdPer1MTokens`): tidak ditampilkan di menu tarik-turun, dipakai untuk `paygCostUsd` di CSV penggunaan AI Model Activity (model bertarif tetap dihargai seperti model bayar sesuai pemakaian dengan pembuat dan nama yang sama).

## visionLimits

Gambar terbesar yang diberikan kepada model yang melihat gambar (`vision: true`). Gambar yang lebih besar diperkecil seluruhnya dengan mempertahankan bentuknya (tidak pernah dipotong; dengan rata-rata luas, sehingga garis tipis dan huruf kecil tetap terlihat). Gambar yang berada dalam batas diberikan sebagai byte yang dikirim. Tulis satu atau lebih.

- `maxSide`: sisi terpanjang (piksel, 64 sampai 65535).
- `patchSide` dan `maxPatches`: jumlah terbanyak persegi berukuran `patchSide` piksel yang menutupi gambar (⌈width/patchSide⌉ × ⌈height/patchSide⌉). Ditulis bersama (1 sampai 1024, 1 sampai 10000000).
- `maxBytes`: jumlah byte terbanyak berkas PNG (65536 sampai 1000000000). Bila pembuat membatasi teks base64, tulis 3/4 darinya.

Nilai bawaan (diperiksa di dokumentasi setiap pembuat pada 2026-11-14): Anthropic `{maxSide: 2576, patchSide: 28, maxPatches: 4784, maxBytes: 7500000}` (Claude Opus 4.6, Opus 4.5, dan Sonnet 4.6, dengan resolusi standar, `{maxSide: 1568, patchSide: 28, maxPatches: 1568, maxBytes: 7500000}`), OpenAI `{maxSide: 65535, patchSide: 32, maxPatches: 30000}` (GPT 5.5 `{maxSide: 6000, patchSide: 32, maxPatches: 10000}`), Google `{maxSide: 3072, maxBytes: 14000000}`, xAI `{maxBytes: 20971520}`, local `{maxSide: 2048}`.
