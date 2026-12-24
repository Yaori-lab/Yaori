# Yaori (nama sementara), AkaneChat (nama lama)

[日本語](../ja/README.md) / [English](../en/README.md)

Buat karakter yang ingatannya berlanjut dan tidak lupa, lalu berinteraksilah dengan mereka.
Setiap karakter berpikir dan bertindak sendiri.

## Yang dibutuhkan

- Windows atau Linux
- Ruang kosong di SSD:
  - Yaori sendiri: sekitar 30 MB.
  - Node.js tempat Yaori berjalan: jika PC ini tidak memilikinya (atau versinya lama), `start-all` menawarkan untuk mengunduhnya ke folder ini (`servers/local/node`) dan berjalan dengannya (menampilkan lisensi dan bertanya dulu): sekitar 120 MB di Windows, 240 MB di Linux (sekitar 160 MB / 300 MB selama diekstrak).
  - Ruang untuk obrolan, ingatan, dan gambar, yang bertambah seiring pemakaian.
  - LLM lokal atau model lokal lain: agar aman, sekitar tiga kali ukuran bobotnya (saat disiapkan, unduhan dan berkas yang dibuat darinya ada di disk bersamaan).
- Kunci API, atau lingkungan LLM lokal (VRAM 10 GB atau lebih)

## Cara memulai

1. Jalankan dengan start-all di folder tempat ZIP diekstrak.
   - Windows: klik dua kali `start-all.cmd`
   - Linux: `./start-all.sh` (atau `sh start-all.sh`)
   - Di Linux, buka <http://127.0.0.1:8010/> di browser
   - Tidak ada yang diinstal. Pindahkan foldernya ke mana saja Anda suka

2. Ikuti petunjuk untuk memasukkan kunci API, atau siapkan LLM lokal.
   ※ Anda juga bisa pindah dari SillyTavern atau RisuAI.

3. Beberapa detik kemudian Concierge dan Kepala Pelayan muncul dan mengajari cara memakainya.

4. Jika Anda sudah memasang LAN di rumah, Anda bisa mengizinkan akses dari ponsel atau tablet di pengaturan.

## Lisensi

Lisensi Yaori (nama sementara) 0.8 (draf). Lisensi yang kode sumbernya dibuka, khusus untuk penggunaan nonkomersial, dan memuat ketentuan copyleft. Penggunaan komersial memerlukan kontrak tersendiri. Lihat [LICENSE](../../LICENSE). Lisensi ini masih draf yang sedang dipertimbangkan dan nanti akan diganti dengan versi final.
