# Alat dataset liveness

Aplikasi kecil untuk menjalankan [spesifikasi pelabelan](../../docs/DATASET-LABELING-SPEC.md):
memotret dengan metadata lengkap, melabeli lewat pohon keputusan, dan memvalidasi
hasilnya. Hanya butuh Node.js 20+; tidak ada dependency yang perlu di-install.

| Bagian | Dipakai oleh | Untuk |
|---|---|---|
| **Pengambilan** (`/capture`) | Operator sesi, di HP | Memotret. Nama file, folder, dan baris manifest dibuat otomatis |
| **Pelabelan** (`/label`) | Pelabel, di laptop | Menjawab pohon keputusan §3 per foto |
| **Review** (`/label?mode=review`) | Satu penanggung jawab | Memutuskan foto bertanda `review` |
| **Label ganda** (`/label?mode=double`) | Pelabel kedua | Melabeli ulang sampel 10% secara buta (§9) |
| **Laporan** (`/report`) | Semua | Error manifest, target §8, checklist §12, tingkat ketidakcocokan |
| **Validator** (CLI) | Sebelum training | Gerbang terakhir, exit code 1 kalau ada error |

## Menjalankan

Di laptop yang menyimpan dataset:

```bash
npm run dataset:serve
# atau: node tools/dataset/server.mjs --dataset D:/liveness-dataset --port 8787
```

Terminal akan menampilkan link seperti `http://192.168.1.20:8787/?token=…`.
Buka link itu di HP operator (harus satu Wi-Fi dengan laptop). Token berlaku
untuk semua halaman; tanpa token server menolak semua permintaan.

> Foto wajah adalah data biometrik (spec §11). Dataset tidak pernah keluar dari
> laptop ini, folder `dataset/` sudah di-`.gitignore`, dan link bertoken jangan
> dibagikan di luar tim. Jalankan hanya di jaringan kantor yang tepercaya.

## Alur kerja

1. **Pengambilan.** Isi `subject_id`, HP pemotret, dan lokasi sekali per sesi.
   Centang persetujuan, pilih skenario dan cahaya, lalu tekan *Ambil foto*.
   Aplikasi kamera bawaan HP akan terbuka, dan file JPEG aslinya dikirim tanpa
   kompresi atau crop. Checklist §12 untuk subjek itu terisi sambil jalan.
2. **Pelabelan.** Foto masuk antrean di `images/unlabeled/`. Pelabel menjawab
   pertanyaan satu per satu (tombol angka `1`–`9`, `⌫` untuk kembali, `Enter`
   untuk simpan). Setelah disimpan, file dipindah dan diganti namanya sesuai
   label. Kalau label berbeda dari skenario pengambilan, aplikasi memberi
   peringatan setelah keputusan dibuat, bukan sebelumnya, supaya pelabel tidak
   terpengaruh.
3. **Ragu?** Tekan *Ragu, lewati & tandai review*. Penanggung jawab
   menyelesaikannya di mode Review.
4. **Label ganda.** Pelabel kedua membuka mode Label ganda dengan namanya
   sendiri. Hanya foto sampel (±10%, dipilih deterministik dari `photo_id`)
   yang dilabeli pelabel lain yang muncul. Label pertama disembunyikan. Kalau
   ketidakcocokan di atas 5%, perbaiki definisi di spec dulu (§9).
5. **Validasi akhir.**

   ```bash
   npm run dataset:validate -- --final
   ```

   `--final` menganggap foto yang belum berlabel, review terbuka, dan label
   ganda yang belum lengkap sebagai error.

## Catatan lapangan

- **Format kamera harus JPEG.** Server menolak HEIC/PNG. Di iPhone: Settings →
  Camera → Formats → *Most Compatible*.
- **Kamera depan vs belakang** bisa dipilih di halaman pengambilan. Pakai kamera
  yang sama dengan yang dipakai aplikasi absensi (biasanya depan).
- **Jangan edit `manifest.csv` saat server berjalan**, dan jangan pindah/rename
  file manual. Kalau terpaksa mengedit manifest (misalnya salah `subject_id`),
  hentikan server, edit, lalu jalankan `npm run dataset:validate`: validator akan
  menunjuk nama file yang tidak lagi cocok.
- **Excel.** `manifest.csv` memakai koma sebagai pemisah. Kalau Excel berbahasa
  Indonesia menampilkan semuanya di satu kolom, buka lewat *Data → From
  Text/CSV* dan pilih pemisah koma.
- **Salah pilih skenario saat memotret** tidak perlu dikoreksi. Label akhir
  ditentukan saat pelabelan; `intended_subtype` hanya catatan niat.

## Pengembangan

```bash
npm run test:dataset
```

Kosakata (kelas, subtipe, cahaya, target §8, checklist §12) ada di satu tempat:
[lib/schema.mjs](lib/schema.mjs). Kalau spec berubah, ubah di sana dan halaman
serta validator ikut berubah.
