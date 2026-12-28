import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AccountSettingsService } from '../../../../core/auth/account-settings.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { Recipe } from './recipe.model';

@Component({
  selector: 'app-recipe-history',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (entries(); as events) {
      @if (events.length) {
        <details class="border-top pt-3">
          <summary class="fw-semibold">
            {{ 'recipes.history' | t }}
            <span class="small text-body-secondary ms-1">{{ events.length }}</span>
            <span class="latest small fw-normal text-body-secondary">
              {{ 'recipes.' + events[0].action | t }} · {{ events[0].date }}
            </span>
          </summary>
          <ul class="list-unstyled small mt-3 mb-0">
            @for (event of events; track event.revision) {
              <li class="ps-4 position-relative">
                <div class="d-flex align-items-baseline flex-wrap gap-1 column-gap-3">
                  <strong>{{ 'recipes.' + event.action | t }}</strong>
                  <span class="small text-body-secondary">{{
                    'recipes.version' | t: { number: event.revision }
                  }}</span>
                </div>
                <div class="d-flex gap-1 column-gap-3 flex-wrap text-body-secondary">
                  <span class="text-break">{{ event.actor }}</span>
                  <time [attr.datetime]="event.occurredAt">{{ event.date }}</time>
                </div>
                @if (event.changes.length) {
                  <div class="d-flex gap-1 flex-wrap mt-2">
                    <span class="py-1 me-1 text-body-secondary">{{ 'recipes.changed' | t }}</span>
                    @for (field of event.changes; track field) {
                      <span class="field px-2 py-1 rounded">{{ field }}</span>
                    }
                  </div>
                }
              </li>
            }
          </ul>
        </details>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    summary {
      cursor: pointer;
      padding-block: 0.25rem;
    }
    summary:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: 0.25rem;
    }
    .latest {
      display: block;
      margin: 0.25rem 0 0 1.1rem;
    }
    [open] .latest {
      display: none;
    }
    li:not(:last-child) {
      padding-bottom: 1.25rem;
    }
    li:not(:last-child)::before {
      content: '';
      position: absolute;
      left: 0.4rem;
      top: 0.7rem;
      height: 100%;
      border-left: 1px solid var(--border-color-solid);
    }
    li::after {
      content: '';
      position: absolute;
      left: 0.1rem;
      top: 0.4rem;
      width: 0.65rem;
      height: 0.65rem;
      border-radius: 50%;
      border: 2px solid var(--bs-secondary-color);
      background: var(--bs-body-bg);
    }
    li:first-child::after {
      border-color: var(--accent-color);
      background: var(--accent-color);
    }
    .field {
      background: var(--accent-soft-color);
      color: var(--link-readable-color);
    }
  `,
})
export class RecipeHistoryComponent {
  private readonly i18n = inject(I18nService);
  private readonly settings = inject(AccountSettingsService);
  readonly events = input.required<Recipe['history']>();
  readonly entries = computed(() => {
    if (!this.events().length) return [];
    const formatter = new Intl.DateTimeFormat(this.i18n.dateLocale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.settings.timeZone(),
    });
    const labels: Record<string, string> = {
      title: 'name',
      minutes: 'time',
      pieces: 'yield',
      weightGrams: 'weight',
    };
    return this.events().map((event) => ({
      ...event,
      date: formatter.format(new Date(event.occurredAt)),
      changes: event.changedFields.map((field) =>
        this.i18n.translate('recipes.' + (labels[field] ?? field)),
      ),
    }));
  });
}
