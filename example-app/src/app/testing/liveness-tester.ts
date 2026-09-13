import { Injectable, inject, signal } from '@angular/core';
import { Camera, CameraDirection, type MediaResult } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { FaceAntiSpoofing, type AvailabilityResult } from 'capacitor-plugin-faceantispoofing';

import type { AiPrediction, TestRecord } from './models';
import { SettingsStore } from './settings-store';
import { TestStore, errorMessage } from './test-store';
import { failedPrediction, newTestId, toPrediction } from './verdict';

export type TesterStage = 'idle' | 'camera' | 'saving' | 'detecting';

@Injectable({ providedIn: 'root' })
export class LivenessTester {
  private readonly store = inject(TestStore);
  private readonly prefs = inject(SettingsStore);

  readonly availability = signal<AvailabilityResult | null>(null);
  readonly stage = signal<TesterStage>('idle');

  async checkAvailability(): Promise<void> {
    try {
      this.availability.set(await FaceAntiSpoofing.isAvailable());
    } catch (err) {
      this.availability.set({ available: false, message: errorMessage(err) });
    }
  }

  /**
   * Takes one photo, stores it, and runs detection on the stored copy — so the
   * image that was analysed is byte-for-byte the image kept for review.
   * Resolves null when the user backs out of the camera.
   */
  async run(): Promise<TestRecord | null> {
    if (this.stage() !== 'idle') return null;
    const settings = this.prefs.settings();
    const scenario = { ...this.prefs.scenario() };

    this.stage.set('camera');
    try {
      let photo: MediaResult;
      try {
        photo = await Camera.takePhoto({
          quality: 100,
          correctOrientation: true,
          saveToGallery: false,
          editable: 'no',
          cameraDirection: settings.cameraDirection === 'front' ? CameraDirection.Front : CameraDirection.Rear,
          webUseInput: true,
        });
      } catch (err) {
        if (/cancel/i.test(errorMessage(err))) return null;
        throw err;
      }

      const capturedAt = new Date();
      const id = newTestId(capturedAt);
      this.stage.set('saving');
      const photoPath = await this.store.savePhoto(id, photo);

      this.stage.set('detecting');
      const prediction = await this.detect(photoPath, settings);

      const record: TestRecord = {
        id,
        capturedAt: capturedAt.toISOString(),
        photoPath,
        scenario,
        prediction,
        validation: null,
      };
      await this.store.add(record);
      return record;
    } finally {
      this.stage.set('idle');
    }
  }

  private async detect(photoPath: string, settings: ReturnType<SettingsStore['settings']>): Promise<AiPrediction> {
    const started = performance.now();
    try {
      const image = await this.store.photoUri({ photoPath });
      const result = await FaceAntiSpoofing.detect({
        image: Capacitor.isNativePlatform() ? image : photoPath,
        threshold: settings.threshold,
        laplacianThreshold: settings.laplacianThreshold,
        rejectMultipleFaces: settings.rejectMultipleFaces,
      });
      return toPrediction(result, settings, performance.now() - started);
    } catch (err) {
      // A rejected detect() is still a test outcome worth keeping and reviewing.
      return failedPrediction(err, settings, performance.now() - started);
    }
  }
}
