import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonTextarea,
  ToastController,
} from '@ionic/angular';

import { USER_LABEL_TEXT, VERDICT_TEXT } from '../testing/labels';
import type { TestRecord, UserLabel } from '../testing/models';
import { TestStore, errorMessage } from '../testing/test-store';
import { compare } from '../testing/verdict';

@Component({
  selector: 'app-validation-panel',
  imports: [IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonLabel, IonSegment, IonSegmentButton, IonTextarea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-card>
      <ion-card-header>
        <ion-card-title>User Validation</ion-card-title>
      </ion-card-header>
      <ion-card-content>
        <p class="hint">
          Detection Result: <strong>{{ verdictText() }}</strong>. Pilih label yang benar menurut kamu. Label ini disimpan terpisah
          dan tidak mengubah Detection Result.
        </p>

        @if (!record().validation) {
          <ion-button expand="block" fill="outline" (click)="confirmSystem()" [disabled]="saving()">
            Mark as Correct Detection ({{ systemLabelText() }})
          </ion-button>
        }

        <ion-segment [value]="label()" (ionChange)="label.set($any($event.detail.value))" aria-label="User validation label">
          @for (option of options; track option) {
            <ion-segment-button [value]="option">
              <ion-label>{{ labelText[option] }}</ion-label>
            </ion-segment-button>
          }
        </ion-segment>

        <ion-textarea
          label="Note (optional)"
          labelPlacement="stacked"
          fill="outline"
          [autoGrow]="true"
          placeholder="contoh: gelap tapi wajah jelas, seharusnya Real"
          [value]="note()"
          (ionInput)="note.set($event.detail.value ?? '')"
        />

        <div class="actions">
          <ion-button expand="block" (click)="save()" [disabled]="!label() || saving()">
            {{ record().validation ? 'Update Validation' : 'Save Validation' }}
          </ion-button>
          @if (record().validation) {
            <ion-button expand="block" fill="clear" color="medium" (click)="clear()" [disabled]="saving()">
              Remove Validation
            </ion-button>
          }
        </div>

        @if (willMismatch()) {
          <p class="warn">Label ini berbeda dengan Detection Result — foto akan masuk ke daftar False Detection.</p>
        }
      </ion-card-content>
    </ion-card>
  `,
  styles: `
    .hint {
      margin-bottom: 12px;
    }
    ion-segment,
    ion-textarea {
      margin-top: 12px;
    }
    .actions {
      margin-top: 12px;
    }
    .warn {
      margin-top: 8px;
      color: var(--ion-color-warning-shade);
    }
  `,
})
export class ValidationPanel {
  private readonly store = inject(TestStore);
  private readonly toasts = inject(ToastController);

  readonly record = input.required<TestRecord>();

  protected readonly options: UserLabel[] = ['real', 'spoof', 'unusable'];
  protected readonly labelText = USER_LABEL_TEXT;
  protected readonly label = linkedSignal<UserLabel | null>(() => this.record().validation?.label ?? null);
  protected readonly note = linkedSignal(() => this.record().validation?.note ?? '');
  protected readonly saving = signal(false);

  protected readonly verdictText = computed(() => VERDICT_TEXT[this.record().prediction.verdict]);
  protected readonly systemLabel = computed<UserLabel>(() => {
    const verdict = this.record().prediction.verdict;
    return verdict === 'undetermined' ? 'unusable' : verdict;
  });
  protected readonly systemLabelText = computed(() => USER_LABEL_TEXT[this.systemLabel()]);
  protected readonly willMismatch = computed(() => {
    const label = this.label();
    if (!label) return false;
    const draft = { label, note: '', validatedAt: '' };
    return compare({ prediction: this.record().prediction, validation: draft }) === 'mismatch';
  });

  protected confirmSystem(): Promise<void> {
    this.label.set(this.systemLabel());
    return this.save();
  }

  protected async save(): Promise<void> {
    const label = this.label();
    if (!label) return;
    await this.persist({ label, note: this.note().trim(), validatedAt: new Date().toISOString() }, 'Validation saved');
  }

  protected clear(): Promise<void> {
    return this.persist(null, 'Validation removed');
  }

  private async persist(validation: TestRecord['validation'], message: string): Promise<void> {
    this.saving.set(true);
    try {
      await this.store.setValidation(this.record().id, validation);
      await this.toast(message, 'success');
    } catch (err) {
      await this.toast(errorMessage(err), 'danger');
    } finally {
      this.saving.set(false);
    }
  }

  private async toast(message: string, color: string): Promise<void> {
    const toast = await this.toasts.create({ message, color, duration: 1800, position: 'top' });
    await toast.present();
  }
}
