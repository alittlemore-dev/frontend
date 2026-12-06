import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SiteSelectComponent } from '@alittlemore.dev/design-system';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { FinanceChartComponent } from '../components/finance-chart.component';
import { FINANCE_TEST_STATISTICS as STATISTICS } from '../testing/finance-fixtures';
import { FinanceStatisticsReportComponent } from './finance-statistics-report.component';

describe('FinanceStatisticsReportComponent', () => {
  afterEach(() => jest.restoreAllMocks());
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [FinanceStatisticsReportComponent],
      providers: [provideI18nTesting({ 'finance.category.none': 'Без категории' })],
    }),
  );

  it('shows all budget charts and tables with the projected currency and saved-rate date', () => {
    const fixture = TestBed.createComponent(FinanceStatisticsReportComponent);
    fixture.componentRef.setInput('timeZone', 'UTC');
    fixture.componentRef.setInput('statistics', {
      ...STATISTICS,
      currency: 'AMD',
      monthly: { ...STATISTICS.monthly, currency: 'AMD' },
    });
    fixture.componentRef.setInput('tab', 'summary');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('app-finance-budget-column')).toHaveLength(2);
    expect(root.querySelectorAll('app-finance-chart')).toHaveLength(10);
    expect(root.querySelector('input')).toBeNull();
    expect(root.textContent).toContain('֏');
    expect(root.textContent).not.toContain('USD');
    expect(root.textContent).toContain('finance.statistics.budgetRate');
    expect(root.textContent).toContain('2026');
  });

  it('uses the exact uncategorized amount supplied by the API in the budget', () => {
    const fixture = TestBed.createComponent(FinanceStatisticsReportComponent);
    fixture.componentRef.setInput('timeZone', 'UTC');
    fixture.componentRef.setInput('statistics', { ...STATISTICS, uncategorizedIncome: '5.25' });
    fixture.componentRef.setInput('tab', 'summary');
    fixture.detectChanges();
    const rows = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('app-finance-budget-column tr'),
    );
    const uncategorized = rows.find((row) => row.textContent?.includes('Без категории'));
    expect(uncategorized?.textContent).toContain('5,25');
    expect(uncategorized?.querySelector('button')).toBeNull();
  });

  it('labels UTC timeline buckets in the selected display zone and keeps their values', () => {
    const fixture = TestBed.createComponent(FinanceStatisticsReportComponent);
    fixture.componentRef.setInput('timeZone', 'Asia/Yerevan');
    fixture.componentRef.setInput('statistics', {
      ...STATISTICS,
      window: { ...STATISTICS.window, granularity: 'hour' },
      income: {
        ...STATISTICS.income,
        timeline: [
          {
            start: '2026-09-30T23:00:00Z',
            end: '2026-10-01T00:00:00Z',
            amount: '10',
          },
        ],
      },
    });
    fixture.componentRef.setInput('tab', 'income');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('03:00');
    fixture.componentRef.setInput('timeZone', 'Pacific/Honolulu');
    fixture.detectChanges();
    expect(root.textContent).toContain('13:00');
    expect(root.textContent).toContain('10');
  });

  it.each(['income', 'expense'] as const)(
    'switches the %s category history locally and excludes the current amount from its trend',
    (kind) => {
      const fixture = TestBed.createComponent(FinanceStatisticsReportComponent);
      fixture.componentRef.setInput('timeZone', 'UTC');
      const breakdown = {
        totalAmounts: ['30', '50', '20', '999'],
        categories: [
          { id: 'food', name: 'Food', amounts: ['10', '40', '20', '999'] },
          { id: 'transport', name: 'Transport', amounts: ['20', '10', '0', '0'] },
        ],
      };
      fixture.componentRef.setInput('statistics', {
        ...STATISTICS,
        history: {
          periods: [1, 2, 3, 4].map((month) => ({
            start: `2026-0${month}-01T00:00:00Z`,
            end: `2026-0${month + 1}-01T00:00:00Z`,
            inProgress: month === 4,
            complete: month !== 4,
          })),
          income: breakdown,
          expense: breakdown,
        },
      });
      fixture.componentRef.setInput('tab', kind);
      fixture.detectChanges();

      const history = fixture.debugElement.query(By.css('app-finance-statistics-history'));
      const chart = history.queryAll(By.directive(FinanceChartComponent))[1];
      const select = history.query(By.directive(SiteSelectComponent));
      const rowValues = () =>
        Array.from((chart.nativeElement as HTMLElement).querySelectorAll('td'), (cell) =>
          cell.textContent?.trim(),
        );
      expect(chart.nativeElement.textContent).toContain('Food');
      expect(rowValues().at(-1)).toMatch(/999/);
      expect(chart.nativeElement.textContent).toContain('finance.statistics.history.inProgress');
      const initialTrend = (chart.componentInstance as FinanceChartComponent).trend()!;
      expect(initialTrend[1].index).toBe(2);
      expect(initialTrend[1].amount - initialTrend[0].amount).toBeCloseTo(10);
      expect((chart.nativeElement as HTMLElement).querySelector('polyline')).not.toBeNull();

      (select.componentInstance as SiteSelectComponent).valueChange.emit('category:transport');
      fixture.detectChanges();
      expect(chart.nativeElement.textContent).toContain('Transport');
      expect(rowValues().at(-1)).toMatch(/0/);
      expect((chart.componentInstance as FinanceChartComponent).trend()?.[1].amount).toBe(0);
    },
  );

  it.each(['income', 'expense'] as const)(
    'shows past and current day rows for %s while preserving future buckets in the chart',
    (kind) => {
      jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-10-07T22:00:00Z').getTime());
      const fixture = TestBed.createComponent(FinanceStatisticsReportComponent);
      fixture.componentRef.setInput('timeZone', 'Asia/Yerevan');
      fixture.componentRef.setInput('statistics', {
        ...STATISTICS,
        [kind]: {
          ...STATISTICS[kind],
          timeline: [7, 8, 9].map((day) => ({
            start: `2026-10-0${day}T00:00:00+04:00`,
            end: `2026-10-${String(day + 1).padStart(2, '0')}T00:00:00+04:00`,
            amount: String(day * 10),
          })),
        },
      });
      fixture.componentRef.setInput('tab', kind);
      fixture.detectChanges();
      const chart = (fixture.nativeElement as HTMLElement).querySelector(
        '[role="tabpanel"]:not([hidden]) app-finance-chart',
      )!;
      const rows = chart.querySelectorAll('table tr');
      expect(rows).toHaveLength(2);
      expect(rows[0].textContent).toContain('70');
      expect(rows[1].textContent).toContain('80');
      const marks = chart.querySelectorAll('[role="img"][aria-label]');
      expect(marks).toHaveLength(3);
      expect(marks[2].getAttribute('aria-label')).toContain('90');
    },
  );
});
