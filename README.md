# Traktio

Addon Stremio dan web app untuk menyimpan progres tontonanmu. Traktio **tidak terhubung ke Trakt.tv**; namanya hanya terinspirasi.

Traktio menerima event pemutaran dan perubahan library dari Stremio, lalu memakai data yang sama untuk katalog **Lanjut Tonton** dan dashboard web.

## Fitur

- Katalog Stremio **Lanjut Tonton** untuk film dan serial.
- Dashboard **Lanjut Tonton** dengan progres dan episode terakhir.
- **Terakhir Ditonton**, dikelompokkan per hari.
- Detail progres per episode.
- Token pribadi untuk menghubungkan instalasi Stremio dengan dashboard.

## Jalankan lokal

Persyaratan: Node.js 22 dan npm.

```sh
npm ci
```

Atur environment sebelum menjalankan server:

```sh
# macOS/Linux
export BASE_URL=http://localhost:7000
npm run dev
```

```powershell
# Windows PowerShell
$env:BASE_URL = "http://localhost:7000"
npm run dev
```

Untuk antarmuka Vite dengan proxy API ke backend lokal, jalankan di terminal kedua:

```sh
npm run dev:web
```

Buka URL Vite yang dicetak di terminal. API web diproxy ke `http://localhost:7000`.

Build production lokal:

```sh
npm run build
npm start
```

## Jalankan dengan Docker

Salin `.env.example` menjadi `.env`, lalu atur `BASE_URL` ke URL publik server. Untuk deployment internet, gunakan HTTPS melalui reverse proxy.

```sh
docker compose up -d --build
```

Periksa status:

```sh
docker compose ps
curl http://localhost:7000/healthz
```

SQLite disimpan di named volume `traktio-data`, jadi data tetap ada setelah container dibuat ulang. Cadangkan volume tersebut untuk menjaga riwayat.

## Pasang di Stremio

1. Buka alamat web Traktio, misalnya `https://traktio.example`.
2. Pilih **Buat token gratis**. Token dibuat sekali dan disimpan di cookie httpOnly browser.
3. Di halaman konfigurasi, pilih **Pasang di Stremio**. Jika tombol tidak membuka aplikasi, salin URL addon dan pasang melalui halaman Addons Stremio.
4. Putar film atau episode seperti biasa. Kunjungi `/dashboard` untuk melihat progres dan riwayat.

Untuk perangkat lain, buka dashboard lalu pilih **Tampilkan token** dan gunakan token itu pada halaman Traktio perangkat baru.

## Data dan privasi

- Traktio hanya menerima aktivitas setelah addon dipasang. Riwayat lama tidak diimpor.
- Token adalah kunci akses pribadi: siapa pun yang memilikinya dapat melihat riwayat terkait. Jangan membagikan URL install atau token.
- Token disimpan sebagai hash di SQLite. Token mentah hanya ditampilkan saat dibuat atau saat pemilik sesi memilih untuk menampilkannya.
- Metadata poster/judul diambil dari Cinemeta untuk ID IMDb. Item tanpa metadata tetap dicatat memakai ID sebagai nama.
- Riwayat pemutaran hanya tersedia untuk tipe `movie` dan `series` di v1.
- Kartu serial di katalog Stremio membuka halaman serial; Stremio tidak menyediakan cara bagi katalog untuk langsung membuka episode tertentu.

## Pengembangan

```sh
npm test
npm run typecheck
npm run build
```

## Lisensi

Belum ditentukan.
