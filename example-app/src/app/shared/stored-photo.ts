import { ChangeDetectionStrategy, Component, inject, input, resource } from '@angular/core';
import { IonSpinner } from '@ionic/angular';

import type { TestRecord } from '../testing/models';
import { TestStore } from '../testing/test-store';

@Component({
  selector: 'app-stored-photo',
  imports: [IonSpinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.thumb]': 'thumb()' },
  template: `
    @if (src.value(); as url) {
      <img [src]="url" [alt]="alt()" />
    } @else if (src.error()) {
      <span class="missing">Foto tidak ditemukan</span>
    } @else {
      <ion-spinner name="crescent" />
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: center;
      background: #000;
      border-radius: 8px;
      overflow: hidden;
      min-height: 200px;
    }
    :host(.thumb) {
      width: 56px;
      height: 56px;
      min-height: 0;
      border-radius: 6px;
    }
    img {
      display: block;
      width: 100%;
      max-height: 60vh;
      object-fit: contain;
    }
    :host(.thumb) img {
      height: 100%;
      object-fit: cover;
    }
    .missing {
      color: #bbb;
      font-size: 0.8rem;
      padding: 8px;
      text-align: center;
    }
    ion-spinner {
      color: #bbb;
    }
  `,
})
export class StoredPhoto {
  private readonly store = inject(TestStore);

  readonly record = input.required<Pick<TestRecord, 'id' | 'photoPath'>>();
  readonly thumb = input(false);
  readonly alt = input('Foto hasil uji');

  protected readonly src = resource({
    params: () => this.record(),
    loader: ({ params }) => this.store.photoSrc(params),
  });
}
