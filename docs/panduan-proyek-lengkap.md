# Panduan Lengkap Proyek SIMPEL

**Nama:** Sistem Penyusunan E-Laporan (SIMPEL)  
**Pembaruan:** 26 November 2026  
**Status:** MVP untuk satu jenis laporan, web dan Android

Dokumen ini merangkum tujuan produk, fitur, aturan kerja, arsitektur, pengembangan lokal, operasi, dan tahapan scaling. Status “sudah tersedia” berarti kodenya ada di repository; hal itu tidak membuktikan bahwa project Firebase, SMTP, atau hosting produksi telah dikonfigurasi.

## 1. Ringkasan proyek

SIMPEL membantu pegawai menyusun laporan perjalanan dinas dari template, menyimpan pekerjaan sebagai draft, melanjutkan pengisian tanpa internet, dan menghasilkan dokumen yang siap digunakan. Tujuan produk adalah mengurangi waktu penyusunan manual dan risiko laporan tertunda atau terlupakan.

| Bagian | Kondisi saat ini |
|---|---|
| Platform | Web dan Android dari satu aplikasi Expo/React Native |
| Jenis dokumen aktif | Laporan Perjalanan Dinas (Perjadin) |
| Jenis dokumen rencana | Surat Keputusan (SK) dan Surat Tugas (ST) |
| Hasil ekspor | PDF landscape, XLSX dapat diedit, Word/DOCX landscape dapat diedit |
| Penyimpanan lokal | SQLite di browser/perangkat |
| Penyimpanan bersama | Firestore melalui API SIMPEL |
| Autentikasi | Firebase Authentication melalui API SIMPEL |
| Pengguna | Pegawai dan admin; admin juga memakai tampilan pengguna untuk draft sendiri |
| Deployment | Repository menyediakan server dan konfigurasi contoh; layanan produksi perlu diverifikasi terpisah |

## 2. Tujuan dan batas cakupan

### Tujuan MVP

- Mengganti penyalinan manual ke format laporan Perjadin kantor dengan formulir terstruktur.
- Membolehkan satu akun menyimpan beberapa draft sekaligus.
- Mendukung laporan untuk pemilik akun sendiri atau pegawai lain.
- Menyimpan draft saat offline dan mencoba sinkronisasi saat jaringan tersedia.
- Memungkinkan admin membantu draft pegawai, membedakan perubahan admin, dan memulihkan draft tersembunyi.
- Menghasilkan PDF, XLSX, dan DOCX dari tata letak laporan yang sama.

### Belum tersedia

- SK dan ST masih berupa pilihan jenis dokumen yang belum aktif. Format, isian, validasi, dan ekspornya belum tersedia.
- Belum ada model banyak kantor/instansi (multi-tenant). Admin saat ini bekerja dalam satu ruang data SIMPEL.
- Berkas ekspor dibuat di aplikasi; tidak ada penyimpanan arsip hasil ekspor di server.
- Belum ada pipeline deployment, observability produksi, atau test suite otomatis di repository.
- Belum ada kebijakan retensi arsip final. Aturan tiga hari hanya untuk draft yang belum lengkap.

## 3. Peran dan hak akses

| Peran | Kemampuan |
|---|---|
| Pegawai | Mendaftar, memverifikasi email, menunggu aktivasi, mengelola profil sendiri, membuat/mengubah draft miliknya, ekspor laporan lengkap, meminta pemulihan draft tersembunyi, meninjau konflik versi sendiri. |
| Admin | Kemampuan pengguna biasa untuk akunnya sendiri; melihat draft pegawai; membuat, mengaktifkan, menonaktifkan akun; memulai reset kata sandi; mengubah, mengekspor, memulihkan, atau menghapus draft; melihat audit; mengatur kalender hari non-kerja. |

Akun pembuat draft berbeda dari pegawai yang identitasnya tercantum di dokumen. Pemilik akun tetap tercatat sebagai pemilik draft, sedangkan nama, NIP, dan jabatan dalam laporan dapat diisi manual untuk pegawai lain. Perubahan admin dibedakan di riwayat versi dan audit.

## 4. Fitur dan aturan kerja

### Akun dan sesi

1. Pegawai dapat mendaftar sendiri dengan username unik, email pemulihan, nama, kata sandi, serta profil awal.
2. Admin juga dapat membuat akun pegawai.
3. Email perlu diverifikasi. Pendaftaran mandiri menunggu aktivasi admin setelah email diverifikasi.
4. Kata sandi minimum 12 karakter. Firebase Authentication menangani kredensial; kata sandi tidak disimpan sebagai profil Firestore.
5. Reset kata sandi tersedia melalui email terverifikasi dan dapat dimulai admin.
6. Web menggunakan cookie sesi HttpOnly. Android menyimpan token sesi melalui SecureStore.
7. Sesi server berlaku tujuh hari. Logout membersihkan sesi lokal dan meminta server menghapus sesi.

### Penyusunan laporan

| Isian | Aturan |
|---|---|
| Pegawai yang tercantum | Default mengikuti profil akun; dapat diganti menjadi pegawai lain. Identitas dapat diisi manual. |
| Nama, NIP, jabatan | Wajib; NIP boleh diisi tanda minus bila tidak tersedia. |
| Nomor surat tugas | Wajib. |
| Tujuan perjalanan, desa, dan kecamatan | Wajib. Nama desa dan kecamatan dimasukkan ke kalimat pembuka laporan; kecamatan awal mengikuti template dan dapat diedit. |
| Periode perjalanan | Tanggal mulai dan selesai wajib; dapat mencakup beberapa hari. Lama perjalanan dihitung otomatis. |
| Tahun judul | Default mengikuti tahun berjalan saat draft dibuat; pengguna dapat mengeditnya. |
| Tanggal dan tempat pembuatan | Tanggal laporan wajib; tempat diisi manual untuk setiap laporan. |
| Rincian kegiatan | Jumlah fleksibel. Masing-masing memiliki tanggal, waktu mulai/selesai, uraian, permasalahan, dan solusi. Rentang waktu dapat berbeda per kegiatan. |
| Isian opsional kosong | Ditampilkan sebagai tanda minus pada dokumen sesuai template. |

Tanggal kegiatan diurutkan dan dikelompokkan saat ekspor. Untuk beberapa kegiatan pada tanggal yang sama, tanggal ditampilkan sekali per kelompok. Periode laporan harus mencakup tanggal seluruh kegiatan. Waktu harus valid dan waktu selesai tidak boleh lebih awal daripada waktu mulai.

### Draft, sinkronisasi, dan konflik

1. Draft baru memakai data awal dari profil dan disimpan di SQLite.
2. Tombol **Simpan draft** menyimpan pekerjaan lokal, termasuk saat offline.
3. Saat jaringan tersedia, aplikasi mengambil versi server dan mengirim perubahan lewat API.
4. Server membandingkan versi dasar (baseVersion) dengan versi Firestore. Jika sama, server membuat versi baru; jika berbeda, kedua sisi disimpan sebagai konflik.
5. Konflik dapat diselesaikan dengan memilih versi server, versi perangkat, atau isi gabungan. Jika server berubah lagi, aplikasi meminta sinkronisasi ulang.
6. Konflik terbuka menonaktifkan ekspor draft tersebut.
7. Admin dapat mengubah draft pegawai; versi dan audit menyimpan aktor serta perannya.

### Aturan draft tiga hari kerja

- Draft belum lengkap memiliki tenggat tiga hari kerja setelah tanggal akhir perjalanan.
- Sabtu, Minggu, libur nasional, dan penutupan kantor pada kalender tidak dihitung.
- Setelah lewat tenggat, draft disembunyikan dari daftar pegawai, tetapi tetap tersedia bagi admin.
- Draft tersembunyi tetap berada di ruang admin sampai dipulihkan atau dihapus permanen oleh admin.
- Pegawai dapat meminta draft ditampilkan kembali; admin memutuskan pemulihannya.
- Draft selesai jika isian wajib valid dan minimal satu rincian kegiatan valid.
- Kalender seed dalam repository mencakup tahun 2026–2027. Admin dapat mengubah kalender; tanggal mendatang perlu diperbarui berdasarkan pengumuman resmi.
- Saat pegawai membuka beranda, aplikasi menampilkan pengingat draft yang belum selesai. Tidak ada pengingat push/email untuk draft.

### Sasaran keberhasilan dan baseline pilot

- Dua ukuran keberhasilan yang disepakati adalah mempersingkat penyusunan laporan dan mengurangi laporan yang tertunda/terlupakan.
- Perkiraan awal penyelesaian dan ekspor adalah paling lambat tiga hari kerja setelah perjalanan dinas. Ini target proses pegawai untuk diukur pada pilot, bukan janji waktu pemrosesan server.
- Ekspor saat ini dijalankan di web/Android setelah draft lengkap, sehingga aplikasi tidak menyediakan antrean ekspor server tiga hari. Browser atau perangkat menyiapkan file secara lokal.
- Beranda menampilkan jumlah draft yang terlihat, jumlah siap ekspor, jumlah belum selesai, dan persentase penyelesaian. Saat ini angka waktu penyusunan aktual tidak direkam; ukur baseline pilot secara terpisah sebelum menetapkan target perbaikan.

### Ekspor

Ekspor tersedia hanya saat laporan lengkap dan tidak memiliki konflik terbuka.

| Format | Perilaku |
|---|---|
| PDF | Tata letak landscape. Web membuka dokumen pada jendela khusus dan dialog cetak dapat menyimpan sebagai PDF; Android membuat berkas lalu membukanya melalui lembar berbagi. |
| XLSX | Workbook dapat diedit, halaman landscape, tabel rincian ber-border, tanggal dikelompokkan, dan tata letak mengikuti template laporan. |
| Word/DOCX | Dokumen landscape yang dapat diedit dengan tabel laporan dan bagian penandatanganan. |

Format tabel rincian memiliki kolom **No**, **Tanggal/Jam**, **Uraian**, **Permasalahan**, dan **Solusi**. Tanggal kegiatan muncul satu kali pada awal kelompok tanggal, kemudian diikuti waktu setiap kegiatan. XLSX memakai border tabel; PDF mengulang kepala tabel saat tabel berlanjut ke halaman berikutnya. Dua baris judul dicetak bold, rata tengah, dan digabung melintasi lima kolom. Label identitas dipisahkan dari nilainya; penandatanganan berada di kolom paling kanan dan rata tengah dengan ruang tiga baris sebelum nama. Lebar kolom diatur agar label identitas dan nomor kegiatan tetap terbaca.

Berkas ekspor belum diunggah ke server dan bukan arsip pusat SIMPEL. Pengguna menyimpan hasil pada media kantor yang ditetapkan.

## 5. Layar aplikasi

Route Expo Router berada di src/app/.

| Route | Fungsi |
|---|---|
| /login | Masuk dengan username/email dan kata sandi; kirim ulang verifikasi. |
| /register | Pendaftaran pegawai mandiri. |
| /verify-email | Menyelesaikan verifikasi email. |
| /forgot-password | Meminta tautan reset. |
| /reset-password | Membuat kata sandi baru dari tautan email. |
| / | Beranda, carousel jenis dokumen, dashboard jumlah/progres draft, pengingat draft belum selesai, daftar draft pengguna. |
| /profile | Memperbarui nama, NIP, dan jabatan akun. |
| /report/new | Membuat draft Perjadin dan membuka editor. |
| /report/[id] | Mengisi, menyimpan, menyinkronkan, dan mengekspor laporan. |
| /conflicts | Meninjau dan menyelesaikan konflik versi. |
| /restore-requests | Melihat draft tersembunyi dan meminta pemunculan kembali. |
| /admin | Mengelola akun dan melihat draft pegawai. |
| /admin/audit | Melihat catatan perubahan global atau per draft. |
| /admin/holidays | Mengelola hari libur dan penutupan kantor. |

Navigasi admin dibatasi kembali di API; menyembunyikan tombol di UI bukan satu-satunya perlindungan. Admin juga dapat memakai beranda pengguna untuk draftnya sendiri.

Antarmuka memakai latar putih terang dan token hijau-biru yang sama di web/Android. Beranda menampilkan ringkasan draft dalam kartu dan bar komposisi; tata letak menyesuaikan lebar layar dan tombol memakai area sentuh yang memadai.

## 6. Arsitektur teknis

~~~mermaid
flowchart LR
  Web[Web · Expo Router] --> Local[(SQLite lokal)]
  Android[Android · Expo Router] --> Local
  Web <--> API[API SIMPEL · Node.js]
  Android <--> API
  API --> Auth[Firebase Authentication]
  API --> Firestore[(Cloud Firestore)]
  API --> SMTP[SMTP untuk email]
  Local --> Sync[Antrean sinkronisasi dan konflik]
  Sync <--> API
  Web --> Export[Ekspor lokal PDF / XLSX / DOCX]
  Android --> Export
~~~

### Batas kepercayaan

- Aplikasi klien tidak mengakses Firestore secara langsung. firestore.rules menolak akses klien.
- API memakai Firebase Admin SDK dan memeriksa sesi, kepemilikan draft, serta peran admin di setiap operasi.
- Kredensial service account hanya berada di server.
- API menyimpan dokumen Firestore, memeriksa versi, dan mencatat audit sebelum mengembalikan data.
- SQLite lokal adalah tempat kerja offline; Firestore adalah salinan bersama lintas perangkat.
- Ekspor dilakukan di klien dari laporan yang lolos validasi.

### Teknologi

| Area | Pilihan sekarang |
|---|---|
| Web dan Android | Expo SDK 58, Expo Router, React 19, React Native 0.88 |
| Bahasa aplikasi | TypeScript |
| Penyimpanan offline | expo-sqlite |
| Token Android | expo-secure-store |
| API | Node.js native HTTP server, Node minimum 22 |
| Autentikasi server | Firebase Authentication Admin SDK dan Identity Toolkit API |
| Database pusat | Cloud Firestore melalui Firebase Admin SDK |
| Email | Nodemailer melalui SMTP |
| PDF | Template HTML bersama dan expo-print; web memakai dialog cetak browser |
| XLSX | xlsx-js-style |
| Word | docx |

### Peta source code

| Lokasi | Isi |
|---|---|
| src/app/ | Route dan layar web/Android. |
| src/app/_layout.tsx | Provider SQLite, sesi, safe area, dan penjagaan route berdasarkan sesi/peran. |
| src/components/auth.tsx | Komponen autentikasi yang dipakai ulang. |
| src/lib/report.ts | Tipe data, validasi, perhitungan hari, pengelompokan kegiatan, dan layout ekspor. |
| src/lib/local/sqlite.ts | Skema SQLite lokal, draft, profil, metadata sync, dan salinan konflik. |
| src/lib/remote/api.ts | Klien HTTP dan alamat API. |
| src/lib/sync.ts | Pengambilan, pengiriman, dan penyelesaian sinkronisasi. |
| src/lib/session.tsx | State sesi, autentikasi, pemulihan kata sandi, dan profil. |
| src/lib/export.ts | PDF dan XLSX. |
| src/lib/export-docx.ts | Word/DOCX. |
| src/lib/theme.ts | Token warna dan tema UI. |
| server/firestore-index.cjs | Rute API, autentikasi, hak akses, email, tenggat, dan server HTTP. |
| server/firestore-store.cjs | Operasi Firestore, versi, konflik, pengguna, audit, dan kalender. |
| server/business-days.cjs | Perhitungan hari kerja dan tenggat. |
| server/holidays.json | Seed kalender libur nasional. |
| server/bootstrap-admin.cjs | Membuat admin pertama. |
| server/index.cjs | Server SQLite lama untuk jalur migrasi/pemulihan, bukan API utama. |
| firestore.rules | Menolak akses Firestore langsung dari klien. |
| DESIGN.md | Panduan visual proyek. |
| docs/arsitektur-penyimpanan.md | Detail lapisan SQLite, API, Firebase Auth, dan Firestore. |

## 7. Data Firestore

Nama aktual didefinisikan di server/firestore-store.cjs.

| Koleksi / lokasi | Data utama |
|---|---|
| users/{uid} | Username, email, nama, NIP, jabatan, peran, status aktif/verifikasi, metadata akun. |
| usernameIndex/{hash} | Username ternormalisasi ke UID. |
| emailIndex/{hash} | Email ternormalisasi ke UID. |
| Firebase Authentication | Password dan status kredensial; password tidak berada di profil Firestore. |
| sessions/{tokenHash} | Hash token sesi, UID, waktu kedaluwarsa dan pembuatan. |
| drafts/{draftId} | Laporan terbaru, pemilik, versi aktif, status lengkap/tersembunyi, tenggat, aktor terakhir, waktu buat/ubah. |
| drafts/{draftId}/versions/{versionId} | Snapshot laporan per versi, aktor, peran, dan waktu. ID versi berbentuk v diikuti nomor. |
| draftConflicts/{conflictId} | Versi server/perangkat, pemilik, aktor, status, dan metadata resolusi. |
| openDraftConflicts/{draftId} | ID konflik terbuka agar transaksi sync dapat mendeteksinya. |
| conflictReconcileKeys/{hash} | Kunci idempotensi saat perubahan gabungan dikirim ulang. |
| auditLog/{autoId} | Pelaku, peran, tindakan, jenis/ID objek, bidang yang berubah, dan waktu. |
| holidays/{YYYY-MM-DD} | Nama tanggal, jenis national/closure, sumber, pengubah, dan waktu. |
| appSettings/{settingId} | Penanda seed kalender dan pengaturan sistem. |

Setiap rincian kegiatan memiliki id, date, startTime, endTime, description, problem, dan solution. Isi laporan tersimpan sebagai objek pada draft dan snapshot versi. API membatasi ukuran payload laporan.

SQLite lokal memiliki tabel drafts, local_profile, local_auth, sync_meta, dan local_conflicts. Metadata sinkronisasi menyimpan pemilik, versi pusat terakhir, status dirty/clean/conflict/hidden, permintaan pemulihan, dan waktu sinkronisasi. Token Android disimpan terpisah di SecureStore; data profil/sesi lokal dipakai untuk memulihkan tampilan saat koneksi tidak tersedia.

## 8. Ringkasan API

Semua route memakai prefix /api. Route admin mewajibkan peran admin.

| Method dan route | Kegunaan / hak akses |
|---|---|
| GET /api/health | Pemeriksaan kesehatan API. |
| POST /api/auth/register | Daftar pegawai dan kirim verifikasi. |
| POST /api/auth/resend-verification | Kirim ulang verifikasi dengan respons umum. |
| GET/POST /api/auth/verify-email | Menyelesaikan kode verifikasi. |
| POST /api/auth/login | Masuk dengan username/email dan kata sandi. |
| POST /api/auth/logout | Menghapus sesi. |
| GET /api/auth/me | Mengambil profil sesi aktif. |
| POST /api/auth/profile | Memperbarui profil sendiri. |
| POST /api/auth/forgot-password | Meminta tautan reset. |
| POST /api/auth/reset-password | Menetapkan kata sandi baru dan mencabut sesi lama. |
| GET /api/drafts | Daftar draft sendiri; admin dapat membaca lintas akun. |
| POST /api/drafts/sync | Membuat/menyinkronkan draft dengan pemeriksaan versi. |
| GET /api/drafts/hidden | Draft tersembunyi milik pengguna. |
| POST /api/drafts/{id}/request-restore | Meminta pemunculan kembali. |
| GET /api/conflicts | Konflik sendiri atau semua konflik untuk admin. |
| GET /api/drafts/{id}/conflicts | Konflik dan versi server sebuah draft. |
| POST /api/drafts/{id}/reconcile | Mengantre ulang perubahan gabungan. |
| POST /api/drafts/{id}/resolve | Memilih versi server, perangkat, atau gabungan. |
| GET /api/admin/users | Daftar akun pegawai. Admin. |
| POST /api/admin/users | Membuat akun pegawai. Admin. |
| POST /api/admin/users/{id}/activate | Mengaktifkan akun terverifikasi dan mengirim tautan pembuatan password. Admin. |
| POST /api/admin/users/{id}/deactivate | Menonaktifkan akun. Admin. |
| POST /api/admin/users/{id}/password-reset | Mengirim reset password. Admin. |
| GET /api/admin/audit | Catatan perubahan. Admin. |
| GET /api/admin/drafts | Semua draft termasuk tersembunyi. Admin. |
| GET /api/admin/drafts/{id}/audit | Riwayat perubahan draft. Admin. |
| POST /api/admin/drafts/{id}/restore | Memunculkan kembali draft. Admin. |
| DELETE /api/admin/drafts/{id} | Menghapus draft dan riwayat versinya permanen. Admin. |
| GET /api/admin/holidays | Membaca kalender. Admin. |
| PUT /api/admin/holidays | Menyimpan tanggal kalender. Admin. |
| DELETE /api/admin/holidays/{date} | Menghapus tanggal kalender. Admin. |
| GET /api/admin/health | Hitungan akun, draft, konflik, dan hari non-kerja. Admin. |

## 9. Pengembangan lokal

### Prasyarat

- Node.js 22 atau lebih baru dan npm.
- Project Firebase dengan Firestore dan Firebase Authentication Email/Password jika memakai layanan nyata.
- Emulator Android bila menjalankan Android dari komputer.
- File .env yang disalin dari .env.example; jangan masukkan ke Git.

### Menyiapkan Firebase

1. Buat atau pilih project Firebase kantor.
2. Aktifkan Firestore dan provider Email/Password.
3. Siapkan service account untuk server lokal/deployment. Simpan file di luar repository atau gunakan secret environment.
4. Isi FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY, dan salah satu mekanisme service account.
5. Atur SIMPEL_PUBLIC_URL dan SIMPEL_WEB_ORIGINS sesuai alamat web lokal.
6. Terapkan firestore.rules ke project Firebase yang benar dan pastikan project aktif sebelum memakai Firebase CLI.
7. Isi SMTP untuk pengiriman email nyata. Tanpa SMTP, link pengembangan ditulis ke log ketika NODE_ENV bukan production.

### Menjalankan web dan API

~~~powershell
npm ci
npm run server
~~~

Pada terminal kedua:

~~~powershell
npm run web
~~~

Alamat lokal bawaan: web http://localhost:8081, API http://localhost:4000. Android emulator memakai http://10.0.2.2:4000 untuk server komputer. Telepon fisik harus memakai alamat LAN komputer yang dapat dijangkau. localhost pada telepon menunjuk ke telepon itu sendiri.

### Admin pertama

1. Isi SIMPEL_BOOTSTRAP_ADMIN_USERNAME, SIMPEL_BOOTSTRAP_ADMIN_EMAIL, SIMPEL_BOOTSTRAP_ADMIN_NAME, dan SIMPEL_BOOTSTRAP_ADMIN_PASSWORD.
2. Jalankan npm run server:bootstrap-admin satu kali.
3. Akun bootstrap dibuat sebagai admin aktif dengan email terverifikasi. Kosongkan variabel bootstrap setelah berhasil.

### Perintah pengembangan

| Perintah | Tujuan |
|---|---|
| npm run web | Menjalankan aplikasi web Expo. |
| npm run android | Menjalankan build Android lokal. |
| npm run server | Menjalankan API Firestore utama. |
| npm run server:bootstrap-admin | Menyiapkan admin pertama. |
| npm run server:sqlite-legacy | Menjalankan API SQLite lama untuk pemulihan/migrasi. |
| npx expo lint | Lint proyek Expo. |
| npx tsc --noEmit | Typecheck TypeScript. |
| npx expo-doctor | Diagnostik Expo. |

Project memakai npm lockfile, bukan Bun. Ikuti AGENTS.md saat menambah dependency atau mengubah konfigurasi Expo.

## 10. Variabel lingkungan

| Variabel | Penggunaan |
|---|---|
| EXPO_PUBLIC_API_URL | URL publik API untuk web/Android; jangan isi dengan secret. |
| SIMPEL_HOST | Alamat bind server, default 0.0.0.0. |
| SIMPEL_PORT | Port API, default 4000; selaraskan dengan port hosting. |
| SIMPEL_PUBLIC_URL | URL web yang dimasukkan ke tautan verifikasi/reset. |
| SIMPEL_WEB_ORIGINS | Origin web yang diizinkan CORS, dipisahkan koma. |
| NODE_ENV | Gunakan production pada deployment; mengaktifkan syarat SMTP dan cookie Secure. |
| FIREBASE_PROJECT_ID | Project Firebase; terutama berguna untuk emulator. |
| FIREBASE_WEB_API_KEY | API key Firebase yang digunakan server untuk autentikasi. Simpan dalam environment server. |
| GOOGLE_APPLICATION_CREDENTIALS | Path file service account lokal di luar repository. |
| FIREBASE_SERVICE_ACCOUNT_JSON | JSON service account sebagai secret server. Jangan commit atau masukkan ke klien. |
| FIRESTORE_EMULATOR_HOST | Host:port Firestore Emulator. |
| SIMPEL_SMTP_HOST/PORT/USER/PASSWORD/SECURE/FROM | Pengiriman email; password adalah secret. |
| SIMPEL_BOOTSTRAP_ADMIN_* | Hanya untuk setup admin pertama, lalu kosongkan. |
| SIMPEL_DB_PATH | Hanya untuk server SQLite lama. |

## 11. Keamanan dan perlindungan data

- Laporan mengandung identitas pegawai dan informasi perjalanan dinas. Batasi akses, gunakan HTTPS, lindungi perangkat, dan simpan ekspor di media kantor yang disetujui.
- Jangan commit .env, service account, password bootstrap, SMTP password, atau data pegawai.
- Jangan memberi awalan EXPO_PUBLIC_ pada kredensial server; variabel itu masuk ke bundel klien.
- Firestore rules menolak akses klien. Jika akses langsung klien dipertimbangkan kelak, rules dan otorisasi harus dirancang serta diuji ulang.
- API memverifikasi sesi Firebase, sesi SIMPEL, status aktif, verifikasi email, pemilik draft, dan peran.
- API membatasi ukuran request, memvalidasi laporan, membatasi percobaan autentikasi, dan memeriksa origin web.
- Rate limiter saat ini memakai Map dalam memori; jumlah percobaan tidak dibagi antar-instance.
- Sebelum produksi, tetapkan pengelola insiden, retensi audit, draft final, akun tidak aktif, prosedur ekspor/penghapusan, dan pihak yang boleh mengakses data.

## 12. Deployment: keadaan dan pilihan

Repository belum berisi konfigurasi deployment lengkap. server/firestore-index.cjs menjalankan server HTTP Node yang terus hidup dan app.json mengatur web.output ke server.

### Jalur yang dekat dengan implementasi sekarang

- API: jalankan Node sebagai service/container HTTP. Cloud Run adalah salah satu kandidat karena menjalankan container HTTP dan autoscaling. Repository belum menyediakan Dockerfile; port runtime hosting perlu diselaraskan dengan SIMPEL_PORT, dan service perlu mendengarkan pada 0.0.0.0.
- Web: output server Expo Router perlu menjalankan bundle server, bukan sekadar mengunggah aset klien. Expo Hosting adalah jalur yang didukung langsung oleh dokumentasi Expo; hosting lain perlu divalidasi.
- Android: buat dan distribusikan build melalui EAS ketika siap pilot.
- Data: pisahkan project development, staging, dan production; service account disimpan sebagai secret di hosting.

### Jika memilih Vercel

- Vercel belum dikonfigurasi pada repository ini.
- Web saat ini memakai Expo Router server output. Untuk Vercel sebagai hosting statis, ubah/konfigurasi output yang sesuai (single atau static) dan uji login, deep link /report/[id], tautan email, dan fallback route. Static output memiliki batasan untuk dynamic route yang parameternya tidak diketahui saat build.
- API saat ini memakai http.createServer() dan server.listen(); bukan Vercel Function. Dibutuhkan adapter function/route atau hosting service Node terpisah.
- Pilihan campuran yang memungkinkan: Vercel untuk frontend yang telah disesuaikan, Cloud Run untuk API, Firestore/Auth untuk data, dan SMTP untuk email. CORS, cookie, domain, URL API, dan HTTPS harus diuji bersama.

Referensi: [Expo web publishing](https://docs.expo.dev/guides/publishing-websites/), [Expo static rendering](https://docs.expo.dev/router/web/static-rendering/), dan [Vercel Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js).

## 13. Tahapan scaling

Scaling ditentukan oleh hasil pilot dan pengukuran, bukan jumlah akun semata. Firestore dapat menyesuaikan kapasitas database, tetapi query seluruh koleksi, pekerjaan sinkron yang panjang, dan perilaku API tetap tanggung jawab aplikasi.

### Tahap 0 — Baseline dan pilot terbatas

**Tujuan:** memastikan alur inti di satu kantor dengan jumlah pengguna dan data yang dibatasi.

- Pilih lingkungan Firebase production terpisah dari emulator/development.
- Deploy API dengan HTTPS, domain tetap, log, dan secret environment.
- Siapkan SMTP; uji verifikasi, aktivasi, reset, pengiriman ulang, dan kondisi gagal.
- Buat admin bootstrap lalu hapus kredensial bootstrap.
- Siapkan backup Firestore dan lakukan latihan pemulihan sebelum menyimpan laporan operasional. Jadwal backup memerlukan paket Firebase Blaze dan dapat menimbulkan biaya penyimpanan/pemulihan; tinjau biaya sebelum mengaktifkannya.
- Uji web/Android online-offline, resume draft, konflik lintas perangkat, hak admin, tenggat, kalender, dan semua format ekspor.
- Ukur baseline waktu mulai-sampai-ekspor, waktu penyelesaian draft, keberhasilan sync, konflik yang perlu admin, dan kegagalan ekspor. Tetapkan target setelah baseline terukur.

**Syarat lanjut:** tidak ada draft hilang saat offline; alur inti dan ekspor diterima kantor; pengelolaan akun berfungsi; latihan pemulihan berhasil.

### Tahap 1 — Produksi stabil untuk satu kantor

**Tujuan:** menangani peningkatan pemakaian harian tanpa mengubah model organisasi.

- Pisahkan development, staging, dan production; jangan menguji migrasi pada data produksi.
- Tambahkan tes otomatis untuk validasi laporan, hari kerja, resolusi konflik, hak akses, dan ekspor.
- Tambahkan log terstruktur dan pemantauan API, email, sinkronisasi, konflik terbuka, waktu respons, dan error.
- Tambahkan pagination/cursor dan filter server untuk draft, pengguna, audit, dan konflik. Beberapa daftar sekarang mengambil semua hasil lalu menyaring/mengurutkan.
- Pindahkan penyembunyian draft tenggat ke job terjadwal yang idempotent; saat ini beberapa permintaan daftar memindai semua draft belum selesai.
- Pindahkan rate limit dari Map per proses ke mekanisme bersama/gateway sebelum menambah instance API.
- Tinjau indeks Firestore, ukuran snapshot versi, biaya baca/tulis, serta pembersihan sesi berdasarkan pengukuran.
- Latih admin menangani konflik, aktivasi, pemulihan draft, dan audit.

**Syarat lanjut:** metrik pilot stabil, daftar memakai query terbatas, dan tim dapat mendeteksi serta memulihkan gangguan.

### Tahap 2 — Beberapa unit/kantor

**Tujuan:** memisahkan data dan hak akses antar unit.

- Tambahkan officeId pada user, draft, audit, kalender, dan permintaan bantuan.
- Tetapkan peran terlingkup: pegawai, admin kantor, dan bila diperlukan admin pusat.
- Terapkan filter kantor di setiap route dan query Firestore. Server harus memeriksa keanggotaan; jangan percaya officeId dari payload klien.
- Rancang migrasi data yang dapat diulang, pemeriksaan hasil, dan rollback.
- Tentukan apakah kalender nasional bersama dan penutupan kantor per unit.
- Buat tes keamanan lintas tenant untuk memastikan URL/payload yang diubah tidak membuka data unit lain.
- Pisahkan dashboard operasional admin pusat dari dashboard kerja pegawai bila dibutuhkan.

**Syarat lanjut:** isolasi tenant lulus tes otomatis dan audit akses; prosedur pembuatan kantor, pemulihan, dan penghapusan tersedia.

### Tahap 3 — Volume tinggi dan otomasi

**Tujuan:** menjaga kinerja saat trafik, histori, dan pekerjaan latar bertambah.

- Jalankan load test dengan pola nyata: login pagi, sinkronisasi, ekspor, dan akses admin bersamaan.
- Atur CPU, memori, concurrency, instance, dan region API berdasarkan p95, error, dan biaya.
- Gunakan antrean/worker untuk proses panjang atau batch; pekerjaan harus aman dijalankan ulang.
- Jika perlu ekspor server-side/arsip besar, hasilkan melalui worker dan simpan di object storage seperti Cloud Storage dengan akses terbatas/tautan kedaluwarsa; jangan menyimpan file besar di Firestore.
- Tinjau snapshot versi, retensi, dan arsip berdasarkan biaya serta kebijakan, bukan asumsi.
- Siapkan pemulihan bencana dan uji backup berkala.
- Jika analitik lintas kantor membebani query operasional, salin data terpilih ke gudang analitik terpisah.

**Syarat lanjut:** target SLO, RPO/RTO, biaya, dan prosedur pemulihan disepakati; load test menunjukkan kapasitas untuk lonjakan yang direncanakan.

### Tahap 4 — Jenis dokumen baru dan kematangan produk

- Rancang setiap jenis dokumen sebagai tipe/template berversi dengan validasi, migrasi, dan eksportir khusus.
- Pertahankan bagian umum seperti akun, draft, audit, sinkronisasi, dan konflik tanpa menumpuk kondisi khusus di editor Perjadin.
- Siapkan pratinjau dan pemeriksaan hasil PDF/XLSX/DOCX untuk setiap versi template.
- Tentukan penyimpanan final, retensi arsip, serta penanganan perubahan template lama.
- Tambahkan SSO atau integrasi sistem kantor hanya setelah pemilik data dan aturan akses disepakati.

## 14. Titik perbaikan sebelum skala bertambah

1. Deadline: refreshHiddenDrafts() membaca kalender dan semua draft belum selesai pada beberapa permintaan; pindahkan ke job terjadwal.
2. Pagination: beberapa daftar akun/draft/konflik dan audit mengambil hasil besar sebelum pemotongan atau penyaringan.
3. Rate limit: state limiter berada di memori; instance API berbeda tidak berbagi hitungan.
4. Model kantor: data user/draft belum memiliki officeId; admin melihat ruang akun lintas kantor.
5. Web deployment: web.output server tidak sama dengan hosting statis Vercel.
6. API deployment: belum ada Dockerfile, function adapter, CI/CD, atau manifest produksi di repository.
7. Kalender: seed berakhir 2027; kalender berikutnya memerlukan pembaruan.
8. Pengujian: scripts menyediakan lint/typecheck; tambahkan unit, integration, dan end-to-end sebelum rilis penting.
9. Observability: alert, error tracking, metrik produk, dan dashboard biaya belum dikonfigurasi dalam repository.
10. Retensi: tetapkan masa simpan audit, sesi, akun tidak aktif, draft final, serta penghapusan.

## 15. Pemeriksaan dan rilis

Saat mengubah aplikasi, jalankan lint dan typecheck. Sebelum production, tambahkan:

- Tes validasi laporan dan tenggat hari kerja.
- Tes API dengan Firebase Emulator Suite untuk role, pemilik, konflik, pemulihan, audit, dan sesi.
- Tes sinkronisasi dua perangkat, termasuk perangkat yang lama offline.
- Tes browser desktop dan ukuran layar Android kantor.
- Pemeriksaan PDF/XLSX/DOCX terhadap template kantor serta hasil cetak.
- Smoke test email domain produksi.
- Pemeriksaan Firestore rules dan secrets environment.
- Uji backup/pemulihan.
- Catatan versi dan rollback aplikasi/API.

## 16. Glosarium

| Istilah | Arti |
|---|---|
| Draft | Laporan yang masih dapat diubah. |
| Siap ekspor | Isian wajib valid, minimal satu rincian kegiatan, tanpa konflik terbuka. |
| Pemilik draft | Akun yang menyimpan draft; dapat berbeda dari pegawai di dokumen. |
| baseVersion | Versi pusat terakhir yang diketahui perangkat sebelum perubahan dikirim. |
| Konflik | Perubahan lokal dikirim dari versi lama sementara versi pusat telah berubah. Kedua sisi disimpan. |
| Audit | Catatan siapa melakukan tindakan apa, pada objek mana, kapan, dan bidang yang berubah. |
| Tenant | Batas pemisahan data kantor/unit; belum ada dalam model sekarang. |
| RPO/RTO | Batas toleransi kehilangan data dan waktu pemulihan setelah gangguan. |

## 17. Referensi teknis resmi

- [Expo: publikasi website dan target output](https://docs.expo.dev/guides/publishing-websites/)
- [Expo Router: static rendering dan dynamic routes](https://docs.expo.dev/router/web/static-rendering/)
- [Vercel: Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js)
- [Cloud Run: kontrak container dan port HTTP](https://docs.cloud.google.com/run/docs/container-contract)
- [Cloud Run: autoscaling](https://docs.cloud.google.com/run/docs/about-instance-autoscaling)
- [Firestore: praktik terbaik](https://firebase.google.com/docs/firestore/best-practices)
- [Firestore: membaca dan menulis dalam skala besar](https://firebase.google.com/docs/firestore/understand-reads-writes-scale)
- [Firestore: backup terjadwal](https://firebase.google.com/docs/firestore/backups)
- [Firestore: disaster recovery](https://firebase.google.com/docs/firestore/disaster-recovery)
- [Firebase Authentication: session cookie](https://firebase.google.com/docs/auth/admin/manage-cookies)
