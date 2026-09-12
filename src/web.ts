import { WebPlugin } from '@capacitor/core';

import type { AvailabilityResult, DetectionResult, DetectOptions, FaceAntiSpoofingPlugin } from './definitions';

const UNSUPPORTED =
  'Face anti-spoofing is not supported on web platform. Please use a native platform (iOS or Android).';

export class FaceAntiSpoofingWeb extends WebPlugin implements FaceAntiSpoofingPlugin {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async detect(_options: DetectOptions): Promise<DetectionResult> {
    return {
      error: true,
      liveness: false,
      score: '0',
      threshold: '0',
      message: UNSUPPORTED,
      scoreValue: 0,
      thresholdValue: 0,
      reason: 'unavailable',
      faceCount: 0,
    };
  }

  async isAvailable(): Promise<AvailabilityResult> {
    return { available: false, message: UNSUPPORTED };
  }
}
