# Panduan Lengkap Proyek SIMPEL-DOK

**Nama:** Sistem Penyusunan E-Laporan  
**Pembaruan:** 30 November 2026<br>
**Cakupan:** MVP web dan Android, satu jenis laporan aktif

Dokumen ini menjelaskan produk, alur, penyimpanan Firebase langsung dari aplikasi, konfigurasi lokal, deployment Vercel/GitHub, keamanan, dan tahapan scaling. Keterangan “sudah tersedia” menunjukkan ada kode di repository; itu tidak membuktikan bahwa akun Firebase atau hosting produksi sudah dikonfigurasi.

## 1. Ringkasan proyek

SIMPEL-DOK membantu pegawai menyusun laporan perjalanan dinas dari template, menyimpan pekerjaan sebagai draft, melanjutkan pengisian tanpa internet, dan menghasilkan dokumen siap pakai. Tujuannya mengurangi waktu penyusunan manual dan laporan yang terlambat atau terlupakan.

| Bagian | Kondisi |
|---|---|
| Platform | Web dan Android dari Expo/React Native |
| Jenis dokumen aktif | Laporan Perjalanan Dinas (Perjadin) |
| Jenis dokumen rencana | Hanya rencana Perjadin yang tersedia di kalender; SK/ST belum aktif |
| Hasil ekspor | PDF landscape, XLSX yang dapat diedit, Word/DOCX landscape yang dapat diedit |
| Penyimpanan offline | SQLite pada browser/perangkat |
| Akun | Firebase Authentication Email/Password |
| Penyimpanan bersama | Cloud Firestore langsung dari web dan Android |
| Pengguna | Pegawai dan admin; admin juga dapat menggunakan ruang kerja pegawai |
| Hosting web | Vercel dapat menerbitkan hasil ekspor web statis |

Tidak ada server API SIMPEL-DOK, Cloud Run, Firebase Admin SDK, service account, atau SMTP pada susunan aplikasi ini. Firebase menyediakan autentikasi, database, dan email verifikasi/reset.

## 2. Tujuan dan batas cakupan

### Tujuan MVP

- Mengganti penyalinan manual ke format laporan Perjadin kantor dengan formulir terstruktur.
- Membolehkan satu akun menyimpan beberapa draft.
- Mendukung laporan untuk pemilik akun sendiri atau pegawai lain.
- Menyimpan draft saat offline dan menyinkronkannya saat jaringan tersedia.
- Memungkinkan admin membantu draft pegawai, membedakan perubahan admin, dan memulihkan draft tersembunyi.
- Menampilkan hanya tanggal dari draft Perjadin milik akun yang sedang masuk dan memakai identitas “Saya sendiri”; rencana Perjadin otomatis membuat draft laporan.
- Mengunci nama, NIP, dan jabatan ke profil saat pilihan identitas adalah “Saya sendiri”; pilihan “Pegawai lain” tetap dapat diisi manual.
- Menghasilkan PDF, XLSX, dan DOCX dari data laporan yang sama.

### Belum tersedia

- SK dan ST belum aktif. Format, isian, validasi, dan ekspornya belum tersedia; entri SK/ST lama yang mungkin tersimpan tidak ditampilkan pada kalender.
- Belum ada banyak kantor/instansi (multi-tenant). Admin saat ini bekerja dalam satu ruang data SIMPEL-DOK.
- Berkas ekspor dibuat di aplikasi; tidak ada arsip hasil ekspor pusat.
- Belum ada pipeline deployment atau observability produksi yang disiapkan lengkap.
- Belum ada kebijakan retensi arsip final. Aturan tiga hari hanya untuk draft yang belum lengkap.

## 3. Peran dan hak akses

| Peran | Kemampuan |
|---|---|
| Pegawai | Mendaftar, memverifikasi email lalu langsung menggunakan akun, mengelola profil, membuat/mengubah draft sendiri, menghapus draft dari daftar kerja (disimpan untuk admin), mengekspor laporan lengkap, meminta pemulihan draft tersembunyi, dan meninjau konfliknya. |
| Admin | Semua kemampuan pegawai untuk akunnya sendiri; melihat draft pegawai; membuat, mengaktifkan kembali, dan menonaktifkan akun; mengirim tautan reset; mengubah, mengekspor, memulihkan, dan menghapus draft; melihat audit; mengelola kalender hari libur. Catatan rencana kerja mengikuti akun masing-masing, termasuk akun admin. |

Akun pembuat draft tetap berbeda dari pegawai yang identitasnya tercantum di laporan. Nama, NIP, dan jabatan dokumen dapat diisi manual. Admin dapat membantu draft pegawai; aktor dan perannya tercatat pada versi dan audit.

## 4. Fitur dan aturan kerja

### Akun

1. Pegawai dapat mendaftar sendiri dengan mengisi username unik, email pemulihan, nama lengkap, NIP, jabatan, dan kata sandi. Semua kolom wajib diisi; pegawai yang tidak memiliki NIP harus mengetik `-`.
2. Admin juga dapat membuat akun pegawai dari aplikasi.
3. Pegawai dapat langsung masuk setelah email diverifikasi. Aktivasi tidak lagi memerlukan persetujuan admin; admin tetap dapat menonaktifkan akun dan mengaktifkannya kembali.
4. Kata sandi minimal 12 karakter. Firebase Authentication menangani kata sandi; Firestore tidak menyimpannya.
5. Login langsung memakai email dan kata sandi. Username tetap unik sebagai identitas akun, tetapi tidak dipakai untuk login agar aplikasi tidak perlu membuka pencarian username-ke-email.
6. Pengguna dapat meminta reset dengan email; admin dapat mengirim ulang reset dari pengelolaan akun.
7. Aplikasi web memakai persistensi Firebase Auth di browser. Android memakai AsyncStorage untuk mempertahankan sesi login.

### Penyusunan laporan

| Isian | Aturan |
|---|---|
| Pegawai yang tercantum | Default mengikuti profil akun. “Saya sendiri” memakai identitas profil dan mengunci isian; “Pegawai lain” membuka identitas manual. |
| Nama, NIP, jabatan | Wajib; NIP boleh berupa tanda minus bila tidak tersedia. Daftar draft juga menampilkan desa dan kecamatan tujuan. |
| Nomor surat tugas | Wajib. |
| Tujuan perjalanan, jenis wilayah, nama desa/kelurahan, kecamatan | Wajib untuk laporan lengkap. Pengguna memilih **Desa** atau **Kelurahan** sebelum bisa mengisi nama wilayah. Pilihan tersebut menentukan kata yang dicetak pada kalimat pembuka, kartu draft, dan kalender. Nama wilayah serta kecamatan dimasukkan ke kalimat pembuka. Placeholder nama tujuan mengikuti pilihan: **Contoh: Langling** untuk Desa dan **Contoh: Pematang Kandis** untuk Kelurahan. Nilai tetap kosong sampai pengguna mengisinya; teks “Contoh: Bangko” pada kecamatan juga hanya placeholder. Untuk draft lama yang belum memiliki pilihan jenis, SIMPEL-DOK mempertahankan tampilan dan keluaran sebagai Desa. |
| Periode perjalanan | Tanggal mulai dan selesai wajib, dapat mencakup beberapa hari; lama perjalanan dihitung otomatis. |
| Tahun judul | Default mengikuti tahun saat draft dibuat dan dapat diedit. |
| Tanggal dan tempat pembuatan | Tanggal laporan wajib; tempat diisi manual setiap laporan. |
| Rincian kegiatan | Jumlah fleksibel. Setiap kegiatan memiliki tanggal, waktu mulai/selesai, uraian, permasalahan, dan solusi. Rentang waktu dapat berbeda per kegiatan. |
| Isian opsional kosong | Dokumen menampilkan tanda minus sesuai template. |

Kegiatan diurutkan dan dikelompokkan per tanggal saat ekspor. Setiap tanggal hanya muncul sekali di awal kelompoknya. Periode laporan harus mencakup tanggal kegiatan. Waktu selesai tidak boleh lebih awal daripada waktu mulai.

### Draft, sinkronisasi, dan konflik

1. Draft dibuat dan disimpan lebih dahulu di SQLite lokal.
2. Tombol Simpan mencatat perubahan di perangkat dan memasukkannya ke antrean, baik saat offline maupun online.
3. Aplikasi mencoba sinkronisasi sekali saat sesi akun dimulai, termasuk saat aplikasi dibuka ulang atau web dimuat ulang. Selama sesi berjalan, pengguna dapat menekan **Sinkron** di sebelah kiri **Profil** pada beranda atau menggunakan tombol sinkronisasi pada Kalender. Kembali ke beranda menampilkan data lokal terbaru. Saat berhasil terhubung, aplikasi mengambil data Firestore dan membandingkan versi dasar (`baseVersion`) lokal dengan versi bersama.
4. Jika versi cocok, transaksi Firestore membuat versi berikutnya dan catatan audit.
5. Jika versi berubah di perangkat lain atau oleh admin, kedua isi disimpan sebagai konflik; aplikasi tidak menimpa versi terbaru secara diam-diam.
6. Konflik dapat diselesaikan dengan memilih versi Firestore, versi perangkat, atau menyimpan hasil gabungan. Konflik terbuka menonaktifkan ekspor.
7. Admin boleh mengubah draft pegawai. Versi mencatat UID serta peran pelaku.
8. Pegawai dapat menghapus draft dari daftar kerja setelah sinkronisasi berhasil. Draft ditandai tersembunyi dan dicatat di audit; admin tetap dapat melihat, memunculkan kembali, atau menghapusnya secara permanen.
9. Tombol **Duplikasi** pada setiap kartu draft membuat draft terpisah dengan isi laporan dan kegiatan yang sama. SIMPEL-DOK memberi ID draft, ID setiap kegiatan, serta waktu pembuatan dan pembaruan yang baru; draft sumber tetap utuh.
10. Salinan dimiliki akun yang sedang masuk di ruang kerja. SQLite menyimpan salinan dan menandainya untuk dikirim ke Firestore pada sinkronisasi berikutnya.
11. Duplikasi tidak melewati aturan validasi ekspor: salinan lengkap dapat diekspor; salinan yang belum lengkap tetap perlu dilengkapi terlebih dahulu.

### Kalender kerja pengguna

- Kalender menampilkan setiap tanggal dalam rentang draft Perjadin dengan identitas **Saya sendiri**, serta tanggal yang memiliki rincian kegiatan. Draft yang mencantumkan pegawai lain tidak muncul.
- Kalender hanya menampilkan Perjadin. Entri SK/ST lama tetap tersimpan tetapi disembunyikan, dan jenis tersebut tidak dapat dipilih untuk rencana baru dari kalender.
- Catatan disimpan di SQLite dan dikirim ke Firestore pada sinkronisasi berikutnya. Bila catatan yang sama diperbarui dari perangkat berbeda, salinan dengan waktu pembaruan terakhir digunakan; fitur ini belum memakai peninjauan konflik versi draft.
- Menyimpan rencana Perjadin membuat draft laporan untuk tanggal terpilih. Catatan menjadi tujuan awal laporan. Pengguna memilih Desa atau Kelurahan sebelum mengisi nama tujuan; pilihan jenis dan nama tujuan dapat diisi saat merencanakan atau dilengkapi nanti di draft. Kecamatan dapat diisi saat membuat rencana atau dilengkapi kemudian.
- Menghapus catatan kalender tidak menghapus draft terkait. Tanggal yang masih masuk rentang draft tetap tercatat di kalender.

### Aturan tiga hari kerja

- Draft belum lengkap memiliki tenggat tiga hari kerja setelah tanggal akhir perjalanan.
- Sabtu, Minggu, hari libur nasional, dan penutupan kantor yang tercatat tidak dihitung.
- Setelah tenggat lewat, draft disembunyikan dari daftar pegawai dan tetap tersedia bagi admin.
- Draft tersembunyi tetap ada sampai admin memulihkan atau menghapusnya.
- Pegawai dapat menyembunyikan draft sendiri lebih awal dari daftar kerja; ini tidak menghapus salinan Firestore.
- Pegawai dapat meminta pemulihan; admin memutuskan apakah draft ditampilkan kembali.
- Draft selesai setelah semua isian wajib valid dan sekurangnya satu rincian kegiatan tersedia.
- Kalender awal di repository mencakup 2026–2027. Admin dapat memperbarui kalender.
- Tidak ada pengingat push/email. Aplikasi memeriksa tenggat dan mengingatkan saat dibuka online.

Karena tidak ada server atau proses terjadwal, penyembunyian tidak dijalankan ketika seluruh perangkat sedang tutup/offline. Pemeriksaan terjadi pada sinkronisasi berikutnya.

### Ukuran keberhasilan dan pilot

Dua ukuran keberhasilan yang disepakati adalah mempercepat penyusunan laporan dan mengurangi laporan yang tertunda atau terlupakan. Perkiraan tiga hari kerja untuk menyelesaikan draft dan mengekspor dokumen menjadi baseline pilot, bukan target layanan yang dijamin. Waktu penyusunan aktual belum direkam; ukur baseline pilot sebelum menetapkan sasaran perbaikan.

### Ekspor

Ekspor hanya tersedia setelah isian wajib lengkap, sekurangnya satu rincian kegiatan tersedia, dan tidak ada konflik terbuka.

| Format | Perilaku |
|---|---|
| PDF | Landscape; web membuat file PDF, Android menyiapkan berkas untuk disimpan/dibagikan. |
| XLSX | Landscape, dapat diedit, tabel rincian ber-border, tanggal dikelompokkan, mengikuti template. |
| Word/DOCX | Landscape, dapat diedit, berisi tabel laporan dan penandatanganan. |

Tabel rincian memakai kolom **No**, **Tanggal/Jam**, **Uraian**, **Permasalahan**, dan **Solusi**. PDF mengulang kepala tabel ketika tabel berlanjut ke halaman berikutnya. Judul dirata-tengahkan; bagian identitas dan penandatanganan mengikuti format kantor. File hasil ekspor berada di perangkat pengguna, bukan arsip Firestore.

## 5. Layar aplikasi

Route Expo Router berada di `src/app/`.

| Route | Fungsi |
|---|---|
| `/login` | Masuk dengan email dan kata sandi; kirim ulang verifikasi. |
| `/register` | Pendaftaran pegawai mandiri. |
| `/auth-action` | Mengarahkan tindakan verifikasi/reset dari email ke layar SIMPEL-DOK. |
| `/verify-email` | Menyelesaikan verifikasi email Firebase. |
| `/forgot-password` | Meminta tautan reset kata sandi. |
| `/reset-password` | Menetapkan kata sandi baru dari email. |
| `/` | Beranda, carousel jenis dokumen, dashboard draft, pengingat, daftar draft, serta aksi Duplikasi/Hapus. |
| `/calendar` | Kalender tanggal draft Perjadin milik sendiri dan rencana Perjadin. |
| `/profile` | Memperbarui nama, NIP, dan jabatan akun. |
| `/report/new` | Membuat draft Perjadin. |
| `/report/[id]` | Mengisi, menyimpan, menyinkronkan, dan mengekspor laporan. |
| `/conflicts` | Meninjau dan menyelesaikan konflik versi. |
| `/restore-requests` | Meminta pemunculan kembali draft tersembunyi. |
| `/admin` | Mengelola akun dan melihat draft pegawai. |
| `/admin/audit` | Melihat catatan perubahan global atau per draft. |
| `/admin/holidays` | Mengelola hari libur dan penutupan kantor. |

Menu admin yang disembunyikan pada UI bukan perlindungan utama. Firestore Rules juga memeriksa peran pada setiap akses data.

### Panduan visual yang diterapkan

- Kanvas utama semua layar tetap putih. Kartu kepala halaman memakai biru tua, garis aksen hijau mint, dan teks terang.
- Judul besar memakai Manrope Variable; teks isi dan isian memakai Inter Variable. Kedua font disimpan lokal dan tersedia di web serta Android.
- Kepala kartu pada dashboard admin, formulir utama, kalender, dan autentikasi memakai bidang warna atau tint agar hierarki mudah dipindai.
- Ringkasan komposisi draft memakai hijau terang untuk **Siap cetak** dan merah untuk **Belum selesai**. Kartu draft Perjadin memakai kepala biru lembut.
- Kartu jenis dokumen pada carousel memakai aksen yang berbeda untuk Perjadin, SK, dan ST; kartu terpilih mendapat latar tint. Perpindahan isi carousel memakai transisi geser dan pudar yang singkat.
- Pola kepala/konten dan indikator kartu diadaptasi dari contoh publik [21st.dev](https://dev.21st.dev/%40wensity/components/card) ke komponen Expo/React Native. Tampilan menyesuaikan lebar layar web dan Android.
- Tombol **Duplikasi** dan **Hapus** dikelompokkan berdekatan pada kartu draft supaya aksi untuk satu draft mudah ditemukan.

## 6. Arsitektur teknis

```mermaid
flowchart LR
  Web[Web SIMPEL-DOK] --> Auth[Firebase Authentication]
  Android[Android SIMPEL-DOK] --> Auth
  Web --> Rules[Firestore Security Rules]
  Android --> Rules
  Rules --> Firestore[(Cloud Firestore)]
  Web --> SQLiteW[(SQLite lokal)]
  Android --> SQLiteA[(SQLite lokal)]
  SQLiteW -. saat sinkronisasi .-> Rules
  SQLiteA -. saat sinkronisasi .-> Rules
  Web --> Export[PDF / XLSX / DOCX lokal]
  Android --> Export
```

### Keamanan dan batas kepercayaan

- Aplikasi Firebase JS SDK berbicara langsung ke layanan Auth dan Firestore.
- `firestore.rules` memeriksa UID, status verifikasi email, status aktif, pemilik dokumen, dan peran admin.
- Aturan `/calendarEntries/{entryId}` mengizinkan akun aktif membaca/mengubah entri kalender miliknya sendiri dan menolak penghapusan fisik. Aplikasi menggunakan penanda hapus.
- Duplikasi draft membuat dokumen baru sebagai pemilik akun yang sedang masuk; fitur ini menggunakan izin `create` draft yang telah tersedia dan tidak memerlukan perubahan Rules khusus.
- Firebase client config bukan rahasia; kredensial service account tidak dibutuhkan dan tidak boleh ditambahkan ke aplikasi.
- SQLite adalah tempat draft offline. Firestore adalah salinan bersama lintas perangkat.
- Ekspor dibuat di klien setelah validasi.
- Audit mencatat UID dan peran yang dikirim aplikasi, dan dokumen audit yang tersimpan tidak dapat diubah/dihapus lewat klien. Karena tidak ada backend tepercaya, deskripsi tindakan/daftar bidang masih dibuat klien dan audit bukan bukti forensik yang mustahil dipalsukan.
- Fitur yang memerlukan pekerjaan saat aplikasi tutup, audit tepercaya, atau kontrol khusus server dapat ditambahkan kelak melalui Cloud Functions/backend kecil tanpa memindahkan seluruh penyimpanan dari Firestore.

### Teknologi

| Area | Pilihan |
|---|---|
| Web dan Android | Expo SDK 58, Expo Router, React 19, React Native 0.88 |
| Bahasa aplikasi | TypeScript |
| Firebase | Firebase JavaScript SDK untuk Authentication dan Firestore |
| Persistensi Auth Android | AsyncStorage |
| Penyimpanan draft offline | `expo-sqlite` |
| Tautan tindakan email | Firebase Authentication templates dan route `/auth-action` |
| PDF | Template HTML dan pembuat PDF web/Android |
| XLSX | `xlsx-js-style` |
| Word | `docx` |
| Website production | Expo web export pada Vercel |

### Peta source code

| Lokasi | Isi |
|---|---|
| `src/app/` | Route dan layar web/Android. |
| `src/app/_layout.tsx` | Provider SQLite, sesi, safe area, dan penjagaan route/peran. |
| `src/app/auth-action.tsx` | Arahkan `mode` dan `oobCode` Firebase ke layar tindakan. |
| `src/lib/firebase.ts` | Konfigurasi dan instance Firebase Auth/Firestore. |
| `src/lib/cloud.ts` | Operasi akun, draft, versi, konflik, audit, dan kalender langsung ke Firestore. |
| `src/lib/session.tsx` | State sesi, Auth, verifikasi email, reset kata sandi, dan profil. |
| `src/lib/local/sqlite.ts` | SQLite lokal, draft, profil, antrean, metadata sync, dan konflik. |
| `src/lib/sync.ts` | Sinkronisasi SQLite dan Firestore. |
| `src/lib/business-days.ts` | Hitung hari kerja dan tenggat. |
| `src/data/holidays.json` | Kalender libur nasional awal. |
| `src/lib/report.ts` | Tipe data, validasi, perhitungan, pengelompokan kegiatan, dan layout ekspor. |
| `src/lib/export.ts`, `src/lib/export-docx.ts` | Ekspor PDF, XLSX, dan Word. |
| `src/lib/theme.ts` | Token tema UI. |
| `firestore.rules` | Aturan akses Firebase. |
| `firebase.json` | Menunjuk berkas aturan Firestore untuk Firebase CLI. |
| `docs/arsitektur-penyimpanan.md` | Struktur data, sinkronisasi, keamanan, dan keterbatasan. |

## 7. Data Firestore

| Koleksi | Isi utama |
|---|---|
| `users/{uid}` | Username, email, nama, NIP, jabatan, role, status aktif/verifikasi, dan metadata akun. Kata sandi berada di Firebase Authentication. |
| `usernameIndex/{hash}` | Username ternormalisasi ke UID untuk menjamin username unik. Aplikasi hanya dapat membaca satu kunci yang diketahui. |
| `drafts/{draftId}` | Laporan terbaru, pemilik, versi aktif, status lengkap/tersembunyi, tenggat, aktor terakhir, dan waktu. |
| `drafts/{draftId}/versions/{versionId}` | Snapshot laporan per versi, UID/peran aktor, dan waktu. |
| `draftConflicts/{conflictId}` | Salinan perubahan konflik, pemilik, versi, aktor, dan status penyelesaian. |
| `openDraftConflicts/{draftId}` | ID konflik terbuka untuk sebuah laporan. |
| `auditLog/{auditId}` | Pelaku, tindakan, jenis/ID objek, bidang berubah, dan waktu. Hanya admin dapat membaca daftar. |
| `holidays/{YYYY-MM-DD}` | Hari libur nasional dan penutupan kantor. |
| `calendarEntries/{entryId}` | Catatan kalender pemilik akun. UI kalender hanya menampilkan Perjadin yang terhubung ke draft identitas “Saya sendiri”; entri SK/ST lama tidak dihapus, tetapi tidak ditampilkan. |
| `appSettings/{settingId}` | Penanda kalender awal dan pengaturan sistem. |

Project yang sebelumnya memakai API SIMPEL-DOK dapat mempertahankan profil Firebase Authentication dan koleksi Firestore yang sudah ada selama UID Auth sama dengan ID dokumen `users/{uid}`. Koleksi `sessions`, `emailIndex`, dan data lama lain dari API tidak dipakai aplikasi baru. Jangan menghapusnya sebelum pemilik project memastikan tidak ada kebutuhan arsip atau rollback.

SQLite lokal menggunakan tabel `drafts`, `local_profile`, `local_auth`, `sync_meta`, dan `local_conflicts`. Metadata sync menyimpan pemilik, versi pusat terakhir, status antrean/konflik/tersembunyi, permintaan pemulihan, dan waktu sinkronisasi.

## 8. Menyiapkan lingkungan lokal

### Prasyarat

- Node.js 22 atau lebih baru dan npm.
- Project Firebase dengan Authentication Email/Password serta Cloud Firestore.
- Emulator Android bila menjalankan Android dari komputer.
- Firebase CLI untuk memasang aturan Firestore.

### Konfigurasi Firebase

1. Pada Firebase Console, pilih atau buat project pengembangan.
2. Daftarkan aplikasi Web melalui **Project settings → General → Your apps → Add app**. Nilai Web config dipakai bersama oleh web dan Android Firebase JS SDK.
3. Aktifkan provider **Email/Password** pada **Authentication → Sign-in method**.
4. Buat Cloud Firestore.
5. Salin `.env.example` menjadi `.env` jika file lokal belum ada. Jika `.env` sudah ada, tambahkan nilai yang belum tersedia tanpa menimpa isinya.
6. Isi `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`, `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, dan `EXPO_PUBLIC_FIREBASE_APP_ID` dari Web config.
7. Biarkan `EXPO_PUBLIC_APP_URL` kosong untuk pengembangan lokal. Web memakai alamat yang sedang dibuka; Android memakai halaman tindakan Firebase agar tidak diarahkan ke `localhost` pada ponsel. Isi alamat website produksi hanya untuk build produksi.
8. Pasang `firestore.rules` ke project pengembangan.
9. Tambahkan `localhost` dan domain dev/production pada **Authentication → Settings → Authorized domains**.
10. Mulai ulang Expo setelah mengubah `.env`.

Jika `.env` sudah berisi pengaturan server versi sebelumnya, tambahkan enam variabel `EXPO_PUBLIC_FIREBASE_*` dengan nama yang persis sama seperti di `.env.example`. Variabel lama seperti `FIREBASE_WEB_API_KEY`, alamat API, service account, dan SMTP tidak dibaca aplikasi web/Android serta tidak perlu disalin ke konfigurasi baru.

Konfigurasi `EXPO_PUBLIC_*` terlihat dalam bundle aplikasi dan bukan password. Jangan memasukkan service account, private key, atau password admin ke variabel tersebut.

### Menjalankan web dan Android

```powershell
npm ci
npx expo start
```

Tekan `w` untuk web atau `a` untuk Android. Untuk web saja:

```powershell
npx expo start --web
```

### Firebase Emulator Suite (opsional)

Atur `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` dan `EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST`, misalnya `127.0.0.1:9099` dan `127.0.0.1:8080`. Emulator harus aktif di komputer sebelum aplikasi dijalankan. Emulator Android biasanya perlu alamat komputer yang dapat dijangkau emulator, misalnya `10.0.2.2` sebagai host. Kosongkan kedua variabel untuk memakai project Firebase yang diatur pada konfigurasi aplikasi.

### Admin pertama

Project yang sudah memiliki profil admin dari versi sebelumnya dapat memakai akun tersebut bila `users/{uid}` menyimpan `role: "admin"`, `active: true`, dan `email_verified_at` serta UID-nya sama dengan Firebase Authentication.

Untuk project Firebase baru, buat user pertama melalui Authentication Console, lalu buat `users/{uid}` di Firestore Console dengan `username`, `email`, `name`, `nip`, `position`, `role: "admin"`, `email_verified_at` berupa waktu verifikasi, `active: true`, `must_reset_password: false`, serta `created_at` dan `updated_at`. Buat pula dokumen `usernameIndex/{sha256(username-lowercase)}` dengan `user_id` dan `username`. Lakukan setup ini hanya untuk admin pertama; aturan klien tidak mengizinkan pengguna membuat dirinya admin.

### Perintah pengembangan

| Perintah | Tujuan |
|---|---|
| `npx expo start` | Menjalankan Expo web/Android. |
| `npx expo start --web` | Menjalankan web. |
| `npx expo run:android` | Build dan jalankan Android lokal. |
| `npx expo lint` | Lint proyek Expo. |
| `npx tsc --noEmit` | Typecheck TypeScript. |
| `npx expo-doctor` | Diagnostik konfigurasi dan dependency Expo. |
| `firebase deploy --only firestore:rules` | Memasang aturan Firestore ke project Firebase yang dipilih. |

Project memakai npm lockfile. Ikuti `AGENTS.md` saat menambah dependency atau menyentuh API Expo.

## 9. Variabel lingkungan

| Variabel | Penggunaan |
|---|---|
| `EXPO_PUBLIC_FIREBASE_API_KEY` | `apiKey` aplikasi Web Firebase. Konfigurasi publik klien. |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | `authDomain` dari Web config. |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | Project Firebase. |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | `storageBucket` dari Web config. |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` dari Web config. |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | `appId` dari Web config. |
| `EXPO_PUBLIC_APP_URL` | Opsional. Alamat website untuk kembali dari tautan email, tanpa `/auth-action`. Untuk lokal biarkan kosong; web memakai alamat yang sedang dibuka dan Android memakai handler Firebase. |
| `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` | Opsional, host dan port Auth Emulator, contoh `127.0.0.1:9099`. |
| `EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST` | Opsional, host dan port Firestore Emulator, contoh `127.0.0.1:8080`. |

Tidak ada lagi `EXPO_PUBLIC_API_URL`, port server SIMPEL-DOK, service account, API key khusus server, SMTP, atau bootstrap admin di konfigurasi aplikasi.

## 10. Verifikasi, email, dan deployment web

### Templat tindakan email Firebase

1. Buka **Firebase Console → Authentication → Templates**.
2. Periksa templat verifikasi alamat email dan reset kata sandi.
3. Atur URL tindakan kustom ke `https://DOMAIN-WEB/auth-action` bila ingin tindakan kembali ke route SIMPEL-DOK. Domain tujuan harus sama dengan domain pada `EXPO_PUBLIC_APP_URL` dan sudah diizinkan Firebase.
4. Untuk Android build produksi, isi `EXPO_PUBLIC_APP_URL` dengan domain website produksi agar email dibuka melalui halaman web yang sama.
5. Uji tautan verifikasi dan reset dari email nyata sebelum pilot.

Firebase Authentication mengirim email; SIMPEL-DOK tidak memerlukan SMTP. Pengiriman berhasil tetap bergantung pada status Firebase project dan konfigurasi templat/domain.

### Deploy Firestore Rules

1. Pilih project yang benar dengan `firebase use --add` atau gunakan flag `--project`.
2. Periksa alias project sebelum melanjutkan.
3. Jalankan `firebase deploy --only firestore:rules`.
4. Periksa Rules pada Firebase Console setelah deploy.

Aturan pada repository tidak mengubah project Firebase sampai langkah deploy dijalankan. Jangan menguji rules baru langsung pada data produksi.

Versi repository saat ini memuat tambahan Rules untuk `calendarEntries`, yang diperlukan agar kalender pribadi dapat disinkronkan. Jika project Firebase belum menerima aturan sejak fitur kalender ditambahkan, deploy versi terbaru ini. Perubahan tombol Duplikasi sendiri tidak menambah atau mengubah Rules.

### Deploy website melalui GitHub dan Vercel

Susunannya menjadi **GitHub untuk source, Vercel untuk website, Firebase Authentication untuk akun, dan Firestore untuk data**. Tidak ada API Cloud Run yang perlu dibuat atau alamat API yang perlu dipasang.

1. Pastikan `app.json` memakai `web.output: "single"` dan `vercel.json` memiliki fallback route ke `/` agar URL seperti `/report/ID-DRAFT` dapat dibuka langsung.
2. Pastikan file `.env` dan data lokal tidak masuk Git. Buat repository GitHub private jika belum ada.
3. Commit dan push source ke GitHub, lalu pada Vercel pilih **Add New → Project** dan impor repository SIMPEL-DOK.
4. Gunakan pengaturan:

   | Pengaturan | Nilai |
   |---|---|
   | Root Directory | `.` |
   | Framework Preset | Other |
   | Build Command | `npx expo export --platform web` |
   | Output Directory | `dist` |
   | Production Branch | `main` |
   | Node.js | `22.x` |

5. Pada Vercel → **Project → Settings → Environment Variables**, tambahkan konfigurasi `EXPO_PUBLIC_FIREBASE_*` yang sama dari project Firebase yang dipilih dan `EXPO_PUBLIC_APP_URL` berisi domain production Vercel. Nilai ini konfigurasi publik, bukan secret.
6. Tambahkan domain Vercel pada **Firebase Authentication → Settings → Authorized domains**. Periksa juga URL tindakan email dan templatenya.
7. Deploy atau redeploy production. Variabel `EXPO_PUBLIC_*` disematkan saat build; setiap perubahan nilainya perlu build baru.
8. Deploy `firestore.rules` ke project Firebase yang sama.
9. Uji login admin, daftar/aktivasi pegawai, tautan verifikasi/reset, penyimpanan draft, dua perangkat, konflik versi, pemulihan draft, kalender, serta route langsung `/report/ID-DRAFT`.
10. Pastikan Vercel preview tidak memakai project Firestore production kecuali memang dikehendaki. Lebih aman gunakan project development/staging terpisah.

Vercel hanya menerbitkan website. Untuk aplikasi Android, masukkan konfigurasi Firebase production sebagai environment pada build Android/EAS dan distribusikan APK/AAB terpisah. Uji kembali Auth, SQLite offline, sinkronisasi, konflik, serta ekspor pada build tersebut.

### Status deployment

Dokumentasi dan file konfigurasi tidak berarti Vercel, GitHub, Auth, Firestore, domain, dan email sudah dipasang pada akun pemilik project. Tandai deployment selesai setelah domain production, rules, email, backup, dan alur aplikasi benar-benar diperiksa.

## 11. Keamanan dan perlindungan data

- Laporan memuat identitas pegawai dan informasi perjalanan. Batasi akses, lindungi perangkat, dan simpan ekspor di media kantor yang disetujui.
- Jangan commit `.env`, data pegawai, token, atau file kredensial.
- Firebase Web config dan API key adalah konfigurasi klien; jangan menganggapnya rahasia. Jangan pernah meletakkan service account/private key dalam aplikasi.
- Aturan Firestore melarang akses pengguna biasa ke akun/draft lain dan melarang pengguna mengubah role, UID, username, atau status aktif.
- Login memerlukan Firebase Auth dan Firestore Rules yang benar. Atur Authentication Authorized Domains untuk alamat web yang dipakai.
- Karena akses data berasal dari klien, perubahan admin dan kalender harus online. Ketika offline, SQLite tetap menyimpan pekerjaan laporan.
- Audit memeriksa UID/peran, tetapi keterangan tindakan berasal dari aplikasi. Kebutuhan audit antimanipulasi perlu backend tepercaya.
- Aturan tenggat berjalan saat aplikasi dibuka online; tidak ada job terjadwal di susunan tanpa API.
- Sebelum pilot, tetapkan pengelola insiden, retensi audit, akun tidak aktif, prosedur ekspor/penghapusan, dan siapa yang boleh mengakses data.

## 12. Tahapan scaling

Scaling ditentukan oleh hasil pilot dan pengukuran. Firebase mengurangi kebutuhan mengelola server, tetapi keamanan rules, query, histori, dan biaya tetap perlu ditinjau.

### Tahap 0 — Baseline dan pilot terbatas

**Tujuan:** memastikan alur inti pada satu kantor dan kelompok pengguna terbatas.

- Pisahkan project Firebase development dan production.
- Pasang rules sebelum memberi akses akun pegawai.
- Uji alur Firebase Auth: pendaftaran, verifikasi dengan aktivasi otomatis, reset mandiri, reset admin, penonaktifan admin, dan pengaktifan kembali.
- Uji web/Android online-offline, penyimpanan SQLite, sinkronisasi dua perangkat, konflik, tenggat, audit, dan semua ekspor.
- Uji templat email, domain production, authorized domains, serta tautan `/auth-action`.
- Siapkan backup Firestore dan lakukan latihan pemulihan sebelum data operasional disimpan. Tinjau biaya backup sebelum mengaktifkannya.
- Ukur waktu mulai-sampai-ekspor, waktu penyelesaian draft, keberhasilan sync, konflik, bantuan admin, dan kegagalan ekspor. Tetapkan sasaran setelah baseline.

**Syarat lanjut:** tidak ada draft hilang dalam skenario offline, ekspor diterima kantor, akses admin sesuai, dan latihan pemulihan berhasil.

### Tahap 1 — Produksi stabil untuk satu kantor

**Tujuan:** meningkatkan penggunaan tanpa mengubah model organisasi.

- Tambahkan tes unit untuk validasi laporan, perhitungan hari kerja, resolusi konflik, dan layout ekspor.
- Tambahkan tes rules menggunakan Firebase Emulator Suite untuk owner/admin, draft tersembunyi, aktivasi, audit, dan kalender.
- Tambahkan pemantauan error klien, kegagalan Auth/Firestore, jumlah konflik, dan biaya baca/tulis.
- Tambahkan pagination dan filter Firestore untuk daftar admin saat jumlah dokumen meningkat.
- Perbarui kalender nasional tiap tahun melalui admin dan tinjau sumber resminya.
- Tinjau audit client-generated dan tentukan apakah operasi tertentu perlu dipindah ke Cloud Functions.
- Tetapkan backup, retensi, penghapusan, dan pemulihan akun.

**Syarat lanjut:** pengukuran stabil, query tidak memuat seluruh koleksi bila tidak diperlukan, dan admin dapat menangani gangguan.

### Tahap 2 — Beberapa unit/kantor

**Tujuan:** memisahkan data dan hak akses antar unit.

- Tambahkan `officeId` pada user, draft, audit, dan kalender bila organisasi memerlukannya.
- Definisikan peran terlingkup: pegawai, admin kantor, dan admin pusat bila diperlukan.
- Terapkan batas tenant di Firestore Rules dan query. Jangan hanya menyembunyikan data pada UI.
- Rancang migrasi idempotent, verifikasi jumlah/relasi data, serta rollback.
- Tentukan apakah kalender nasional bersama sedangkan penutupan kantor khusus unit.
- Tambahkan pengujian isolasi lintas tenant.

**Syarat lanjut:** data satu kantor tidak dapat dibaca admin kantor lain, termasuk dari query yang dimodifikasi.

### Tahap 3 — Volume tinggi dan otomasi

**Tujuan:** menjaga kinerja saat pemakaian, histori, dan kebutuhan otomatisasi bertambah.

- Load test alur nyata: login, sinkronisasi pagi, ekspor, dan admin membuka draft bersamaan.
- Tinjau indeks komposit, ukuran dokumen/versi, pola baca, biaya, dan kapasitas Firestore.
- Tambahkan Cloud Functions atau backend kecil hanya untuk kebutuhan tepercaya, seperti audit kuat, penyembunyian tepat waktu, ekspor antrean, atau notifikasi otomatis.
- Buat proses terjadwal idempotent dan aman untuk dijalankan ulang.
- Untuk arsip file, gunakan object storage seperti Cloud Storage dengan akses terbatas; jangan simpan file besar di Firestore.
- Tetapkan target pemulihan dan uji backup berkala.
- Pisahkan analitik dari query operasional jika laporan agregat membebani aplikasi.

**Syarat lanjut:** SLO, pemulihan, biaya, dan load test memenuhi kebutuhan kantor.

### Tahap 4 — SK, ST, dan kematangan produk

- Rancang setiap jenis dokumen sebagai tipe/template berversi dengan validasi dan eksportirnya sendiri.
- Pisahkan komponen umum (akun, draft, audit, sinkronisasi) dari kebutuhan khusus Perjadin.
- Periksa PDF/XLSX/DOCX setiap versi template.
- Tetapkan retensi dokumen final dan penanganan template lama.
- Tambahkan SSO atau integrasi kantor setelah pemilik data dan aturan akses disepakati.

## 13. Titik perhatian sebelum skala bertambah

1. **Audit:** catatan dibuat oleh klien; gunakan Cloud Functions/backend tepercaya jika audit tidak boleh dipalsukan.
2. **Tenggat:** tidak ada job saat aplikasi tutup; pindahkan ke proses terjadwal jika butuh waktu presisi.
3. **Daftar besar:** tambahkan pagination/filter saat jumlah draft, user, atau audit meningkat.
4. **Multi-kantor:** model sekarang belum memiliki tenant atau `officeId`.
5. **Kalender:** seed awal berakhir 2027 dan perlu pembaruan tahunan.
6. **Rules:** setiap perubahan skema/fitur harus diikuti pemeriksaan aturan dan pengujian emulator.
7. **Observability:** atur pemantauan dan alert Firebase pada project yang benar.
8. **Retensi:** tentukan masa simpan audit, draft final, akun tidak aktif, serta penghapusan.

## 14. Pemeriksaan dan rilis

Sebelum rilis, jalankan lint dan typecheck. Sebelum production, lengkapi:

- Tes rules dengan pengguna pegawai, admin, tidak aktif, dan belum terverifikasi.
- Tes sinkronisasi dua perangkat termasuk perangkat lama yang kembali online.
- Tes tenggat dengan hari libur nasional/penutupan kantor.
- Tes web desktop, browser mobile, dan Android kantor.
- Pemeriksaan PDF/XLSX/DOCX terhadap template dan hasil cetak.
- Smoke test email verifikasi dan reset pada domain production.
- Pemeriksaan Firestore Rules, environment Vercel, authorized domains, dan backup.
- Catatan versi dan cara rollback website/aplikasi.

## 15. Glosarium

| Istilah | Arti |
|---|---|
| Draft | Laporan yang masih dapat diubah. |
| Siap ekspor | Isian wajib lengkap, minimal satu rincian, tanpa konflik terbuka. |
| Pemilik draft | Akun yang menyimpan draft; bisa berbeda dari pegawai di dokumen. |
| `baseVersion` | Versi Firestore terakhir yang diketahui perangkat sebelum perubahan dikirim. |
| Konflik | Perubahan lokal dikirim dari versi lama sementara data Firestore sudah berubah. Kedua versi disimpan. |
| Audit | Catatan pelaku, tindakan, objek, waktu, dan bidang yang berubah. |
| Tenant | Batas pemisahan data antar kantor/unit; belum diterapkan. |
| RPO/RTO | Batas toleransi kehilangan data dan waktu pemulihan setelah gangguan. |

## 16. Referensi teknis

- [Expo: Menggunakan Firebase pada Expo](https://docs.expo.dev/guides/using-firebase/)
- [Expo SDK 58: Crypto](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/)
- [Firebase Authentication: persistensi sesi](https://firebase.google.com/docs/auth/web/auth-state-persistence)
- [Firebase Authentication: custom email action handler](https://firebase.google.com/docs/auth/custom-email-handler/)
- [Firebase Authentication: tautan tindakan email](https://firebase.google.com/docs/auth/web/passing-state-in-email-actions)
- [Firestore Security Rules: kondisi](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Firestore: transaksi](https://firebase.google.com/docs/firestore/manage-data/transactions)
- [Firestore: dukungan offline](https://firebase.google.com/docs/firestore/manage-data/enable-offline)
- [Firestore: praktik terbaik](https://firebase.google.com/docs/firestore/best-practices)
- [Firestore: backup](https://firebase.google.com/docs/firestore/backups)
- [Expo: publikasi website](https://docs.expo.dev/guides/publishing-websites/)
- [Expo Router: static rendering](https://docs.expo.dev/router/web/static-rendering/)
- [Vercel: GitHub integration](https://vercel.com/docs/git/vercel-for-github)
- [Vercel: rewrites](https://vercel.com/docs/routing/rewrites)
- [Vercel: environment variables](https://vercel.com/docs/environment-variables)
