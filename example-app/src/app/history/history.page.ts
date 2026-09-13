import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonButton,
  IonButtons,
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
import { shareOutline } from 'ionicons/icons';

import { StoredPhoto } from '../shared/stored-photo';
import { VerdictBadge } from '../shared/verdict-badge';
import { USER_LABEL_TEXT } from '../testing/labels';
import { SETUP_TEXT, type Comparison } from '../testing/models';
import { ResultExporter } from '../testing/result-exporter';
import { TestStore, errorMessage } from '../testing/test-store';
import { compare } from '../testing/verdict';

type Filter = 'all' | Comparison;

const FILTER_TEXT: Record<Filter, string> = {
  all: 'Semua',
  unreviewed: 'Belum review',
  mismatch: 'Salah deteksi',
  match: 'Benar',
};

@Component({
  selector: 'app-history',
  imports: [
    DatePipe,
    RouterLink,
    IonButton,
    IonButtons,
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
        <ion-title>Riwayat uji</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="export()" [disabled]="filtered().length === 0 || exporting()" aria-label="Ekspor">
            <ion-icon slot="icon-only" name="share-outline" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
      <ion-toolbar>
        <ion-segment [scrollable]="true" [value]="filter()" (ionChange)="setFilter($event.detail.value)" aria-label="Filter riwayat">
          @for (option of filters; track option) {
            <ion-segment-button [value]="option">
              <ion-label>{{ filterText[option] }} ({{ counts()[option] }})</ion-label>
            </ion-segment-button>
          }
        </ion-segment>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      @if (store.summary().total > 0) {
        <p class="summary ion-padding-horizontal">
          AI: {{ store.summary().real }} real · {{ store.summary().spoof }} spoofing · {{ store.summary().undetermined }} tidak
          terdeteksi. Dari {{ reviewed() }} yang direview, {{ store.summary().mismatch }} salah deteksi ({{ mismatchRate() }}).
        </p>
      }

      <ion-list>
        @for (record of filtered(); track record.id) {
          <ion-item [routerLink]="['/history', record.id]" [detail]="true">
            <app-stored-photo slot="start" [record]="record" [thumb]="true" />
            <ion-label>
              <app-verdict-badge [record]="record" />
              <p>{{ setupText[record.scenario.setup] }} · {{ record.scenario.lighting }}</p>
              <p>
                User: {{ record.validation ? userLabelText[record.validation.label] : '—' }}
              </p>
            </ion-label>
            <ion-note slot="end">{{ record.capturedAt | date: 'dd/MM HH:mm' }}</ion-note>
          </ion-item>
        } @empty {
          <p class="empty ion-padding">
            @if (store.summary().total === 0) {
              Belum ada uji. Buka tab Uji untuk mulai.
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
    app-verdict-badge {
      margin-bottom: 4px;
    }
  `,
})
export class HistoryPage {
  protected readonly store = inject(TestStore);
  private readonly exporter = inject(ResultExporter);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);

  protected readonly filters: Filter[] = ['all', 'unreviewed', 'mismatch', 'match'];
  protected readonly filterText = FILTER_TEXT;
  protected readonly setupText = SETUP_TEXT;
  protected readonly userLabelText = USER_LABEL_TEXT;

  protected readonly filter = signal<Filter>('all');
  protected readonly exporting = signal(false);

  protected readonly filtered = computed(() => {
    const filter = this.filter();
    const records = this.store.records();
    return filter === 'all' ? records : records.filter((r) => compare(r) === filter);
  });

  protected readonly counts = computed(() => {
    const s = this.store.summary();
    return { all: s.total, unreviewed: s.unreviewed, mismatch: s.mismatch, match: s.match } satisfies Record<Filter, number>;
  });

  protected readonly reviewed = computed(() => this.store.summary().match + this.store.summary().mismatch);
  protected readonly mismatchRate = computed(() => {
    const reviewed = this.reviewed();
    return reviewed ? `${((this.store.summary().mismatch / reviewed) * 100).toFixed(1)}%` : '—';
  });

  constructor() {
    addIcons({ shareOutline });
  }

  protected setFilter(value: unknown): void {
    if (this.filters.includes(value as Filter)) this.filter.set(value as Filter);
  }

  protected async export(): Promise<void> {
    const records = this.filtered();
    const alert = await this.alerts.create({
      header: 'Ekspor hasil uji',
      message: `${records.length} data (${FILTER_TEXT[this.filter()]}) beserta fotonya akan dibagikan. Foto wajah adalah data pribadi — kirim hanya ke pihak yang berwenang.`,
      buttons: [
        { text: 'Batal', role: 'cancel' },
        { text: 'Ekspor', role: 'confirm' },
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
