import { Injectable, inject, signal } from '@angular/core';
import { Camera, CameraDirection, MediaTypeSelection, type MediaResult } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { FaceAntiSpoofing, type AvailabilityResult } from 'capacitor-plugin-faceantispoofing';

import type { AiPrediction, CaptureSource, DetectionSettings, TestRecord } from './models';
import { measurePhoto } from './photo-stats';
import type { TestSession } from './session-store';
import { TestStore, errorMessage } from './test-store';
import { evaluateCondition, type TestPlan, type TestStep } from './test-plans';
import { failedPrediction, newTestId, toPrediction } from './verdict';

export type TesterStage = 'idle' | 'camera' | 'gallery' | 'saving' | 'measuring' | 'detecting';

export interface RunContext {
  plan: TestPlan;
  step: TestStep;
  session: TestSession;
}

@Injectable({ providedIn: 'root' })
export class LivenessTester {
  private readonly store = inject(TestStore);

  readonly availability = signal<AvailabilityResult | null>(null);
  readonly stage = signal<TesterStage>('idle');
  /** Position within a multi-photo upload; null otherwise. */
  readonly batch = signal<{ index: number; total: number } | null>(null);

  async checkAvailability(): Promise<void> {
    try {
      this.availability.set(await FaceAntiSpoofing.isAvailable());
    } catch (err) {
      this.availability.set({ available: false, message: errorMessage(err) });
    }
  }

  /** Takes one photo for a plan step. Resolves null when the user backs out of the camera. */
  async capture(context: RunContext): Promise<TestRecord | null> {
    if (this.stage() !== 'idle') return null;
    this.stage.set('camera');
    try {
      let photo: MediaResult;
      try {
        photo = await Camera.takePhoto({
          quality: 100,
          correctOrientation: true,
          saveToGallery: false,
          editable: 'no',
          cameraDirection: context.plan.settings.cameraDirection === 'front' ? CameraDirection.Front : CameraDirection.Rear,
          webUseInput: true,
        });
      } catch (err) {
        if (isCancel(err)) return null;
        throw err;
      }
      return await this.process(context, photo, 'camera');
    } finally {
      this.stage.set('idle');
    }
  }

  /**
   * Lets the user pick one or more existing photos for a plan step and runs
   * each through the same pipeline as a camera capture. Resolves an empty list
   * when the picker is dismissed.
   */
  async upload(context: RunContext): Promise<TestRecord[]> {
    if (this.stage() !== 'idle') return [];
    this.stage.set('gallery');
    try {
      let results: MediaResult[];
      try {
        ({ results } = await Camera.chooseFromGallery({
          mediaType: MediaTypeSelection.Photo,
          allowMultipleSelection: true,
          quality: 100,
          correctOrientation: true,
          editable: 'no',
          webUseInput: true,
        }));
      } catch (err) {
        if (isCancel(err)) return [];
        throw err;
      }

      const records: TestRecord[] = [];
      for (const [index, photo] of results.entries()) {
        this.batch.set({ index: index + 1, total: results.length });
        records.push(await this.process(context, photo, 'gallery'));
      }
      return records;
    } finally {
      this.batch.set(null);
      this.stage.set('idle');
    }
  }

  /**
   * Stores the photo, measures it, and runs detection on the stored copy — so
   * the image analysed is byte-for-byte the image kept for review. Settings
   * come from the plan, never from the user.
   */
  private async process({ plan, step, session }: RunContext, photo: MediaResult, source: CaptureSource): Promise<TestRecord> {
    const capturedAt = new Date();
    const id = newTestId(capturedAt);

    this.stage.set('saving');
    const photoPath = await this.store.savePhoto(id, photo);

    this.stage.set('measuring');
    const stats = await measurePhoto(await this.store.photoSrc({ id, photoPath }));
    const condition = evaluateCondition(step.condition, stats);

    this.stage.set('detecting');
    const prediction = await this.detect(photoPath, plan.settings);

    const record: TestRecord = {
      id,
      capturedAt: capturedAt.toISOString(),
      photoPath,
      source,
      scenario: { setup: step.setup, lighting: step.lighting, note: session.note },
      prediction,
      validation: null,
      plan: { planId: plan.id, stepId: step.id, sessionId: session.id, expected: step.expected },
      stats,
      conditionMet: condition ? condition.met : null,
    };
    await this.store.add(record);
    return record;
  }

  private async detect(photoPath: string, settings: DetectionSettings): Promise<AiPrediction> {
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

function isCancel(err: unknown): boolean {
  return /cancel/i.test(errorMessage(err));
}
