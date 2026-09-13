import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { clipboardOutline, listOutline } from 'ionicons/icons';

import { TestStore } from '../testing/test-store';

@Component({
  selector: 'app-tabs',
  imports: [IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="plans" href="/plans">
          <ion-icon name="clipboard-outline" aria-hidden="true" />
          <ion-label>Test</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="history" href="/history">
          <ion-icon name="list-outline" aria-hidden="true" />
          <ion-label>History</ion-label>
          @if (store.summary().unreviewed > 0) {
            <ion-badge color="warning" [attr.aria-label]="store.summary().unreviewed + ' not reviewed'">
              {{ store.summary().unreviewed }}
            </ion-badge>
          }
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {
  protected readonly store = inject(TestStore);

  constructor() {
    addIcons({ clipboardOutline, listOutline });
    void this.store.load();
  }
}
