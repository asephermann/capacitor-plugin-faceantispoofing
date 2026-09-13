# Liveness Tester

Aplikasi Ionic/Angular untuk menguji plugin `capacitor-plugin-faceantispoofing`
lewat **paket pengujian terpandu**. User cukup memilih kategori. Aplikasi
yang memberi tahu foto apa yang harus diambil, berapa banyak, dan dalam
kondisi apa. Setelan deteksi sudah melekat di setiap kategori.

## Kategori pengujian

| Kategori | Expected Result | Yang diuji |
|---|---|---|
| Real Face – Normal Condition | Real Face | Patokan: wajah lurus, miring, memakai aksesori |
| Low Light Test | Real Face | Lampu kuning redup, cahaya jendela kebiruan, gelap |
| Backlight Test | Real Face | Jendela atau lampu di belakang kepala |
| Screen Attack | Spoofing | Layar HP di ruangan terang, laptop, close-up, video |
| Printed Photo Attack | Spoofing | Kertas terang, close-up, dan kertas di ruangan redup |
| Invalid Photo Test | Unusable Photo | Tanpa wajah, terpotong, buram, dua orang (kategori ini menolak multi-wajah) |

Teks di aplikasi memakai campuran bahasa. Judul, tombol, label, dan istilah
teknis (Spoofing, Threshold, Detection Result) memakai English. Instruction,
tips, dan penjelasan memakai Bahasa Indonesia.

Definisinya ada di satu file:
[src/app/testing/test-plans.ts](src/app/testing/test-plans.ts). Untuk
menambah kategori atau langkah, cukup ubah file itu.

Beberapa langkah sengaja berpasangan supaya penyebab kegagalan bisa
dipisahkan:
- **Kertas terang vs kertas redup.** Kalau hanya yang redup ditolak, model
  bereaksi pada gelapnya, bukan pada kertasnya.
- **Lampu kuning redup vs cahaya jendela redup.** Membedakan efek kurang
  cahaya dari efek warna cahaya.

## Alur

1. **Tab Uji:** pilih kategori. Sesi baru dimulai otomatis. Isi catatan sesi
   (kode subjek, HP, media serangan).
2. **Kartu langkah** menampilkan instruksi, tips, syarat kondisi, dan jumlah
   foto. Tekan *Ambil foto*, atau *Upload dari galeri* untuk memakai foto
   yang sudah ada. Upload bisa beberapa foto sekaligus, dan semuanya masuk ke
   langkah yang sedang aktif. Foto galeri ditandai `source: gallery` (juga di
   CSV), karena mungkin sudah dikompres atau diedit aplikasi lain.
3. **Pengukuran dan deteksi:** foto disimpan, lalu terang wajah, terang latar,
   kontras, dan warna cahayanya diukur. Deteksi kemudian dijalankan pada foto
   yang tersimpan itu.
4. **Hasil ringkas:** verdict AI, sesuai atau tidak dengan harapan langkah, dan
   apakah syarat kondisi terpenuhi.
   - *Foto sesuai instruksi*: satu ketukan, validasi user = harapan langkah.
   - *Tidak sesuai, tandai manual*: pilih Real / Spoofing / Foto tidak layak.
5. **Progres:** aplikasi otomatis maju ke langkah berikutnya. Foto yang tidak
   memenuhi syarat tetap disimpan tetapi **tidak dihitung**.
6. **Hasil sesi:** persentase sesuai harapan per langkah, skor dan terang
   rata-rata, dan **langkah terlemah**. Mengikuti ISO/IEC 30107-3, yang
   dilaporkan adalah kategori terburuk, bukan rata-rata.
7. **Mulai sesi baru** (tombol ↻) untuk orang atau HP lain. Progres dimulai
   dari nol, foto lama tetap ada di Riwayat.

## Syarat kondisi cahaya

Batas terang wajah (luma rata-rata area tengah foto, skala 0–255) ada di
`BRIGHTNESS` dalam `test-plans.ts`:

| Kondisi | Syarat |
|---|---|
| Terang | ≥ 110 |
| Redup | 60–100 |
| Gelap | ≤ 60 |
| Backlight | Latar ≥ 30 lebih terang dari wajah |

Batas ini berasal dari 10 foto awal di satu HP (Infinix X6739). Di sana setiap
wajah asli dengan terang di bawah ±100 ditolak sebagai spoofing, dan di atas
±110 lolos. **Setel ulang setelah menguji HP lain.** "Area wajah" adalah
perkiraan (tengah 60% × 50% frame), karena plugin tidak mengembalikan posisi
wajah.

## Prediksi AI vs validasi user

`prediction` dan `validation` disimpan sebagai objek terpisah. Validasi user
tidak pernah mengubah prediksi. Ada dua perbandingan yang berbeda:

- **Sesuai harapan:** verdict AI dibandingkan dengan harapan langkah. Terisi
  otomatis tanpa review.
- **Salah deteksi:** verdict AI dibandingkan dengan validasi user. Ini
  kebenaran yang dipakai untuk analisis dan dataset.

| Prediksi AI | Validasi user | Status |
|---|---|---|
| Spoofing | Real | Salah deteksi: orang asli ditolak |
| Real | Spoofing | Salah deteksi: serangan lolos |
| Spoofing | Foto tidak layak | Salah deteksi: foto jelek dianggap palsu |

## Penyimpanan dan ekspor

- **Data** disimpan di direktori privat app: `liveness-tests/index.json` dan
  `liveness-tests/photos/<id>.jpg`.
- **Riwayat** bisa difilter per sesi lewat tombol *Review foto sesi ini*.
- **Ekspor** membagikan `results.csv` dan fotonya. Kolomnya:
  - `ai_*` untuk prediksi, `user_*` untuk validasi
  - `session_id`, `plan_id`, `step_id`, `expected_label`, `ai_as_expected`,
    `condition_met`
  - pengukuran foto: `face_brightness`, `border_brightness`, `contrast`,
    `dark_ratio`, `warmth`
  - `dataset_label` / `dataset_subtype`, diturunkan dari validasi user dengan
    kosakata [`tools/dataset`](../tools/dataset/README.md)

## Menjalankan

```bash
# dari root repo: build plugin dulu
npm ci && npm run build

cd example-app
npm install --legacy-peer-deps   # npm 10.9 crash pada peer deps vitest tanpa flag ini
npm run build
npx cap sync android
npx cap open android
```

Di browser (`npm start`) UI bisa dicoba, tapi plugin selalu mengembalikan
*Tidak terdeteksi* karena model hanya ada di Android/iOS.

Unit test: `npm test`.

## Catatan platform

- **Arah kamera:** paket memakai kamera depan. Di Android arah kamera dipilih
  di aplikasi kamera.
- **Foto:** diambil dengan `quality: 100` dan tidak disimpan ke galeri.
