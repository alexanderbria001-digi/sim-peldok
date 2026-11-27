# SIMPEL

SIMPEL (Sistem Penyusunan E-Laporan) membantu pegawai menyusun laporan perjalanan dinas dalam format PDF landscape, XLSX yang dapat diedit, dan Word (DOCX) landscape yang dapat diedit. Aplikasi menyediakan web dan Android, penyimpanan draft offline, sinkronisasi lintas perangkat, login pegawai, dan panel admin.

Panduan lengkap tentang cakupan fitur, alur kerja, arsitektur, pengembangan, API, keamanan, deployment, serta tahapan scaling ada di [docs/panduan-proyek-lengkap.md](docs/panduan-proyek-lengkap.md). Rincian penyimpanan ada di [docs/arsitektur-penyimpanan.md](docs/arsitektur-penyimpanan.md).

## Struktur penyimpanan

SIMPEL memisahkan penyimpanan di perangkat dari layanan data bersama:

- `src/lib/local/sqlite.ts` menyimpan draft dan antrean perubahan secara lokal agar pengguna dapat bekerja tanpa internet.
- `src/lib/remote/api.ts` mengirim permintaan ke API pusat.
- `src/lib/sync.ts` menyelaraskan perubahan lokal dengan API dan menangani konflik versi.
- `server/firestore-index.cjs` adalah API pusat untuk login, draft bersama, admin, audit, dan kalender; API ini menyimpan data bersama ke Firestore.
- `server/index.cjs` adalah API SQLite lama dan hanya disediakan sementara sebagai jalur pemulihan data lokal.

Arsitektur penyimpanan sekarang adalah **SQLite lokal di perangkat → API SIMPEL → Firestore sebagai penyimpanan pusat**. Aplikasi tetap bisa menyimpan draft offline, sedangkan API memeriksa akses, mencatat perubahan, dan mengatur konflik sebelum data masuk ke Firestore. Rincian koleksi dan kredensial ada di [docs/arsitektur-penyimpanan.md](docs/arsitektur-penyimpanan.md).

## Menjalankan aplikasi

1. Salin `.env.example` menjadi `.env`, lalu atur alamat dan kredensial Firestore.
2. Jalankan server SIMPEL dengan `npm run server`.
3. Pada terminal lain, jalankan aplikasi web dengan `npm run web` atau Android dengan `npm run android`.
4. Periksa perubahan dengan `npx tsc --noEmit` dan `npm run lint`.

## Bedanya alamat API dan alamat web

SIMPEL punya dua alamat karena aplikasi dan penyimpanan datanya berjalan sebagai dua bagian berbeda:

- **Alamat web** adalah alamat halaman SIMPEL yang dibuka pegawai lewat browser. Saat pengembangan di komputer sendiri, alamatnya biasanya `http://localhost:8081`. Tautan verifikasi email dan reset kata sandi juga akan membuka alamat ini, jadi penerima email harus bisa menjangkaunya.
- **Alamat API** adalah alamat server SIMPEL yang menerima dan menyimpan akun, draft, sinkronisasi, konflik, audit, dan kalender hari libur. Saat pengembangan, server ini berjalan di port `4000`. Aplikasi menghubunginya memakai pengaturan `EXPO_PUBLIC_API_URL`.

Contoh paling sederhana bila server, web, dan browser berjalan di komputer yang sama:

```text
Alamat web: http://localhost:8081
Alamat API: http://localhost:4000
```

`localhost` artinya “perangkat ini sendiri”. Karena itu, Android emulator memakai alamat khusus `http://10.0.2.2:4000` untuk menghubungi server yang berjalan di komputer Anda. Alamat ini sudah menjadi pilihan bawaan aplikasi Android.

Jika menjalankan aplikasi di ponsel Android fisik, `localhost` akan menunjuk ke ponsel itu sendiri, bukan komputer. Atur `EXPO_PUBLIC_API_URL` ke alamat komputer yang menjalankan server dan dapat dijangkau lewat jaringan, misalnya `http://192.168.1.20:4000`. Ponsel dan komputer perlu berada di jaringan yang saling terhubung. Untuk alamat web yang dibuka dari ponsel atau tautan email, gunakan alamat web yang juga dapat dijangkau ponsel, bukan `localhost`.

Pengaturan yang berkaitan:

- `EXPO_PUBLIC_API_URL`: alamat server data/API yang dipakai aplikasi. Jika dibiarkan kosong, web memakai `http://localhost:4000` dan Android emulator memakai `http://10.0.2.2:4000`.
- `SIMPEL_PUBLIC_URL`: alamat halaman web SIMPEL. Server memasukkan alamat ini ke tautan verifikasi dan reset kata sandi. Untuk pengembangan di komputer yang sama, gunakan `http://localhost:8081`.
- `SIMPEL_WEB_ORIGINS`: daftar alamat web yang diizinkan mengakses API, misalnya `http://localhost:8081`. Masukkan alamat web penuh sampai port, tanpa bagian halaman seperti `/login`.

Untuk penggunaan kantor, ganti contoh lokal dengan alamat server dan web kantor yang benar. Contohnya, jika web dibuka di `https://simpel.kantor.go.id` dan API berada di `https://api.simpel.kantor.go.id`, gunakan alamat masing-masing tersebut pada pengaturannya. Alamat web harus dapat dibuka oleh pegawai dan penerima tautan email; alamat API harus dapat dijangkau aplikasi. Penggunaan produksi harus memakai HTTPS.

API SIMPEL menyimpan data bersama di Firestore. Login memakai Firebase Authentication: Firebase memeriksa kata sandi, sedangkan profil, username, peran, dan status akun berada di Firestore. API menerima username atau email, mencari email akun dari indeks SIMPEL, lalu meminta Firebase Authentication memverifikasi kata sandi. Kata sandi tidak disimpan di Firestore.

Jika sudah ada akun dari versi login sebelumnya, percobaan masuk pertama dengan kata sandi yang benar akan memindahkan akun tersebut ke Firebase Authentication lalu menghapus hash lama dari profil Firestore. Untuk akun lama yang belum memverifikasi email, masuk dahulu dengan kata sandi lama kemudian pilih kirim ulang verifikasi pada halaman masuk. Tautan verifikasi atau reset dari versi lama tidak berlaku lagi.

Sebelum menjalankan alur autentikasi, aktifkan penyedia **Email/Password** pada Firebase Console di bagian Authentication → Sign-in method. Tambahkan domain dari `SIMPEL_PUBLIC_URL` ke daftar domain yang diizinkan pada pengaturan Authentication, supaya tautan email SIMPEL dapat dibuat.

Siapkan kredensial server berikut:

- `GOOGLE_APPLICATION_CREDENTIALS`: lokasi file service account Firebase/Google Cloud di komputer. Simpan file tersebut di luar folder project.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: isi JSON service account sebagai variabel rahasia. Pilihan ini sesuai untuk pengaturan environment di Vercel.
- `FIREBASE_WEB_API_KEY`: nilai `apiKey` dari konfigurasi aplikasi web Firebase. API SIMPEL menggunakannya di server untuk meminta Firebase Authentication memeriksa login dan menyelesaikan kode verifikasi/reset. Simpan sebagai environment server; jangan beri awalan `EXPO_PUBLIC_` atau menaruhnya di aplikasi.

`FIREBASE_WEB_API_KEY` berbeda dari service account: API key mengarahkan permintaan ke project Firebase; service account memberi server akses admin. Keduanya diperlukan untuk operasi SIMPEL. `authDomain` dan `appId` tidak dipakai aplikasi SIMPEL saat ini karena web dan Android mengirim autentikasi melalui API SIMPEL. Jangan menaruh service account di `EXPO_PUBLIC_*`, source code, atau Git.

Koleksi SIMPEL hanya boleh diakses melalui API server. Aturan di `firestore.rules` menolak akses langsung dari aplikasi klien; Firebase Admin SDK di server tetap dapat mengakses Firestore dan harus memeriksa sesi serta peran sebelum setiap operasi. Aturan dapat dipasang ke project Firebase dengan Firebase CLI setelah project yang benar dipilih.

## Admin pertama dan email

Atur username, nama, email, dan kata sandi admin di variabel `SIMPEL_BOOTSTRAP_ADMIN_*` pada `.env`, kemudian jalankan `npm run server:bootstrap-admin` satu kali. Setelah itu hapus nilai bootstrap dari `.env`. Admin pertama dibuat aktif dan terverifikasi.

Konfigurasikan SMTP untuk mengirim tautan verifikasi dan reset kata sandi. Tanpa SMTP, mode lokal menampilkan tautan sekali pakai pada log server dan layar admin. Pegawai yang mendaftar sendiri perlu memverifikasi email dan menunggu aktivasi admin. Akun yang dibuat admin akan menerima tautan pembuatan kata sandi saat diaktifkan.

## Sinkronisasi dan tenggat draft

Draft disimpan lokal saat offline dan dikirim saat jaringan tersedia. Konflik versi mempertahankan kedua salinan hingga pegawai atau admin memilih versi server, versi perangkat, atau menyimpan gabungan. Perubahan admin dicatat terpisah dalam audit.

Draft yang belum lengkap disembunyikan dari daftar pegawai setelah lewat tiga hari kerja dari tanggal akhir perjalanan. Sabtu, Minggu, libur nasional, dan penutupan kantor pada kalender tidak dihitung. Draft tersembunyi tetap tampil di panel admin sampai admin menghapusnya; pegawai dapat mengajukan permintaan pemulihan. Kalender awal mencakup hari libur nasional 2026–2027.

## Pengaturan server lainnya

- `FIREBASE_PROJECT_ID`: Project ID Firebase, terutama untuk Firestore Emulator.
- `FIREBASE_WEB_API_KEY`: API key aplikasi web Firebase, dipakai server untuk Firebase Authentication.
- `FIRESTORE_EMULATOR_HOST`: alamat emulator Firestore jika dipakai, misalnya `127.0.0.1:8080`.
- `SIMPEL_DB_PATH`: hanya digunakan oleh server SQLite lama (`npm run server:sqlite-legacy`).
- `SIMPEL_SMTP_HOST`, `SIMPEL_SMTP_PORT`, `SIMPEL_SMTP_USER`, `SIMPEL_SMTP_PASSWORD`, `SIMPEL_SMTP_SECURE`, `SIMPEL_SMTP_FROM`: pengaturan email.

Sebelum pilot kantor, pasang server pada lingkungan yang memakai HTTPS, atur origin web sesuai alamat sebenarnya, siapkan SMTP, dan amankan cadangan Firestore.
