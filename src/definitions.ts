export interface DetectionResult {
  error: boolean;
  liveness: boolean;
  score: string;
  threshold: string;
  message: string;
}

export interface DetectOptions {
  /**
   * Base64 encoded image data (without data:image/...;base64, prefix)
   * or file URI to the image
   */
  image: string;
}

export interface FaceAntiSpoofingPlugin {
  /**
   * Detect face liveness and anti-spoofing
   * @param options Image data as base64 string or file URI
   * @returns Promise with detection result containing liveness status
   */
  detect(options: DetectOptions): Promise<DetectionResult>;
}
