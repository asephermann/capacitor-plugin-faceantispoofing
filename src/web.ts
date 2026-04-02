import { WebPlugin } from '@capacitor/core';

import type { DetectionResult, DetectOptions, FaceAntiSpoofingPlugin } from './definitions';

export class FaceAntiSpoofingWeb extends WebPlugin implements FaceAntiSpoofingPlugin {
  async detect(_options: DetectOptions): Promise<DetectionResult> {
    console.log('Face anti-spoofing is not supported on web platform');
    return {
      error: true,
      liveness: false,
      score: '0',
      threshold: '0',
      message: 'Face anti-spoofing is not supported on web platform. Please use a native platform (iOS or Android).',
    };
  }
}
