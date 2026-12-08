# Storage Profile ALCO Product Forge

| Aspek | Ketentuan |
|---|---|
| Identitas | `ai.alco.productforge` pada database dan backup. Nama folder `ALCO Product Forge`. |
| Data aktif | Electron menyimpan proyek dan produk di `userData/forge-storage/database-v1.json`. Web tetap memakai localStorage. Lisensi, pengaturan keamanan, dan preferensi UI berada di luar scope backup. |
| Migrasi desktop | Pada pembukaan pertama, baca origin localhost yang didukung oleh bukti metadata Chromium. Simpan snapshot sumber di `userData/forge-storage` sebelum commit. Jika ID bertabrakan dengan isi berbeda, hentikan migrasi. Data lama dipertahankan. |
| Backup lokal | `Documents/Aladzan Corpora Apps/ALCO Product Forge/Backups/Projects` dan `Full Backup`. Backup proyek memuat satu proyek, Brand Intelligence, produk terkait, serta media tertanam dalam data produk. Full backup memuat semua proyek dan produk. File eksternal dan aset yang dirujuk lewat URL memerlukan salinan tersendiri. URL `blob:` audio dari aplikasi lama tidak berisi salinan media yang bisa dipulihkan. Publikasi file membutuhkan dukungan hard link di tujuan Documents untuk commit tanpa menimpa file. |
| Format | JSON, skema database 1, format backup 1, maksimum 128 MiB. Metadata mencakup appId, schemaVersion, backupFormatVersion, createdAt UTC, deviceId pseudonim khusus backup, backupId, jenis backup dan checksum SHA-256. |
| Sensitivitas | JSON plaintext untuk data bisnis yang boleh disalin tanpa enkripsi. API key, token, lisensi, kredensial dan device binding dikecualikan dari data penyimpanan keamanan dan field yang dikenali. Pengguna perlu memastikan konten bebas dari rahasia atau data sensitif yang ditulis langsung sebagai teks dan menyimpan salinan di lokasi yang sesuai. |
| Restore | Pemilih file dan konfirmasi native. Backup format 1 memerlukan checksum valid. Database JSON APF skema 1 lama didukung dengan penanda tanpa checksum. Proyek dan full backup digabungkan, dengan pembatalan untuk konflik isi pada ID yang sama. Snapshot aktif dibuat sebelum commit. |
| Retensi | Manual. Folder backup terpisah dari runtime serta installer. Folder yang hilang memerlukan konfirmasi untuk dibuat ulang. |
| Cloud | Google Drive HOLD. |

Pola folder mengikuti ACS 1.1.1 (`d32b0ce`). Jalankan `npm.cmd run lint` dan `node --test tests/*.test.cjs` untuk pemeriksaan lokal. Untuk verifikasi rilis, uji dialog Electron, migrasi port, restore lintas perangkat, dan upgrade serta uninstall dengan installer Windows.
