# Spesifikasi Pengumpulan & Pelabelan Data — Face Liveness

> Dokumen kerja untuk tim yang mengumpulkan dan melabeli foto. Tujuannya satu:
> menghasilkan dataset yang bisa dipakai melatih model deteksi wajah palsu
> (*liveness*) untuk sistem absensi.
>
> Kamu tidak perlu tahu machine learning untuk memakai dokumen ini. Yang perlu
> kamu ikuti persis adalah **aturan pelabelan** dan **metadata wajib** — dua hal
> itu yang menentukan datanya berguna atau terbuang.

---

## 1. Kenapa pelabelan ini penting

Model belajar dari label. Kalau satu kategori dilabeli keliru secara konsisten,
model akan mempelajari hal yang keliru itu — dan kekeliruannya baru ketahuan
setelah sistem dipakai di lapangan.

Contoh nyata yang paling sering terjadi: foto absensi yang gelap dan buram
dilabeli "palsu" karena wajahnya tidak jelas. Model lalu belajar bahwa
**gelap = palsu**. Hasilnya di lapangan, karyawan yang absen di gudang remang-remang
ditolak terus, sementara penipu yang memakai layar HP terang justru lolos.

Karena itu aturan paling penting di dokumen ini:

> **Foto yang gagal ditangkap dengan baik BUKAN serangan.**
> Gelap, buram, wajah terpotong, tidak ada wajah — semua itu masuk kelas
> `unusable`, bukan `attack`.

---

## 2. Tiga kelas utama

| Kelas | Artinya | Dipakai melatih model? |
|---|---|---|
| `live` | Orang sungguhan, hadir langsung di depan kamera | ✅ Ya |
| `attack` | Ada usaha menipu kamera memakai media (kertas/layar) | ✅ Ya |
| `unusable` | Foto gagal — tidak ada wajah, terlalu gelap, terlalu buram, terpotong | ❌ Tidak |

`unusable` tetap **dikumpulkan dan disimpan**. Foto-foto itu dipakai untuk
menyetel ambang batas kualitas gambar, bukan untuk melatih model. Jangan dibuang.

---

## 3. Pohon keputusan pelabelan

Ikuti urutan ini. Berhenti di jawaban pertama yang cocok.

```mermaid
flowchart TD
    A[Lihat foto] --> B{Ada wajah yang terlihat?}
    B -- Tidak --> U1[unusable / no-face]
    B -- Ya --> C{Wajah terpotong di tepi frame?}
    C -- Ya --> U2[unusable / out-of-frame]
    C -- Tidak --> D{Terlalu gelap atau terlalu buram<br/>sampai mata & hidung sulit dikenali?}
    D -- Ya --> U3[unusable / too-dark atau too-blurry]
    D -- Tidak --> E{Wajahnya berasal dari media?<br/>kertas / layar / cetakan}
    E -- Tidak, orang hadir langsung --> L[live]
    E -- Ya --> F{Media memenuhi hampir seluruh frame?}
    F -- Ya --> G[attack / closeup-*]
    F -- Tidak --> H[attack / print-* atau screen-*]
```

Kalau ragu antara dua kelas, **jangan ditebak** — beri tanda `review` dan
lanjutkan. Lebih baik 50 foto ditinjau ulang daripada 50 foto salah label.

---

## 4. Definisi tiap subtipe

Subtipe dicatat **selain** kelas utama. Ini bukan pengganti kelas, melainkan
tambahan. Alasannya ada di §7.

### 4.1 Kelas `live`

Orang sungguhan berdiri di depan kamera dan mengambil foto dirinya sendiri.

**Termasuk** (dan justru sangat dibutuhkan — jangan dibuang):

- Pakai kacamata, masker dagu, topi, jilbab
- Cahaya kurang bagus tapi wajah masih jelas terlihat
- Backlight, lampu neon, cahaya matahari langsung
- Wajah sedikit miring atau menunduk
- Ada orang lain terlihat di latar belakang

**Tidak termasuk:** orang sungguhan yang mengarahkan kamera ke cermin. Itu
dicatat `attack` subtipe `mirror` — pantulan punya karakteristik berbeda.

### 4.2 Kelas `attack`

| Subtipe | Definisi | Contoh |
|---|---|---|
| `print-paper` | Foto wajah dicetak di kertas, dipegang di depan kamera pada jarak normal | Cetakan foto KTP, foto 4×6, print A4 |
| `screen-phone` | Wajah ditampilkan di layar HP, jarak normal | Foto dari galeri HP lain, video call di-pause |
| `screen-laptop` | Wajah ditampilkan di layar laptop/monitor/tablet | Foto dibuka di laptop |
| `closeup-print` | Sama seperti `print-paper`, **tapi kertas didekatkan sampai memenuhi hampir seluruh frame** | Kertas ditempelkan ke kamera |
| `closeup-screen` | Sama seperti `screen-*`, **tapi layar didekatkan sampai memenuhi hampir seluruh frame** | Layar HP ditempelkan ke kamera |
| `video-replay` | Video wajah yang sedang diputar, bukan gambar diam | Rekaman video diputar di HP |
| `mirror` | Wajah dari pantulan cermin | |
| `mask` | Topeng, cetakan wajah 3D | Jarang, tapi catat kalau ada |

**Patokan "memenuhi hampir seluruh frame":** kalau tepi kertas atau bingkai HP
sudah **tidak terlihat lagi** di dalam foto, itu `closeup-*`. Kalau tepinya masih
terlihat walau sedikit, itu subtipe jarak normal.

> **Kenapa `closeup-*` dipisahkan?**
> Ini kategori serangan yang paling sulit dideteksi. Saat media ditempelkan,
> semua petunjuk yang biasanya membongkar serangan — tepi kertas, bingkai HP,
> pantulan layar, tangan yang memegang — hilang dari gambar. Kalau kategori ini
> dicampur dengan jarak normal, angka akurasinya akan terlihat bagus sementara
> justru kategori paling berbahaya inilah yang bocor. Pisahkan sejak awal.

### 4.3 Kelas `unusable`

| Subtipe | Definisi |
|---|---|
| `no-face` | Tidak ada wajah sama sekali: langit-langit, lantai, jari menutup kamera |
| `out-of-frame` | Wajah terpotong di tepi frame |
| `too-dark` | Terlalu gelap, mata dan hidung sulit dikenali |
| `too-blurry` | Goyang atau tidak fokus |

---

## 5. Kasus batas

Ini bagian yang paling sering membuat pelabel bingung. Putusannya sudah
ditetapkan — ikuti saja, jangan improvisasi.

| Situasi | Label | Alasan |
|---|---|---|
| Foto gelap, tapi jelas terlihat sedang memegang HP berisi foto | `attack` / `screen-phone` | Niat menipu tetap serangan. Gelap tidak membatalkannya. |
| Foto gelap, orangnya asli, wajah masih bisa dikenali | `live` | Pencahayaan buruk itu normal di lapangan. Model harus tahan terhadapnya. |
| Foto gelap sampai wajah tidak bisa dipastikan asli atau media | `unusable` / `too-dark` | Kalau **kamu** tidak bisa memastikan, model juga tidak bisa. Jangan menebak. |
| Orang asli, tapi di belakangnya ada poster berisi wajah | `live` | Yang dinilai wajah subjek utama, bukan latar belakang. |
| Layar HP menampilkan wajah, tapi ada juga orang asli di frame | `attack` + tandai `review` | Perlu keputusan manusia: wajah mana yang jadi subjek. |
| Foto cetak difoto, lalu hasilnya difoto lagi | `attack` / `print-paper` | Catat di kolom `notes`. |
| Video call sedang berlangsung, wajah lawan bicara diarahkan ke kamera | `attack` / `video-replay` | |
| Wajah pakai masker menutupi hidung dan mulut | `unusable` / `no-face` | Sistem absensi memang tidak dirancang untuk ini. Jangan masukkan ke training. |
| Foto hasil screenshot aplikasi, bukan hasil kamera | Buang | Bukan dari jalur kamera, distribusinya beda. |
| Dua orang asli dalam satu frame | `live` + tandai `review` | |

---

## 6. Metadata wajib per foto

**Semua kolom di bawah wajib diisi.** Ini bukan formalitas: tanpa `subject_id`
dan `capture_device`, dataset tidak bisa dibagi dengan benar dan seluruh
pengukuran akurasinya jadi tidak sah. Metadata ini juga **tidak bisa
direkonstruksi belakangan** — kalau tidak dicatat saat pengambilan, hilang
selamanya.

| Kolom | Isi | Contoh |
|---|---|---|
| `photo_id` | ID tetap foto, tidak berubah walau label diganti | `S021-0007` |
| `filename` | Nama file, mengikuti label (§10) | `S021_attack_screen-phone_0007.jpg` |
| `label` | `live` / `attack` / `unusable`. Kosong selama belum dilabeli | `attack` |
| `subtype` | Sesuai §4. Kosong untuk `live` | `screen-phone` |
| `intended_subtype` | Skenario yang **dimaksud** saat memotret: `live` atau salah satu subtipe `attack` | `closeup-screen` |
| `subject_id` | Kode orang yang wajahnya tampil. **Kode, bukan nama.** | `S021` |
| `capture_device` | HP yang dipakai **memotret** | `Samsung A54` |
| `attack_medium` | Media yang dipakai menipu. Kosongkan untuk `live`. | `iPhone 12`, `kertas HVS`, `kertas foto glossy` |
| `site` | Lokasi pengambilan | `kantor-pusat-lobi` |
| `lighting` | `terang` / `sedang` / `gelap` / `backlight` | `backlight` |
| `timestamp` | Tanggal dan jam | `2026-09-13 09:14` |
| `notes` | Catatan bebas, isi kalau ada yang aneh | `kertas agak melengkung` |
| `review` | `ya` kalau ragu, kosong kalau yakin | |
| `labeled_by` | Siapa yang terakhir memutuskan label | `rina` |

### Skenario pengambilan ≠ label

`intended_subtype` diisi saat memotret, `label`/`subtype` diisi saat melabeli —
dan keduanya **boleh berbeda**. Foto yang dimaksudkan sebagai `closeup-screen`
bisa ternyata masih memperlihatkan bingkai HP (`screen-phone`), atau terlalu
buram (`unusable`). Yang dilabeli adalah isi foto, bukan niat pengambilnya.

### Dua kolom yang paling sering diremehkan

**`subject_id`** — dataset harus dibagi berdasarkan orang: wajah yang sama tidak
boleh muncul di bagian latihan sekaligus bagian ujian. Kalau tercampur, angka
akurasinya akan melonjak palsu dan hasil lapangan akan mengecewakan. Ini mustahil
dilakukan kalau tidak tahu foto mana milik siapa.

**`attack_medium`** — kalau semua serangan layar direkam memakai satu model HP
yang sama, model tidak belajar mengenali "layar", ia belajar mengenali **HP itu**.
Begitu penipu memakai HP merek lain, sistemnya lolos. Variasikan mediumnya, dan
catat.

---

## 7. Kenapa subtipe dipisah dari label

Dua alasan praktis:

1. **Pelaporan per jenis serangan.** Standar pengujian anti-spoofing
   (ISO/IEC 30107-3) menuntut tingkat kebocoran dilaporkan **per jenis serangan,
   lalu diambil yang terburuk** — bukan rata-ratanya. Rata-rata bisa menyembunyikan
   satu kategori yang bocor 100%.
2. **Bisa diseimbangkan ulang tanpa melabeli ulang.** Kalau nanti ternyata
   `closeup-screen` terlalu sedikit, cukup saring metadatanya. Tanpa subtipe,
   seluruh dataset harus ditinjau ulang dari nol.

---

## 8. Target komposisi pengumpulan

Yang menentukan kualitas dataset **bukan jumlah foto, melainkan jumlah orang dan
jumlah perangkat yang berbeda.** Seribu foto serangan dari 5 orang dengan 2 HP
akan menghasilkan model yang hafal 5 wajah dan 2 kamera itu, lalu gagal pada
orang keenam.

| Dimensi | Target minimum | Catatan |
|---|---|---|
| Jumlah subjek berbeda | 50+ orang; 100+ jauh lebih baik | Di bawah 50, model cenderung menghafal |
| HP pemotret berbeda | 10+ model | Campur kelas bawah dan atas |
| Media serangan berbeda | 5+ HP/layar, 3+ jenis kertas | Doff, glossy, ukuran berbeda |
| Kondisi cahaya | 4 kondisi di §6 | Semua subjek idealnya kena beberapa kondisi |
| Lokasi | 3+ | Termasuk lokasi paling bermasalah |

**Rasio yang diincar:** `live` dan `attack` tidak harus 50:50, tapi `attack`
jangan di bawah 20% dari total data latih. Di lapangan, `live` akan terkumpul
sendiri secara berlimpah — **hambatan sebenarnya selalu jumlah dan keragaman
`attack`.** Jangan habiskan waktu menambah foto `live`.

Setiap subjek idealnya menyumbang keenamnya: `live`, `print-paper`,
`screen-phone`, `screen-laptop`, `closeup-print`, `closeup-screen`.

---

## 9. Mutu pelabelan

- **Label ganda pada sampel acak.** Ambil 10% foto, labeli oleh dua orang
  berbeda secara terpisah. Kalau ketidakcocokan di atas 5%, definisinya belum
  cukup jelas — perbaiki dokumen ini dulu sebelum melanjutkan.
- **Semua yang bertanda `review` ditinjau satu penanggung jawab**, supaya
  keputusannya konsisten.
- **Jangan mengedit foto.** Tanpa crop, tanpa koreksi cerah, tanpa filter.
  Model harus melihat apa yang sungguh keluar dari kamera.
- **Jangan pakai foto dari internet.** Kameranya berbeda, kompresinya berbeda,
  dan justru merusak.
- **Waspadai label `live` yang sebenarnya serangan.** Kalau selama ini ada yang
  berhasil menipu sistem absensi, fotonya ada di arsip berlabel hadir. Audit
  sampel pada kasus yang mencurigakan (absen di jam ganjil, lokasi tidak wajar).

---

## 10. Format penyimpanan

```
dataset/
├── manifest.csv          <- semua kolom §6, satu baris per foto
├── double-label.csv      <- label kedua untuk sampel 10% (§9)
└── images/
    ├── unlabeled/        <- hasil pengambilan yang belum dilabeli
    ├── live/
    ├── attack/
    └── unusable/
```

Nama file: `<subject_id>_<label>_<subtype>_<nomor>.jpg`. Untuk `live` bagian
subtipe dihilangkan (`S021_live_0003.jpg`); foto yang belum dilabeli bernama
`<subject_id>_pending_<intended_subtype>_<nomor>.jpg`. `<nomor>` sama dengan
angka di `photo_id` dan tidak berubah saat label diganti.

Semua ini dikerjakan otomatis oleh aplikasi di `tools/dataset/` — lihat
[tools/dataset/README.md](../tools/dataset/README.md). Jangan mengganti nama atau
memindahkan file secara manual.

Foto disimpan **apa adanya dari kamera**. Pemotongan wajah dan penyesuaian
ukuran dikerjakan otomatis oleh skrip di tahap berikutnya, memakai pipeline yang
sama persis dengan yang dipakai aplikasi saat berjalan. Kalau foto sudah
dipotong duluan secara manual, hasilnya tidak akan cocok dan datanya terbuang.

---

## 11. Sebelum mulai mengumpulkan: persetujuan

Foto wajah adalah **data biometrik**, kategori data pribadi spesifik menurut
UU No. 27/2022 tentang Pelindungan Data Pribadi.

Foto absensi yang sudah ada dikumpulkan untuk keperluan absensi. Memakainya
untuk melatih model adalah **tujuan baru** dan memerlukan dasar hukum
tersendiri — umumnya persetujuan eksplisit dari orang yang bersangkutan.

Ini harus diselesaikan bersama Legal/HR **sebelum** pengumpulan dimulai, bukan
sesudah. Kalau dasar hukumnya tidak ada, seluruh dataset yang sudah susah payah
dikumpulkan tidak boleh dipakai.

Untuk pengambilan data baru, siapkan sejak awal:

- Formulir persetujuan yang menyebut tujuan "pelatihan model deteksi wajah palsu"
- Penjelasan berapa lama data disimpan dan siapa yang bisa mengaksesnya
- Cara peserta menarik persetujuan dan meminta datanya dihapus

---

## 12. Checklist sesi pengambilan

Per subjek:

- [ ] Persetujuan tertulis sudah ditandatangani
- [ ] `subject_id` diberikan (kode, bukan nama)
- [ ] `live` — minimal 3 kondisi cahaya berbeda
- [ ] `print-paper` — minimal 2 jenis kertas
- [ ] `screen-phone` — minimal 2 model HP berbeda
- [ ] `screen-laptop` — minimal 1
- [ ] `closeup-print` — minimal 2
- [ ] `closeup-screen` — minimal 2
- [ ] Semua metadata terisi lengkap di `manifest.csv`
- [ ] Foto yang gagal **tidak dihapus**, dilabeli `unusable`
