import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonAccordion,
  IonAccordionGroup,
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonRouterLink,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, warningOutline } from 'ionicons/icons';

import { ResultCard } from '../shared/result-card';
import { ValidationPanel } from '../shared/validation-panel';
import { LivenessTester } from '../testing/liveness-tester';
import { LIGHTING, SETUPS, SETUP_TEXT, type Lighting, type Setup } from '../testing/models';
import { SettingsStore } from '../testing/settings-store';
import { TestStore, errorMessage } from '../testing/test-store';

const STAGE_TEXT = {
  idle: 'Ambil foto & uji',
  camera: 'Membuka kamera…',
  saving: 'Menyimpan foto…',
  detecting: 'Mendeteksi…',
} as const;

@Component({
  selector: 'app-run',
  imports: [
    RouterLink,
    IonAccordion,
    IonAccordionGroup,
    IonButton,
    IonCard,
    IonCardContent,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonRouterLink,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    IonTitle,
    IonToggle,
    IonToolbar,
    ResultCard,
    ValidationPanel,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Uji Liveness</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      @if (tester.availability(); as availability) {
        @if (!availability.available) {
          <ion-card color="warning">
            <ion-card-content>
              <ion-icon name="warning-outline" aria-hidden="true" />
              <p><strong>Model tidak tersedia.</strong> {{ availability.message }}</p>
              <p>Foto tetap disimpan, hasilnya tercatat "Tidak terdeteksi".</p>
            </ion-card-content>
          </ion-card>
        }
      }
      @if (store.loadError(); as loadError) {
        <ion-card color="danger">
          <ion-card-content>{{ loadError }}</ion-card-content>
        </ion-card>
      }

      <ion-list lines="full">
        <ion-item>
          <ion-select
            label="Skenario"
            interface="action-sheet"
            [value]="prefs.scenario().setup"
            (ionChange)="setSetup($event.detail.value)"
          >
            @for (setup of setups; track setup) {
              <ion-select-option [value]="setup">{{ setupText[setup] }}</ion-select-option>
            }
          </ion-select>
        </ion-item>
        <ion-item lines="none">
          <ion-label>Cahaya</ion-label>
        </ion-item>
        <ion-segment
          [scrollable]="true"
          [value]="prefs.scenario().lighting"
          (ionChange)="setLighting($event.detail.value)"
          aria-label="Kondisi cahaya"
        >
          @for (lighting of lightings; track lighting) {
            <ion-segment-button [value]="lighting">
              <ion-label>{{ lighting }}</ion-label>
            </ion-segment-button>
          }
        </ion-segment>
        <ion-item>
          <ion-input
            label="Catatan skenario"
            labelPlacement="stacked"
            placeholder="mis. lampu neon gudang, HP Samsung A15"
            [value]="prefs.scenario().note"
            (ionInput)="prefs.updateScenario({ note: $event.detail.value ?? '' })"
          />
        </ion-item>
      </ion-list>

      <ion-accordion-group>
        <ion-accordion value="settings">
          <ion-item slot="header">
            <ion-label>Setelan deteksi</ion-label>
          </ion-item>
          <ion-list slot="content" lines="full">
            <ion-item>
              <ion-input
                label="Threshold"
                type="number"
                inputmode="decimal"
                min="0"
                max="1"
                step="0.01"
                [value]="prefs.settings().threshold"
                (ionChange)="setNumber('threshold', $event.detail.value)"
              />
            </ion-item>
            <ion-item>
              <ion-input
                label="Laplacian threshold (0 = mati)"
                type="number"
                inputmode="numeric"
                min="0"
                step="1"
                [value]="prefs.settings().laplacianThreshold"
                (ionChange)="setNumber('laplacianThreshold', $event.detail.value)"
              />
            </ion-item>
            <ion-item>
              <ion-toggle
                [checked]="prefs.settings().rejectMultipleFaces"
                (ionChange)="prefs.updateSettings({ rejectMultipleFaces: $event.detail.checked })"
              >
                Tolak jika lebih dari satu wajah
              </ion-toggle>
            </ion-item>
            <ion-item lines="none">
              <ion-label>Kamera</ion-label>
            </ion-item>
            <ion-segment
              [value]="prefs.settings().cameraDirection"
              (ionChange)="setDirection($event.detail.value)"
              aria-label="Arah kamera"
            >
              <ion-segment-button value="front"><ion-label>Depan</ion-label></ion-segment-button>
              <ion-segment-button value="rear"><ion-label>Belakang</ion-label></ion-segment-button>
            </ion-segment>
            <ion-item lines="none">
              <ion-label class="ion-text-wrap"><p>Di Android arah kamera dipilih langsung di aplikasi kamera.</p></ion-label>
            </ion-item>
          </ion-list>
        </ion-accordion>
      </ion-accordion-group>

      <ion-button expand="block" size="large" class="run" (click)="run()" [disabled]="busy()">
        @if (busy()) {
          <ion-spinner name="crescent" slot="start" />
        } @else {
          <ion-icon name="camera-outline" slot="start" aria-hidden="true" />
        }
        {{ stageText() }}
      </ion-button>

      <p class="session">
        {{ store.summary().total }} uji tersimpan · {{ store.summary().unreviewed }} belum direview ·
        {{ store.summary().mismatch }} salah deteksi
      </p>

      @if (last(); as record) {
        <app-result-card [record]="record" />
        <app-validation-panel [record]="record" />
        <ion-button expand="block" fill="clear" [routerLink]="['/history', record.id]">Buka detail</ion-button>
      }
    </ion-content>
  `,
  styles: `
    ion-segment {
      margin: 4px 16px 12px;
      width: auto;
    }
    ion-accordion-group {
      margin-top: 12px;
    }
    .run {
      margin-top: 20px;
    }
    .session {
      text-align: center;
      color: var(--ion-color-medium);
      font-size: 0.9rem;
    }
  `,
})
export class RunPage {
  protected readonly tester = inject(LivenessTester);
  protected readonly store = inject(TestStore);
  protected readonly prefs = inject(SettingsStore);
  private readonly toasts = inject(ToastController);

  protected readonly setups = SETUPS;
  protected readonly setupText = SETUP_TEXT;
  protected readonly lightings = LIGHTING;

  private readonly lastId = signal<string | null>(null);
  protected readonly last = computed(() => {
    const id = this.lastId();
    return id ? (this.store.records().find((r) => r.id === id) ?? null) : null;
  });
  protected readonly busy = computed(() => this.tester.stage() !== 'idle');
  protected readonly stageText = computed(() => STAGE_TEXT[this.tester.stage()]);

  constructor() {
    addIcons({ cameraOutline, warningOutline });
    void this.tester.checkAvailability();
  }

  protected async run(): Promise<void> {
    try {
      const record = await this.tester.run();
      if (record) this.lastId.set(record.id);
    } catch (err) {
      const toast = await this.toasts.create({ message: errorMessage(err), color: 'danger', duration: 4000, position: 'top' });
      await toast.present();
    }
  }

  protected setSetup(value: unknown): void {
    if (SETUPS.includes(value as Setup)) this.prefs.updateScenario({ setup: value as Setup });
  }

  protected setLighting(value: unknown): void {
    if (LIGHTING.includes(value as Lighting)) this.prefs.updateScenario({ lighting: value as Lighting });
  }

  protected setDirection(value: unknown): void {
    if (value === 'front' || value === 'rear') this.prefs.updateSettings({ cameraDirection: value });
  }

  protected setNumber(key: 'threshold' | 'laplacianThreshold', raw: string | number | null | undefined): void {
    const value = Number(raw);
    if (raw === '' || raw == null || !Number.isFinite(value) || value < 0) return;
    if (key === 'threshold' && value > 1) return;
    this.prefs.updateSettings({ [key]: key === 'laplacianThreshold' ? Math.round(value) : value });
  }
}
