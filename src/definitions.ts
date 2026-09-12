export interface DetectionResult {
  /**
   * True when the image could not be processed (no face found, decode failure,
   * inference failure). When true, `liveness` is meaningless.
   */
  error: boolean;
  /**
   * True only when a real face was positively confirmed. Any failure resolves
   * to false — this flag never fails open.
   */
  liveness: boolean;
  /**
   * Anti-spoofing score as a string, kept for backwards compatibility.
   * Prefer `scoreValue`.
   */
  score: string;
  /**
   * Threshold the score was compared against, as a string.
   * Prefer `thresholdValue`.
   */
  threshold: string;
  /**
   * Human readable explanation. Empty when nothing noteworthy happened.
   */
  message: string;
  /**
   * Numeric form of `score`. Lower means more likely to be a real face.
   */
  scoreValue: number;
  /**
   * Numeric form of `threshold`.
   */
  thresholdValue: number;
  /**
   * Which stage produced this result, so callers can tell a blurry photo
   * apart from a spoofed one without parsing `message`.
   */
  reason: DetectionReason;
  /**
   * How many faces MTCNN found in the aligned image.
   */
  faceCount: number;
}

export type DetectionReason =
  /** A real face was confirmed. */
  | 'live'
  /** A face was found but classified as a spoof. */
  | 'spoof'
  /** No face was found in the image. */
  | 'no-face'
  /** More than one face was found and `rejectMultipleFaces` was enabled. */
  | 'multiple-faces'
  /** The cropped face was too blurry to classify (needs `laplacianThreshold`). */
  | 'blurry'
  /** The face sat outside the frame and could not be cropped. */
  | 'out-of-frame'
  /** The models are not available on this device or platform. */
  | 'unavailable'
  /** Inference failed. Never reported as live. */
  | 'inference-failed';

export interface DetectOptions {
  /**
   * The image to analyse. Accepted forms:
   * - raw base64, without a data URI prefix
   * - a `data:image/...;base64,...` data URI
   * - a `file://` URI
   * - a `content://` URI (Android only)
   * - an absolute filesystem path starting with `/`
   */
  image: string;

  /**
   * Anti-spoofing decision threshold. A score below this is treated as a real
   * face. Defaults to 0.5.
   */
  threshold?: number;

  /**
   * Minimum Laplacian sharpness score the cropped face must reach before it is
   * classified. Anything below it resolves with `reason: 'blurry'`.
   *
   * Defaults to 0, which disables the check — the historical behaviour. Pick a
   * value from your own photos before enabling it; too high a value locks users
   * out entirely.
   */
  laplacianThreshold?: number;

  /**
   * Reject images containing more than one face instead of analysing the
   * highest scoring one. Defaults to false.
   */
  rejectMultipleFaces?: boolean;
}

export interface FaceAntiSpoofingPlugin {
  /**
   * Detect face liveness and anti-spoofing.
   *
   * @param options Image data plus optional thresholds
   * @returns Promise with the detection result
   */
  detect(options: DetectOptions): Promise<DetectionResult>;

  /**
   * Report whether the native models loaded successfully on this device.
   * Useful as a startup health check — `detect` rejects when unavailable.
   */
  isAvailable(): Promise<AvailabilityResult>;
}

export interface AvailabilityResult {
  /**
   * True when both the face detector and the anti-spoofing model are loaded.
   */
  available: boolean;
  /**
   * Why the models are unavailable. Empty when `available` is true.
   */
  message: string;
}
