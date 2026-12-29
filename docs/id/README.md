# Yaori (nama sementara)

🌐 [yaori.ai](https://yaori.ai/id/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · Bahasa Indonesia · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

Karakter AI yang menyimpan ingatannya, berjalan di perangkat Anda sendiri dengan AI cloud atau LLM lokal.

**Yaori adalah perangkat lunak untuk membuat Karakter AI yang terus menyimpan ingatannya, dan untuk terus bercakap-cakap dengan mereka.**
Yaori berjalan di perangkat Anda sendiri, dan ingatan serta kepribadian Karakter tetap ada di tangan Anda. Penggunaan nonkomersial gratis, dan kode sumbernya juga dibuka untuk umum.

Karakter Yaori melanjutkan percakapan berikutnya sambil tetap mengingat apa yang dibicarakan, apa yang diselidiki, dan apa yang dipikirkannya sendiri.

## Fitur

- **Tidak lupa**: Karakter terus menyimpan ingatan lintas chat (memori jangka pendek, memori jangka panjang, dan pengetahuan yang dipelajari).
- **Berpikir dan bertindak sendiri**: Karakter menyelidiki sendiri dan memutuskan sendiri apa yang akan dilakukan selanjutnya.
- **Berjalan di perangkat Anda sendiri**: Tanpa instalasi. Cukup ekstrak ZIP lalu jalankan.
- **AI bisa dipilih**: Kunci API dari berbagai perusahaan, router yang kompatibel dengan OpenAI, dan LLM lokal bisa dipakai. Meski model AI diganti, ingatan dan kepribadian Karakter tetap berlanjut.
- **Berdua maupun dalam grup**: Anda bisa berbicara bersama beberapa Karakter.
- **Dari SillyTavern dan RisuAI**: Karakter dan chat yang Anda pakai bisa disalin.
- **Bahasa bisa ditambah**: 20 bahasa disertakan dan berganti secara otomatis (termasuk bahasa yang ditulis dari kanan ke kiri seperti bahasa Arab). Bahasa lain pun, jika didukung oleh AI yang Anda pakai, AI tersebut akan menerjemahkan layarnya dalam beberapa menit. Soal cara memakainya, Concierge akan menjawab dalam bahasa Anda.

## Yang Anda butuhkan ( Persyaratan sistem )

- Perangkat: Windows, Linux, macOS
- Memori: 8 GB atau lebih (16 GB atau lebih jika memakai AI lokal)
- SSD / HDD: minimal 1 GB ruang kosong (jika memakai AI lokal, ruang kosong tiga kali bobot model)
- AI: salah satu dari ini
  - Kunci API untuk AI cloud
  - GPU / NPU yang dapat memakai memori 10 GB atau lebih (AI lokal)

**Disarankan**

- Memori: 32 GB atau lebih
- SSD: 1 TB atau lebih
- AI cloud: kunci API dari dua perusahaan atau lebih (percakapan tetap berlanjut walau salah satunya berhenti)
- AI lokal: GPU / NPU 24 GB atau lebih

## Cara memulai

1. Jalankan dengan start-all di folder tempat ZIP diekstrak.

   - Windows: klik dua kali `start-all.cmd`
   - Linux: jalankan dengan `./start-all.sh` (atau `sh start-all.sh`), lalu buka <http://127.0.0.1:8010/> di browser
   - macOS: di Terminal, jalankan `./start-all.sh` (atau `sh start-all.sh`) di folder ini (browser terbuka sendiri)
   - Tidak ada yang diinstal. Karena disusun dengan path relatif, seluruh folder hasil ekstrak bisa dipindahkan, disalin, atau dicadangkan.
   - Perhatikan bahwa jika dipindahkan ke folder bersama, kunci API serta informasi dan ingatan Karakter dan lainnya juga ikut terbagi.

2. Ikuti petunjuk di layar untuk memasukkan kunci API, atau siapkan LLM lokal.
   Anda juga bisa menyalin Karakter dan lainnya dari SillyTavern atau RisuAI.

3. Beberapa detik kemudian Concierge dan Kepala Pelayan muncul. Keduanya tahu cara memakainya, jadi tanyakan saja dan mereka akan menjelaskannya.

4. Tablet Windows bisa menjalankan Yaori secara langsung. Anda juga bisa berbicara dari Android atau iPhone / iPad (saat ini masih perlu perangkat terpisah yang menjalankan Yaori di LAN rumah yang sama, tetapi kami merencanakan agar Android dan iPhone / iPad bisa dipakai sendiri pada pembaruan besar berikutnya). Akses bisa diizinkan di pengaturan.

## Cara kerja (untuk pengembang)

Di Yaori, setiap Karakter berjalan sebagai satu aplikasi yang mandiri. Kami menyebutnya **Independent Character**.

- Saat Anda membuat Karakter, satu Independent Character baru dibuat dan mulai berjalan sebagai proses yang mandiri.
- Ingatan dan kepribadiannya disimpan di folder milik Karakter itu sendiri.
- Karakter dan Akane Chat berjalan sebagai aplikasi yang terpisah.
- Karena Karakter dipisahkan dari tempat berbicara, input dan output selain chat (SNS, papan diskusi, percakapan suara, dan kelak input pancaindra serta tubuh prostetik) juga bisa ditambahkan tanpa mengubah Karakter itu sendiri.

Di v0.8, keseluruhan sistem yang sebelumnya satu proses dipisah menjadi Karakter dan bagian lainnya, dengan susunan berikut.

| Komponen | Peran |
|---|---|
| Karakter (Independent Character) | Karakter itu sendiri. Satu proses untuk setiap Karakter |
| Akane Chat | Aplikasi chat yang disertakan. Salah satu tempat berbicara dengan Karakter, sejajar dengan SNS dan papan diskusi. Juga menjadi pintu masuk untuk membuka pembaruan aplikasi dan pengaturan |
| Pengaturan dan pemeliharaan | Pengaturan, pemeriksaan keadaan Karakter |
| Migrasi data | Penyalinan dari SillyTavern dan RisuAI |
| AI Model Activity | Menampilkan penggunaan model AI oleh setiap Karakter (selain model untuk percakapan, juga model Embedding dan model gambar) |
| Menjalankan dan memperbarui | Menjalankan dan menghentikan, serta menerapkan pembaruan |

## Ringkasan Panduan Pengguna

Semua cara memakainya ada di [Panduan Pengguna](USER-GUIDE.md). Di sini hanya dirangkum bab mana membahas apa.

- [Komponen](USER-GUIDE.md#1-komponen): port bawaan setiap komponen dan susunan folder. Susunan portabel yang tidak memakai installer maupun registry.
- [Mulai memakai](USER-GUIDE.md#3-mulai-memakai): pengaturan kunci API, router yang kompatibel dengan OpenAI, dan LLM lokal. Model AI bawaan, serta fallback saat terjadi galat.
- [Menjalankan dan menghentikan](USER-GUIDE.md#4-menjalankan-dan-menghentikan): `start-all` dan `stop-all`. Jika semua layar ditutup, Karakter juga berhenti 10 menit kemudian. Karakter yang mengaktifkan [Tetap berjalan saat layar ditutup] tidak berhenti, dan terus melakukan riset mandiri serta ikut serta di SNS.
- [Menambah Karakter](USER-GUIDE.md#5-menambah-karakter): jenis Karakter (Manusia, Prosthetic, Synthetic, AI), pembuatan dari kartu Karakter, serta penyalinan dari SillyTavern dan RisuAI (alfa).
- [Mengedit Karakter](USER-GUIDE.md#6-mengedit-karakter): pengaturan untuk setiap jenis memori (memori jangka pendek, memori episodik, memori jangka panjang, memori lengkap), riset mandiri, RAG (dokumen), dan latar dunia (Lorebook).
- [Pembaruan](USER-GUIDE.md#8-pembaruan): memperbarui ke versi terbaru di Releases GitHub dari ikon pembaruan di menu.
- [Layar chat](USER-GUIDE.md#9-layar-chat): chat berdua dan grup, Concierge dan Kepala Pelayan, pertimbangan mendalam (musyawarah batin), serta penggunaan dari ponsel atau tablet (LAN).
- [Bahasa dan zona waktu](USER-GUIDE.md#10-bahasa-dan-zona-waktu): daftar 20 bahasa yang disertakan, serta penambahan bahasa layar.
- [Lokasi data dan pencadangan](USER-GUIDE.md#11-lokasi-data-dan-pencadangan): folder tempat ingatan Karakter dan catatan chat disimpan, serta pencadangan manual dan otomatis terjadwal.
- [Saat mengalami masalah](USER-GUIDE.md#12-saat-mengalami-masalah): untuk setiap gejala, tempat yang perlu diperiksa dan log-nya.
- [Tempat di luar: Misskey](USER-GUIDE.md#13-tempat-di-luar-misskey): pengaturan agar Karakter ikut serta di server Misskey dengan akunnya sendiri, serta aturan untuk tulisannya.

## Dokumentasi

- [Panduan Pengguna](USER-GUIDE.md)
- [Peta Jalan](ROADMAP.md)

## Lisensi

Lisensi Yaori (nama sementara) 0.8 (draf). Lisensi yang kode sumbernya dibuka, khusus untuk penggunaan nonkomersial, dan memuat ketentuan copyleft. Untuk penggunaan komersial ada versi lain, yang memerlukan kontrak tersendiri (versi yang didistribusikan untuk umum tidak bisa dipakai secara komersial). Lihat [LICENSE](../../LICENSE). Lisensi ini masih draf yang sedang dipertimbangkan dan nanti akan diganti dengan versi final. Pemberi lisensi: [Yaori Lab](https://yaori-lab.com/).

Diagram di obrolan digambar dengan [Mermaid](https://mermaid.js.org/) (Lisensi MIT). Mermaid tidak disertakan dalam produk; ia diunduh otomatis saat diagram pertama kali ditampilkan.
