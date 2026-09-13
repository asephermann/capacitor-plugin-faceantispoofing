# Liveness Tester

Aplikasi Ionic/Angular untuk menguji plugin `capacitor-plugin-faceantispoofing`
berulang kali di berbagai kondisi, lalu mengumpulkan foto yang salah deteksi
untuk dianalisis.

## Alur

1. **Tab Uji.** Pilih skenario (wajah asli, kertas, layar, closeup, dan
   seterusnya) dan kondisi cahaya, lalu tekan *Ambil foto & uji*. Foto
   disimpan ke penyimpanan privat app, lalu deteksi dijalankan pada salinan
   yang tersimpan itu. Dengan begitu, foto yang dianalisis sama persis dengan
   foto yang direview.
2. **Hasil** tampil bersama fotonya:
   - verdict AI: *Real*, *Spoofing*, atau *Tidak terdeteksi*
   - alasan (`reason`) dari plugin
   - skor spoof dan threshold
   - jumlah wajah
   - durasi deteksi
   - setelan yang dipakai
3. **Validasi user.** Tekan *Sistem benar*, atau pilih label yang benar
   (*Real* / *Spoofing* / *Foto tidak layak*) dan beri catatan kalau perlu.
4. **Tab Riwayat.** Filter *Belum review* / *Salah deteksi* / *Benar*.
   Tombol ekspor membagikan `results.csv` beserta foto dari filter yang sedang
   aktif.

### Prediksi AI vs validasi user

Setiap data uji menyimpan `prediction` dan `validation` sebagai **objek
terpisah**. Validasi user tidak pernah mengubah prediksi. Status
*Benar* / *Salah deteksi* dihitung dari keduanya, bukan disimpan:

| Prediksi AI | Validasi user | Status |
|---|---|---|
| Real | Real | Benar |
| Spoofing | Spoofing | Benar |
| Tidak terdeteksi | Foto tidak layak | Benar |
| Spoofing | Real | **Salah deteksi**: orang asli ditolak |
| Real | Spoofing | **Salah deteksi**: serangan lolos |
| Spoofing | Foto tidak layak | **Salah deteksi**: foto jelek dianggap palsu |

Baris terakhir sengaja dihitung salah. Itu kasus "gelap = palsu" yang
diperingatkan di [spec pelabelan](../docs/DATASET-LABELING-SPEC.md) §1.

### Skor, bukan confidence

Model hanya mengeluarkan skor spoof mentah (lebih rendah = lebih real) yang
dibandingkan dengan threshold. Tidak ada probabilitas terkalibrasi, jadi
aplikasi menampilkan dan mengekspor skor apa adanya, bukan persentase
"confidence" buatan.

## Penyimpanan

Di direktori `Data` milik app (tidak terlihat di galeri):

```
liveness-tests/
├── index.json        <- semua data uji
└── photos/<id>.jpg
```

## Ekspor

`results.csv` dan fotonya (`<test_id>.jpg`) dibagikan lewat share sheet.
Kolom `ai_*` berisi prediksi, `user_*` berisi validasi, dan `comparison`
berisi statusnya. `dataset_label` / `dataset_subtype` diturunkan dari
**validasi user** dengan kosakata yang sama seperti
[`tools/dataset`](../tools/dataset/README.md), jadi foto salah deteksi bisa
langsung dipakai sebagai bahan dataset. Isi `subject_id` dan `capture_device`
tetap perlu dilengkapi sesuai spec §6 sebelum dipakai untuk training.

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

- **Arah kamera** (depan/belakang) hanya berlaku di iOS dan web. Di Android
  dipilih langsung di aplikasi kamera.
- **Foto dari kamera** diambil dengan `quality: 100` dan tidak disimpan ke
  galeri.
