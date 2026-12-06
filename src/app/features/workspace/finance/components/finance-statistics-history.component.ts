import { _IdGenerator } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { SiteSelectComponent, SiteSelectOption } from '@alittlemore.dev/design-system';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import {
  FinanceCurrency,
  FinanceKind,
  FinanceStatisticsHistory,
  FinanceStatisticsPeriod,
} from '../models/finance.model';
import { financeTrend } from '../utils/finance-trend';
import { FinanceChartComponent } from './finance-chart.component';

@Component({
  selector: 'app-finance-statistics-history',
  imports: [FinanceChartComponent, SiteSelectComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './finance-statistics-history.component.html',
  styleUrl: './finance-statistics-history.component.scss',
})
export class FinanceStatisticsHistoryComponent {
  private readonly i18n = inject(I18nService);
  readonly history = input.required<FinanceStatisticsHistory>();
  readonly currency = input.required<FinanceCurrency>();
  readonly period = input.required<FinanceStatisticsPeriod>();
  readonly kind = input.required<FinanceKind>();
  readonly timeZone = input.required<string>();
  readonly categoryInputId = inject(_IdGenerator).getId('finance-history-category-');
  readonly selectedId = signal<string | null>(null);
  readonly breakdown = computed(() => this.history()[this.kind()]);
  readonly options = computed<readonly SiteSelectOption[]>(() =>
    this.breakdown().categories.map((category) => ({
      value: this.optionValue(category.id),
      label: category.name || this.i18n.translate('finance.category.none'),
    })),
  );
  readonly selected = computed(
    () =>
      this.breakdown().categories.find(
        (category) => this.optionValue(category.id) === this.selectedId(),
      ) ?? this.breakdown().categories[0],
  );
  readonly selectedValue = computed(() => {
    const category = this.selected();
    return category ? this.optionValue(category.id) : '';
  });
  readonly totalTitle = computed(() =>
    this.i18n.translate(
      this.kind() === 'income'
        ? 'finance.statistics.history.income'
        : 'finance.statistics.history.expense',
    ),
  );
  readonly categoryTitle = computed(
    () => this.selected()?.name || this.i18n.translate('finance.category.none'),
  );
  readonly totals = computed(() => this.series(this.breakdown().totalAmounts));
  readonly category = computed(() => this.series(this.selected()?.amounts ?? []));

  private optionValue(id: string): string {
    return `category:${id}`;
  }

  private series(amounts: readonly (string | null)[]) {
    const period = this.period();
    const locale = this.i18n.dateLocale();
    const timeZone = this.timeZone();
    const isMonth = period === 'thisMonth';
    const isYear = period === 'thisYear';
    const singleDate = isMonth || isYear || period === 'today';
    const format = new Intl.DateTimeFormat(locale, {
      timeZone,
      ...(isYear
        ? { year: 'numeric' }
        : { year: 'numeric', month: 'short', ...(isMonth ? {} : { day: 'numeric' }) }),
    });
    const short = new Intl.DateTimeFormat(locale, {
      timeZone,
      ...(isYear || period === 'last365Days'
        ? { year: 'numeric' }
        : { month: 'short', ...(isMonth ? {} : { day: 'numeric' }) }),
    });
    const periods = this.history().periods;
    return {
      data: periods.map((point, index) => {
        const start = new Date(point.start);
        const end = new Date(Date.parse(point.end) - 1);
        return {
          id: point.start,
          label: singleDate ? format.format(start) : format.formatRange(start, end),
          axisLabel: short.format(start),
          amount: amounts[index] ?? null,
          inProgress: point.inProgress,
        };
      }),
      trend: financeTrend(
        periods.map((point, index) => {
          const amount = amounts[index];
          return point.complete && amount != null ? Number(amount) : null;
        }),
      ),
    };
  }
}
