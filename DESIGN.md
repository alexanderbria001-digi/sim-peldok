# Sistem desain SIMPEL-DOK

Dokumen ini menjadi acuan UI terbaru untuk web dan aplikasi Android SIMPEL-DOK. Sistem visual dibuat untuk ruang kerja pegawai: jelas, tenang, cepat dipindai, dan tetap nyaman pada layar kecil. Web memakai gradasi biru dan hijau yang jelas namun tetap terang di seluruh bidang halaman; Android tetap memakai kanvas putih bersih. Hindari latar abu-abu pekat dan efek timbul yang berlebihan.

## Prinsip visual

- Utamakan keterbacaan dan urutan kerja: judul halaman, status, isi, lalu tindakan.
- Gunakan panel berwarna lembut untuk membedakan bagian; teks utama selalu berwarna gelap.
- Berikan kedalaman lewat garis tepi yang terlihat, bayangan tipis, dan sudut yang konsisten.
- Batasi warna kuat untuk navigasi, tindakan utama, dan status penting.
- Web dan Android memakai pola komponen, warna, ukuran teks, dan interaksi yang sama.

## Warna

| Token | Nilai | Penggunaan |
| --- | --- | --- |
| `page` | `#FFFFFF` | Latar semua halaman |
| `surface` | `#FFFFFF` | Formulir dan kartu |
| `surfaceMuted` | `#F7F9FC` | Isian nonaktif dan area pembantu |
| `surfaceTint` | `#F1F6FD` | Header halaman dan panel penekanan |
| `blue` | `#2563EB` | Tautan, fokus, dan aksen |
| `blueDeep` | `#173B70` | Tombol utama, navigasi aktif, judul pada panel |
| `blueSoft` | `#EDF4FF` | Pilihan aktif dan info |
| `accent` | `#087A55` | Tindakan berhasil dan CTA sekunder |
| `accentSoft` | `#E8F7F0` | Status berhasil dan penekanan hijau |
| `success` | `#166534` | Status selesai |
| `warning` | `#854D0E` | Peringatan yang perlu diperhatikan |
| `danger` | `#B42318` | Kesalahan dan penghapusan |
| `ink` | `#111827` | Judul utama |
| `inkSoft` | `#1F2937` | Isi utama |
| `muted` | `#475569` | Keterangan dan teks pendukung |
| `line` | `#D5DFEB` | Batas kartu dan isian |

Jangan menyampaikan status hanya dengan warna. Sertakan label seperti “Siap ekspor”, “Belum selesai”, atau pesan kesalahan yang menjelaskan tindakan berikutnya.

## Tipografi

- Judul dan angka tampilan: **Manrope Variable**.
- Isi, label, tombol, dan isian: **Inter Variable**.
- Judul halaman 25–30 px; judul bagian 16–20 px; isi 14–16 px.
- Keterangan ringkas sekurangnya 12 px dengan kontras yang cukup.
- Gunakan bobot 600–700 untuk judul dan label; isi memakai bobot 400–500.
- Jaga tinggi baris isi sekitar 1,45–1,55 kali ukuran huruf.

## Tata letak

- Latar web memakai gradasi biru-hijau yang terlihat jelas dan menyebar merata ke seluruh bidang halaman, termasuk area tengah. Card putih dan teks gelap menjaga keterbacaan. Android menggunakan putih bersih. Area utama dipusatkan dan lebar maksimalnya mengikuti jenis halaman.
- Gutter halaman: 12–18 px pada layar kecil, 24–32 px pada desktop.
- Jarak antarbagian 20–28 px; jarak antarkontrol minimal 8 px.
- Formulir menjadi satu kolom pada ponsel dan dua kolom saat ruang cukup. Isian teks panjang memakai lebar penuh.
- Kartu daftar dapat membungkus tindakan ke baris berikutnya; jangan memaksa kolom yang menyebabkan gulir horizontal.
- Header halaman memuat konteks, judul, deskripsi singkat, dan tindakan halaman. Pada layar kecil tindakan pindah ke baris berikutnya.
- Konten laporan tetap dapat digulir; area tindakan tidak boleh menutupi isian.

## Kartu dan panel

- Kartu standar menggunakan permukaan putih, garis tepi 1–1,5 px, radius 14–18 px, dan bayangan lembut.
- Container induk ringkasan draft, jenis dokumen, dan kalender di web memakai liquid glass: putih semi-transparan sekitar 60%, blur dan saturasi latar, garis tepi terang, pantulan diagonal biru-hijau, serta kilau halus di bagian atas. Pertahankan teks gelap dan keterbacaan. Jangan menerapkan blur pada tombol, input, atau teks; kartu Android tetap solid.
- Header kartu memakai biru pucat atau hijau pucat dengan teks navy/gelap.
- Kartu ringkasan boleh memakai bidang warna lebih kuat. Pastikan teks putihnya tetap kontras.
- Jangan mencampur neumorphism tebal, blur berat, gradient kuat, dan bayangan ganda dalam satu komponen.

## Formulir

- Setiap isian memiliki label yang terlihat; placeholder hanya memberi contoh, bukan menggantikan label.
- Tinggi input standar 48–50 px, radius 10–12 px, batas abu-biru yang jelas, dan teks gelap.
- Waktu dan tanggal memakai picker, tetapi tampil sebagai kontrol formulir yang konsisten dengan input lain.
- Isian nonaktif tetap terbaca dan menunjukkan bahwa nilai mengikuti profil.
- Tampilkan validasi di dekat isian terkait. Pertahankan isian setelah terjadi kesalahan.
- Isian wajib ditandai jelas. Tombol simpan memberi umpan balik selama proses dan setelah selesai.

## Tombol dan navigasi

- Target interaksi minimal 44 × 44 px.
- Tombol utama berwarna navy, tindakan simpan/berhasil memakai hijau, tindakan sekunder memakai permukaan putih dengan batas jelas.
- Tombol destruktif memakai merah dan meminta konfirmasi bila data akan dihapus.
- Semua tombol memiliki keadaan normal, ditekan, dinonaktifkan, dan fokus keyboard yang terlihat pada web.
- Navigasi menggunakan menu burger pada web dan Android, dengan label aksesibilitas dan penanda halaman aktif.
- Berikan tombol kembali yang jelas pada alur pengisian bertingkat.

## Gerak dan aksesibilitas

- Animasi singkat dan membantu menunjukkan perpindahan atau hasil tindakan; hindari gerak dekoratif yang terus berjalan.
- Hormati preferensi sistem untuk mengurangi gerakan.
- Pertahankan urutan fokus keyboard, label kontrol untuk pembaca layar, dan fokus yang tidak tertutup.
- Gunakan rasio kontras minimal 4,5:1 untuk teks normal dan 3:1 untuk teks besar atau komponen penting.
- Jangan memakai emoji sebagai pengganti ikon navigasi atau tindakan.

## Implementasi

- Token warna, radius, jarak, dan elevasi berada di `src/lib/theme.ts` serta `src/lib/theme.web.ts`.
- Pola header, kartu, dan tombol bersama berada di `src/components/ui.tsx`.
- Tipografi dan dasar input dikendalikan oleh `src/components/app-text.tsx`.
- Arah visual ini berlaku pada semua halaman, termasuk autentikasi, ruang kerja, formulir laporan, kalender, profil, konflik, dan halaman admin.
