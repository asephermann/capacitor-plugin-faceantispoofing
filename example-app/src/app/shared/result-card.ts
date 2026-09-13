import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IonCard, IonCardContent, IonItem, IonLabel, IonList, IonNote } from '@ionic/angular';

import { REASON_TEXT, formatScore } from '../testing/labels';
import { SETUP_TEXT, type TestRecord } from '../testing/models';
import { StoredPhoto } from './stored-photo';
import { VerdictBadge } from './verdict-badge';

@Component({
  selector: 'app-result-card',
  imports: [DatePipe, IonCard, IonCardContent, IonItem, IonLabel, IonList, IonNote, StoredPhoto, VerdictBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = record();
    <ion-card>
      <app-stored-photo [record]="r" />
      <ion-card-content>
        <app-verdict-badge [record]="r" />
        <p class="reason">{{ reasonText() }}</p>
        @if (r.prediction.message) {
          <p class="message">{{ r.prediction.message }}</p>
        }
      </ion-card-content>

      <ion-list lines="inset">
        <ion-item>
          <ion-label>Skor spoof</ion-label>
          <ion-note slot="end">{{ score() }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Threshold</ion-label>
          <ion-note slot="end">{{ threshold() }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label class="ion-text-wrap">
            <p>Skor di bawah threshold = real. Model tidak memberi confidence terkalibrasi, jadi skor mentah ditampilkan apa adanya.</p>
          </ion-label>
        </ion-item>
        <ion-item>
          <ion-label>Wajah terdeteksi</ion-label>
          <ion-note slot="end">{{ r.prediction.faceCount }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Waktu deteksi</ion-label>
          <ion-note slot="end">{{ r.prediction.durationMs }} ms</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Diambil</ion-label>
          <ion-note slot="end">{{ r.capturedAt | date: 'dd MMM yyyy HH:mm:ss' }}</ion-note>
        </ion-item>
        <ion-item>
          <ion-label>Skenario</ion-label>
          <ion-note slot="end">{{ setupText() }} · {{ r.scenario.lighting }}</ion-note>
        </ion-item>
        @if (r.scenario.note) {
          <ion-item>
            <ion-label>Catatan skenario</ion-label>
            <ion-note slot="end" class="ion-text-wrap">{{ r.scenario.note }}</ion-note>
          </ion-item>
        }
        <ion-item>
          <ion-label>Setelan</ion-label>
          <ion-note slot="end">
            laplacian {{ r.prediction.settings.laplacianThreshold }} · multi-wajah
            {{ r.prediction.settings.rejectMultipleFaces ? 'ditolak' : 'diizinkan' }}
          </ion-note>
        </ion-item>
        <ion-item lines="none">
          <ion-label>ID</ion-label>
          <ion-note slot="end">{{ r.id }}</ion-note>
        </ion-item>
      </ion-list>
    </ion-card>
  `,
  styles: `
    app-stored-photo {
      border-radius: 0;
    }
    .reason {
      margin-top: 8px;
      font-weight: 600;
    }
    .message {
      color: var(--ion-color-medium);
    }
  `,
})
export class ResultCard {
  readonly record = input.required<TestRecord>();

  protected readonly reasonText = computed(() => REASON_TEXT[this.record().prediction.reason] ?? this.record().prediction.reason);
  protected readonly score = computed(() => formatScore(this.record().prediction.score));
  protected readonly threshold = computed(() => formatScore(this.record().prediction.threshold));
  protected readonly setupText = computed(() => SETUP_TEXT[this.record().scenario.setup]);
}
