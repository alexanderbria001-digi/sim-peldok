# Arsitektur Penyimpanan SIMPEL

## Tujuan

SIMPEL perlu tetap bisa dipakai tanpa internet, tetapi laporan juga harus tersedia untuk akun yang sama di perangkat lain dan dapat dibantu admin. Karena itu, SIMPEL memakai dua lapisan penyimpanan.

## Lapisan penyimpanan

### Di perangkat: SQLite

SQLite di aplikasi menyimpan draft yang sedang dikerjakan, perubahan yang menunggu sinkronisasi, cache profil, dan salinan konflik. Data disimpan dulu di perangkat saat pengguna menekan Simpan. Saat koneksi tersedia, antrean perubahan dikirim ke API.

Kode lokal berada di `src/lib/local/sqlite.ts`.

### Layanan bersama: Firestore

Firestore menjadi salinan pusat yang dipakai lintas perangkat. Web dan Android tidak mengirim perubahan penting langsung ke Firestore. Aplikasi mengirimkannya ke API, lalu API memeriksa sesi, hak akses, versi dasar, aturan tenggat, dan kebutuhan audit sebelum membaca atau menulis Firestore.

Kode pemanggilan API dari aplikasi berada di `src/lib/remote/api.ts`; alur sinkronisasinya berada di `src/lib/sync.ts`.

API menggunakan Firebase Admin SDK dari lingkungan server. Kunci server tidak boleh ditaruh di aplikasi web atau Android. Pustaka server Firestore memberi akses istimewa dan tidak memeriksa Firebase Security Rules, sehingga API harus melakukan pemeriksaan akses secara eksplisit. Aturan klien pada `firestore.rules` menolak akses langsung; API server tetap dapat mengakses data. Referensi: [Firestore server client libraries](https://firebase.google.com/docs/firestore/client/libraries) dan [Firebase Admin SDK setup](https://firebase.google.com/docs/admin/setup).

### Autentikasi: Firebase Authentication

Firebase Authentication menyimpan dan memeriksa kata sandi. Profil pegawai—termasuk username unik, nama, NIP, jabatan, peran admin, dan status aktif—tetap di Firestore. Setiap akun memakai UID Firebase yang sama dengan ID dokumen profil. Saat masuk, API mencari email akun dari username atau email yang dimasukkan, lalu meminta Firebase Authentication memeriksa kata sandi. API menukar ID token hasil login menjadi sesi server Firebase; web menerima cookie HttpOnly dan Android menyimpan sesi terenkripsi di perangkat.

Tautan verifikasi dan reset dibuat oleh Firebase Admin SDK, dikirim melalui SMTP SIMPEL, dan diselesaikan API melalui Firebase Authentication. Karena klien berbicara dengan API SIMPEL, aplikasi tidak memerlukan `authDomain` atau SDK autentikasi Firebase di web/Android. Server memerlukan `FIREBASE_WEB_API_KEY` (nilai `apiKey` aplikasi web Firebase) bersama kredensial service account. Aktifkan metode Email/Password di Firebase Console dan izinkan domain pada `SIMPEL_PUBLIC_URL` sebagai domain autentikasi.

Profil lama yang memiliki hash kata sandi dari versi awal dipindahkan saat pegawai pertama kali berhasil masuk: API membuat akun Firebase dengan UID yang sama, lalu menghapus hash lama dari Firestore. Jika akun lama belum memverifikasi email, pegawai dapat masuk dengan kata sandi lamanya terlebih dahulu, lalu memakai pilihan kirim ulang verifikasi pada layar masuk. Tautan verifikasi/reset lama dari versi awal tidak dipakai lagi.

## Rancangan koleksi Firestore

| Koleksi | Isi utama |
|---|---|
| `users` | Profil akun, username, peran, status aktif, dan status verifikasi email. Kata sandi disimpan Firebase Authentication, bukan Firestore. |
| `usernames` / `emails` | Kunci normalisasi untuk memastikan username dan email unik |
| `sessions` | Hash cookie sesi Firebase dan waktu kedaluwarsa, untuk mendukung logout sesi SIMPEL |
| `drafts` | Laporan terbaru, pemilik akun, versi, status lengkap/tersembunyi, dan metadata tenggat |
| `drafts/{id}/versions` | Riwayat isi laporan per versi dan siapa yang mengubahnya |
| `conflicts` | Salinan perubahan yang berkonflik, versi server, status penyelesaian, dan aktor |
| `auditLog` | Aktor, tindakan, objek, bidang yang berubah, dan waktu perubahan |
| `holidays` | Hari libur nasional dan penutupan kantor yang mengubah hitungan tenggat |
| `appSettings` | Penanda inisialisasi atau pengaturan sistem |

Penulisan draft perlu memakai transaksi Firestore: API membandingkan `baseVersion` dari perangkat dengan versi pusat, lalu menambah versi hanya jika keduanya cocok. Jika tidak cocok, API mempertahankan perubahan lokal sebagai konflik; tidak menimpa data pusat secara diam-diam. Firestore menyediakan transaksi untuk memperbarui data berdasarkan nilai yang dibaca sebelum penulisan. Referensi: [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions).

## Alur data

1. Pengguna menyimpan draft. SQLite lokal menyimpan perubahan dan menandainya menunggu sinkronisasi.
2. Saat internet tersedia, aplikasi mengirim draft dan `baseVersion` ke API.
3. API memeriksa pengguna, pemilik draft, hak admin, dan versi.
4. Jika versinya cocok, API menulis versi baru ke Firestore, menulis riwayat versi, dan mencatat audit bila perlu.
5. Jika versinya berbeda, API membuat catatan konflik. Perangkat menyimpan salinan lokal dan data dari server agar keduanya dapat ditinjau.
6. Admin dan pegawai membaca draft melalui API. Ekspor PDF, XLSX, dan Word (DOCX) memakai data laporan yang sudah disinkronkan atau draft lokal yang memenuhi syarat.

Firestore juga memiliki cache offline pada SDK klien, tetapi SIMPEL tetap menggunakan SQLite lokal sebagai sumber draft offline agar penyimpanan lokal, status antrean, dan salinan konflik berada dalam satu tempat. Dokumentasi Firestore menyebut bahwa perubahan offline pada dokumen yang sama memakai aturan perubahan terakhir menang; karena itu alur konflik khusus SIMPEL tetap dijalankan oleh API. Referensi: [Firestore offline support](https://firebase.google.com/docs/firestore/manage-data/enable-offline).

## Status implementasi

- **Sudah ada:** SQLite lokal untuk draft offline, API client, sinkronisasi, pemeriksaan versi, penyimpanan konflik, Firebase Authentication, akses admin, audit, dan kalender.
- **Sudah dipindahkan:** API pusat memakai Firestore Admin SDK untuk profil akun, indeks username/email, sesi Firebase, draft, versi, konflik, audit, dan kalender. Firebase Authentication menangani kata sandi, verifikasi email, dan reset kata sandi.
- **Jalur lama:** `server/index.cjs` dan `server/bootstrap-admin.sqlite-legacy.cjs` tetap tersedia sementara untuk membaca SQLite lokal lama.
- **Status deployment eksternal:** repository berisi implementasi API Firestore, tetapi tidak membuktikan konfigurasi Firebase, SMTP, atau hosting pada akun Anda. `/api/health` memeriksa proses API; untuk memastikan API juga dapat membaca Firestore, gunakan `/api/admin/health` setelah login admin dan periksa log server. Verifikasi deployment melalui dashboard dan log penyedia hosting.

Untuk ringkasan produk, daftar route, cara kerja, batas implementasi, deployment, keamanan, dan rencana scaling, lihat [Panduan Lengkap Proyek SIMPEL](panduan-proyek-lengkap.md).

File SQLite server lama tidak menjadi sumber data API baru. Vercel Functions memiliki filesystem hanya-baca dengan ruang tulis `/tmp` sementara, jadi penyimpanan permanen harus berada di layanan database terpisah seperti Firestore. Referensi: [Vercel Functions runtimes](https://vercel.com/docs/functions/runtimes).
