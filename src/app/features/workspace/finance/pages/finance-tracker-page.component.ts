import { FinanceAttachmentsComponent } from '../components/finance-attachments.component';
import { FinanceFilesComponent } from '../components/finance-files.component';
import {
  repeatReceipt,
  calculateReceipt,
  editLine,
  moneyInput,
  sameReceipt,
} from '../utils/finance-receipt';
import { NgTemplateOutlet } from '@angular/common';
import { ModalDialogDirective, SiteSelectComponent } from '@alittlemore.dev/design-system';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  untracked,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, of, switchMap } from 'rxjs';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { UnsavedChangesService } from '../../../../core/unsaved-changes/unsaved-changes.service';
import { Temporal } from 'temporal-polyfill';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { AccountSettingsService } from '../../../../core/auth/account-settings.service';
import { adjustFinanceAmount, decimalForInput } from '../utils/finance-decimal';
import { financeMonthTimeRange, formatFinanceMonth } from '../utils/finance-time';
import { FINANCE_CURRENCY_OPTIONS } from '../utils/finance-select-options';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { ApiError } from '../../../../core/models/api-error.model';
import {
  FINANCE_CURRENCY_SYMBOLS,
  FinanceCategory,
  FinanceCurrency,
  FinanceKind,
  FinanceMonth,
  FinanceRevision,
  FinanceTransaction,
  FinanceTransactionDraft,
  FinanceTransactionEntry,
  FinanceTransactionEditor,
} from '../models/finance.model';
import { FinanceAssetsPanelComponent } from './finance-assets-panel.component';
import { FinanceAssetOverviewColumnComponent } from './finance-asset-overview-column.component';
import { FinanceAssetOperationsComponent } from '../components/finance-asset-operations.component';
import { FinanceStatisticsPanelComponent } from './finance-statistics-panel.component';
import { FinanceService } from '../services/finance.service';
import {
  formatFinanceAmount,
  formatFinanceDateTime,
  formatFinanceMoney,
} from '../utils/finance-format';
import { FinanceBudgetColumnComponent } from '../components/finance-budget-column.component';
import { FinanceTransactionsColumnComponent } from '../components/finance-transactions-column.component';
import { FinanceTransactionEntryComponent } from '../components/finance-transaction-entry.component';

type FinanceTab = 'overview' | 'transactions' | 'summary' | 'income' | 'expense' | 'assets';

interface FinanceTransactionRepeat {
  transaction: FinanceTransaction;
  stableCategoryId: string | null;
  categories: readonly FinanceCategory[];
}

@Component({
  selector: 'app-finance-tracker-page',
  standalone: true,
  imports: [
    FormsModule,
    FinanceAttachmentsComponent,
    FinanceFilesComponent,
    NgTemplateOutlet,
    FinanceStatisticsPanelComponent,
    FinanceAssetsPanelComponent,
    FinanceAssetOverviewColumnComponent,
    FinanceAssetOperationsComponent,
    ModalDialogDirective,
    FinanceTransactionsColumnComponent,
    FinanceTransactionEntryComponent,
    FinanceBudgetColumnComponent,
    SiteSelectComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './finance-tracker-page.component.html',
  styleUrl: './finance-tracker-page.component.scss',
})
export class FinanceTrackerPageComponent implements OnInit {
  private readonly service = inject(FinanceService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly changes = inject(UnsavedChangesService);
  private readonly scope = this.changes.createScope(inject(DestroyRef));
  readonly i18n = inject(I18nService);
  private readonly preferences = inject(AccountSettingsService);
  readonly timeZone = signal(this.preferences.timeZone());
  readonly today = computed(() =>
    Temporal.Now.zonedDateTimeISO(this.timeZone()).toPlainDate().toString(),
  );
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private initializationSubscription?: Subscription;
  private transactionsSubscription?: Subscription;
  private revisionsSubscription?: Subscription;
  private pendingRepeat: FinanceTransactionRepeat | null = null;

  readonly currencySymbols = FINANCE_CURRENCY_SYMBOLS;
  readonly budgetFields = [
    'contributions',
    'withdrawals',
    'openingAllocation',
    'incomeMinusExpenses',
  ] as const;
  readonly kinds: readonly FinanceKind[] = ['expense', 'income'];
  readonly month = signal<FinanceMonth | null>(null);
  readonly currentPeriod = signal<string | null>(null);
  readonly currentCurrency = signal<FinanceCurrency>('RUB');
  readonly selectedPeriod = signal<string | null>(null);
  readonly readOnly = computed(() => this.selectedPeriod() !== this.currentPeriod());
  readonly canWriteTransactions = computed(() => {
    const current = this.currentPeriod();
    const selected = this.selectedPeriod();
    return (
      current !== null &&
      selected !== null &&
      (selected === current ||
        Temporal.PlainDate.from(selected).add({ months: 1 }).toString() === current)
    );
  });
  readonly editableIds = computed(() =>
    this.transactions()
      .filter((row) => this.canEditTransaction(row))
      .map((row) => row.id),
  );
  readonly empty = signal(false);
  readonly navigationNotice = signal(false);
  readonly pendingFiles = signal<File[]>([]);
  private readonly documents = viewChild(FinanceAttachmentsComponent);

  readonly transactionDraft = signal<FinanceTransactionEntry | null>(null);
  readonly transactionDirty = computed(
    () =>
      this.transactionEditor() !== null &&
      (this.pendingFiles().length > 0 ||
        !this.sameEntry(this.transactionDraft(), this.transactionEditor()?.entry)),
  );
  private discardApproved = false;
  readonly transactions = signal<readonly FinanceTransaction[]>([]);
  readonly revisions = signal<readonly FinanceRevision[]>([]);
  readonly revisionsLoading = signal(false);
  readonly revisionsErrorKey = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorKey = signal<string | null>(null);
  private readonly assetOverview = viewChild(FinanceAssetOverviewColumnComponent);
  private readonly assetOperations = viewChild(FinanceAssetOperationsComponent);
  private readonly assetStatistics = viewChild(FinanceAssetsPanelComponent);
  private previousQuery: Params | null = null;
  readonly tab = signal<FinanceTab>('overview');
  readonly statisticsTabs = ['summary', 'income', 'expense'] as const;
  readonly statisticsTab = computed(() => {
    const tab = this.tab();
    return tab === 'overview' || tab === 'transactions' || tab === 'assets' ? null : tab;
  });
  readonly statisticsRevision = signal(0);
  readonly statisticsPanel = viewChild(FinanceStatisticsPanelComponent);
  readonly monthNavigation = computed(() =>
    this.tab() === 'assets'
      ? this.assetStatistics()?.period() === 'thisMonth'
      : this.statisticsTab() === null ||
        (this.statisticsPanel()?.period() ?? 'thisMonth') === 'thisMonth',
  );
  readonly includeDeleted = signal(false);
  readonly openingDraft = signal('');
  readonly currencyDraft = signal<FinanceCurrency>('USD');
  readonly categoryDrafts = signal<Record<string, { name: string; plan: string }>>({});
  readonly newCategoryDrafts = signal<Record<FinanceKind, { name: string; plan: string }>>({
    expense: { name: '', plan: '' },
    income: { name: '', plan: '' },
  });
  readonly transactionEditor = signal<FinanceTransactionEditor | null>(null);
  readonly transactionAdded = signal(false);
  readonly repeatCategoryUnavailable = signal(false);
  readonly categoryToRemove = signal<FinanceCategory | null>(null);
  private readonly removalDialog = viewChild('removalDialog', { read: ModalDialogDirective });
  private readonly transactionDialog = viewChild('transactionDialog', {
    read: ModalDialogDirective,
  });
  readonly revisionsFor = signal<FinanceTransaction | null>(null);

  readonly incomeCategories = computed(() => this.sortedCategories('income'));
  readonly expenseCategories = computed(() => this.sortedCategories('expense'));
  readonly transactionEditorCategories = computed(() => {
    const editor = this.transactionEditor();
    if (editor === null) return [];
    return (this.month()?.categories ?? []).filter(
      (category) =>
        category.kind === editor.kind &&
        (!category.archived ||
          category.id === editor.transaction?.categoryId ||
          editor.entry.receipt?.items.some((item) => item.categoryId === category.id)),
    );
  });
  readonly incomeTransactions = computed(() =>
    this.transactions().filter((row) => row.kind === 'income'),
  );
  readonly expenseTransactions = computed(() =>
    this.transactions().filter((row) => row.kind === 'expense'),
  );
  readonly currencyOptions = FINANCE_CURRENCY_OPTIONS;
  readonly monthLabel = computed(() => {
    this.i18n.language();
    const period = this.selectedPeriod();
    return period === null ? '' : formatFinanceMonth(period, this.i18n.dateLocale());
  });
  readonly transactionTimeRange = computed(() => {
    const month = this.month();
    return month === null ? null : financeMonthTimeRange(month.periodStart, this.timeZone());
  });
  readonly earliestTime = computed(() => {
    const min = this.transactionTimeRange()?.min ?? '';
    const editor = this.transactionEditor();
    return editor?.transaction && editor.entry.dateTime < min ? editor.entry.dateTime : min;
  });
  readonly latestTime = computed(() => {
    const max = this.transactionTimeRange()?.max ?? '';
    const editor = this.transactionEditor();
    return editor?.transaction && editor.entry.dateTime > max ? editor.entry.dateTime : max;
  });

  constructor() {
    effect(() => {
      const zone = this.preferences.timeZone();
      if (zone === this.timeZone() || this.saving() || this.transactionEditor() || this.dirty())
        return;
      // Finish an in-progress draft in its original zone before refreshing month boundaries.
      untracked(() => {
        this.timeZone.set(zone);
        this.initialize();
      });
    });
  }

  ngOnInit(): void {
    this.scope.registerSource(
      computed(() => this.dirty()),
      computed(() => !this.readOnly() || this.canWriteTransactions() || !!this.transactionEditor()),
    );
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const query = this.route.snapshot.queryParams;
      if (
        this.previousQuery &&
        !this.discardApproved &&
        JSON.stringify(query) !== JSON.stringify(this.previousQuery)
      ) {
        if (!this.leaveAssetForms()) {
          void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: this.previousQuery,
            replaceUrl: true,
          });
          return;
        }
      }
      this.previousQuery = query;
      if (query['tab'] === 'assets' && (query['assetJournal'] || query['assetPosition'])) {
        const journal = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(query['assetJournal'] ?? '');
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParamsHandling: 'merge',
          replaceUrl: true,
          queryParams: {
            tab: 'transactions',
            ...(journal && { year: journal[1], month: Number(journal[2]) }),
          },
        });
        return;
      }
      const requested = this.routePeriod();
      if (this.currentPeriod() !== null && requested !== this.selectedPeriod()) {
        if (this.saving() || (!this.discardApproved && !this.scope.confirmDiscard())) {
          this.writePeriod(this.selectedPeriod(), true);
          return;
        }
      }
      this.discardApproved = false;
      const tab = this.route.snapshot.queryParamMap.get('tab');
      this.tab.set(
        tab === 'assets' ||
          tab === 'transactions' ||
          tab === 'summary' ||
          tab === 'income' ||
          tab === 'expense'
          ? tab
          : 'overview',
      );
      if (this.currentPeriod() === null || requested !== this.selectedPeriod()) this.initialize();
    });
  }

  private routePeriod(): string | null {
    const params = this.route.snapshot.queryParamMap;
    const year = params.get('year');
    const month = params.get('month');
    if (year === null && month === null) return this.currentPeriod();
    if (
      params.getAll('year').length !== 1 ||
      params.getAll('month').length !== 1 ||
      !/^\d{1,4}$/.test(year ?? '') ||
      !/^\d{1,2}$/.test(month ?? '')
    )
      return null;
    try {
      const period = Temporal.PlainDate.from(
        { year: Number(year), month: Number(month), day: 1 },
        { overflow: 'reject' },
      ).toString();
      if (Number(year) < 1 || (this.currentPeriod() !== null && period > this.currentPeriod()!))
        return null;
      return period;
    } catch {
      return null;
    }
  }

  private writePeriod(period: string | null, replaceUrl: boolean): void {
    const date = period === null ? null : Temporal.PlainDate.from(period);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      replaceUrl,
      queryParams: { year: date?.year ?? null, month: date?.month ?? null },
    });
  }

  navigateMonth(offset: number): void {
    const selected = this.selectedPeriod();
    if (!selected || this.saving() || this.loading() || !this.scope.confirmDiscard()) return;
    const next = Temporal.PlainDate.from(selected).add({ months: offset });
    if (next.year < 1 || next.toString() > this.currentPeriod()!) return;
    if (!this.leaveAssetForms()) return;
    this.discardApproved = true;
    this.writePeriod(next.toString(), false);
  }

  returnToCurrent(): void {
    if (this.saving() || this.loading() || !this.readOnly() || !this.scope.confirmDiscard()) return;
    if (!this.leaveAssetForms()) return;
    this.discardApproved = true;
    this.writePeriod(null, false);
  }

  private dirty(): boolean {
    const month = this.month();
    if (month === null) return false;
    return (
      this.openingDraft() !== decimalForInput(month.openingBalance) ||
      month.categories.some((category) => {
        const draft = this.categoryDrafts()[category.id];
        return (
          draft &&
          (draft.name !== category.name ||
            draft.plan !==
              (category.plannedAmount === null ? '' : decimalForInput(category.plannedAmount)))
        );
      }) ||
      Object.values(this.newCategoryDrafts()).some((draft) => !!draft.name || !!draft.plan) ||
      this.transactionDirty()
    );
  }

  initialize(): void {
    if (this.saving()) return;
    const language = this.i18n.language();
    if (language !== 'ru' && language !== 'en') {
      this.loading.set(false);
      this.errorKey.set('finance.error.load');
      return;
    }
    this.loading.set(true);
    this.empty.set(false);
    this.errorKey.set(null);
    this.transactionsSubscription?.unsubscribe();
    this.closeRevisions();
    this.initializationSubscription?.unsubscribe();
    this.initializationSubscription = this.service
      .ensure(language)
      .pipe(
        switchMap((current) => {
          this.currentPeriod.set(current.periodStart);
          this.currentCurrency.set(current.currency);
          const selected = this.routePeriod();
          if (selected === null) {
            this.navigationNotice.set(true);
            this.writePeriod(null, true);
          }
          const period = selected ?? current.periodStart;
          if (period !== current.periodStart) this.pendingRepeat = null;
          if (period !== this.selectedPeriod()) {
            this.transactionDialog()?.close();
            this.removalDialog()?.close();
            this.categoryToRemove.set(null);
            this.transactionDraft.set(null);
            this.month.set(null);
            this.transactions.set([]);
            this.newCategoryDrafts.set({
              income: { name: '', plan: '' },
              expense: { name: '', plan: '' },
            });
            this.transactionEditor.set(null);
          }
          this.selectedPeriod.set(period);
          return period === current.periodStart
            ? of(current)
            : this.service.historicalMonth(period);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (month) => {
          this.receiveMonth(month);
          this.loading.set(false);
          this.loadTransactions();
          const repeat = this.pendingRepeat;
          this.pendingRepeat = null;
          if (repeat) this.openRepeatedTransaction(repeat);
        },
        error: (error: ApiError) => {
          this.pendingRepeat = null;
          if (error.status === 404 && this.readOnly()) {
            this.month.set(null);
            this.empty.set(true);
          } else this.errorKey.set(this.errorFor(error, 'finance.error.load'));
          this.loading.set(false);
        },
      });
  }

  private receiveMonth(month: FinanceMonth): void {
    const previous = this.month();
    const samePeriod = previous !== null && previous.periodStart === month.periodStart;
    const openingDraft = this.openingDraft();
    const drafts = this.categoryDrafts();
    this.month.set(month);
    this.statisticsRevision.update((revision) => revision + 1);
    this.openingDraft.set(
      samePeriod && openingDraft !== decimalForInput(previous.openingBalance)
        ? openingDraft
        : decimalForInput(month.openingBalance),
    );
    this.currencyDraft.set(month.currency);
    this.categoryDrafts.set(
      Object.fromEntries(
        month.categories.map((category) => {
          const before = samePeriod
            ? previous.categories.find((row) => row.id === category.id)
            : undefined;
          const draft = drafts[category.id];
          return [
            category.id,
            {
              name: before && draft && draft.name !== before.name ? draft.name : category.name,
              plan:
                before &&
                draft &&
                draft.plan !==
                  (before.plannedAmount === null ? '' : decimalForInput(before.plannedAmount))
                  ? draft.plan
                  : category.plannedAmount === null
                    ? ''
                    : decimalForInput(category.plannedAmount),
            },
          ];
        }),
      ),
    );
  }

  private loadTransactions(): void {
    this.transactionsSubscription?.unsubscribe();
    const operation = this.readOnly()
      ? this.service.historicalTransactions(this.selectedPeriod()!, this.includeDeleted())
      : this.service.transactions(this.includeDeleted());
    this.transactionsSubscription = operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (rows) => this.transactions.set(rows),
      error: (error: ApiError) => this.errorKey.set(this.errorFor(error, 'finance.error.load')),
    });
  }

  setTab(tab: FinanceTab): void {
    if (tab === this.tab() || !this.leaveAssetForms()) return;
    this.discardApproved = true;
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: {
        tab: tab === 'overview' ? null : tab,
        assetJournal: null,
        assetPosition: null,
        assetReportMonth: null,
      },
    });
  }

  private leaveAssetForms(): boolean {
    return (
      this.assetOverview()?.leave() !== false &&
      this.assetOperations()?.leave() !== false &&
      this.assetStatistics()?.leave() !== false
    );
  }

  setIncludeDeleted(value: boolean): void {
    this.includeDeleted.set(value);
    if (this.month()) this.loadTransactions();
  }

  saveOpeningBalance(): void {
    if (this.readOnly()) return;
    const amount = this.openingDraft().trim().replace(',', '.');
    if (amount === decimalForInput(this.month()?.openingBalance ?? '')) return;
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(amount)) {
      this.errorKey.set('finance.error.save');
      return;
    }
    this.mutateMonth(this.service.updateOpeningBalance(amount), () =>
      this.openingDraft.set(decimalForInput(this.month()?.openingBalance ?? '')),
    );
  }

  applyCarryCorrection(month: FinanceMonth): void {
    if (this.readOnly() || this.saving() || !month.carryCorrection) return;
    this.openingDraft.set(adjustFinanceAmount(month.openingBalance, month.carryCorrection));
    this.saveOpeningBalance();
  }

  selectCurrency(value: string): void {
    if (this.readOnly()) return;
    if (this.saving() || !this.isCurrency(value) || value === this.month()?.currency) return;
    this.currencyDraft.set(value);
    this.mutateMonth(this.service.changeCurrency(value));
  }

  categoryDraft(category: FinanceCategory): { name: string; plan: string } {
    return (
      this.categoryDrafts()[category.id] ?? {
        name: category.name,
        plan: category.plannedAmount === null ? '' : decimalForInput(category.plannedAmount),
      }
    );
  }

  updateCategoryDraft(category: FinanceCategory, field: 'name' | 'plan', value: string): void {
    this.categoryDrafts.update((drafts) => ({
      ...drafts,
      [category.id]: { ...this.categoryDraft(category), [field]: value },
    }));
  }

  saveCategoryInline(category: FinanceCategory): void {
    if (this.readOnly()) return;
    const draft = this.categoryDraft(category);
    const name = draft.name.trim();
    const plan = draft.plan.trim() || null;
    if (!name) {
      this.updateCategoryDraft(category, 'name', category.name);
      return;
    }
    if (
      name === category.name &&
      plan === (category.plannedAmount === null ? null : decimalForInput(category.plannedAmount))
    )
      return;
    this.mutateMonth(
      this.service.updateCategory(category.id, name, plan, category.position),
      () => {
        const saved = this.month()?.categories.find((row) => row.id === category.id);
        if (saved) {
          this.categoryDrafts.update((drafts) => ({
            ...drafts,
            [category.id]: {
              name: saved.name,
              plan: saved.plannedAmount === null ? '' : decimalForInput(saved.plannedAmount),
            },
          }));
        }
      },
    );
  }

  updateNewCategoryDraft(kind: FinanceKind, field: 'name' | 'plan', value: string): void {
    this.newCategoryDrafts.update((drafts) => ({
      ...drafts,
      [kind]: { ...drafts[kind], [field]: value },
    }));
  }

  createCategoryInline(kind: FinanceKind): void {
    if (this.readOnly()) return;
    const draft = this.newCategoryDrafts()[kind];
    const name = draft.name.trim();
    if (!name) return;
    this.mutateMonth(this.service.createCategory(kind, name, draft.plan.trim() || null), () => {
      this.newCategoryDrafts.update((drafts) => ({
        ...drafts,
        [kind]: { name: '', plan: '' },
      }));
    });
  }

  setCategoryArchived(category: FinanceCategory, archived: boolean): void {
    if (this.readOnly()) return;
    this.mutateMonth(
      archived
        ? this.service.archiveCategory(category.id)
        : this.service.restoreCategory(category.id),
    );
  }

  openCategoryRemoval(category: FinanceCategory): void {
    if (this.readOnly()) return;
    this.categoryToRemove.set(category);
    this.errorKey.set(null);
    this.removalDialog()?.open();
  }

  closeCategoryRemoval(): void {
    if (this.saving() || this.readOnly()) return;
    this.removalDialog()?.close();
    this.categoryToRemove.set(null);
  }

  removeCategory(permanent: boolean): void {
    const category = this.categoryToRemove();
    if (category === null || this.saving()) return;
    this.mutateMonth(
      permanent
        ? this.service.deleteCategoryPermanently(category.id)
        : this.service.archiveCategory(category.id),
      () => {
        this.closeCategoryRemoval();
      },
    );
  }

  private blankTransactionEntry(): FinanceTransactionEntry {
    const month = this.month();
    if (month === null) throw new Error('Finance month is not loaded');
    const range = this.transactionTimeRange()!;
    const now = Temporal.Now.instant();
    const instant =
      Temporal.Instant.compare(now, range.start) < 0
        ? range.start
        : Temporal.Instant.compare(now, range.end) >= 0
          ? range.end.subtract({ minutes: 1 })
          : now;
    return {
      categoryId: '',
      amount: '',
      currency: month.currency,
      dateTime: instant
        .toZonedDateTimeISO(this.timeZone())
        .toPlainDateTime()
        .toString({ smallestUnit: 'minute' }),
      description: '',
    };
  }

  openTransactionCreation(kind: FinanceKind): void {
    if (this.month() === null || this.saving() || !this.canWriteTransactions()) return;
    this.openTransactionEditor({ kind, transaction: null, entry: this.blankTransactionEntry() });
  }

  refreshDocuments(): void {
    if (this.month()) this.loadTransactions();
    this.assetOperations()?.refresh.update((n) => n + 1);
  }

  private uploadFiles(id: string): void {
    if (this.pendingFiles().length)
      this.documents()?.upload({ kind: 'transaction', id }, this.pendingFiles());
    this.pendingFiles.set([]);
  }

  private openTransactionEditor(editor: FinanceTransactionEditor): void {
    this.setTransactionEditor(editor);
    this.transactionAdded.set(false);
    this.repeatCategoryUnavailable.set(false);
    this.errorKey.set(null);
    this.changeDetector.detectChanges();
    this.transactionDialog()?.open();
  }

  private setTransactionEditor(editor: FinanceTransactionEditor): void {
    this.pendingFiles.set([]);
    this.transactionEditor.set(editor);
    this.transactionDraft.set(editor.entry);
  }

  repeatTransaction(transaction: FinanceTransaction): void {
    const month = this.month();
    if (month === null || this.saving() || this.loading()) return;
    const repeat: FinanceTransactionRepeat = {
      transaction,
      categories: month.categories,
      stableCategoryId:
        month.categories.find((category) => category.id === transaction.categoryId)?.stableId ??
        null,
    };
    if (this.readOnly()) {
      if (!this.scope.confirmDiscard()) return;
      this.pendingRepeat = repeat;
      this.discardApproved = true;
      this.writePeriod(null, false);
      return;
    }
    this.openRepeatedTransaction(repeat);
  }

  private openRepeatedTransaction(repeat: FinanceTransactionRepeat): void {
    const { transaction, stableCategoryId } = repeat;
    const category = this.month()?.categories.find(
      (row) => row.stableId === stableCategoryId && row.kind === transaction.kind && !row.archived,
    );
    const receipt = transaction.receipt
      ? repeatReceipt(transaction.receipt, repeat.categories, this.month()?.categories ?? [])
      : null;
    const repeatedTotal = receipt
      ? calculateReceipt(
          receipt.items.map(editLine),
          { mode: 'money', discount: receipt.discount },
          transaction.currency,
          receipt.taxes,
        ).total
      : undefined;
    this.openTransactionEditor({
      kind: transaction.kind,
      transaction: null,
      entry: {
        ...(receipt ? { receipt } : {}),
        categoryId: category?.id ?? '',
        amount: decimalForInput(
          repeatedTotal === undefined
            ? transaction.amount
            : moneyInput(repeatedTotal, transaction.currency),
        ),
        currency: transaction.currency,
        dateTime: Temporal.Now.zonedDateTimeISO(this.timeZone())
          .toPlainDateTime()
          .toString({ smallestUnit: 'minute' }),
        description: transaction.description,
      },
    });
    this.repeatCategoryUnavailable.set(
      category === undefined ||
        !!transaction.receipt?.items.some(
          (item, i) => item.categoryId && !receipt?.items[i].categoryId,
        ),
    );
  }

  openTransactionEdit(transaction: FinanceTransaction): void {
    const month = this.month();
    if (
      month === null ||
      transaction.deleted ||
      this.saving() ||
      transaction.allowsDirectChanges === false ||
      (!this.canEditTransaction(transaction) && transaction.kind !== 'expense')
    )
      return;
    const local = Temporal.Instant.from(transaction.occurredAt).toZonedDateTimeISO(this.timeZone());
    this.openTransactionEditor({
      kind: transaction.kind,
      transaction,
      entry: {
        ...(transaction.receipt ? { receipt: transaction.receipt } : {}),
        categoryId: transaction.categoryId ?? '',
        amount: decimalForInput(transaction.amount),
        currency: transaction.currency,
        dateTime: local.toPlainDateTime().toString({ smallestUnit: 'minute' }),
        description: transaction.description,
      },
    });
  }

  closeTransactionEditor(): void {
    if (this.saving() || (this.transactionDirty() && !this.scope.confirmDiscard())) return;
    this.transactionDialog()?.close();
    this.pendingFiles.set([]);
    this.transactionEditor.set(null);
  }

  cancelTransactionDialog(event: Event): void {
    event.preventDefault();
    this.closeTransactionEditor();
  }

  dismissTransactionBackdrop(event: PointerEvent): void {
    if (event.target !== event.currentTarget || event.button !== 0) return;
    const bounds = (event.currentTarget as HTMLDialogElement).getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      this.closeTransactionEditor();
  }

  private sameEntry(
    entry: FinanceTransactionEntry | null,
    original?: FinanceTransactionEntry,
  ): boolean {
    return (
      !!entry &&
      !!original &&
      entry.categoryId === original.categoryId &&
      entry.currency === original.currency &&
      entry.description === original.description &&
      entry.dateTime === original.dateTime &&
      decimalForInput(entry.amount) === decimalForInput(original.amount) &&
      sameReceipt(entry.receipt, original.receipt)
    );
  }

  private isCurrency(value: string): value is FinanceCurrency {
    return this.currencyOptions.some((option) => option.value === value);
  }

  saveTransaction(entry: FinanceTransactionEntry, addAnother = false): void {
    const month = this.month();
    const editor = this.transactionEditor();
    if (month === null || editor === null || this.saving()) return;
    const locked = editor.transaction !== null && !this.canEditTransaction(editor.transaction);
    if (!this.canWriteTransactions() && !locked) return;
    const onlyFiles = editor.transaction && this.sameEntry(entry, editor.entry);
    if ((locked && !entry.receipt) || (onlyFiles && (locked || this.pendingFiles().length))) {
      if (editor.transaction) {
        this.uploadFiles(editor.transaction.id);
        this.transactionDialog()?.close();
        this.transactionEditor.set(null);
      }
      return;
    }
    this.transactionAdded.set(false);
    if ((!locked && !entry.categoryId) || !entry.amount.trim()) {
      this.errorKey.set('finance.error.entry');
      return;
    }
    try {
      const occurredAt =
        editor.transaction && entry.dateTime === editor.entry.dateTime
          ? editor.transaction.occurredAt
          : Temporal.PlainDateTime.from(entry.dateTime)
              .toZonedDateTime(this.timeZone(), { disambiguation: 'reject' })
              .toInstant()
              .toString();
      const instant = Temporal.Instant.from(occurredAt);
      const range = this.transactionTimeRange()!;
      if (
        occurredAt !== editor.transaction?.occurredAt &&
        (Temporal.Instant.compare(instant, range.start) < 0 ||
          Temporal.Instant.compare(instant, range.end) >= 0)
      ) {
        this.errorKey.set('finance.error.date');
        return;
      }
      const draft: FinanceTransactionDraft = {
        ...(entry.receipt !== undefined ? { receipt: entry.receipt } : {}),
        categoryId: entry.categoryId,
        amount: entry.amount.trim().replace(',', '.'),
        currency: entry.currency,
        occurredAt,
        description: locked ? editor.entry.description : entry.description.trim(),
      };
      const editing = editor.transaction;
      const operation = this.readOnly()
        ? editing === null
          ? this.service.createTransaction(draft, month.periodStart)
          : this.service.updateTransaction(editing.id, editing.version, draft, month.periodStart)
        : editing === null
          ? this.service.createTransaction(draft)
          : this.service.updateTransaction(editing.id, editing.version, draft);
      this.mutateTransaction(operation, (row) => {
        if (this.pendingFiles().length) this.uploadFiles(row.id);
        if (addAnother && editing === null) {
          this.setTransactionEditor({
            ...editor,
            entry: {
              categoryId: entry.categoryId,
              dateTime: entry.dateTime,
              currency: entry.currency,
              amount: '',
              description: '',
            },
          });
          this.repeatCategoryUnavailable.set(false);
          this.transactionAdded.set(true);
          return;
        }
        this.transactionDialog()?.close();
        this.transactionEditor.set(null);
      });
    } catch {
      this.errorKey.set('finance.error.date');
    }
  }

  canEditTransaction(transaction: FinanceTransaction): boolean {
    const month = this.month();
    if (!month || !this.canWriteTransactions()) return false;
    return (
      !this.readOnly() ||
      Temporal.Instant.from(transaction.createdAt)
        .toZonedDateTimeISO(this.timeZone())
        .toPlainDate()
        .with({ day: 1 })
        .toString() === this.currentPeriod()
    );
  }

  setTransactionDeleted(transaction: FinanceTransaction, deleted: boolean): void {
    if (!this.canEditTransaction(transaction)) return;
    const operation = this.readOnly()
      ? deleted
        ? this.service.deleteTransaction(
            transaction.id,
            transaction.version,
            this.selectedPeriod()!,
          )
        : this.service.restoreTransaction(
            transaction.id,
            transaction.version,
            this.selectedPeriod()!,
          )
      : deleted
        ? this.service.deleteTransaction(transaction.id, transaction.version)
        : this.service.restoreTransaction(transaction.id, transaction.version);
    this.mutateTransaction(operation);
  }

  showRevisions(transaction: FinanceTransaction): void {
    if (this.revisionsFor()?.id === transaction.id) {
      this.closeRevisions();
      return;
    }
    this.revisionsFor.set(transaction);
    this.revisions.set([]);
    this.revisionsSubscription?.unsubscribe();
    this.revisionsLoading.set(true);
    this.revisionsErrorKey.set(null);
    const operation = this.readOnly()
      ? this.service.historicalRevisions(this.selectedPeriod()!, transaction.id)
      : this.service.revisions(transaction.id);
    this.revisionsSubscription = operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (rows) => {
        this.revisions.set(rows);
        this.revisionsLoading.set(false);
      },
      error: (error: ApiError) => {
        this.revisionsErrorKey.set(this.errorFor(error, 'finance.error.load'));
        this.revisionsLoading.set(false);
      },
    });
  }

  closeRevisions(): void {
    this.revisionsSubscription?.unsubscribe();
    this.revisionsFor.set(null);
    this.revisions.set([]);
    this.revisionsLoading.set(false);
    this.revisionsErrorKey.set(null);
  }

  private mutateMonth(operation: Observable<FinanceMonth>, after?: () => void): void {
    if (this.saving() || this.readOnly()) return;
    this.initializationSubscription?.unsubscribe();
    this.transactionsSubscription?.unsubscribe();
    this.loading.set(false);
    this.saving.set(true);
    this.errorKey.set(null);
    operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (month) => {
        this.receiveMonth(month);
        this.saving.set(false);
        after?.();
        this.loadTransactions();
      },
      error: (error: ApiError) => {
        this.errorKey.set(this.errorFor(error, 'finance.error.save'));
        this.currencyDraft.set(this.month()?.currency ?? 'USD');
        this.saving.set(false);
        this.loadTransactions();
      },
    });
  }

  private mutateTransaction(
    operation: Observable<FinanceTransaction>,
    after?: (row: FinanceTransaction) => void,
  ): void {
    if (this.saving()) return;
    this.initializationSubscription?.unsubscribe();
    this.transactionsSubscription?.unsubscribe();
    this.loading.set(false);
    this.saving.set(true);
    this.errorKey.set(null);
    operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (row) => {
        after?.(row);
        this.initializationSubscription = (
          this.readOnly()
            ? this.service.historicalMonth(this.selectedPeriod()!)
            : this.service.month()
        )
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (month) => {
              this.receiveMonth(month);
              this.saving.set(false);
            },
            error: (error: ApiError) => {
              this.errorKey.set(this.errorFor(error, 'finance.error.load'));
              this.saving.set(false);
            },
          });
        this.loadTransactions();
      },
      error: (error: ApiError) => {
        this.errorKey.set(this.errorFor(error, 'finance.error.save'));
        this.saving.set(false);
        this.loadTransactions();
      },
    });
  }

  private errorFor(error: ApiError, fallback: string): string {
    if (error.status === 409) return 'finance.error.conflict';
    if (error.status === 503) return 'finance.error.rate';
    return fallback;
  }

  private sortedCategories(kind: FinanceKind): FinanceCategory[] {
    return (this.month()?.categories ?? [])
      .filter((category) => category.kind === kind)
      .sort((left, right) => left.position - right.position);
  }

  overrun(category: FinanceCategory): boolean {
    return (
      category.kind === 'expense' && category.difference !== null && Number(category.difference) < 0
    );
  }

  inputText(value: unknown): string {
    return value === null || value === undefined ? '' : String(value);
  }

  money(amount: string | number, currency: FinanceCurrency): string {
    return formatFinanceMoney(amount, currency, this.i18n.dateLocale());
  }

  balanceAmount(amount: string, currency: FinanceCurrency): string {
    return formatFinanceAmount(amount, currency, this.i18n.dateLocale());
  }

  dateTime(value: string): string {
    return formatFinanceDateTime(value, this.i18n.dateLocale(), this.timeZone());
  }
}
