import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, listOutline } from 'ionicons/icons';

import { TestStore } from '../testing/test-store';

@Component({
  selector: 'app-tabs',
  imports: [IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="run" href="/run">
          <ion-icon name="camera-outline" aria-hidden="true" />
          <ion-label>Uji</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="history" href="/history">
          <ion-icon name="list-outline" aria-hidden="true" />
          <ion-label>Riwayat</ion-label>
          @if (store.summary().unreviewed > 0) {
            <ion-badge color="warning">{{ store.summary().unreviewed }}</ion-badge>
          }
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {
  protected readonly store = inject(TestStore);

  constructor() {
    addIcons({ cameraOutline, listOutline });
    void this.store.load();
  }
}
