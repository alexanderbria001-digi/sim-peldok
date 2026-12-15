# Arsitektur Penyimpanan SIMPEL-DOK

## Ringkasan

Web dan Android SIMPEL-DOK mengakses Firebase secara langsung melalui Firebase JavaScript SDK. Firebase Authentication mengelola akun dan kata sandi. Cloud Firestore menyimpan profil, draft bersama, riwayat versi, catatan perubahan, konflik, dan kalender kerja. SQLite tetap menjadi tempat kerja offline pada setiap perangkat.

```mermaid
flowchart LR
  Web[Web SIMPEL-DOK] --> Auth[Firebase Authentication]
  Android[Android SIMPEL-DOK] --> Auth
  Web --> Rules[Firestore Security Rules]
  Android --> Rules
  Rules --> DB[(Cloud Firestore)]
  Web --> LocalWeb[(SQLite lokal)]
  Android --> LocalAndroid[(SQLite lokal)]
  LocalWeb -. saat sinkronisasi .-> Rules
  LocalAndroid -. saat sinkronisasi .-> Rules
```

SIMPEL-DOK tidak menjalankan API HTTP buatan sendiri, server Cloud Run, Firebase Admin SDK, server service account, atau pengiriman email melalui SMTP. Email verifikasi dan reset kata sandi dikirim oleh templat Firebase Authentication.

## Komponen aplikasi

| Berkas | Tanggung jawab |
|---|---|
| `src/lib/firebase.ts` | Membaca konfigurasi Firebase klien, mengatur persistensi Authentication pada Android, dan mendukung alamat emulator. |
| `src/lib/cloud.ts` | Mengelola profil, akun admin, draft Firestore, versi, konflik, audit, hari libur, dan catatan kalender pengguna. |
| `src/lib/sync.ts` | Menyalin draft dan catatan kalender antara SQLite lokal dan Firestore. Draft memakai versi konflik; catatan kalender memakai waktu pembaruan terakhir. |
| `src/lib/local/sqlite.ts` | Menyimpan draft dan catatan kalender offline, profil lokal, antrean, metadata versi, dan konflik lokal. |
| `firestore.rules` | Memastikan akses dokumen sesuai UID, status akun, kepemilikan draft, dan peran admin. |
| `src/data/holidays.json` | Salinan kalender nasional awal yang dipakai sampai admin menyimpan kalender awal ke Firestore. |

Project menggunakan Firebase JavaScript SDK agar layanan Auth dan Firestore bisa dipakai dari web dan aplikasi Expo Android yang sama. [Panduan Expo tentang Firebase](https://docs.expo.dev/guides/using-firebase/) menyatakan SDK JavaScript mendukung aplikasi universal Android dan web. Firebase Authentication pada Android menyimpan sesi dengan AsyncStorage; web memakai persistensi browser.

## Firebase Authentication

Setiap dokumen profil berada di `users/{uid}`, dengan `uid` yang sama dengan Firebase Authentication. Profil mencakup username, email, nama, NIP, jabatan, role, status aktif, status verifikasi email, serta penanda reset kata sandi. Kata sandi tidak disimpan di Firestore.

Pengguna masuk menggunakan email dan kata sandi. Username tetap unik dan dicatat pada `usernameIndex` untuk kebutuhan akun, tetapi tidak dipakai sebagai metode login langsung. Ini menjaga kerahasiaan email karena aplikasi tidak perlu menyediakan pencarian publik dari username ke email.

Pendaftaran sendiri mewajibkan username, email, nama lengkap, NIP, jabatan, dan kata sandi. NIP dapat diisi `-` bila tidak tersedia. Form dan fungsi pendaftaran menolak kolom kosong sebelum membuat akun Firebase. Profil disiapkan dengan akses aktif, tetapi Firebase Authentication dan Firestore Rules tetap menolak akses sampai email diverifikasi dan cap verifikasi tersimpan di Firestore. Setelah verifikasi, pegawai dapat langsung masuk tanpa menunggu aktivasi admin. Admin membuat akun pegawai menggunakan instance Firebase Authentication kedua agar sesi admin tetap aktif; pegawai menerima tautan verifikasi dan tautan untuk menetapkan kata sandi. Admin tetap dapat menonaktifkan dan mengaktifkan kembali akun. Penanda `admin_disabled` mencegah login otomatis mengaktifkan kembali akun yang sengaja dinonaktifkan.

Firebase mengirim email melalui templat yang dikonfigurasi di Firebase Console. Tautan dapat diarahkan ke path `/auth-action` pada website SIMPEL-DOK. Jika pengaturan URL tindakan belum dibuat, Firebase tetap dapat menangani tautan memakai halaman default Firebase.

## Struktur Firestore

| Path | Isi dan akses |
|---|---|
| `users/{uid}` | Profil akun. Pengguna membaca dan mengubah isian profilnya; admin mengelola status akun dan dapat melihat daftar pengguna. |
| `usernameIndex/{sha256(username)}` | Username ternormalisasi dan UID. Aplikasi boleh memeriksa satu username tepat, tanpa membaca daftar indeks. |
| `drafts/{draftId}` | Laporan terbaru, termasuk nama tujuan dan pilihan jenis wilayah `desa` atau `kelurahan`, pemilik akun, versi, status kelengkapan, status tersembunyi, tenggat, dan ID versi/audit terakhir. Draft lama tanpa pilihan tersimpan tetap ditampilkan sebagai Desa. Pemilik dan admin dapat membaca; pemilik dan admin dapat mengubah draft. |
| `drafts/{draftId}/versions/{versionId}` | Salinan laporan setiap versi beserta pelaku dan waktunya. Catatan versi tidak dapat diubah setelah dibuat. |
| `draftConflicts/{conflictId}` | Salinan lokal yang berbenturan dengan versi Firestore dan status penyelesaiannya. Pemilik serta admin dapat membacanya. |
| `openDraftConflicts/{draftId}` | Daftar konflik yang masih terbuka untuk sebuah laporan. |
| `auditLog/{auditId}` | Pelaku, peran, tindakan, entitas, bidang yang berubah, dan waktu. Daftar hanya dapat dibaca admin. |
| `holidays/{YYYY-MM-DD}` | Libur nasional dan penutupan kantor yang dipakai saat menghitung hari kerja. |
| `calendarEntries/{entryId}` | Catatan pribadi pemilik akun. Skema masih dapat menyimpan nilai Perjadin, SK, atau ST untuk kompatibilitas entri lama, tetapi kalender aplikasi hanya menampilkan entri Perjadin yang tertaut ke draft identitas “Saya sendiri”. Rencana Perjadin dapat menyimpan `village_type` (`desa` atau `kelurahan`) dan tertaut ke draft yang dibuat otomatis. |
| `appSettings/national_holidays_seed_v1` | Penanda bahwa kalender nasional awal telah dimasukkan ke Firestore. |

Draft hasil duplikasi tetap disimpan sebagai dokumen baru pada `drafts/{draftId}`. Salinan memakai pemilik akun yang sedang masuk, isi laporan yang disalin, ID draft baru, ID baru untuk setiap kegiatan, dan waktu pembuatan/pembaruan baru. Pembuatan salinan mengikuti izin `create` draft yang sudah berlaku; tidak ada pengecualian izin khusus untuk duplikasi.

Nama dan bentuk dokumen mengikuti skema Firestore yang telah dipakai SIMPEL-DOK. Saat rilis pertama tanpa data lama, admin pertama perlu tersedia pada Firebase Authentication dan profil `users/{uid}` harus sudah ada dengan `role: "admin"`, `active: true`, dan `email_verified_at` terisi.

## Aturan keamanan

Firestore Security Rules memeriksa identitas dari Firebase Authentication. Operasi data bersama memerlukan email terverifikasi dan profil aktif. Hanya admin aktif yang memiliki role `admin` dapat membaca semua akun dan draft atau mengelola kalender hari libur, aktivasi akun, pemulihan, serta penghapusan draft. Catatan rencana kalender hanya dapat dibaca atau diubah oleh pemilik akun, termasuk ketika pemilik itu admin.

Pengguna biasa tidak dapat mengganti UID, username, email akun, role, atau status aktif. Mereka hanya dapat membaca draft miliknya. Admin dapat mengubah draft pegawai, dan dokumen versi menyimpan UID serta role pelaku sehingga antarmuka menampilkan perbedaan perubahan admin dan pegawai.

Aturan versi repository saat ini memiliki blok khusus `/calendarEntries/{entryId}`. Akun aktif hanya dapat membaca, membuat, dan memperbarui entri kalender miliknya sendiri; penghapusan fisik tidak diizinkan (aplikasi menandai entri sebagai terhapus). Aturan ini adalah tambahan terkait kalender. Fitur duplikasi draft tidak mengubah Firestore Rules karena salinan memakai jalur pembuatan draft yang sudah ada. Pastikan versi repository ini sudah di-deploy ke Firebase agar kalender dapat disinkronkan.

Firestore rules wajib dipasang sebelum aplikasi dipakai. Aturan dapat diterapkan dengan Firebase CLI setelah memilih project:

```sh
firebase use --add
firebase deploy --only firestore:rules
```

Perubahan pada `firestore.rules` tidak berdampak pada project Firebase sampai deploy dilakukan. Gunakan project pengembangan terpisah untuk memeriksa aturan sebelum memperbarui project produksi.

## Sinkronisasi, offline, dan konflik

1. Saat pegawai menyimpan draft, SQLite menjadi salinan kerja lokal dan menandai draft perlu disinkronkan.
2. SIMPEL-DOK mencoba menyinkronkan draft dan kalender sekali saat sesi akun dimulai. Percobaan berikutnya berjalan saat aplikasi atau web dibuka ulang atau pengguna menekan tombol sinkronisasi pada beranda atau Kalender. Selama berpindah halaman, ruang kerja menampilkan draft dari SQLite. Saat sinkronisasi, aplikasi mengambil data terbaru dari server Firestore.
3. Draft baru dibuat sebagai versi 1. Perubahan berikutnya memakai transaksi Firestore dan mencocokkan `baseVersion` lokal dengan versi pusat.
4. Jika cocok, aplikasi menulis laporan terbaru, dokumen versi, dan catatan audit dalam transaksi yang sama.
5. Jika versi pusat sudah berubah, aplikasi menyimpan salinan konflik. Pengguna atau admin dapat memilih versi Firestore, versi perangkat, atau hasil gabungan.
6. Jika perangkat offline, laporan tetap dapat diedit dan diekspor secara lokal. Operasi yang memerlukan Firestore, termasuk penyelesaian konflik atau perubahan akun, menunggu koneksi.

SQLite dipertahankan sebagai ruang kerja offline dan antrean SIMPEL-DOK. Draft laporan memakai transaksi versi agar perubahan tidak diam-diam menimpa versi yang belum pernah dilihat perangkat. Catatan kalender memakai waktu pembaruan terakhir dan belum memiliki panel resolusi konflik. Rencana Perjadin membuat draft lokal dan catatan kalender tertaut; keduanya disinkronkan sebagai data terpisah. Pilihan Desa/Kelurahan disimpan pada draft serta catatan kalender, lalu dipakai untuk menghasilkan nama tujuan yang tepat pada tampilan dan dokumen ekspor. Draft lama tanpa `villageType` tetap dianggap Desa. Referensi: [Firestore offline support](https://firebase.google.com/docs/firestore/manage-data/enable-offline) dan [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions).

## Draft tiga hari kerja

Tenggat dihitung tiga hari kerja setelah tanggal akhir perjalanan. Sabtu, Minggu, libur nasional, dan penutupan kantor yang tercatat tidak dihitung. Ketika aplikasi terbuka online, klien menghitung tenggat lalu menandai draft belum lengkap sebagai tersembunyi. Admin dapat melihat semua draft tersembunyi, memunculkannya kembali atas permintaan pegawai, atau menghapusnya.

Pegawai dapat menyembunyikan draft miliknya sendiri dari daftar kerja saat online. Aksi ini disertai catatan audit dan mempertahankan data untuk ditinjau admin; admin tetap dapat memulihkan atau menghapus draft secara permanen. Draft lokal yang belum tersinkron dan draft yang berkonflik tidak disembunyikan sampai sinkronisasi berhasil.

Karena tidak ada server atau fungsi terjadwal, penyembunyian tidak dijalankan tepat tengah malam ketika semua pengguna sedang offline. Proses berlangsung pada sinkronisasi berikutnya. Ini sesuai pola pengingat yang dipilih untuk MVP, yaitu ketika pengguna membuka aplikasi.

## Audit dan batas kepercayaan

Audit disimpan bersama operasi Firestore. Aturan mencocokkan UID dan peran pada catatan dengan akun Firebase yang sedang masuk, dan klien tidak dapat memperbarui atau menghapus catatan yang sudah tersimpan.

Tanpa backend tepercaya, aplikasi tetap merupakan pihak yang membuat deskripsi tindakan dan daftar bidang berubah. Aturan mencegah pegawai menyamar sebagai admin, tetapi log ini bukan bukti forensik yang setara dengan audit yang dibuat server tepercaya. Bila kebutuhan berkembang menjadi audit yang tidak dapat dipalsukan, akun admin dikelola oleh sistem identitas khusus, pengiriman notifikasi otomatis, atau proses yang berjalan walau aplikasi tutup, tambahkan Cloud Functions atau backend kecil yang hanya menangani operasi tersebut.

## Konfigurasi lokal dan produksi

Konfigurasi klien berasal dari aplikasi Web Firebase di **Project settings → General → Your apps**:

| Environment variable | Nilai dari Firebase |
|---|---|
| `EXPO_PUBLIC_FIREBASE_API_KEY` | `apiKey` |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | `projectId` |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | `appId` |
| `EXPO_PUBLIC_APP_URL` | Alamat website SIMPEL-DOK untuk tautan email |
| `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` | Opsional, misalnya `127.0.0.1:9099` |
| `EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST` | Opsional, misalnya `127.0.0.1:8080` |

Alamat dan API key Firebase adalah konfigurasi klien. Nilainya akan terlihat di bundle web/Android; jangan menggunakannya sebagai perlindungan data. Jangan memasukkan service account atau private key ke aplikasi. Kontrol akses berasal dari Firestore Rules dan konfigurasi Authentication.

Di Vercel, build website menggunakan `npx expo export --platform web`, lalu menerbitkan folder `dist`. Pengaturan `EXPO_PUBLIC_FIREBASE_*` dan `EXPO_PUBLIC_APP_URL` harus ditambahkan pada environment Vercel sebelum build. Android memakai nilai konfigurasi produksi yang sama pada proses build Android/EAS. Firebase Auth harus mengizinkan domain produksi pada **Authorized domains**.

## Status saat ini

- Kode aplikasi mengakses Firebase Auth dan Firestore langsung.
- SQLite lokal, sinkronisasi draft, pemeriksaan versi, konflik, audit, pengelolaan admin, dan kalender tetap bagian dari aplikasi.
- `firestore.rules` disediakan di repository dan perlu dipasang ke project Firebase yang dipilih.
- Hosting Vercel serta project Firebase tetap perlu dikonfigurasi dan diuji pada akun pemilik project; perubahan repository tidak melakukan deploy otomatis.

Untuk langkah deployment web, Android, operasi, dan scaling, lihat [Panduan Lengkap Proyek SIMPEL-DOK](panduan-proyek-lengkap.md).
