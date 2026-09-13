import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IonBadge } from '@ionic/angular';

import { COMPARISON_COLOR, COMPARISON_TEXT, VERDICT_COLOR, VERDICT_TEXT } from '../testing/labels';
import type { Comparison, TestRecord } from '../testing/models';
import { compare } from '../testing/verdict';

@Component({
  selector: 'app-verdict-badge',
  imports: [IonBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-badge [color]="verdictColor()" [attr.aria-label]="'Detection Result: ' + verdictText()">
      Detection: {{ verdictText() }}
    </ion-badge>
    @if (showComparison()) {
      <ion-badge [color]="comparisonColor()">{{ comparisonText() }}</ion-badge>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 4px;
    }
  `,
})
export class VerdictBadge {
  readonly record = input.required<Pick<TestRecord, 'prediction' | 'validation'>>();
  readonly showComparison = input(true);

  protected readonly comparison = computed<Comparison>(() => compare(this.record()));
  protected readonly verdictText = computed(() => VERDICT_TEXT[this.record().prediction.verdict]);
  protected readonly verdictColor = computed(() => VERDICT_COLOR[this.record().prediction.verdict]);
  protected readonly comparisonText = computed(() => COMPARISON_TEXT[this.comparison()]);
  protected readonly comparisonColor = computed(() => COMPARISON_COLOR[this.comparison()]);
}
