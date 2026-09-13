import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonButton,
  IonButtons,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonRouterLink,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeCircle, shareOutline } from 'ionicons/icons';

import { StoredPhoto } from '../shared/stored-photo';
import { VerdictBadge } from '../shared/verdict-badge';
import { LIGHTING_TEXT, USER_LABEL_TEXT } from '../testing/labels';
import { SETUP_TEXT, type Comparison, type TestRecord } from '../testing/models';
import { ResultExporter } from '../testing/result-exporter';
import { TestStore, errorMessage } from '../testing/test-store';
import { findPlan, findStep } from '../testing/test-plans';
import { compare } from '../testing/verdict';

type Filter = 'all' | Comparison;

const FILTER_TEXT: Record<Filter, string> = {
  all: 'All',
  unreviewed: 'Not Reviewed',
  mismatch: 'False Detection',
  match: 'Correct',
};

@Component({
  selector: 'app-history',
  imports: [
    DatePipe,
    RouterLink,
    IonButton,
    IonButtons,
    IonChip,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonNote,
    IonRouterLink,
    IonSegment,
    IonSegmentButton,
    IonTitle,
    IonToolbar,
    StoredPhoto,
    VerdictBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Test History</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="export()" [disabled]="filtered().length === 0 || exporting()" aria-label="Export Test Results">
            <ion-icon slot="icon-only" name="share-outline" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
      <ion-toolbar>
        <ion-segment [scrollable]="true" [value]="filter()" (ionChange)="setFilter($event.detail.value)" aria-label="History filter">
          @for (option of filters; track option) {
            <ion-segment-button [value]="option">
              <ion-label>{{ filterText[option] }} ({{ counts()[option] }})</ion-label>
            </ion-segment-button>
          }
        </ion-segment>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      @if (session()) {
        <div class="ion-padding-horizontal session-filter">
          <ion-chip [routerLink]="['/history']" [queryParams]="{}" aria-label="Clear session filter">
            <ion-label>Session {{ session() }}</ion-label>
            <ion-icon name="close-circle" />
          </ion-chip>
        </div>
      }

      @if (scoped().length > 0) {
        <p class="summary ion-padding-horizontal">
          Detection: {{ stats().real }} Real · {{ stats().spoof }} Spoofing · {{ stats().undetermined }} Undetermined. Dari
          {{ stats().reviewed }} data yang sudah direview, {{ stats().mismatch }} False Detection ({{ mismatchRate() }}).
        </p>
      }

      <ion-list>
        @for (record of filtered(); track record.id) {
          <ion-item [routerLink]="['/history', record.id]" [detail]="true">
            <app-stored-photo slot="start" [record]="record" [thumb]="true" />
            <ion-label>
              <app-verdict-badge [record]="record" />
              <p>{{ context(record) }}</p>
              <p>User Validation: {{ record.validation ? userLabelText[record.validation.label] : '—' }}</p>
            </ion-label>
            <ion-note slot="end">{{ record.capturedAt | date: 'dd/MM HH:mm' }}</ion-note>
          </ion-item>
        } @empty {
          <p class="empty ion-padding">
            @if (scoped().length === 0) {
              Belum ada data testing. Buka tab Test untuk memulai.
            } @else {
              Tidak ada data untuk filter ini.
            }
          </p>
        }
      </ion-list>
    </ion-content>
  `,
  styles: `
    .summary {
      color: var(--ion-color-medium);
      font-size: 0.9rem;
    }
    .empty {
      text-align: center;
      color: var(--ion-color-medium);
    }
    .session-filter {
      padding-top: 8px;
    }
    app-verdict-badge {
      margin-bottom: 4px;
    }
  `,
})
export class HistoryPage {
  private readonly store = inject(TestStore);
  private readonly exporter = inject(ResultExporter);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);

  /** Optional `?session=` query parameter, set from a plan's result card. */
  readonly session = input<string | undefined>();

  protected readonly filters: Filter[] = ['all', 'unreviewed', 'mismatch', 'match'];
  protected readonly filterText = FILTER_TEXT;
  protected readonly userLabelText = USER_LABEL_TEXT;

  protected readonly filter = signal<Filter>('all');
  protected readonly exporting = signal(false);

  protected readonly scoped = computed(() => {
    const session = this.session();
    const records = this.store.records();
    return session ? records.filter((r) => r.plan?.sessionId === session) : records;
  });

  protected readonly filtered = computed(() => {
    const filter = this.filter();
    return filter === 'all' ? this.scoped() : this.scoped().filter((r) => compare(r) === filter);
  });

  protected readonly stats = computed(() => {
    const s = { real: 0, spoof: 0, undetermined: 0, unreviewed: 0, match: 0, mismatch: 0, reviewed: 0 };
    for (const r of this.scoped()) {
      s[r.prediction.verdict]++;
      s[compare(r)]++;
    }
    s.reviewed = s.match + s.mismatch;
    return s;
  });

  protected readonly counts = computed(() => {
    const s = this.stats();
    return { all: this.scoped().length, unreviewed: s.unreviewed, mismatch: s.mismatch, match: s.match } satisfies Record<Filter, number>;
  });

  protected readonly mismatchRate = computed(() => {
    const { reviewed, mismatch } = this.stats();
    return reviewed ? `${((mismatch / reviewed) * 100).toFixed(1)}%` : '—';
  });

  constructor() {
    addIcons({ closeCircle, shareOutline });
    void this.store.load();
  }

  protected context(record: TestRecord): string {
    const plan = findPlan(record.plan?.planId);
    const step = findStep(plan, record.plan?.stepId);
    const gallery = record.source === 'gallery' ? ' · gallery' : '';
    if (plan && step) {
      const missed = record.conditionMet === false ? ' · requirement tidak terpenuhi' : '';
      return `${plan.title} › ${step.title}${missed}${gallery}`;
    }
    return `${SETUP_TEXT[record.scenario.setup]} · ${LIGHTING_TEXT[record.scenario.lighting] ?? record.scenario.lighting}${gallery}`;
  }

  protected setFilter(value: unknown): void {
    if (this.filters.includes(value as Filter)) this.filter.set(value as Filter);
  }

  protected async export(): Promise<void> {
    const records = this.filtered();
    const alert = await this.alerts.create({
      header: 'Export Test Results',
      message: `${records.length} data (${FILTER_TEXT[this.filter()]}) beserta fotonya akan dibagikan. Foto wajah termasuk data pribadi — kirim hanya ke pihak yang berwenang.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Export', role: 'confirm' },
      ],
    });
    await alert.present();
    if ((await alert.onDidDismiss()).role !== 'confirm') return;

    this.exporting.set(true);
    try {
      await this.exporter.export(records);
    } catch (err) {
      const toast = await this.toasts.create({ message: errorMessage(err), color: 'danger', duration: 4000, position: 'top' });
      await toast.present();
    } finally {
      this.exporting.set(false);
    }
  }
}
