# SIMPEL-DOK

SIMPEL-DOK (Sistem Penyusunan E-Laporan) membantu pegawai menyusun laporan perjalanan dinas dari web atau Android. Draft tersimpan di perangkat. Pegawai dapat menyinkronkannya melalui tombol **Sinkron** atau saat membuka ulang aplikasi atau web. Hasil laporan dapat diunduh sebagai PDF, XLSX, atau Word.

Panduan ruang lingkup, alur kerja, keamanan, deployment GitHub/Vercel, keterbatasan sistem langsung ke Firebase, dan rencana scaling ada di [Panduan Lengkap Proyek SIMPEL-DOK](docs/panduan-proyek-lengkap.md). Rincian struktur data dan aturan akses ada di [Arsitektur Penyimpanan](docs/arsitektur-penyimpanan.md).

Tutorial animasi penggunaan web dan Android tersedia di [Tutorial SIMPEL-DOK](docs/tutorial-simpel-dok.html). Buka file tersebut di browser dan tekan **Putar**; narasi suara dapat dinyalakan dari kontrol video.

Logo mengikuti nuansa visual SIMOKLAP melalui latar putih, aksen biru-hijau, dan warna statistik. Simbol petir memberi kesan proses instan; lembar laporan memuat monogram **BPS** dan grafik statistik. Lockup menampilkan tulisan **SIMPEL-DOK** serta keterangan **BPS Kabupaten Merangin**. Sumber SVG dan aset PNG untuk aplikasi, ikon Android, splash, serta favicon tersedia di folder `assets`.

## Cara SIMPEL-DOK tersambung

Web dan Android terhubung langsung ke **Firebase Authentication** untuk akun dan **Cloud Firestore** untuk profil, draft bersama, riwayat perubahan, serta kalender kerja. SQLite di perangkat tetap dipakai untuk draft offline dan antrean sinkronisasi. Aplikasi tidak memerlukan server API SIMPEL-DOK, server Cloud Run, service account, atau SMTP.

Firebase mengirim email verifikasi dan tautan reset kata sandi memakai templat email Authentication. Alamat email dipakai untuk masuk. Username tetap unik dan dipakai sebagai nama akun di SIMPEL-DOK.

Menu **Kalender** hanya menampilkan tanggal Perjadin dari draft milik akun yang sedang masuk dengan identitas **Saya sendiri**. Catatan rencana Perjadin juga membuat draft laporan di Ruang kerja. Draft pegawai lain serta entri SK/ST tidak ditampilkan di kalender; data SK/ST lama tetap tersimpan. Catatan dan draft terkait langsung tersedia di perangkat dan dikirim ke Firestore pada sinkronisasi berikutnya.

Di Ruang kerja, setiap draft Perjadin dapat diduplikasi. Salinan memiliki ID baru dan kegiatan dengan ID baru, sedangkan isi laporan disalin dan draft asal tetap utuh. Salinan masuk ke antrean sinkronisasi perangkat. Tombol **Duplikasi** dan **Hapus** ditampilkan berdekatan pada kartu draft.

## Menjalankan aplikasi di komputer

1. Buat aplikasi Web pada Firebase Console, aktifkan metode masuk **Email/Password**, dan siapkan Cloud Firestore.
2. Salin `.env.example` menjadi `.env` jika file lokal belum ada. Tambahkan nilai `EXPO_PUBLIC_FIREBASE_*` dari **Firebase Console → Project settings → General → Your apps → Web app**. Jangan menyalin service account ke aplikasi.
3. Biarkan `EXPO_PUBLIC_APP_URL` kosong untuk pengembangan lokal. Web memakai alamat yang sedang dibuka, sementara Android memakai halaman tindakan Firebase. Saat produksi, isi dengan domain website SIMPEL-DOK yang dapat dibuka pegawai dari perangkat mereka.
4. Pasang versi terbaru `firestore.rules` pada project Firebase yang benar. Aturan terbaru mencakup koleksi `calendarEntries` untuk kalender pribadi; Firebase CLI dapat memasangnya dengan `firebase deploy --only firestore:rules` setelah project dipilih.
5. Jalankan `npx expo start` untuk web/Android, atau `npx expo start --web` untuk web saja.

> **Jika file `.env` sudah ada:** jangan menimpa isinya. Tambahkan pengaturan Firebase baru dari `.env.example`, simpan, lalu mulai ulang Expo.

Pastikan nama variabel memakai awalan `EXPO_PUBLIC_FIREBASE_`. Nama lama seperti `FIREBASE_WEB_API_KEY` dan `FIREBASE_PROJECT_ID` milik konfigurasi server tidak dibaca aplikasi web/Android. Service account, pengaturan SMTP, dan alamat API lama tidak perlu dipindahkan.

Lihat [langkah deployment Vercel dan GitHub](docs/panduan-proyek-lengkap.md#12-deployment-dan-scaling) untuk konfigurasi produksi.

## Alamat web dan alamat Firebase

- **Alamat web** adalah tautan yang dibuka pegawai, misalnya alamat domain Vercel. Alamat ini perlu dimasukkan ke **Authorized domains** di Firebase Authentication.
- **Firebase** adalah layanan yang dihubungi aplikasi untuk login dan menyimpan data. SIMPEL-DOK tidak memiliki alamat API tersendiri.

Contoh pada pengembangan lokal:

```text
Web SIMPEL-DOK: http://localhost:8081
Auth dan database: project Firebase yang diatur pada EXPO_PUBLIC_FIREBASE_*
```

Nama `EXPO_PUBLIC_*` berarti nilainya ikut masuk ke aplikasi web/Android. Firebase Web API key dan ID project adalah konfigurasi klien, bukan password. Keamanan data ditentukan oleh Firestore Security Rules. Jangan pernah menaruh service account, private key, atau kata sandi di variabel `EXPO_PUBLIC_*`.

## Akun admin pertama

Project yang sudah memakai SIMPEL-DOK dapat melanjutkan dengan akun admin yang sudah ada, selama dokumen `users/{uid}` di Firestore memiliki `role: "admin"`, `active: true`, dan `email_verified_at`, serta `uid` sama dengan UID akun Firebase Authentication.

Untuk project Firebase baru, buat akun pertama melalui Firebase Authentication, lalu buat profil pengguna admin tersebut pada Firestore Console. Jangan memberi kemampuan kepada pengguna umum untuk menetapkan perannya sendiri. Setelah admin pertama tersedia, admin dapat membuat, mengaktifkan, dan membantu akun pegawai dari aplikasi.

## Email verifikasi dan reset

Email dikirim oleh Firebase Authentication; SIMPEL-DOK tidak menggunakan akun SMTP. Periksa templat verifikasi dan reset di **Firebase Console → Authentication → Templates**. Untuk membuka tindakan email di website SIMPEL-DOK, isi `EXPO_PUBLIC_APP_URL` dengan alamat website lengkap dan pastikan domain tersebut diizinkan pada Firebase Authentication. Biarkan kosong saat uji Android lokal agar tautan email memakai halaman tindakan Firebase, bukan `localhost` pada ponsel.

## Sinkronisasi dan batas waktu draft

SIMPEL-DOK menyimpan perubahan di SQLite. Saat memulai sesi akun, termasuk setelah membuka ulang aplikasi atau memuat ulang web, SIMPEL-DOK mencoba menyinkronkan draft dan kalender satu kali. Saat kembali ke beranda dari halaman lain, daftar draft langsung membaca data perangkat. Untuk mengirim perubahan sekarang atau mengambil pembaruan dari perangkat lain, tekan **Sinkron** di sebelah kiri **Profil** pada beranda, atau gunakan tombol sinkronisasi pada Kalender. Jika perangkat sedang offline, perubahan menunggu percobaan berikutnya.

Saat terhubung, sinkronisasi membandingkan nomor versi di Firestore. Bila perangkat lain atau admin sudah mengubah versi yang sama, kedua versi disimpan untuk ditinjau. Login Firebase yang sama dapat dipakai di web dan Android.

Draft belum lengkap disembunyikan dari daftar pegawai setelah tiga hari kerja dari akhir perjalanan, dengan mengecualikan akhir pekan, libur nasional, dan penutupan kantor yang tercatat. Karena tidak ada server atau pekerjaan terjadwal, pemeriksaan batas waktu berjalan saat aplikasi dibuka dan tersambung ke Firestore. Admin tetap dapat melihat draft tersembunyi, memunculkannya kembali, atau menghapusnya.

Pegawai juga dapat menghapus draft dari daftar kerjanya sendiri. Tindakan ini memerlukan koneksi internet, dicatat di audit, dan hanya menyembunyikan draft dari pegawai; admin tetap dapat melihat, memunculkan kembali, atau menghapusnya secara permanen. Draft yang belum disinkronkan atau sedang konflik tidak akan dihapus dari daftar.

## Keamanan dan batas rancangan langsung ke Firebase

- `firestore.rules` membatasi draft ke pemiliknya dan admin; pegawai hanya dapat menyembunyikan draft miliknya sendiri. Pengguna biasa tidak dapat mengganti peran, status aktif, atau username sendiri.
- Kata sandi hanya ditangani Firebase Authentication. Aplikasi tidak menyimpan kata sandi dalam Firestore.
- SIMPEL-DOK menulis catatan perubahan bersama transaksi yang mengubah data, dan aturan memeriksa identitas serta peran pelakunya. Karena penulisan dilakukan dari aplikasi, catatan ini bukan log forensik yang dijamin oleh server milik SIMPEL-DOK. Kebutuhan log yang tidak dapat diubah atau proses terjadwal membutuhkan komponen backend tepercaya.
- Perubahan admin membutuhkan koneksi internet. Ketika offline, draft lokal tetap bisa dibuka dan diedit, tetapi belum dapat mengubah akun, kalender, atau draft bersama.

Jangan gunakan project produksi untuk percobaan aturan. Siapkan project Firebase terpisah untuk pengembangan, lalu pastikan rules sudah terpasang sebelum aplikasi dibuka oleh pegawai.
