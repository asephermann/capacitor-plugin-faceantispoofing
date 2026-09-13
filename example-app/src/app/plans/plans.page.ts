import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonBadge,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonProgressBar,
  IonRouterLink,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { LivenessTester } from '../testing/liveness-tester';
import { USER_LABEL_TEXT, formatRate } from '../testing/labels';
import { planReport, progressTotals, stepProgress } from '../testing/plan-progress';
import { SessionStore } from '../testing/session-store';
import { TestStore } from '../testing/test-store';
import { TEST_PLANS, type TestPlan } from '../testing/test-plans';
import { registerPlanIcons } from './plan-icons';

@Component({
  selector: 'app-plans',
  imports: [
    RouterLink,
    IonBadge,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardSubtitle,
    IonCardTitle,
    IonContent,
    IonHeader,
    IonIcon,
    IonProgressBar,
    IonRouterLink,
    IonTitle,
    IonToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Select Test Category</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      @if (tester.availability(); as availability) {
        @if (!availability.available) {
          <ion-card color="warning">
            <ion-card-content>
              <p><strong>Model Unavailable.</strong> {{ availability.message }}</p>
              <p>Foto tetap disimpan, namun Detection Result akan tercatat sebagai Undetermined.</p>
            </ion-card-content>
          </ion-card>
        }
      }

      <p class="intro">
        Pilih kategori pengujian yang ingin dilakukan. Aplikasi akan memandu foto yang perlu diambil, dan konfigurasi detection sudah
        diatur untuk setiap kategori.
      </p>

      @for (item of cards(); track item.plan.id) {
        <ion-card button [routerLink]="['/plans', item.plan.id]">
          <ion-card-header>
            <div class="title-row">
              <ion-icon [name]="item.plan.icon" aria-hidden="true" />
              <div>
                <ion-card-title>{{ item.plan.title }}</ion-card-title>
                <ion-card-subtitle>{{ item.plan.steps.length }} steps · {{ item.total }} photos</ion-card-subtitle>
              </div>
            </div>
          </ion-card-header>
          <ion-card-content>
            <p>{{ item.plan.summary }}</p>
            <div class="badges">
              @for (expected of item.expected; track expected) {
                <ion-badge color="light">Expected Result: {{ expected }}</ion-badge>
              }
              @if (item.rate != null) {
                <ion-badge [color]="item.rate >= 0.9 ? 'success' : item.rate >= 0.6 ? 'warning' : 'danger'">
                  Detection Match {{ formatRate(item.rate) }}
                </ion-badge>
              }
            </div>
            @if (item.done > 0) {
              <ion-progress-bar [value]="item.done / item.total" />
              <p class="progress">{{ item.done }} / {{ item.total }} photos di session ini</p>
            }
          </ion-card-content>
        </ion-card>
      }
    </ion-content>
  `,
  styles: `
    .intro {
      color: var(--ion-color-medium);
      margin: 0 4px 8px;
    }
    .title-row {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .title-row ion-icon {
      font-size: 2rem;
      color: var(--ion-color-primary);
      flex: none;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-top: 8px;
    }
    ion-progress-bar {
      margin-top: 12px;
    }
    .progress {
      margin-top: 4px;
      font-size: 0.85rem;
    }
  `,
})
export class PlansPage {
  protected readonly tester = inject(LivenessTester);
  private readonly store = inject(TestStore);
  private readonly sessions = inject(SessionStore);
  protected readonly formatRate = formatRate;

  protected readonly cards = computed(() =>
    TEST_PLANS.map((plan: TestPlan) => {
      const session = this.sessions.current(plan.id);
      const records = session ? this.store.records().filter((r) => r.plan?.sessionId === session.id) : [];
      const { done, total } = progressTotals(stepProgress(plan, records));
      return {
        plan,
        done,
        total,
        rate: planReport(plan, records).rate,
        expected: [...new Set(plan.steps.map((s) => USER_LABEL_TEXT[s.expected]))],
      };
    }),
  );

  constructor() {
    registerPlanIcons();
    void this.store.load();
    void this.tester.checkAvailability();
  }
}
