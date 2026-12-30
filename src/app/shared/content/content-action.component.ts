import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

@Component({
  selector: 'app-content-action',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .btn-outline-danger {
      --bs-btn-color: var(--bs-danger-text-emphasis);
    }
    .btn-outline-success {
      --bs-btn-color: var(--bs-success-text-emphasis);
    }
    .btn {
      --bs-btn-border-color: var(--bs-btn-color);
      font-weight: 600;
    }
  `,
  template: `
    @let label = ((restore() ? 'content.restore' : action()) | t) + (name() ? ' · ' + name() : '');
    <button
      type="button"
      class="btn admin-icon-button"
      [class.border-0]="compact()"
      [class.rounded-circle]="compact()"
      [class.btn-outline-danger]="remove() && !restore()"
      [class.btn-outline-success]="!remove() || restore()"
      [attr.aria-label]="label"
      [title]="label"
      [disabled]="disabled()"
      (click)="activate.emit()"
    >
      <span aria-hidden="true">{{ restore() ? '↶' : remove() ? '−' : '+' }}</span>
    </button>
  `,
})
export class ContentActionComponent {
  readonly action = input.required<string>();
  readonly name = input('');
  readonly remove = input(false);
  readonly restore = input<boolean | undefined>(false);
  readonly compact = input(false);
  readonly disabled = input(false);
  readonly activate = output<void>();
}
