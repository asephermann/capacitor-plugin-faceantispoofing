# Reverse Engineering — capacitor-plugin-faceantispoofing

> Dokumen ini disusun murni dari pembacaan source code pada branch `main`
> (commit `d29fd2c`, `package.json` version **0.0.6**, Android `versionName 1.0` / `versionCode 1`).
> Setiap klaim disertai file dan baris. Bila sesuatu tidak ditemukan di source,
> dituliskan eksplisit **"Tidak ditemukan pada source code."**
>
> Catatan cakupan: ini **bukan aplikasi Android**, melainkan **Capacitor plugin**
> (library) dengan tiga implementasi — Android (Java), iOS (Swift), Web (stub).
> Bagian template seperti Navigasi, Room, dan Katalog API HTTP diganti dengan
> bagian yang setara untuk plugin: Kontrak Bridge JS↔Native dan Pipeline Inferensi.
> Verifikasi build **tidak dijalankan** — `node_modules/` kosong sehingga
> `android/settings.gradle` (yang menunjuk `../node_modules/@capacitor/android`)
> tidak bisa di-resolve, dan toolchain iOS tidak tersedia di lingkungan ini.
> Semua temuan di bawah berasal dari pembacaan kode, bukan dari eksekusi.

---

## 1. Struktur Project

Plugin Capacitor standar hasil `@capacitor/create-plugin`, dengan tiga target:

```
JS/TS (src/)                 ← kontrak publik + stub web
   │  registerPlugin('FaceAntiSpoofing')
   ▼
Capacitor Bridge
   ├─► Android: FaceAntiSpoofingPlugin.java  → MTCNN.java + FaceAntiSpoofing.java → TFLite Interpreter
   └─► iOS:     FaceAntiSpoofingPlugin.swift → MTCNN.swift + FaceAntiSpoofing.swift → TFLite Interpreter
```

| Package / Folder | Isi | Peran |
|---|---|---|
| [src/](../src/) | `definitions.ts`, `index.ts`, `web.ts` | Kontrak TypeScript + registrasi plugin + fallback web |
| [android/src/main/java/…/faceantispoofing/](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/) | `FaceAntiSpoofingPlugin.java`, `FaceAntiSpoofing.java`, `MyUtil.java` | Bridge Capacitor, model anti-spoofing, util citra |
| [android/src/main/java/…/faceantispoofing/mtcnn/](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/) | `MTCNN.java`, `Box.java`, `Align.java`, `Utils.java` | Deteksi wajah kaskade P/R/O-Net |
| [android/src/main/assets/](../android/src/main/assets/) | 4 file `.tflite` (total ±6,1 MB) | Bobot model, dimuat via `AssetManager` |
| [ios/Sources/FaceAntiSpoofingPlugin/](../ios/Sources/FaceAntiSpoofingPlugin/) | 6 file Swift + 4 `.tflite` | Port 1:1 dari sisi Android |

**Yang TIDAK ada** (fakta arsitektural yang penting):

- Tidak ada dependency injection, tidak ada layer Repository/UseCase — plugin memanggil TFLite langsung.
- Tidak ada kamera, tidak ada UI, tidak ada permission. [android/src/main/AndroidManifest.xml](../android/src/main/AndroidManifest.xml) benar-benar kosong (`<manifest/>` tanpa isi). Plugin hanya menerima gambar yang sudah jadi.
- Tidak ada penyimpanan lokal, tidak ada jaringan, tidak ada proses background. Tidak ditemukan pada source code: `SharedPreferences`, `Room`, `Retrofit`/`OkHttp`, `WorkManager`, `Service`, `BroadcastReceiver`.
- Tidak ada thread/`Executor` eksplisit — plugin mengandalkan threading bawaan Capacitor Bridge.
- Tidak ada unit test yang nyata (lihat §10).

### Hubungan antar class (Android)

```mermaid
flowchart LR
    JS[JS: FaceAntiSpoofing.detect] --> P[FaceAntiSpoofingPlugin.java]
    P --> D[decodeImage]
    P --> A[performAntiSpoofing]
    A --> M[MTCNN.detectFaces]
    A --> AL[Align.face_align]
    A --> C[MyUtil.crop]
    A --> F[FaceAntiSpoofing.laplacian / antiSpoofing]
    M --> PN[pnet.tflite]
    M --> RN[rnet.tflite]
    M --> ON[onet.tflite]
    F --> FS[FaceAntiSpoofing.tflite]
    M --> B[Box.java]
```

---

## 2. Entry Point & Kontrak Bridge

Tidak ada launcher Activity. Entry point plugin ada tiga lapis:

| Lapis | Lokasi | Keterangan |
|---|---|---|
| JS | [src/index.ts:5](../src/index.ts#L5) | `registerPlugin<FaceAntiSpoofingPlugin>('FaceAntiSpoofing', { web: … })` |
| Android | [FaceAntiSpoofingPlugin.java:23](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L23) | `@CapacitorPlugin(name = "FaceAntiSpoofing")` |
| iOS | [FaceAntiSpoofingPlugin.swift:10-15](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L10-L15) | `CAPBridgedPlugin`, `jsName = "FaceAntiSpoofing"` |

### Inisialisasi model (`load()`)

Dipanggil Capacitor sekali saat plugin di-load, **bukan** saat `detect()` pertama.
Empat interpreter TFLite dibuat sekaligus dan ditahan selama umur plugin:

- Android — [FaceAntiSpoofingPlugin.java:31-41](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L31-L41): `new FaceAntiSpoofing(assets)` + `new MTCNN(assets)`. `IOException` **ditelan** menjadi `Log.e`; field tetap `null`.
- iOS — [FaceAntiSpoofingPlugin.swift:20-28](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L20-L28): pola identik, `catch` hanya `print`.

> **Catatan penting:** kegagalan load model tidak pernah sampai ke JS saat load.
> Efeknya baru terlihat sebagai `reject("Models not loaded…")` di setiap panggilan
> `detect()` berikutnya, dan tidak ada mekanisme retry — sekali gagal, plugin
> mati sampai proses aplikasi di-restart ([T-08](#t-08)).

### Kontrak satu-satunya: `detect(options)`

| | |
|---|---|
| Method JS | `FaceAntiSpoofing.detect({ image })` |
| Input | `image: string` — base64 polos, data-URI `data:image/…;base64,…`, `file://…`, atau path absolut `/…` (Android saja) |
| Output | `{ error: boolean, liveness: boolean, score: string, threshold: string, message: string }` |
| Reject | `"Image data is required"` · `"Models not loaded…"` · `"Failed to decode image"` · `"Error during detection: …"` |
| Definisi | [src/definitions.ts:1-24](../src/definitions.ts#L1-L24) |

Perhatikan `score` dan `threshold` bertipe **string**, bukan number — pemanggil
harus `parseFloat` sendiri ([definitions.ts:4-5](../src/definitions.ts#L4-L5)).

Matriks hasil (identik di kedua platform):

| Kondisi | `error` | `liveness` | `score` | `message` |
|---|---|---|---|---|
| Tidak ada wajah (pass 1 atau 2) | `true` | `false` | `"0"` | `"No faces detected"` |
| Blur (`laplace < 0`) | `false` | `false` | nilai laplacian | `""` — **cabang mati, lihat [T-05](#t-05)** |
| Wajah asli (`score < 0.5`) | `false` | `true` | skor model | `""` |
| Spoof (`score >= 0.5`) | `false` | `false` | skor model | `"Sorry, we can't find a face…"` |

> **Catatan penting:** semantik skor **terbalik dari intuisi** — skor *rendah*
> berarti asli, skor *tinggi* berarti palsu
> ([FaceAntiSpoofingPlugin.java:152](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L152)).

### Platform Web

[src/web.ts:6-15](../src/web.ts#L6-L15) selalu mengembalikan `error: true` dengan
pesan tidak didukung. Tidak pernah reject, jadi kode pemanggil yang hanya
memakai `try/catch` tanpa mengecek `result.error` akan diam-diam menganggap
hasilnya "bukan wajah asli" di browser.

---

## 3. Fitur: Deteksi Liveness (satu-satunya fitur)

### Ringkasan

Plugin menerima satu gambar diam, mencari wajah dengan kaskade MTCNN
(P-Net → R-Net → O-Net), meluruskan wajah berdasar posisi dua mata, **mendeteksi
ulang wajah pada gambar yang sudah diluruskan**, memotong kotak wajah,
lalu menjalankan model anti-spoofing 256×256 yang mengembalikan 8 logit + 8 mask
biner yang dijumlahkan menjadi satu skor.

Dua keputusan desain yang tidak terduga:

1. **MTCNN dijalankan dua kali** pada gambar yang sama ([Plugin.java:118](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L118) dan [:128](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L128)) — kaskade tiga model dieksekusi dua kali penuh per panggilan `detect`. Ini penyumbang latensi terbesar.
2. **`minFaceSize = lebar/8`** ([Plugin.java:118](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L118)). Konsekuensinya piramida skala P-Net dimulai dari `scale = 12/(w/8) = 96/w`, sehingga gambar pertama yang di-feed selalu berukuran **96 px** apa pun resolusi aslinya, dan wajah yang lebih kecil dari ⅛ lebar frame **tidak akan pernah terdeteksi**.

### Flow (naratif, Android)

1. JS memanggil `detect({ image })` → [FaceAntiSpoofingPlugin.detect()](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L43).
2. Guard: `image` null/kosong → `reject("Image data is required")` ([:47](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L47)).
3. Guard: `faceAntiSpoofing == null || mtcnn == null` → `reject("Models not loaded…")` ([:52](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L52)).
4. `decodeImage()` ([:72](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L72)) memilih cabang berdasar prefix string: `data:image/` → strip sampai koma lalu Base64; `file://` → `substring(7)` + `FileInputStream`; `/` → path absolut; selain itu → coba Base64 polos. **`content://` tidak ditangani** ([T-11](#t-11)). Bila file tidak ada, method jatuh ke `return null` di [:105](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L105) → `reject("Failed to decode image")`.
5. `performAntiSpoofing()` ([:108](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L108)) menyalin bitmap dengan `bitmap.copy(bitmap.getConfig(), false)` ([T-04](#t-04)).
6. **Pass 1**: `mtcnn.detectFaces(bmp, w/8)`. Kosong → `error=true, "No faces detected"`.
7. Ambil **box pertama** (`boxes1.get(0)`) — bukan yang skornya tertinggi, melainkan urutan hasil NMS ([T-12](#t-12)).
8. `Align.face_align()` ([Align.java:9](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/Align.java#L9)) merotasi **seluruh gambar** sebesar `-atan2(dy,dx)` dari landmark mata kiri/kanan.
9. **Pass 2**: `detectFaces` lagi pada gambar hasil rotasi. Kosong → `"No faces detected"`.
10. `toSquareShape()` + `limitSquare()` + `transform2Rect()` → `MyUtil.crop()` ([MyUtil.java:132](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/MyUtil.java#L132)). Tidak ada validasi rect ([T-06](#t-06)).
11. `laplacian(crop)` ([FaceAntiSpoofing.java:87](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L87)): skala ke 256×256, konvolusi kernel Laplace 3×3 pada citra grayscale, **hitung jumlah piksel yang responsnya > 50**. Dibandingkan dengan `LAPLACIAN_THRESHOLD = 0` ([:20](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L20)) — perbandingan `< 0` yang tidak pernah benar ([T-05](#t-05)).
12. `antiSpoofing(crop)` ([:30](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L30)): skala 256×256, normalisasi `pixel/255`, jalankan `FaceAntiSpoofing.tflite` dengan dua output bernama `Identity` (8 logit) dan `Identity_1` (8 mask), lalu `leaf_score1 = Σ |clss_pred[i]| * leaf_node_mask[i]` ([:53-59](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L53-L59)).
13. Bandingkan dengan `THRESHOLD = 0.5f` dan susun `DetectionResult` → `resultToJSObject()` → `call.resolve()`.

> **Catatan penting:** dua normalisasi yang berbeda dipakai di pipeline yang sama.
> MTCNN memakai `(p - 127.5)/128` ([MyUtil.java:64-65](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/MyUtil.java#L64-L65)),
> sedangkan model anti-spoofing memakai `p/255`
> ([FaceAntiSpoofing.java:70](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L70)).
> Ini disengaja dan harus dipertahankan kalau model diganti.

### Flowchart

```mermaid
flowchart TD
    A[detect image] --> B{image kosong?}
    B -- ya --> R1[reject: Image data is required]
    B -- tidak --> C{model ter-load?}
    C -- tidak --> R2[reject: Models not loaded]
    C -- ya --> D[decodeImage]
    D --> E{bitmap null?}
    E -- ya --> R3[reject: Failed to decode image]
    E -- tidak --> F[MTCNN pass 1]
    F --> G{ada box?}
    G -- tidak --> H[error=true, No faces detected]
    G -- ya --> I[Align.face_align pakai landmark mata]
    I --> J[MTCNN pass 2]
    J --> K{ada box?}
    K -- tidak --> H
    K -- ya --> L[toSquare + limit + crop]
    L --> M[laplacian crop]
    M --> N{laplace < 0 ?}
    N -- ya --> O((TIDAK PERNAH TERCAPAI — LAPLACIAN_THRESHOLD=0))
    N -- tidak --> P[antiSpoofing crop]
    P --> Q{score < 0.5 ?}
    Q -- ya --> S[liveness=true]
    Q -- tidak --> T[liveness=false + pesan spoof]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    participant JS as WebView JS
    participant BR as Capacitor Bridge
    participant PL as FaceAntiSpoofingPlugin
    participant MT as MTCNN
    participant TF as TFLite Interpreter
    JS->>BR: detect({image})
    BR->>PL: detect(PluginCall)
    PL->>PL: decodeImage() -> Bitmap
    PL->>MT: detectFaces(bmp, w/8)
    MT->>TF: pnet (loop piramida skala)
    MT->>TF: rnet (batch 24x24)
    MT->>TF: onet (batch 48x48 + landmark)
    MT-->>PL: Vector<Box>
    PL->>PL: Align.face_align()
    PL->>MT: detectFaces(aligned, w/8)
    MT-->>PL: Vector<Box>
    PL->>PL: crop()
    PL->>TF: FaceAntiSpoofing.tflite (256x256)
    TF-->>PL: clss_pred[8], leaf_node_mask[8]
    PL-->>BR: resolve(JSObject)
    BR-->>JS: DetectionResult
```

### Detail kaskade MTCNN (Android)

| Tahap | Input | Threshold | NMS | Output | Baris |
|---|---|---|---|---|---|
| P-Net | piramida skala, faktor `0.709` | `0.6` | `0.5` Union per skala, `0.7` Union global | kandidat + bbr | [MTCNN.java:62-99](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L62-L99) |
| R-Net | batch 24×24 | `0.7` | `0.7` Union | penyaringan + bbr | [MTCNN.java:173-193](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L173-L193) |
| O-Net | batch 48×48 | `0.7` | `0.7` **Min** | box final + 5 landmark | [MTCNN.java:213-232](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L213-L232) |

Nama tensor output di-resolve lewat string (`"pnet/prob1"`, `"rnet/conv5-2/conv5-2"`, dst.,
[MTCNN.java:108-109](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L108-L109), [:201-202](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L201-L202), [:241-243](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L241-L243)).
Nama ini terikat pada file `.tflite` yang ada di `assets/`; mengganti model dengan
nama tensor berbeda akan membuat `getOutputIndex()` mengembalikan `-1` ([T-09](#t-09)).

`detectFaces` membungkus seluruh kaskade dalam `try/catch (IllegalArgumentException)`
dan mengembalikan vector kosong bila gagal ([MTCNN.java:48-51](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L48-L51)) —
artinya kegagalan inferensi **tidak terbedakan dari "tidak ada wajah"** oleh pemanggil.

### Source code yang terlibat

```
src/index.ts → src/definitions.ts → src/web.ts
android/…/FaceAntiSpoofingPlugin.java
android/…/mtcnn/MTCNN.java → mtcnn/Box.java → mtcnn/Align.java
android/…/FaceAntiSpoofing.java → MyUtil.java
android/src/main/assets/{pnet,rnet,onet,FaceAntiSpoofing}.tflite
ios/Sources/FaceAntiSpoofingPlugin/*.swift (+ 4 .tflite yang sama)
```

---

## 4. Perbandingan Android vs iOS

Port iOS mengikuti struktur Android baris demi baris, tetapi **tidak ekuivalen secara numerik**:

| Aspek | Android | iOS | Konsekuensi |
|---|---|---|---|
| Normalisasi MTCNN | `(p-127.5)/128` per kanal RGB ([MyUtil.java:72-74](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/MyUtil.java#L72-L74)) | membaca **satu byte** lalu `>>16`/`>>8` ([MTCNN.swift:407-412](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L407-L412)) | **[T-01](#t-01) — input MTCNN iOS konstan** |
| Batching R/O-Net | satu `invoke` untuk seluruh batch ([MTCNN.java:203](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L203)) | loop `invoke` per box ([MTCNN.swift:212-236](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L212-L236)) | iOS lebih lambat; indeks bisa out-of-range ([T-02](#t-02)) |
| Pemilihan output tensor | by name (`getOutputIndex`) | by index (`output(at: 0/1/2)`) | urutan indeks iOS berasumsi sama dengan urutan nama Android |
| Sumber file model | `AssetManager` + `MappedByteBuffer` | `Bundle(for:).path(forResource:)` + `fatalError` ([Tools.swift:5-11](../ios/Sources/FaceAntiSpoofingPlugin/Tools.swift#L5-L11)) | **[T-03](#t-03) — crash keras bila resource tak ketemu** |
| Guard kegagalan inferensi | `try/catch` di `detectFaces` | `guard … else { return boxes }` — mengembalikan box **belum tersaring** ([MTCNN.swift:181-183](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L181-L183), [:261-263](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L261-L263)) | iOS bisa meloloskan false positive saat inferensi gagal |
| Path absolut tanpa skema | didukung ([Plugin.java:91](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L91)) | **tidak didukung**, jatuh ke cabang base64 ([Plugin.swift:69-74](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L69-L74)) | API tidak konsisten antar platform |

---

## 5. Error Handling

| Titik | Perilaku | Lokasi |
|---|---|---|
| Model gagal dimuat | ditelan jadi log; semua `detect()` berikutnya reject | [Plugin.java:38-40](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L38-L40), [Plugin.swift:25-27](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L25-L27) |
| Resource iOS hilang | `fatalError` — **crash proses, tidak bisa ditangkap** | [Tools.swift:8](../ios/Sources/FaceAntiSpoofingPlugin/Tools.swift#L8) |
| Inferensi MTCNN gagal (Android) | `printStackTrace` + box kosong → dilaporkan sebagai "No faces detected" | [MTCNN.java:48-51](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L48-L51) |
| Inferensi anti-spoofing gagal (iOS) | `return 0` → skor 0 < 0.5 → **dilaporkan sebagai wajah ASLI** | [FaceAntiSpoofing.swift:65-68](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofing.swift#L65-L68) |
| Exception lain saat detect | `reject("Error during detection: " + message)` | [Plugin.java:66-69](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L66-L69) |
| `FileInputStream` | tidak memakai try-with-resources; bocor bila `decodeStream` melempar | [Plugin.java:86-89](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L86-L89) |

---

## 6. Potensi Masalah (Temuan)

<a id="t-01"></a>
### T-01 — 🔴 KRITIS · Deteksi wajah iOS secara matematis mustahil berhasil

[MTCNN.swift:396-417](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L396-L417). `image_data` adalah
`UnsafeMutablePointer<UInt8>` — **satu byte per elemen**. Kode memperlakukannya seolah
satu elemen berisi piksel RGBA 32-bit:

```swift
let val = Int(image_data[j])          // 0..255
let r = Float((val >> 16) & 0xFF) - inputMean   // (val>>16) SELALU 0
let g = Float((val >> 8) & 0xFF) - inputMean    // dihitung, tidak pernah dipakai
let b = Float(val & 0xFF) - inputMean           // dihitung, tidak pernah dipakai
floats[k] = r / inputStd                        // selalu (0-127.5)/128 = -0.99609375
```

**Root cause:** `val` maksimal 255, sehingga `val >> 16` dan `val >> 8` selalu 0;
lalu hanya `r` yang ditulis ke buffer. Seluruh tensor input P/R/O-Net berisi
konstanta `-0.996` — tidak ada informasi citra sama sekali.

**Dampak:** MTCNN di iOS tidak melihat gambar. Hasil `detect()` di iOS adalah artefak
model terhadap input konstan: kemungkinan besar selalu `"No faces detected"`, atau —
lebih berbahaya — kebetulan lolos dan menghasilkan verdict liveness yang tidak ada
hubungannya dengan foto pengguna. Bandingkan dengan Android yang membaca `pixels[]`
sebagai `Int` ARGB, di mana operasi shift memang benar
([MyUtil.java:71-74](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/MyUtil.java#L71-L74)).

Perbaikan: baca per-byte berurutan seperti yang sudah benar dilakukan di
[FaceAntiSpoofing.swift:81-87](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofing.swift#L81-L87)
(`floats[k] = Float(image_data[j]) / input_std`), hanya dengan mean/std MTCNN.

<a id="t-02"></a>
### T-02 — 🔴 KRITIS · Crash index-out-of-range di R-Net/O-Net iOS

[MTCNN.swift:173-181](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L173-L181): array `rNetIn`
diisi dengan `append`, dan iterasi melewati box yang gagal di-crop (`guard … else { continue }`).
Tetapi `rNetForward(interpreter:input:num:)` mengiterasi `for i in 0..<num` dan mengakses
`input[i]` ([:212-213](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L212-L213)), dengan
`num = boxes.count`.

**Root cause:** satu saja crop gagal → `input.count < num` → akses di luar batas →
`Fatal error: Index out of range`. Pola yang sama persis ada di
`oNet`/`oNetForward` ([:253-259](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L253-L259), [:298-299](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L298-L299)).

**Dampak:** hard crash aplikasi (bukan reject) saat memproses foto dengan box tepi.
`Tools.cropImage` mengembalikan `nil` setiap kali `cgImage.cropping(to:)` gagal, yang
lazim terjadi untuk rect di luar batas gambar — jalur ini realistis, bukan teoretis.

<a id="t-03"></a>
### T-03 — 🔴 KRITIS · Model iOS kemungkinan besar tidak ditemukan → `fatalError`

Tiga fakta yang bertabrakan:

1. [Tools.swift:5-11](../ios/Sources/FaceAntiSpoofingPlugin/Tools.swift#L5-L11) mencari model dengan `Bundle(for: FaceAntiSpoofingPlugin.self).path(forResource:ofType:)`, dan **`fatalError` bila tidak ketemu**.
2. [CapacitorPluginFaceantispoofing.podspec:14](../CapacitorPluginFaceantispoofing.podspec#L14) memasang model lewat `resource_bundles`, yang menaruh file di dalam bundle **terpisah** bernama `CapacitorPluginFaceantispoofing.bundle`. `path(forResource:)` pada bundle induk tidak menelusuri bundle bersarang.
3. [Package.swift:16-22](../Package.swift#L16-L22) sama sekali **tidak mendeklarasikan `resources:`**, sehingga pada jalur Swift Package Manager keempat `.tflite` tidak ikut dibundel.

**Dampak:** `fatalError` bukan exception Swift — `do/catch` di `load()`
([Plugin.swift:21-27](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L21-L27))
tidak bisa menangkapnya. Aplikasi mati saat plugin di-load, sebelum JS sempat memanggil apa pun.

<a id="t-04"></a>
### T-04 — 🟠 TINGGI · `bitmap.copy(bitmap.getConfig(), …)` bisa melempar NPE

[Plugin.java:117](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L117).
`Bitmap.getConfig()` didokumentasikan boleh mengembalikan `null` (mis. bitmap dengan
konfigurasi yang tidak dikenal atau `HARDWARE`), dan `copy(null, false)` melempar.
Tertangkap oleh `catch (Exception)` di [:66](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L66)
sehingga tidak crash, tetapi berubah menjadi pesan error generik yang membingungkan.
Selain itu `copy()` menggandakan memori bitmap penuh tanpa alasan jelas — hasil salinan
hanya dibaca, tidak pernah dimutasi.

<a id="t-05"></a>
### T-05 — 🟠 TINGGI · Deteksi blur tidak pernah aktif (fitur mati)

`laplacian()` mengembalikan **cacahan piksel**, jadi nilainya selalu `>= 0`
([FaceAntiSpoofing.java:96-110](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L96-L110)).
Konstanta pembandingnya `LAPLACIAN_THRESHOLD = 0`
([:20](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L20)),
dan pengecekannya `laplace2 < 0` ([Plugin.java:144](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L144)).

**Root cause:** kondisi yang secara logika tidak pernah bernilai benar.
**Dampak:** foto sangat buram tetap diteruskan ke model anti-spoofing, padahal
[README.md](../README.md) mencantumkan "Blur Detection" sebagai fitur dan menjanjikan
respons `liveness: false` untuk gambar buram. Perhitungan Laplacian tetap dijalankan
penuh (±64.000 iterasi × 9) — biaya CPU tanpa manfaat. Identik di iOS
([FaceAntiSpoofing.swift:13](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofing.swift#L13), [Plugin.swift:123](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L123)).

<a id="t-06"></a>
### T-06 — 🟠 TINGGI · Rect crop tidak divalidasi

`limitSquare()` hanya menjepit `box[2]`/`box[3]` ke `w-1`/`h-1` dan `box[0]`/`box[1]` ke 0
([Box.java:63-68](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/Box.java#L63-L68)).
Ia **tidak** menjamin `box[0] < box[2]`. Setelah `calibrate()` menggeser koordinat
dengan regresi bounding box ([Box.java:46-53](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/Box.java#L46-L53)),
`box[0]` bisa melebihi `w-1`, sehingga `rect.right - rect.left` menjadi negatif dan
`Bitmap.createBitmap` di [MyUtil.java:133](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/MyUtil.java#L133)
melempar `IllegalArgumentException`.

**Dampak:** panggilan `detect()` gagal dengan pesan generik untuk wajah yang berada
di tepi frame — kelas foto yang justru sering terjadi di aplikasi absensi.

<a id="t-07"></a>
### T-07 — 🟠 TINGGI · `proguard-rules.pro` tidak pernah sampai ke aplikasi pemakai

[android/build.gradle:41](../android/build.gradle#L41) memasang aturan lewat
`proguardFiles`. Untuk modul `com.android.library`, blok itu hanya berlaku saat library
itu sendiri di-minify (dan `minifyEnabled false`). Aturan yang harus diwariskan ke
aplikasi konsumen wajib memakai **`consumerProguardFiles`** — tidak ditemukan pada
source code.

**Dampak:** aturan `-keep class org.tensorflow.lite.**` di
[proguard-rules.pro:20-22](../android/proguard-rules.pro#L20-L22) diabaikan. Aplikasi
yang mengaktifkan R8/minify pada build release bisa membuang class/JNI TFLite dan crash
**hanya di build release** — kelas bug yang tidak pernah muncul saat debug.

<a id="t-08"></a>
### T-08 — 🟡 SEDANG · Kegagalan load model tidak bisa dipulihkan dan tidak terlihat

`load()` menelan `IOException` dan membiarkan `faceAntiSpoofing`/`mtcnn` bernilai `null`
([Plugin.java:34-40](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L34-L40)).
Tidak ada lazy re-init di `detect()` dan tidak ada method untuk menanyakan status plugin.
Sekali gagal (mis. asset tergusur oleh konfigurasi packaging), plugin mati permanen
sampai proses di-restart, dan pemanggil hanya melihat string `"Models not loaded…"`.

<a id="t-09"></a>
### T-09 — 🟡 SEDANG · Nama tensor di-hardcode tanpa validasi

`getOutputIndex("pnet/prob1")` dan kawan-kawan mengembalikan `-1` bila nama tidak ada,
dan `-1` lalu dipakai sebagai key map output
([MTCNN.java:107-111](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L107-L111)).
Tidak ada pengecekan. Mengganti file model dengan hasil konversi TFLite yang berbeda
(sangat mungkin terjadi, karena converter modern menamai output `Identity`, `Identity_1`, …)
akan gagal saat runtime dengan pesan yang sulit dilacak. Perhatikan bahwa
`FaceAntiSpoofing.java` sudah memakai konvensi baru (`"Identity"`) sementara
`MTCNN.java` masih memakai nama gaya TF1 — kedua model berasal dari toolchain berbeda.

<a id="t-10"></a>
### T-10 — 🟡 SEDANG · Dependency dan konfigurasi ABI yang tidak berguna

- `org.tensorflow:tensorflow-lite-gpu:2.17.0` ([build.gradle:88](../android/build.gradle#L88)) ditarik, tetapi **`GpuDelegate` tidak pernah dipakai** — diverifikasi dengan pencarian di seluruh `android/src` dan `ios/Sources`: tidak ada satu pun referensi. Menambah ukuran APK tanpa manfaat.
- `org.tensorflow:tensorflow-lite-support:0.4.4` ([:85](../android/build.gradle#L85)) juga tidak dipakai — tidak ada `TensorImage`/`TensorBuffer` di source.
- `ndkVersion "27.0.12077973"` ([:24](../android/build.gradle#L24)) dipatok padahal modul ini **tidak punya source native sendiri**; build gagal di mesin yang tidak memasang NDK versi persis itu.
- `excludes += 'lib/x86_64/*.so'` ([:54-55](../android/build.gradle#L54-L55)) berada di blok `packaging` modul library, sedangkan `.so` TFLite berasal dari AAR dependency dan di-paketkan oleh modul aplikasi. Efeknya tidak seperti yang diharapkan; kalaupun berhasil, hasilnya adalah **aplikasi tidak jalan di emulator x86_64** yang dipakai mayoritas developer.

<a id="t-11"></a>
### T-11 — 🟡 SEDANG · `content://` URI tidak didukung

[Plugin.java:72-106](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L72-L106)
hanya mengenali `data:image/`, `file://`, `/`, dan base64 polos. URI `content://` —
format yang dikembalikan `@capacitor/camera` dan photo picker Android modern — jatuh
ke cabang "coba base64", gagal decode, dan berakhir sebagai `"Failed to decode image"`.
Integrator harus mengonversi sendiri lebih dulu; ini tidak didokumentasikan di README.

<a id="t-12"></a>
### T-12 — 🟡 SEDANG · Selalu mengambil box pertama, bukan skor tertinggi

[Plugin.java:126](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L126)
dan [:136](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L136)
memakai `boxes.get(0)`. Urutan vector berasal dari urutan penambahan piramida skala +
NMS ([MTCNN.java:259-266](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L259-L266)),
bukan urutan skor. Pada foto dengan lebih dari satu wajah, plugin bisa memverifikasi
wajah orang di latar belakang. Untuk use case liveness/absensi ini punya konsekuensi
keamanan: tidak ada kebijakan "tolak bila wajah lebih dari satu".

<a id="t-13"></a>
### T-13 — 🟡 SEDANG · Kegagalan inferensi iOS dilaporkan sebagai wajah asli

[FaceAntiSpoofing.swift:26-28](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofing.swift#L26-L28)
dan [:65-68](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofing.swift#L65-L68)
mengembalikan `0` ketika interpreter `nil` atau `invoke()` melempar. Nilai `0 < 0.5`,
sehingga [Plugin.swift:131](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L131)
menyimpulkan `liveness = true`. **Fail-open pada kontrol keamanan** — kegagalan teknis
diterjemahkan menjadi "verifikasi lolos".

<a id="t-14"></a>
### T-14 — 🔵 RENDAH · Skor model di-log di build release

[FaceAntiSpoofing.java:43-48](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L43-L48)
memakai `Log.i` tanpa guard `BuildConfig.DEBUG`, dan `buildConfig = true` memang aktif
([build.gradle:62](../android/build.gradle#L62)) tetapi tidak dimanfaatkan. Bukan data
pribadi, tapi membocorkan perilaku model dan mempermudah kalibrasi serangan spoofing.

<a id="t-15"></a>
### T-15 — 🔵 RENDAH · Kode mati

- [mtcnn/Utils.java](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/Utils.java) — 25 baris yang seluruhnya mendelegasikan ke `MyUtil`; diverifikasi tidak pernah dirujuk dari mana pun.
- `leaf_score2()` dan `ROUTE_INDEX` ([FaceAntiSpoofing.java:18](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L18), [:61-63](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L61-L63)) — strategi skor alternatif yang tidak dipanggil.
- `MyUtil.readFromAssets`, `rectExtend` (dua overload), `l2Normalize`, `Box.transbound` — tidak ada pemanggil.
- `FaceAntiSpoofing.normalizeImage` (static, [:65](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L65)) menduplikasi `MyUtil.normalizeImage` dengan konstanta berbeda — sumber kebingungan yang mudah membuat orang memakai yang salah.

<a id="t-16"></a>
### T-16 — 🔵 RENDAH · README tidak sinkron dengan build

[README.md](../README.md) menulis dependency Android adalah "Google AI Edge LITErt
(TensorFlow Lite) **1.4.0**", sedangkan [android/build.gradle:84-88](../android/build.gradle#L84-L88)
memakai `org.tensorflow:tensorflow-lite:2.17.0`. Commit `938ebde`
("migrate to tensorflow-lite") mengubah build tetapi tidak memperbarui README.
Blok API di README juga ditulis tangan, padahal `npm run docgen` seharusnya
menghasilkannya dari `definitions.ts` ([package.json](../package.json) script `docgen`).

### Yang diperiksa dan **tidak** ditemukan

- **Race condition pada interpreter TFLite** — `Interpreter` tidak thread-safe, tetapi Capacitor menjalankan method plugin pada antrean serial per plugin di kedua platform, dan tidak ada thread tambahan yang dibuat di source ini. Tidak ditemukan jalur konkuren pada source code.
- **Kebocoran memori bitmap besar** — piramida skala P-Net justru selalu mengecilkan gambar ke ≤96 px pada pass pertama ([MTCNN.java:68-70](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L68-L70)); tidak ditemukan alokasi berukuran resolusi penuh yang berulang. Yang ada hanya satu `bitmap.copy()` ([T-04](#t-04)).
- **Deadlock** — tidak ada `synchronized`, lock, atau `await` di source. Tidak ditemukan pada source code.
- **Kebocoran data ke jaringan** — tidak ada kode jaringan sama sekali; seluruh inferensi berjalan on-device. Ini sisi baik dari desainnya dan layak disebut eksplisit.

---

## 7. Saran Perbaikan (Prioritas)

### P0 — crash dan hasil salah

| # | Aksi | Menyelesaikan |
|---|---|---|
| 1 | Tulis ulang `MTCNN.swift:normalizeImage` agar membaca byte RGBA berurutan: `r = (Float(image_data[j*4+0]) - 127.5)/128` dst., tulis ketiga kanal ke `floats` | [T-01](#t-01) |
| 2 | Di `rNet`/`oNet` iOS, kumpulkan pasangan `(index, tensor)` dan iterasi `input.count`, bukan `num`; atau tandai box yang gagal crop sebagai `deleted` sebelum forward | [T-02](#t-02) |
| 3 | Tambahkan `resources: [.copy("FaceAntiSpoofing.tflite"), .copy("pnet.tflite"), .copy("rnet.tflite"), .copy("onet.tflite")]` pada target di `Package.swift`, ganti `Bundle(for:)` → `Bundle.module`, dan ganti `fatalError` menjadi `throw` supaya `load()` bisa menanganinya | [T-03](#t-03) |
| 4 | Pindahkan aturan TFLite ke file terpisah dan daftarkan sebagai `consumerProguardFiles 'consumer-rules.pro'` di `defaultConfig` | [T-07](#t-07) |
| 5 | Ubah fail-open iOS: `antiSpoofing` mengembalikan `Float?` (atau lempar), dan `performAntiSpoofing` melaporkan `error: true` — bukan `liveness: true` | [T-13](#t-13) |

### P1 — stabilitas

| # | Aksi | Menyelesaikan |
|---|---|---|
| 6 | `Bitmap.Config cfg = bitmap.getConfig(); if (cfg == null) cfg = Bitmap.Config.ARGB_8888;` — atau hapus `copy()` seluruhnya karena salinannya tidak pernah dimutasi | [T-04](#t-04) |
| 7 | Validasi rect sebelum crop: `if (rect.width() <= 0 \|\| rect.height() <= 0) → error "Face out of frame"`; tambahkan clamp `box[0] = min(box[0], w-2)` di `limitSquare` | [T-06](#t-06) |
| 8 | Bungkus `FileInputStream` dengan try-with-resources di `decodeImage` | §5 |
| 9 | Cek hasil `getOutputIndex(...) >= 0` dan lempar `IllegalStateException` dengan nama tensor yang dicari | [T-09](#t-09) |
| 10 | Tambahkan lazy re-init model di awal `detect()` bila field masih `null`, dan sertakan pesan `IOException` asli pada `reject` | [T-08](#t-08) |

### P2 — arsitektur dan maintainability

| # | Aksi | Menyelesaikan |
|---|---|---|
| 11 | Aktifkan kembali deteksi blur: jadikan `LAPLACIAN_THRESHOLD` parameter yang bisa dikonfigurasi lewat `DetectOptions` dengan nilai default hasil kalibrasi (bukan 0), atau hapus fitur beserta klaimnya di README | [T-05](#t-05) |
| 12 | Pilih box dengan skor tertinggi (`Collections.max(boxes, comparingDouble(b -> b.score))`) dan tambahkan opsi `rejectMultipleFaces` | [T-12](#t-12) |
| 13 | Hapus `mtcnn/Utils.java`, `leaf_score2`, `ROUTE_INDEX`, `readFromAssets`, `rectExtend`, `l2Normalize`, `transbound`, dan `tensorflow-lite-gpu` + `tensorflow-lite-support` | [T-15](#t-15), [T-10](#t-10) |
| 14 | Ubah `score`/`threshold` di `DetectionResult` menjadi `number` (breaking change — naikkan ke 0.1.0), atau tambahkan field numerik baru berdampingan | §2 |
| 15 | Dukung `content://` lewat `getContext().getContentResolver().openInputStream(uri)` dan dokumentasikan | [T-11](#t-11) |
| 16 | Hapus `ndkVersion` dan blok `excludes` ABI; serahkan pemilihan ABI ke aplikasi konsumen | [T-10](#t-10) |
| 17 | Jalankan `npm run docgen` dan perbarui blok dependency di README | [T-16](#t-16) |

### P3 — keamanan

| # | Aksi | Menyelesaikan |
|---|---|---|
| 18 | Bungkus log skor dengan `if (BuildConfig.DEBUG)` | [T-14](#t-14) |
| 19 | Dokumentasikan batasan keamanan secara jujur di README: ini liveness **pasif satu-frame** yang rentan terhadap serangan replay video berkualitas tinggi; jangan dijadikan satu-satunya kontrol | — |

---

## 8. Risiko Upgrade & Migrasi Data

Pertanyaan "apakah memperbaiki semua ini merusak perangkat di lapangan?" untuk plugin
ini relatif ringan, karena **plugin tidak menyimpan apa pun**: tidak ada
SharedPreferences, tidak ada database, tidak ada file yang ditulis, tidak ada key
enkripsi. Tidak ditemukan pada source code. Jadi **tidak ada risiko kehilangan data
pengguna**.

Yang benar-benar berisiko adalah **pergeseran ambang keputusan**:

| Perubahan | Risiko | Mitigasi |
|---|---|---|
| Perbaikan [T-01](#t-01) | Pengguna iOS yang selama ini **selalu** mendapat hasil tertentu tiba-tiba masuk ke jalur inferensi yang sesungguhnya. Tingkat lolos/gagal akan berubah drastis dalam semalam. | Rilis di belakang feature flag; pantau rasio `liveness=true` sebelum/sesudah; siapkan rencana rollback |
| Mengaktifkan deteksi blur ([T-05](#t-05)) dengan threshold > 0 | Foto yang sebelumnya lolos akan ditolak. Salah kalibrasi = pengguna tidak bisa absen sama sekali. | Kalibrasi dengan dataset foto nyata dari lapangan; jalankan dalam mode "log-only" satu rilis penuh sebelum menegakkan |
| Mengganti file `.tflite` | Nama tensor di-hardcode ([T-09](#t-09)); model baru dengan penamaan berbeda gagal di runtime, bukan saat build | Terapkan saran #9 supaya kegagalan berbunyi jelas |
| Memperbaiki fail-open iOS ([T-13](#t-13)) | Kegagalan teknis yang sebelumnya "lolos diam-diam" berubah menjadi error yang terlihat pengguna — akan terlihat seperti lonjakan error baru padahal sebenarnya kegagalan lama yang tersembunyi | Komunikasikan ke tim support sebelum rilis |
| Menambah `consumerProguardFiles` ([T-07](#t-07)) | Risiko rendah; ini menambah aturan keep, bukan menghapus | — |

**Jalur force close yang SUDAH ADA di versi 0.0.6** (artinya "tidak melakukan apa-apa"
juga punya risiko):

- `fatalError` di [Tools.swift:8](../ios/Sources/FaceAntiSpoofingPlugin/Tools.swift#L8) — crash saat plugin di-load ([T-03](#t-03)).
- Index out of range di [MTCNN.swift:213](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L213) / [:299](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L299) ([T-02](#t-02)).
- Potensi crash release-only pada Android bila aplikasi konsumen mengaktifkan R8 ([T-07](#t-07)).

**Kompatibilitas versi:** Android `minSdk 24` / `compileSdk 36`, iOS deployment target
15.0, `peerDependencies: @capacitor/core >= 8.0.0`. Perbaikan yang disarankan tidak
menaikkan satu pun dari batas ini, **kecuali** saran #14 yang mengubah tipe `score`
dan bersifat breaking bagi pemanggil TypeScript.

---

## 9. Mapping Source Code per Flow

| Langkah flow | File:baris |
|---|---|
| Registrasi plugin JS | [src/index.ts:5-7](../src/index.ts#L5-L7) |
| Stub web | [src/web.ts:6-15](../src/web.ts#L6-L15) |
| Load model Android | [FaceAntiSpoofingPlugin.java:31-41](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L31-L41) |
| Load model iOS | [FaceAntiSpoofingPlugin.swift:20-28](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L20-L28) |
| Decode input | [Plugin.java:72-106](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L72-L106) · [Plugin.swift:54-76](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofingPlugin.swift#L54-L76) |
| Kaskade MTCNN | [MTCNN.java:38-53](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L38-L53) · [MTCNN.swift:33-43](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift#L33-L43) |
| Piramida skala P-Net | [MTCNN.java:62-99](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L62-L99) |
| NMS | [MTCNN.java:138-166](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L138-L166) |
| Regresi bounding box | [Box.java:46-53](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/Box.java#L46-L53) |
| Landmark 5 titik | [MTCNN.java:251-255](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/MTCNN.java#L251-L255) |
| Face alignment | [Align.java:9-27](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/mtcnn/Align.java#L9-L27) |
| Crop | [MyUtil.java:132-135](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/MyUtil.java#L132-L135) |
| Laplacian | [FaceAntiSpoofing.java:87-111](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L87-L111) |
| Inferensi anti-spoofing | [FaceAntiSpoofing.java:30-59](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofing.java#L30-L59) |
| Penyusunan hasil | [Plugin.java:142-178](../android/src/main/java/io/github/asephermann/plugins/faceantispoofing/FaceAntiSpoofingPlugin.java#L142-L178) |

---

## 10. Cakupan Test

**Tidak ada satu pun test yang menguji plugin ini.** Yang ada hanya template bawaan:

| File | Isi | Status |
|---|---|---|
| [android/src/test/java/com/getcapacitor/ExampleUnitTest.java](../android/src/test/java/com/getcapacitor/ExampleUnitTest.java) | `assertEquals(4, 2 + 2)` | Template, tidak bermakna |
| [android/src/androidTest/java/com/getcapacitor/android/ExampleInstrumentedTest.java](../android/src/androidTest/java/com/getcapacitor/android/ExampleInstrumentedTest.java) | Cek package name | Template |
| [ios/Tests/FaceAntiSpoofingPluginTests/FaceAntiSpoofingTests.swift](../ios/Tests/FaceAntiSpoofingPluginTests/FaceAntiSpoofingTests.swift) | `FaceAntiSpoofing().echo(value)` | **Tidak bisa dikompilasi** — method `echo` tidak ada di [FaceAntiSpoofing.swift](../ios/Sources/FaceAntiSpoofingPlugin/FaceAntiSpoofing.swift) (diverifikasi: tidak ada kemunculan `echo` di seluruh `ios/Sources`), dan `init()` bersifat `throws` sehingga `FaceAntiSpoofing()` juga salah. Akibatnya `npm run verify:ios` pasti gagal. |

Selain itu, `npm run verify:android` tidak bisa dijalankan di working tree ini karena
`node_modules/` kosong sementara [android/settings.gradle](../android/settings.gradle)
menunjuk `../node_modules/@capacitor/android/capacitor`. Jalankan `npm install` lebih dulu.

### Test yang perlu ditulis sebelum refactor besar

Urutan ini memberi jaring pengaman paling banyak per satuan usaha:

1. **Golden test end-to-end** (Android instrumented + iOS XCTest): 3 foto fixture di `androidTest/assets` — satu wajah asli, satu foto-dari-layar, satu tanpa wajah — dengan assertion pada `error`/`liveness` dan rentang `score`. Ini satu-satunya cara mendeteksi regresi [T-01](#t-01) dan memvalidasi paritas Android↔iOS.
2. **Unit test `Box`** (murni, tanpa Android runtime): `calibrate()`, `toSquareShape()`, `limitSquare()` pada koordinat tepi/negatif — langsung menangkap [T-06](#t-06).
3. **Unit test normalisasi**: bandingkan output `MyUtil.normalizeImage` (Java) dengan `normalizeImage` (Swift) pada bitmap 2×2 yang sama. Test ini gagal hari ini dan itulah gunanya — ia mendefinisikan [T-01](#t-01) sebagai kontrak.
4. **Unit test `decodeImage`**: keempat bentuk input yang didukung + input sampah, memastikan `null` bukan exception.
5. **Test `laplacian`**: citra solid (skor harus 0) vs citra bergaris tajam (skor tinggi) — prasyarat untuk mengkalibrasi ulang threshold di saran #11.

---

## 11. Status Perbaikan

Seluruh temuan §6 sudah dikerjakan di working tree ini. Tabel berikut menautkan
setiap temuan ke perubahannya. Bagian §6 sengaja **tidak** dihapus — ia tetap
menjadi catatan tentang seperti apa kode pada versi 0.0.6.

| ID | Status | Perubahan |
|---|---|---|
| T-01 | ✅ | `normalizeImage` iOS membaca byte RGBA berurutan dan menulis ketiga kanal ([MTCNN.swift](../ios/Sources/FaceAntiSpoofingPlugin/MTCNN.swift)) |
| T-02 | ✅ | `buildBatch` mengembalikan pasangan `(index, tensor)`, output selalu dipetakan ke box asalnya |
| T-03 | ✅ | `Package.swift` mendeklarasikan `resources:`; `Tools.filePathForResourceName` menelusuri bundle SwiftPM, CocoaPods, dan main, lalu **melempar** alih-alih `fatalError` |
| T-04 | ✅ | `bitmap.copy()` dihapus — salinannya tidak pernah dimutasi, jadi `getConfig()` null tidak lagi relevan |
| T-05 | ✅ | `laplacianThreshold` jadi opsi per panggilan; default 0 mempertahankan perilaku lama, dan `reason: 'blurry'` membuat hasilnya terbaca |
| T-06 | ✅ | `limitSquare` menjepit kedua sudut; `MyUtil.isCroppable` / `Tools.cropImage` menolak rect di luar frame → `reason: 'out-of-frame'` |
| T-07 | ✅ | `consumer-rules.pro` baru, didaftarkan lewat `consumerProguardFiles` dan ikut dipublikasikan lewat `files` di `package.json` |
| T-08 | ✅ | `loadModels()` bisa dipanggil ulang dari `detect()`, pesan error asli diteruskan ke JS, plus method baru `isAvailable()` |
| T-09 | ✅ | Semua index tensor divalidasi saat konstruksi dengan pesan yang menyebut nama tensor dan file model |
| T-10 | ✅ | `tensorflow-lite-gpu`, `tensorflow-lite-support`, `ndkVersion`, dan blok `excludes` ABI dihapus |
| T-11 | ✅ | `content://` ditangani lewat `ContentResolver`; iOS menerima path absolut demi paritas |
| T-12 | ✅ | `bestBox()` memilih skor tertinggi; opsi `rejectMultipleFaces` + `reason: 'multiple-faces'` |
| T-13 | ✅ | `antiSpoofing` iOS `throws`; kegagalan inferensi menjadi reject, tidak pernah `liveness: true` |
| T-14 | ✅ | Log skor dibungkus `BuildConfig.DEBUG` |
| T-15 | ✅ | `mtcnn/Utils.java`, `leaf_score2`, `ROUTE_INDEX`, `readFromAssets`, `rectExtend`, `l2Normalize`, `transbound` dihapus; `normalizeImage` di `FaceAntiSpoofing` diganti nama jadi `normalizeTo01` |
| T-16 | ✅ | README ditulis ulang dengan penanda `<docgen-api>` dan diregenerasi dari `definitions.ts`; daftar dependency disamakan dengan `build.gradle` |

### Temuan tambahan yang ditemukan saat memperbaiki

Tiga bug ini tidak ada di §6 karena baru terlihat ketika kodenya dibongkar:

| ID | Sev | Temuan | Status |
|---|---|---|---|
| T-17 | 🔴 | `Tools.convertUIImageToBitmapRGBA8` mengembalikan pointer milik `CGContext` yang sudah dibebaskan saat context keluar scope, lalu pemanggil memanggil `.deallocate()` atasnya — dangling pointer ganda | ✅ buffer di-`memcpy` ke alokasi milik pemanggil |
| T-18 | 🔴 | `transpose2D` iOS mengalokasikan hasil dengan jumlah baris/kolom tertukar (`count: cols`, `count: rows`) → out of range setiap kali tensor lebih lebar dari tinggi; ia juga memecah interleaving kanal sehingga bentuk tensor yang diterima `generateBoxes` salah | ✅ diganti `swapSpatialAxes` yang sadar kanal |
| T-19 | 🟡 | `Box.calibrate()` iOS memotong offset regresi (`Int(bbr * w)`) sebelum menjumlahkan, membuat hasilnya bias ke nol dan menyimpang dari Android yang membulatkan | ✅ pembulatan dilakukan sekali di akhir |

### Perubahan kontrak API

Semua penambahan bersifat **backward compatible** — tidak ada field yang dihapus
atau berubah tipe:

- `DetectionResult` bertambah `scoreValue: number`, `thresholdValue: number`, `reason: DetectionReason`, `faceCount: number`. `score` dan `threshold` tetap `string`.
- `DetectOptions` bertambah `threshold?`, `laplacianThreshold?`, `rejectMultipleFaces?` — semuanya opsional dengan default perilaku lama.
- Method baru `isAvailable()`.

### Yang sudah diverifikasi dan yang belum

| Verifikasi | Hasil |
|---|---|
| `npm run build` (docgen + tsc + rollup) | ✅ lulus |
| `tsc --noEmit` | ✅ lulus |
| `npm run eslint` | ✅ bersih |
| `prettier --plugin=prettier-plugin-java` atas seluruh source Java | ✅ ter-parse dan terformat — artinya seluruh Java valid secara sintaks |
| `npm run verify:android` (`gradlew clean build test`) | ❌ **tidak dijalankan** — Android SDK tidak terpasang di lingkungan ini, dan JDK yang ada hanya JRE (tanpa `javac`) |
| `npm run verify:ios` (`xcodebuild`) | ❌ **tidak dijalankan** — butuh macOS |

Artinya kode Java dan Swift **belum pernah dikompilasi**. Yang bisa dipastikan
hanyalah validitas sintaksnya dan kesesuaian setiap API Capacitor yang dipakai
(`JSObject.put`, `PluginCall.getFloat/getInt/getBoolean` diperiksa langsung ke
`node_modules/@capacitor/android`). Jalankan `./gradlew clean build test` di mesin
dengan Android SDK dan `xcodebuild` di macOS sebelum merilis.
