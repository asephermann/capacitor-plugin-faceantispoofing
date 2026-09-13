import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonProgressBar,
  IonRouterLink,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, checkmarkCircle, ellipseOutline, imagesOutline, refreshOutline, trophyOutline } from 'ionicons/icons';

import { QuickResult } from '../shared/quick-result';
import { USER_LABEL_TEXT, formatRate, formatScore } from '../testing/labels';
import { LivenessTester, type RunContext } from '../testing/liveness-tester';
import type { TestRecord } from '../testing/models';
import { nextIncomplete, planReport, progressTotals, stepProgress } from '../testing/plan-progress';
import { SessionStore } from '../testing/session-store';
import { TestStore, errorMessage } from '../testing/test-store';
import { conditionText, findPlan, type TestStep } from '../testing/test-plans';
import { registerPlanIcons } from './plan-icons';

const STAGE_TEXT = {
  idle: 'Capture Photo',
  camera: 'Opening camera…',
  gallery: 'Opening gallery…',
  saving: 'Saving photo…',
  measuring: 'Measuring lighting…',
  detecting: 'Detecting…',
} as const;

@Component({
  selector: 'app-plan-run',
  imports: [
    DecimalPipe,
    RouterLink,
    IonBackButton,
    IonBadge,
    IonButton,
    IonButtons,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardSubtitle,
    IonCardTitle,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonNote,
    IonProgressBar,
    IonRouterLink,
    IonSpinner,
    IonTitle,
    IonToolbar,
    QuickResult,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/plans" text="Back" />
        </ion-buttons>
        <ion-title>{{ plan()?.title ?? 'Test' }}</ion-title>
        @if (plan()) {
          <ion-buttons slot="end">
            <ion-button (click)="newSession()" aria-label="Start New Session">
              <ion-icon slot="icon-only" name="refresh-outline" />
            </ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
      @if (plan()) {
        <ion-progress-bar [value]="totals().total ? totals().done / totals().total : 0" />
      }
    </ion-header>

    <ion-content class="ion-padding">
      @if (plan(); as p) {
        <p class="risk">{{ p.risk }}</p>

        <ion-item class="session" lines="full">
          <ion-input
            label="Session Note"
            labelPlacement="stacked"
            placeholder="contoh: S021 · Infinix X6739 · layar iPhone 12"
            [value]="session()?.note ?? ''"
            (ionChange)="updateNote($event.detail.value ?? '')"
          />
          <ion-note slot="end">{{ totals().done }}/{{ totals().total }}</ion-note>
        </ion-item>

        @if (lastRecord(); as record) {
          <app-quick-result [record]="record" />
        }

        @if (currentStep(); as step) {
          <ion-card class="step">
            <ion-card-header>
              <div class="title-row">
                <ion-icon [name]="step.icon" aria-hidden="true" />
                <div>
                  <ion-card-subtitle>
                    Step {{ stepNumber(step) }} of {{ p.steps.length }} · Expected Result: {{ expectedText(step) }}
                  </ion-card-subtitle>
                  <ion-card-title>{{ step.title }}</ion-card-title>
                </div>
              </div>
            </ion-card-header>
            <ion-card-content>
              <p class="instruction">{{ step.instruction }}</p>
              @if (step.tips.length) {
                <ul>
                  @for (tip of step.tips; track tip) {
                    <li>{{ tip }}</li>
                  }
                </ul>
              }
              @if (conditionLabel(step); as label) {
                <ion-badge color="light">Requirement: {{ label }}</ion-badge>
              }

              <div class="dots" [attr.aria-label]="(currentProgress()?.done ?? 0) + ' of ' + step.count + ' photos'">
                @for (slot of slots(step); track $index) {
                  <span class="dot" [class.filled]="slot"></span>
                }
              </div>

              <ion-button expand="block" size="large" (click)="capture(step)" [disabled]="busy()">
                @if (busy()) {
                  <ion-spinner name="crescent" slot="start" />
                } @else {
                  <ion-icon name="camera-outline" slot="start" aria-hidden="true" />
                }
                {{ stageText() }}
                @if (!busy()) {
                  ({{ (currentProgress()?.done ?? 0) + 1 }}/{{ step.count }})
                }
              </ion-button>
              <ion-button expand="block" fill="outline" (click)="upload(step)" [disabled]="busy()">
                <ion-icon name="images-outline" slot="start" aria-hidden="true" />
                Upload from Gallery
              </ion-button>
              <p class="source-note">
                Bisa upload beberapa foto sekaligus, semuanya masuk ke step ini. Foto dari gallery ditandai source-nya karena mungkin
                sudah dikompres atau diedit oleh aplikasi lain.
              </p>
            </ion-card-content>
          </ion-card>
        }

        @if (allComplete()) {
          <ion-card color="success">
            <ion-card-content class="complete">
              <ion-icon name="trophy-outline" aria-hidden="true" />
              <div>
                <strong>Test Completed</strong>
                <p>
                  Semua step untuk scenario ini sudah selesai. Pilih step di bawah untuk menambah foto, atau mulai New Session untuk
                  user atau HP lain.
                </p>
              </div>
            </ion-card-content>
          </ion-card>
        }

        <ion-list>
          <ion-list-header>
            <ion-label>Test Steps</ion-label>
          </ion-list-header>
          @for (item of progress(); track item.step.id) {
            <ion-item button [detail]="false" (click)="selectStep(item.step.id)" [class.selected]="item.step.id === currentStep()?.id">
              <ion-icon
                slot="start"
                [name]="item.complete ? 'checkmark-circle' : 'ellipse-outline'"
                [color]="item.complete ? 'success' : 'medium'"
                aria-hidden="true"
              />
              <ion-label>
                <h3>{{ item.step.title }}</h3>
                <p>
                  {{ item.done }}/{{ item.step.count }} photos
                  @if (item.attempts > item.done) {
                    · {{ item.attempts - item.done }} tidak memenuhi requirement
                  }
                </p>
              </ion-label>
            </ion-item>
          }
        </ion-list>

        @if (report().valid > 0) {
          <ion-card>
            <ion-card-header>
              <ion-card-title>Session Result</ion-card-title>
              <ion-card-subtitle>
                Detection sesuai Expected Result: {{ report().asExpected }}/{{ report().valid }} ({{ formatRate(report().rate) }})
              </ion-card-subtitle>
            </ion-card-header>
            <ion-card-content>
              @if (report().worst; as worst) {
                @if (worst.rate != null && worst.rate < 1) {
                  <p class="worst">
                    Weakest Step: <strong>{{ worst.step.title }}</strong> — hanya {{ formatRate(worst.rate) }} yang sesuai Expected
                    Result.
                  </p>
                }
              }
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Step</th>
                      <th>Match</th>
                      <th>Avg Score</th>
                      <th>Brightness</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of report().steps; track row.step.id) {
                      <tr>
                        <td>{{ row.step.title }}</td>
                        <td [class.bad]="row.rate != null && row.rate < 1">
                          {{ row.valid ? row.asExpected + '/' + row.valid : '—' }}
                        </td>
                        <td>{{ formatScore(row.meanScore) }}</td>
                        <td>{{ row.meanFaceBrightness == null ? '—' : (row.meanFaceBrightness | number: '1.0-0') }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <ion-button expand="block" fill="outline" [routerLink]="['/history']" [queryParams]="{ session: session()?.id }">
                Review Session Photos
              </ion-button>
            </ion-card-content>
          </ion-card>
        }
      } @else {
        <p class="ion-text-center">Test category tidak ditemukan.</p>
      }
    </ion-content>
  `,
  styles: `
    .risk {
      color: var(--ion-color-medium);
      margin: 0 4px 8px;
    }
    .session {
      --padding-start: 4px;
    }
    .title-row {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .title-row ion-icon {
      font-size: 2.2rem;
      color: var(--ion-color-primary);
      flex: none;
    }
    .instruction {
      font-size: 1.05rem;
      color: var(--ion-text-color);
    }
    ul {
      padding-left: 20px;
      margin: 8px 0;
    }
    .dots {
      display: flex;
      gap: 8px;
      margin: 16px 0 8px;
    }
    .dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2px solid var(--ion-color-primary);
    }
    .dot.filled {
      background: var(--ion-color-primary);
    }
    .source-note {
      font-size: 0.8rem;
      color: var(--ion-color-medium);
      margin-top: 4px;
    }
    .complete {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .complete ion-icon {
      font-size: 2rem;
      flex: none;
    }
    ion-item.selected {
      --background: var(--ion-color-light);
    }
    .worst {
      color: var(--ion-color-danger);
    }
    .table-wrap {
      overflow-x: auto;
      margin: 8px 0 12px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
    }
    th,
    td {
      text-align: left;
      padding: 6px 4px;
      border-bottom: 1px solid var(--ion-color-light-shade);
    }
    td.bad {
      color: var(--ion-color-danger);
      font-weight: 600;
    }
  `,
})
export class PlanRunPage {
  private readonly store = inject(TestStore);
  private readonly sessions = inject(SessionStore);
  private readonly tester = inject(LivenessTester);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);

  protected readonly formatRate = formatRate;
  protected readonly formatScore = formatScore;

  /** Bound from the `:planId` route parameter. */
  readonly planId = input.required<string>();

  protected readonly plan = computed(() => findPlan(this.planId()));
  protected readonly session = computed(() => this.sessions.current(this.planId()));
  private readonly sessionRecords = computed(() => {
    const id = this.session()?.id;
    return id ? this.store.records().filter((r) => r.plan?.sessionId === id) : [];
  });

  protected readonly progress = computed(() => {
    const plan = this.plan();
    return plan ? stepProgress(plan, this.sessionRecords()) : [];
  });
  protected readonly totals = computed(() => progressTotals(this.progress()));
  protected readonly allComplete = computed(() => this.progress().length > 0 && this.progress().every((p) => p.complete));
  protected readonly report = computed(() => {
    const plan = this.plan();
    return plan ? planReport(plan, this.sessionRecords()) : { steps: [], valid: 0, asExpected: 0, rate: null, worst: null };
  });

  /**
   * Follows the next unfinished step as photos come in; a manual pick holds
   * until the next capture changes the progress.
   */
  private readonly selectedStepId = linkedSignal<string | null>(() => {
    const progress = this.progress();
    return nextIncomplete(progress)?.step.id ?? progress.at(-1)?.step.id ?? null;
  });
  private readonly manualPick = signal(false);
  protected readonly currentStep = computed(() => {
    if (this.allComplete() && !this.manualPick()) return null;
    return this.plan()?.steps.find((s) => s.id === this.selectedStepId()) ?? null;
  });
  protected readonly currentProgress = computed(() => this.progress().find((p) => p.step.id === this.currentStep()?.id));

  private readonly lastId = signal<string | null>(null);
  protected readonly lastRecord = computed(() => {
    const id = this.lastId();
    return id ? (this.store.records().find((r) => r.id === id) ?? null) : null;
  });

  protected readonly busy = computed(() => this.tester.stage() !== 'idle');
  protected readonly stageText = computed(() => {
    const text = STAGE_TEXT[this.tester.stage()];
    const batch = this.tester.batch();
    return batch && batch.total > 1 ? `${text} (${batch.index}/${batch.total})` : text;
  });

  constructor() {
    registerPlanIcons();
    addIcons({ cameraOutline, checkmarkCircle, ellipseOutline, imagesOutline, refreshOutline, trophyOutline });
    void this.store.load();

    // Opening a plan for the first time starts its first session automatically.
    effect(() => {
      const plan = this.plan();
      if (plan && !untracked(() => this.sessions.current(plan.id))) this.sessions.start(plan.id);
    });
  }

  protected stepNumber(step: TestStep): number {
    return (this.plan()?.steps.indexOf(step) ?? 0) + 1;
  }

  protected expectedText(step: TestStep): string {
    return USER_LABEL_TEXT[step.expected];
  }

  protected conditionLabel(step: TestStep): string | null {
    return conditionText(step.condition);
  }

  protected slots(step: TestStep): boolean[] {
    const done = this.progress().find((p) => p.step.id === step.id)?.done ?? 0;
    return Array.from({ length: step.count }, (_, i) => i < done);
  }

  protected selectStep(stepId: string): void {
    this.selectedStepId.set(stepId);
    this.manualPick.set(true);
  }

  protected updateNote(note: string): void {
    this.sessions.updateNote(this.planId(), note);
  }

  protected capture(step: TestStep): Promise<void> {
    return this.runStep(step, async (context) => {
      const record = await this.tester.capture(context);
      return record ? [record] : [];
    });
  }

  protected upload(step: TestStep): Promise<void> {
    return this.runStep(step, (context) => this.tester.upload(context));
  }

  private async runStep(step: TestStep, action: (context: RunContext) => Promise<TestRecord[]>): Promise<void> {
    const plan = this.plan();
    const session = this.session() ?? (plan ? this.sessions.start(plan.id) : null);
    if (!plan || !session) return;
    try {
      const records = await action({ plan, step, session });
      const last = records.at(-1);
      if (!last) return;
      this.lastId.set(last.id);
      this.manualPick.set(false);
      if (records.length > 1) {
        const missed = records.filter((r) => r.conditionMet === false).length;
        const toast = await this.toasts.create({
          message: `${records.length} photos diproses${missed ? `, ${missed} tidak memenuhi requirement` : ''}. Foto lainnya dapat divalidasi di History.`,
          color: 'medium',
          duration: 3500,
          position: 'top',
        });
        await toast.present();
      }
    } catch (err) {
      const toast = await this.toasts.create({ message: errorMessage(err), color: 'danger', duration: 4000, position: 'top' });
      await toast.present();
    }
  }

  protected async newSession(): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    const alert = await this.alerts.create({
      header: 'Start New Session?',
      message: 'Progress akan dimulai dari nol. Foto dari session sebelumnya tetap tersimpan di History.',
      inputs: [{ name: 'note', type: 'text', placeholder: 'Session Note: subject, HP, attack media', value: this.session()?.note ?? '' }],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Start', role: 'confirm' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{ values?: { note?: string } }>();
    if (role !== 'confirm') return;
    this.sessions.start(plan.id, data?.values?.note ?? '');
    this.lastId.set(null);
    this.manualPick.set(false);
  }
}
