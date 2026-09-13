import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';

import { ResultCard } from '../shared/result-card';
import { ValidationPanel } from '../shared/validation-panel';
import { TestStore, errorMessage } from '../testing/test-store';

@Component({
  selector: 'app-detail',
  imports: [IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, ResultCard, ValidationPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/history" text="Back" />
        </ion-buttons>
        <ion-title>Test Detail</ion-title>
        @if (record()) {
          <ion-buttons slot="end">
            <ion-button color="danger" (click)="remove()" aria-label="Delete Test">
              <ion-icon slot="icon-only" name="trash-outline" />
            </ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      @if (record(); as r) {
        <app-result-card [record]="r" />
        <app-validation-panel [record]="r" />
      } @else if (store.ready()) {
        <p class="ion-text-center">Data testing tidak ditemukan.</p>
      }
    </ion-content>
  `,
})
export class DetailPage {
  protected readonly store = inject(TestStore);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  private readonly nav = inject(NavController);

  /** Bound from the `:id` route parameter. */
  readonly id = input.required<string>();

  protected readonly record = computed(() => this.store.records().find((r) => r.id === this.id()) ?? null);

  constructor() {
    addIcons({ trashOutline });
    void this.store.load();
  }

  protected async remove(): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Delete This Test?',
      message: 'Foto dan hasil testing akan dihapus permanen dari device. Sebaiknya export dulu foto yang mengalami False Detection.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Delete', role: 'destructive' },
      ],
    });
    await alert.present();
    if ((await alert.onDidDismiss()).role !== 'destructive') return;

    try {
      await this.store.remove(this.id());
      await this.nav.navigateBack('/history');
    } catch (err) {
      const toast = await this.toasts.create({ message: errorMessage(err), color: 'danger', duration: 4000, position: 'top' });
      await toast.present();
    }
  }
}
