# ALCO Product Quality Standard V1

**Status:** Candidate — untuk persetujuan owner dan implementasi bertahap  
**Tanggal:** 10 Desember 2026  
**Aplikasi:** ALCO Product Forge (APF)  
**Baseline audit:** `c5fd2dcb6b11e41a3732b7dc8545ee36c279a991`

## 1. Tujuan dan batasan

Setiap produk digital harus sesuai dengan jenis, fungsi, audiens, janji penawaran, dan format file yang dipilih. Konten panjang bukan ukuran kualitas. Produk harus dapat digunakan pembeli tanpa perbaikan struktural tambahan.

Standar ini melengkapi Data Contract ACS–APF V1.1 dan Media Storage V2, bukan menggantikannya. Pertahankan Product Generator, Product Configurator, loading, preview, Product Library, identitas item, mekanisme penyimpanan, serta kompatibilitas standalone. Jangan membuat generator kedua, agen AI tambahan, atau mengubah lisensi dan installer. Perubahan prompt dibatasi pada spesialisasi jenis produk dan koreksi kualitas yang diperlukan; perilaku ebook yang sudah baik dipertahankan.

## 2. Temuan baseline

Audit statis ProductGenerator.tsx menunjukkan prompt generik yang meminta enam bab untuk jenis selain ebook dan mini-course; preview ReactMarkdown berbeda dari PDF jsPDF yang mencetak Markdown sebagai teks. Belum ada rendering semantik yang memadai untuk tabel, checkbox dan ruang jawaban. Respons AI yang tidak kosong dapat disimpan tanpa pemeriksaan struktur spesifik. Temuan ini bukan hasil inspeksi PDF aktual atau pengujian AI langsung.

## 3. Standar delapan jenis produk

| Jenis | Struktur minimum | Fungsi dan penyajian | Output minimum |
|---|---|---|---|
| Ebook Premium | Judul, pengantar, daftar isi jika multibab, bab/subbab, contoh, penutup, sumber bila diperlukan | Bacaan sistematis, hierarki heading, paragraf nyaman, ilustrasi relevan jika tersedia | PDF |
| Interactive Workbook | Tujuan, petunjuk, latihan, contoh pengerjaan, ruang jawaban, refleksi atau evaluasi | Lembar kerja dengan ruang tulis yang proporsional; latihan dapat dilakukan tanpa materi tambahan yang tidak dijanjikan | PDF siap cetak; PDF isian digital hanya jika benar-benar didukung atau dijanjikan |
| Audit Checklist | Tujuan, petunjuk, kategori, butir pemeriksaan, tindak lanjut bila relevan | Satu tindakan terukur per butir, kotak centang nyata, rekap bila berguna | PDF siap cetak |
| Enterprise SOP | Tujuan, ruang lingkup, peran, prasyarat, prosedur berurutan, kontrol, pengecualian, rekaman, versi | Instruksi operasional yang dapat diikuti; tanggung jawab dan kriteria selesai jelas | PDF |
| Expert Prompt Pack | Tujuan, indeks, prompt utuh, variabel, cara pakai, contoh input/output, batasan | Blok prompt dapat disalin; variabel konsisten; tidak menjanjikan hasil pasti | PDF dan teks prompt yang dapat disalin |
| Operational Templates | Petunjuk, template kosong, contoh terisi terpisah, kolom/field yang diperlukan | Tabel/formulir fungsional, ruang isian, unit dan periode jelas; rumus diuji jika ada | PDF; XLSX/DOCX jika diperlukan oleh fungsi atau dijanjikan |
| Mini Course | Tujuan belajar, modul berurutan, materi, aktivitas, evaluasi, rangkuman | Modul dapat dipelajari mandiri; evaluasi selaras dengan tujuan; bukan sekadar daftar topik | PDF materi; aset tambahan sesuai penawaran |
| Lead Magnet | Masalah spesifik, solusi ringkas, langkah praktis, contoh atau alat bantu | Manfaat cepat, ringkas, tidak dipanjangkan menjadi ebook generik | PDF |

Output minimum bukan izin untuk mengabaikan format yang dijanjikan. Produk yang menjanjikan Excel dan PDF wajib memiliki kedua file yang valid. Jangan mengklaim workbook interaktif digital, video course, atau spreadsheet otomatis jika fungsi tersebut belum tersedia.

## 4. Product Configurator dan generasi

- Gunakan ProductType existing sebagai sumber pemilihan profil. Jangan menebak format yang tidak diketahui. Format ACS yang eksplisit dapat diisikan otomatis; pengguna tetap dapat menentukan format yang belum tersedia melalui configurator existing.
- Ebook: jumlah bab, kedalaman, bahasa. Workbook: jumlah latihan atau bagian, jenis latihan, ruang jawaban. Checklist: kategori dan jumlah butir yang relevan. SOP: proses, peran dan tingkat detail. Prompt Pack: jumlah prompt, skenario dan variabel. Template: field, periode, unit dan format file. Mini Course: jumlah modul dan evaluasi. Lead Magnet: fokus manfaat dan panjang ringkas.
- Tampilkan hanya kontrol yang memengaruhi output. Jangan menambah pengaturan wajib yang tidak diperlukan; gunakan default wajar yang dapat diubah. Jumlah halaman bukan target wajib kecuali dijanjikan.
- Gunakan satu mesin AI existing dengan profil instruksi per jenis. Instruksi harus meminta struktur dan fungsi nyata, bukan sekadar mengganti nama jenis produk pada prompt ebook.
- Dalam Production Plan, judul, brief dan peran item aktif membatasi cakupan. Brand Intelligence memberi konteks audiens dan gaya; penawaran global tidak boleh menyebabkan bonus lain ikut ditulis sebagai isi item aktif.
- Jangan menyisipkan CTA penjualan produk yang sudah dibeli, kelangkaan palsu, bonus baru, atau klaim hasil yang tidak didukung. CTA hanya bila relevan dengan fungsi produk dan disetujui.
- Konten kesehatan, keselamatan, hukum atau keuangan membutuhkan pemeriksaan manusia terhadap sumber tepercaya. Jangan mengarang referensi, studi kasus faktual, atau jaminan hasil. Janji pemasaran bukan bukti ilmiah.
- Pertahankan alur ebook bertahap; periksa hasil tiap bab, cegah bab kosong atau duplikat, jangan menandai hasil parsial sebagai selesai. Pengulangan AI hanya atas kebutuhan nyata dan tidak otomatis tanpa batas.

## 5. Kontrak penyajian dan ekspor

Gunakan satu interpretasi semantik konten untuk preview dan ekspor. Markdown existing tetap kompatibel; parser harus memahami heading, paragraf, bold/italic, daftar, task list, tabel, kutipan, blok kode dan pemisah. Untuk ruang jawaban atau formulir, gunakan representasi terdefinisi yang dapat dirender konsisten. Tidak wajib mengganti schema penyimpanan atau memakai JSON baru bila Markdown yang terstruktur mencukupi. Jangan mencetak sintaks Markdown mentah sebagai layout final.

### PDF

- A4 sebagai default; orientasi landscape bila tabel memang memerlukan. Margin konsisten (default 18–20 mm), teks isi sekitar 10–12 pt, kontras tinggi, font Unicode yang sesuai dan dapat disematkan secara sah.
- Cover sesuai kebutuhan: ebook boleh memiliki cover penuh; checklist dan template ringkas tidak wajib memiliki halaman cover terpisah. Brand pengguna diutamakan. Watermark APF tidak dipaksakan pada produk pembeli.
- Heading memiliki hierarki dan tidak terpisah dari paragraf berikutnya. Paragraf, tabel, kotak latihan dan checkbox tidak terpotong atau keluar margin. Ulangi header tabel pada halaman lanjutan; pecah blok panjang secara aman.
- Checkbox dapat dicentang secara manual pada cetakan; ruang jawaban cukup untuk tugasnya. Jangan menyebut PDF dapat diisi secara digital tanpa field yang berfungsi.
- Nomor halaman konsisten; daftar isi harus sesuai bila memuat nomor halaman. Hindari halaman kosong tidak disengaja, judul berulang, karakter rusak, gambar terdistorsi dan dekorasi yang boros tinta.
- Teks dapat diseleksi dan dicari; jangan mengubah seluruh halaman menjadi screenshot. Preview dan PDF harus setara secara isi dan hierarki, bukan wajib identik piksel.
- Nama file berdasarkan judul produk yang aman dan ekstensi aktual. Ikuti Media Storage V2 untuk output desktop; jangan mengubah mekanisme penyimpanan internal. Unduhan web tetap kompatibel. Jangan menyatakan file tersimpan sebelum mekanisme yang relevan berhasil.

### Format tambahan

XLSX: workbook valid, header dan tipe data sesuai, formula teruji, contoh terpisah dari template kosong, area cetak bila diperlukan. DOCX: struktur dapat diedit, tabel dan field berfungsi. TXT/Markdown: prompt utuh dapat disalin. Jangan mengganti ekstensi file untuk menyimulasikan format yang belum didukung. Jika format yang dijanjikan belum tersedia, tandai kebutuhan sebagai belum terpenuhi dan gunakan pemenuhan eksternal yang terverifikasi bila sesuai.

## 6. Quality Control dan kesiapan

Gunakan status existing untuk lifecycle produksi; istilah berikut adalah gate kualitas, bukan kewajiban menambah enum wire baru.

| Gate | Syarat |
|---|---|
| Generated | Konten tidak kosong, tersimpan pada item yang benar |
| Quality Reviewed | Struktur sesuai jenis, isi relevan dan lengkap, tidak ada placeholder tak disengaja, fakta sensitif ditinjau manusia |
| Ready to Sell | Quality Reviewed + seluruh file yang dijanjikan tersedia, dapat dibuka, layak digunakan, preview/ekspor konsisten, konfirmasi pengguna |

Validasi mekanis memeriksa struktur, elemen wajib, placeholder, file dan layout yang dapat diuji. Review manusia memeriksa akurasi, kedalaman, relevansi, kegunaan, hak penggunaan aset, dan kesesuaian penawaran. Jangan menyamakan skor mekanis dengan kebenaran isi. Kegagalan wajib menghalangi klaim Ready to Sell, bukan menghapus draft. Gunakan konfirmasi hasil existing; jangan mengubah makna status wire V1.1 secara diam-diam. Jika status ready produksi berbeda dari kelayakan jual, tampilkan perbedaannya secara jelas dan jangan mengiklankan aset yang belum tersedia.

## 7. Fixture penerimaan — Proyek tidur bayi

| Item | Pemeriksaan |
|---|---|
| Ebook tidur bayi | Materi sesuai usia dan kebutuhan, klaim keamanan dan kesehatan ditinjau, tidak menjamin bayi tidur sepanjang malam dalam tujuh hari tanpa bukti |
| Jurnal tidur bayi | Waktu mulai/akhir tidur, durasi, catatan dan periode; template kosong dan contoh; XLSX serta PDF jika keduanya dijanjikan |
| Panduan bingung puting | Fokus pada topik sendiri, langkah aman, batasan dan rujukan bantuan profesional bila diperlukan |
| Checklist kamar bayi | Butir keamanan dan kenyamanan yang spesifik, kotak centang dan ruang catatan; rekomendasi tidur aman diverifikasi |

Fixture ini adalah kriteria uji, bukan konten medis yang telah divalidasi.

## 8. Roadmap implementasi minimum

| Tahap | Pekerjaan | Gate |
|---|---|---|
| Q1 | Profil struktur delapan jenis dan fixture | Standar disetujui |
| Q2 | Prompt dan configurator spesifik; mulai checklist, workbook, template; pertahankan ebook | Output fixture memenuhi struktur |
| Q3 | Parser/render semantik bersama preview dan PDF | Tidak ada Markdown mentah atau kehilangan konten |
| Q4 | Layout spesifik dan format tambahan yang benar-benar dijanjikan | File aktual dapat digunakan |
| Q5 | Validasi mekanis, review pengguna dan regresi terfokus | Kelayakan jual terverifikasi |

Google AI Studio: implementasi profil, configurator dan UI renderer existing. Codex: hanya koreksi bug dan pengujian terfokus jika diperlukan. ChatGPT: audit commit dan evaluasi artefak aktual. Gunakan fixture tanpa AI untuk pengujian layout; uji AI nyata seperlunya. Jangan mengulang komponen frozen yang tidak terdampak. Phase A.5 integrasi tetap memiliki gate sendiri; standar kualitas ini tidak menyatakan Phase A lulus.

## 9. Acceptance tests

| ID | Uji | Kriteria lulus | Status awal |
|---|---|---|---|
| PQ01 | Delapan profil produk | Masing-masing memiliki struktur spesifik dan kontrol relevan | NOT RUN |
| PQ02 | Checklist | Butir nyata, checkbox tercetak, kategori jelas | NOT RUN |
| PQ03 | Workbook | Latihan, contoh, ruang jawaban cukup | NOT RUN |
| PQ04 | Template | Tabel/field fungsional; format tambahan sesuai janji | NOT RUN |
| PQ05 | Ebook | Bab lengkap, tidak kosong/duplikat; alur bertahap tetap berfungsi | NOT RUN |
| PQ06 | Preview/PDF | Isi utuh, heading, tabel, checkbox, bold, Unicode benar | NOT RUN |
| PQ07 | Stress layout | Judul panjang, tabel panjang, blok panjang, page break aman; inspeksi PDF aktual | NOT RUN |
| PQ08 | Isolasi item | Produk utama dan bonus tidak bercampur; ID dan library tepat | NOT RUN |
| PQ09 | Quality gate | Draft cacat tetap dapat diperbaiki; tidak dinyatakan siap jual | NOT RUN |
| PQ10 | Regresi | Standalone, penyimpanan, loading, ekspor existing yang terdampak tetap bekerja | NOT RUN |

Laporkan PASS/FAIL/PARTIAL/NOT RUN dengan bukti aktual. Freeze hanya setelah owner menyetujui hasil produk nyata dan tidak ada blocker pada cakupan yang dibekukan. Jangan melakukan build installer atau perubahan lintas aplikasi tanpa kebutuhan dan persetujuan.

## 10. Keputusan yang masih terbuka

Pemilihan library renderer, representasi blok khusus, dukungan PDF fillable, dan implementasi format tambahan ditentukan setelah audit teknis terfokus. Default layout dan urutan Q2 adalah rekomendasi, bukan keputusan teknologi final. Tidak ada kode yang diubah dalam penyusunan standar ini; seluruh acceptance test belum dijalankan.
