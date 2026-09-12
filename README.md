# capacitor-plugin-faceantispoofing

Capacitor plugin for passive liveness detection and face anti-spoofing, running entirely on-device with TensorFlow Lite. No image ever leaves the handset.

Migrated from [cordova-plugin-facespoofing](https://github.com/rakaraka029/cordova-plugin-facespoofing).

## Features

- **Face detection** — MTCNN (P-Net → R-Net → O-Net) cascade
- **Face alignment** — rotates the frame so the eyes sit level before cropping
- **Anti-spoofing** — passive liveness classification, no user challenge required
- **Blur rejection** — optional Laplacian sharpness gate (off by default, see below)
- **On-device** — no network calls, no storage, no permissions

## Install

```bash
npm install capacitor-plugin-faceantispoofing
npx cap sync
```

## Usage

```typescript
import { FaceAntiSpoofing } from 'capacitor-plugin-faceantispoofing';

const result = await FaceAntiSpoofing.detect({ image: base64Image });

if (result.error) {
  // reason is 'no-face' | 'multiple-faces' | 'out-of-frame' | 'unavailable' | ...
  console.warn(result.reason, result.message);
} else if (result.liveness) {
  // Real face confirmed
} else {
  // Spoof, or too blurry to judge — check result.reason
}
```

Check once at startup whether the models actually loaded:

```typescript
const { available, message } = await FaceAntiSpoofing.isAvailable();
if (!available) console.error(message);
```

### Reading the result

`detect()` never fails open: any decode failure, inference failure or missing model resolves with `error: true` (or rejects), never with `liveness: true`.

| `reason` | `error` | `liveness` | Meaning |
| --- | --- | --- | --- |
| `live` | `false` | `true` | A real face was confirmed |
| `spoof` | `false` | `false` | A face was found and classified as fake |
| `blurry` | `false` | `false` | Too blurry to classify (needs `laplacianThreshold`) |
| `no-face` | `true` | `false` | No face found |
| `multiple-faces` | `true` | `false` | More than one face, with `rejectMultipleFaces` on |
| `out-of-frame` | `true` | `false` | The face sat outside the frame and could not be cropped |
| `unavailable` | `true` | `false` | Models unavailable (always the case on web) |

> **The score is inverted from intuition.** A *low* score means a real face. `liveness` is simply `scoreValue < thresholdValue`, so use `liveness` rather than comparing scores yourself.
>
> `score` and `threshold` are strings for backwards compatibility. Prefer the numeric `scoreValue` and `thresholdValue`.

### Blur rejection is opt-in

`laplacianThreshold` defaults to `0`, which disables the check — the sharpness score can never fall below zero. This preserves the behaviour every previous version shipped.

To enable it, calibrate against your own photos first: the score counts how many pixels respond strongly to a Laplacian kernel over a 256×256 crop, so the right value depends on your camera and lighting. Too high a value locks users out entirely. Run it in log-only mode for a release before enforcing it.

### Accepted image formats

1. Raw base64: `iVBORw0KGgoAAAANSUhEUgAA...`
2. Data URI: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...`
3. File URI: `file:///path/to/image.png`
4. Content URI: `content://media/...` — **Android only**, what `@capacitor/camera` and the photo picker return
5. Absolute path: `/data/user/0/...`

## API

<docgen-index>

* [`detect(...)`](#detect)
* [`isAvailable()`](#isavailable)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)

</docgen-index>

<docgen-api>
<!--Update the source file JSDoc comments and rerun docgen to update the docs below-->

### detect(...)

```typescript
detect(options: DetectOptions) => Promise<DetectionResult>
```

Detect face liveness and anti-spoofing.

| Param         | Type                                                    | Description                         |
| ------------- | ------------------------------------------------------- | ----------------------------------- |
| **`options`** | <code><a href="#detectoptions">DetectOptions</a></code> | Image data plus optional thresholds |

**Returns:** <code>Promise&lt;<a href="#detectionresult">DetectionResult</a>&gt;</code>

--------------------


### isAvailable()

```typescript
isAvailable() => Promise<AvailabilityResult>
```

Report whether the native models loaded successfully on this device.
Useful as a startup health check — `detect` rejects when unavailable.

**Returns:** <code>Promise&lt;<a href="#availabilityresult">AvailabilityResult</a>&gt;</code>

--------------------


### Interfaces


#### DetectionResult

| Prop                 | Type                                                        | Description                                                                                                                          |
| -------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **`error`**          | <code>boolean</code>                                        | True when the image could not be processed (no face found, decode failure, inference failure). When true, `liveness` is meaningless. |
| **`liveness`**       | <code>boolean</code>                                        | True only when a real face was positively confirmed. Any failure resolves to false — this flag never fails open.                     |
| **`score`**          | <code>string</code>                                         | Anti-spoofing score as a string, kept for backwards compatibility. Prefer `scoreValue`.                                              |
| **`threshold`**      | <code>string</code>                                         | Threshold the score was compared against, as a string. Prefer `thresholdValue`.                                                      |
| **`message`**        | <code>string</code>                                         | Human readable explanation. Empty when nothing noteworthy happened.                                                                  |
| **`scoreValue`**     | <code>number</code>                                         | Numeric form of `score`. Lower means more likely to be a real face.                                                                  |
| **`thresholdValue`** | <code>number</code>                                         | Numeric form of `threshold`.                                                                                                         |
| **`reason`**         | <code><a href="#detectionreason">DetectionReason</a></code> | Which stage produced this result, so callers can tell a blurry photo apart from a spoofed one without parsing `message`.             |
| **`faceCount`**      | <code>number</code>                                         | How many faces MTCNN found in the aligned image.                                                                                     |


#### DetectOptions

| Prop                      | Type                 | Description                                                                                                                                                                                                                                                                                                     |
| ------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`image`**               | <code>string</code>  | The image to analyse. Accepted forms: - raw base64, without a data URI prefix - a `data:image/...;base64,...` data URI - a `file://` URI - a `content://` URI (Android only) - an absolute filesystem path starting with `/`                                                                                    |
| **`threshold`**           | <code>number</code>  | Anti-spoofing decision threshold. A score below this is treated as a real face. Defaults to 0.5.                                                                                                                                                                                                                |
| **`laplacianThreshold`**  | <code>number</code>  | Minimum Laplacian sharpness score the cropped face must reach before it is classified. Anything below it resolves with `reason: 'blurry'`. Defaults to 0, which disables the check — the historical behaviour. Pick a value from your own photos before enabling it; too high a value locks users out entirely. |
| **`rejectMultipleFaces`** | <code>boolean</code> | Reject images containing more than one face instead of analysing the highest scoring one. Defaults to false.                                                                                                                                                                                                    |


#### AvailabilityResult

| Prop            | Type                 | Description                                                              |
| --------------- | -------------------- | ------------------------------------------------------------------------ |
| **`available`** | <code>boolean</code> | True when both the face detector and the anti-spoofing model are loaded. |
| **`message`**   | <code>string</code>  | Why the models are unavailable. Empty when `available` is true.          |


### Type Aliases


#### DetectionReason

<code>'live' | 'spoof' | 'no-face' | 'multiple-faces' | 'blurry' | 'out-of-frame' | 'unavailable' | 'inference-failed'</code>

</docgen-api>

## Detection flow

1. Decode the image
2. **MTCNN pass 1** — find a face and its five landmarks
3. **Align** — rotate the whole frame so the eyes are level
4. **MTCNN pass 2** — re-detect on the rotated frame, because rotation moved every landmark
5. **Crop** — square crop of the highest-scoring face
6. **Blur gate** — skipped unless `laplacianThreshold` is set
7. **Anti-spoofing** — classify the 256×256 crop

Faces smaller than ⅛ of the image width are not detected: that is the minimum size fed to the scale pyramid.

## Platform support

| Platform | Supported |
| --- | --- |
| Android | ✅ |
| iOS | ✅ |
| Web | ❌ resolves with `error: true`, `reason: 'unavailable'` |

## Requirements

### Android

- `org.tensorflow:tensorflow-lite:2.17.0`
- minSdkVersion 24, compileSdkVersion 36

ProGuard/R8 rules ship with the library through `consumerProguardFiles`, so no configuration is needed in your app.

### iOS

- `TensorFlowLiteSwift` ~> 2.17.0, `TensorFlowLiteC` ~> 2.17.0
- Deployment target 15.0
- **CocoaPods is the supported integration route.** TensorFlow publishes no official Swift Package, so the SwiftPM manifest cannot resolve `TensorFlowLite` on its own.

## Bundled models

`FaceAntiSpoofing.tflite`, `pnet.tflite`, `rnet.tflite`, `onet.tflite` (≈6.1 MB total).

The plugin resolves output tensors by name and validates them at load time, so swapping in a model converted by a different toolchain fails immediately with a clear message rather than misbehaving at inference time.

## Security notes

This is **passive, single-frame** liveness detection. It raises the cost of a print or screen replay attack; it does not defeat a determined attacker with a high-quality video replay or a 3D mask. Treat it as one signal among several, not as a sole authentication control.

## License

MIT

## Credits

Originally based on [cordova-plugin-facespoofing](https://github.com/rakaraka029/cordova-plugin-facespoofing) by rakaraka029.
