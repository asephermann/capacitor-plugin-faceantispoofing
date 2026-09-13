import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IonBadge, IonCard, IonCardContent, IonItem, IonLabel, IonList, IonListHeader, IonNote } from '@ionic/angular';

import { LIGHTING_TEXT, REASON_TEXT, USER_LABEL_TEXT, formatScore } from '../testing/labels';
import { SETUP_TEXT, type TestRecord } from '../testing/models';
import { conditionText, evaluateCondition, findPlan, findStep } from '../testing/test-plans';
import { expectedVerdict } from '../testing/verdict';
import { StoredPhoto } from './stored-photo';
import { VerdictBadge } from './verdict-badge';

@Component({
  selector: 'app-result-card',
  imports: [DatePipe, IonBadge, IonCard, IonCardContent, IonItem, IonLabel, IonList, IonListHeader, IonNote, StoredPhoto, VerdictBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = record();
    <ion-card>
      <app-stored-photo [record]="r" />
      <ion-card-content>
        <div class="badges">
          <app-verdict-badge [record]="r" />
          @if (r.plan) {
            <ion-badge [color]="asExpected() ? 'success' : 'danger'">
              {{ asExpected() ? 'Match Expected' : 'Not Match Expected' }}
            </ion-badge>
          }
        </div>
        <p class="reason">{{ reasonText() }}</p>
        @if (r.prediction.message) {
          <p class="message">{{ r.prediction.message }}</p>
        }
      </ion-card-content>

      <ion-list lines="inset">
        @if (r.plan) {
          <ion-list-header><ion-label>Test Scenario</ion-label></ion-list-header>
          <ion-item>
            <ion-label>Category</ion-label>
            <ion-note slot="end" class="ion-text-wrap">{{ planTitle() }}</ion-note>
          </ion-item>
          <ion-item>
            <ion-label>Step</ion-label>
            <ion-note slot="end" class="ion-text-wrap">{{ stepTitle() }}</ion-note>
          </ion-item>
          <ion-item>
            <ion-label>Expected Result</ion-label>
            <ion-note slot="end">{{ expectedText() }}</ion-note>
          </ion-item>
          @if (condition(); as c) {
            <ion-item>
              <ion-label class="ion-text-wrap">
                <p [class.bad]="!c.met">{{ c.message }}</p>
                <p>Requirement: {{ requirement() }}</p>
              </ion-label>
            </ion-item>
          }
          <ion-item>
            <ion-label>Session</ion-label>
            <ion-note slot="end">{{ r.plan.sessionId }}</ion-note>
          </ion-item>
        }

        <ion-list-header><ion-label>Detection</ion-label></ion-list-header>
        <ion-item>
          <ion-label>Spoof Score</ion-label>
          <ion-note slot="end">{{ score() }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Threshold</ion-label>
          <ion-note slot="end">{{ threshold() }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label class="ion-text-wrap">
            <p>
              Score di bawah Threshold = Real. Model tidak menghasilkan Confidence Score yang terkalibrasi, sehingga raw score
              ditampilkan apa adanya.
            </p>
          </ion-label>
        </ion-item>
        <ion-item>
          <ion-label>Detected Faces</ion-label>
          <ion-note slot="end">{{ r.prediction.faceCount }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Detection Time</ion-label>
          <ion-note slot="end">{{ r.prediction.durationMs }} ms</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Configuration</ion-label>
          <ion-note slot="end" class="ion-text-wrap">
            threshold {{ r.prediction.settings.threshold }} · laplacian {{ r.prediction.settings.laplacianThreshold }} · multiple faces
            {{ r.prediction.settings.rejectMultipleFaces ? 'rejected' : 'allowed' }}
          </ion-note>
        </ion-item>

        @if (r.stats; as s) {
          <ion-list-header><ion-label>Photo Condition (Measured)</ion-label></ion-list-header>
          <ion-item>
            <ion-label>Face Brightness</ion-label>
            <ion-note slot="end">{{ s.faceBrightness }}</ion-note>
          </ion-item>
          <ion-item>
            <ion-label>Background Brightness</ion-label>
            <ion-note slot="end">{{ s.borderBrightness }}</ion-note>
          </ion-item>
          <ion-item>
            <ion-label>Contrast</ion-label>
            <ion-note slot="end">{{ s.contrast }}</ion-note>
          </ion-item>
          <ion-item>
            <ion-label>Light Color (R − B)</ion-label>
            <ion-note slot="end">{{ s.warmth }} · {{ s.warmth < 0 ? 'cool (kebiruan)' : 'warm (hangat)' }}</ion-note>
          </ion-item>
        }

        <ion-list-header><ion-label>Photo</ion-label></ion-list-header>
        <ion-item>
          <ion-label>Source</ion-label>
          <ion-note slot="end">{{ r.source === 'gallery' ? 'Gallery Upload' : 'Camera' }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>{{ r.source === 'gallery' ? 'Tested At' : 'Captured At' }}</ion-label>
          <ion-note slot="end">{{ r.capturedAt | date: 'dd MMM yyyy HH:mm:ss' }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Scenario</ion-label>
          <ion-note slot="end">{{ setupText() }} · {{ lightingText() }}</ion-note>
        </ion-item>
        @if (r.scenario.note) {
          <ion-item>
            <ion-label>Session Note</ion-label>
            <ion-note slot="end" class="ion-text-wrap">{{ r.scenario.note }}</ion-note>
          </ion-item>
        }
        <ion-item lines="none">
          <ion-label>Test ID</ion-label>
          <ion-note slot="end">{{ r.id }}</ion-note>
        </ion-item>
      </ion-list>
    </ion-card>
  `,
  styles: `
    app-stored-photo {
      border-radius: 0;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .reason {
      margin-top: 8px;
      font-weight: 600;
    }
    .message {
      color: var(--ion-color-medium);
    }
    .bad {
      color: var(--ion-color-danger);
    }
  `,
})
export class ResultCard {
  readonly record = input.required<TestRecord>();

  private readonly plan = computed(() => findPlan(this.record().plan?.planId));
  private readonly step = computed(() => findStep(this.plan(), this.record().plan?.stepId));

  protected readonly planTitle = computed(() => this.plan()?.title ?? this.record().plan?.planId ?? '');
  protected readonly stepTitle = computed(() => this.step()?.title ?? this.record().plan?.stepId ?? '');
  protected readonly expectedText = computed(() => {
    const expected = this.record().plan?.expected;
    return expected ? USER_LABEL_TEXT[expected] : '';
  });
  protected readonly asExpected = computed(() => {
    const expected = this.record().plan?.expected;
    return expected != null && this.record().prediction.verdict === expectedVerdict(expected);
  });
  protected readonly condition = computed(() => evaluateCondition(this.step()?.condition, this.record().stats));
  protected readonly requirement = computed(() => conditionText(this.step()?.condition));
  protected readonly reasonText = computed(() => REASON_TEXT[this.record().prediction.reason] ?? this.record().prediction.reason);
  protected readonly score = computed(() => formatScore(this.record().prediction.score));
  protected readonly threshold = computed(() => formatScore(this.record().prediction.threshold));
  protected readonly setupText = computed(() => SETUP_TEXT[this.record().scenario.setup]);
  protected readonly lightingText = computed(() => LIGHTING_TEXT[this.record().scenario.lighting] ?? this.record().scenario.lighting);
}
