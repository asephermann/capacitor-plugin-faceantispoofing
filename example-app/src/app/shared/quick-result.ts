import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonBadge, IonButton, IonCard, IonCardContent, IonIcon, IonRouterLink, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircle } from 'ionicons/icons';

import { REASON_TEXT, USER_LABEL_TEXT, VERDICT_COLOR, VERDICT_TEXT, formatScore } from '../testing/labels';
import type { TestRecord } from '../testing/models';
import { TestStore, errorMessage } from '../testing/test-store';
import { evaluateCondition, findPlan, findStep } from '../testing/test-plans';
import { expectedVerdict } from '../testing/verdict';
import { StoredPhoto } from './stored-photo';
import { ValidationPanel } from './validation-panel';

/** Compact result shown right after a guided capture, with one-tap validation. */
@Component({
  selector: 'app-quick-result',
  imports: [RouterLink, IonBadge, IonButton, IonCard, IonCardContent, IonIcon, IonRouterLink, StoredPhoto, ValidationPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = record();
    <ion-card>
      <app-stored-photo [record]="r" />
      <ion-card-content>
        <div class="badges">
          <ion-badge [color]="verdictColor()">Detection Result: {{ verdictText() }}</ion-badge>
          @if (step()) {
            <ion-badge [color]="asExpected() ? 'success' : 'danger'">
              {{ asExpected() ? 'Match Expected' : 'Not Match Expected' }}
            </ion-badge>
          }
        </div>

        <p class="meta">
          @if (step()) {
            Expected Result: <strong>{{ expectedText() }}</strong> ·
          }
          {{ reasonText() }} · score {{ score() }}
          @if (r.stats) {
            · brightness {{ r.stats.faceBrightness }}
          }
          @if (r.source === 'gallery') {
            · from gallery
          }
        </p>

        @if (condition(); as c) {
          <p class="condition" [class.bad]="!c.met">
            <ion-icon [name]="c.met ? 'checkmark-circle' : 'alert-circle-outline'" aria-hidden="true" />
            {{ c.message }}
          </p>
          @if (!c.met) {
            <p class="hint">Foto tetap disimpan, tetapi tidak dihitung untuk step ini. Silakan capture ulang sesuai instruction.</p>
          }
        }

        @if (r.validation) {
          <p class="validated">
            User Validation: <strong>{{ userLabelText() }}</strong>
            <ion-button fill="clear" size="small" (click)="manual.set(!manual())">{{ manual() ? 'Close' : 'Edit' }}</ion-button>
          </p>
        } @else if (!manual()) {
          <p class="hint">Apakah foto sudah sesuai instruction? Jika ya, tandai sesuai Expected Result.</p>
          <ion-button expand="block" (click)="confirmExpected()" [disabled]="saving() || !step()">
            Mark as {{ expectedText() }}
          </ion-button>
          <ion-button expand="block" fill="outline" (click)="manual.set(true)">Mark Manually</ion-button>
        }

        <ion-button fill="clear" size="small" [routerLink]="['/history', r.id]">View Detail</ion-button>
      </ion-card-content>
    </ion-card>

    @if (manual()) {
      <app-validation-panel [record]="r" />
    }
  `,
  styles: `
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .meta {
      margin-top: 8px;
    }
    .condition {
      display: flex;
      gap: 6px;
      align-items: flex-start;
      margin-top: 8px;
      color: var(--ion-color-success-shade);
    }
    .condition.bad {
      color: var(--ion-color-danger);
    }
    .condition ion-icon {
      flex: none;
      font-size: 1.1rem;
    }
    .hint {
      color: var(--ion-color-medium);
      margin-top: 8px;
    }
    .validated {
      margin-top: 8px;
    }
    ion-button[expand='block'] {
      margin-top: 8px;
    }
  `,
})
export class QuickResult {
  private readonly store = inject(TestStore);
  private readonly toasts = inject(ToastController);

  readonly record = input.required<TestRecord>();

  /** Resets to closed whenever a different record is shown. */
  protected readonly manual = linkedSignal({ source: () => this.record().id, computation: () => false });
  protected readonly saving = signal(false);

  protected readonly step = computed(() => {
    const context = this.record().plan;
    return findStep(findPlan(context?.planId), context?.stepId) ?? null;
  });
  protected readonly condition = computed(() => evaluateCondition(this.step()?.condition, this.record().stats));
  protected readonly asExpected = computed(() => {
    const expected = this.record().plan?.expected;
    return expected != null && this.record().prediction.verdict === expectedVerdict(expected);
  });
  protected readonly expectedText = computed(() => {
    const expected = this.record().plan?.expected;
    return expected ? USER_LABEL_TEXT[expected] : '';
  });
  protected readonly verdictText = computed(() => VERDICT_TEXT[this.record().prediction.verdict]);
  protected readonly verdictColor = computed(() => VERDICT_COLOR[this.record().prediction.verdict]);
  protected readonly reasonText = computed(() => REASON_TEXT[this.record().prediction.reason] ?? this.record().prediction.reason);
  protected readonly score = computed(() => formatScore(this.record().prediction.score));
  protected readonly userLabelText = computed(() => {
    const label = this.record().validation?.label;
    return label ? USER_LABEL_TEXT[label] : '';
  });

  constructor() {
    addIcons({ alertCircleOutline, checkmarkCircle });
  }

  /** The user confirms the photo shows what the step asked for, so the truth is the step's expected label. */
  protected async confirmExpected(): Promise<void> {
    const expected = this.record().plan?.expected;
    if (!expected) return;
    this.saving.set(true);
    try {
      await this.store.setValidation(this.record().id, { label: expected, note: '', validatedAt: new Date().toISOString() });
    } catch (err) {
      const toast = await this.toasts.create({ message: errorMessage(err), color: 'danger', duration: 4000, position: 'top' });
      await toast.present();
    } finally {
      this.saving.set(false);
    }
  }
}
