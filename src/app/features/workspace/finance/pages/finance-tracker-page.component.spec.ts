import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AccountSettingsService } from '../../../../core/auth/account-settings.service';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { Temporal } from 'temporal-polyfill';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { FinanceTransactionEntryComponent } from '../components/finance-transaction-entry.component';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { FinanceMonth, FinanceRevision, FinanceTransaction } from '../models/finance.model';
import { FinanceService } from '../services/finance.service';
import { FinanceTrackerPageComponent } from './finance-tracker-page.component';
import {
  FINANCE_TEST_MONTH as MONTH,
  FINANCE_TEST_TRANSACTION as TRANSACTION,
} from '../testing/finance-fixtures';

describe('FinanceTrackerPageComponent', () => {
  const accountTimeZone = signal('Asia/Yerevan');
  let fixture: ComponentFixture<FinanceTrackerPageComponent>;
  const service = {
    ensure: jest.fn(() => of(MONTH)),
    month: jest.fn(() => of(MONTH)),
    transactions: jest.fn(() => of<readonly FinanceTransaction[]>([])),
    createCategory: jest.fn(() => of(MONTH)),
    updateCategory: jest.fn(() => of(MONTH)),
    changeCurrency: jest.fn(() => of(MONTH)),
    updateOpeningBalance: jest.fn(() => of(MONTH)),
    createTransaction: jest.fn(() => of(TRANSACTION)),
    updateTransaction: jest.fn(() => of(TRANSACTION)),
    archiveCategory: jest.fn(() => of(MONTH)),
    deleteCategoryPermanently: jest.fn(() => of(MONTH)),
    restoreCategory: jest.fn(() => of(MONTH)),
    revisions: jest.fn(() => of<readonly FinanceRevision[]>([])),
  };

  beforeEach(async () => {
    accountTimeZone.set('Asia/Yerevan');
    jest.clearAllMocks();
    service.transactions.mockReturnValue(of([]));
    service.deleteCategoryPermanently.mockReturnValue(of(MONTH));
    service.revisions.mockReturnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [FinanceTrackerPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideI18nTesting({
          'finance.category.none': 'Без категории',
          'finance.transaction.addAnother': 'Добавить и продолжить',
        }),
        { provide: FinanceService, useValue: service },
        { provide: AccountSettingsService, useValue: { timeZone: accountTimeZone } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FinanceTrackerPageComponent);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('prefills a new operation with current account time and saves only the edited copy', () => {
    const now = jest
      .spyOn(Temporal.Now, 'zonedDateTimeISO')
      .mockReturnValue(Temporal.ZonedDateTime.from('2026-09-20T10:45+04:00[Asia/Yerevan]'));
    const source = { ...TRANSACTION, amount: '1.25E+2', currency: 'USD' as const };
    fixture.componentInstance.transactions.set([source]);
    fixture.componentInstance.setTab('transactions');
    fixture.detectChanges();
    const dialog = transactionDialog();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.finance-repeat-button')!
      .click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(service.createTransaction).not.toHaveBeenCalled();
    expect(entries()[0].form.getRawValue()).toEqual({
      categoryId: 'food',
      amount: '125',
      currency: 'USD',
      dateTime: '2026-09-20T10:45',
      description: 'Обед',
    });
    expect(now).toHaveBeenCalledWith('Asia/Yerevan');
    const form = entries()[0].form;
    form.controls.amount.setValue('18.50');
    form.controls.description.setValue('Повтор');
    form.controls.dateTime.setValue('2026-09-19T09:15');
    dialog
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(service.createTransaction).toHaveBeenCalledWith({
      categoryId: 'food',
      amount: '18.50',
      currency: 'USD',
      occurredAt: '2026-09-19T05:15:00Z',
      description: 'Повтор',
    });
    expect(service.updateTransaction).not.toHaveBeenCalled();
    expect(source.amount).toBe('1.25E+2');
    expect(source.occurredAt).toBe(TRANSACTION.occurredAt);
    now.mockRestore();
  });

  it('repeats an itemized expense at gross prices without previous discounts or attachments', () => {
    jest
      .spyOn(Temporal.Now, 'zonedDateTimeISO')
      .mockReturnValue(Temporal.ZonedDateTime.from('2026-09-20T10:45+04:00[Asia/Yerevan]'));
    const common = { quantity: '', unit: '', categoryId: '', unitPrice: '' };
    const original = {
      ...TRANSACTION,
      amount: '900',
      attachmentCount: 2,
      receipt: {
        discount: '100',
        items: [
          { ...common, name: 'Cheese', barcode: '012345', amount: '800', discount: '100' },
          {
            ...common,
            name: 'Shampoo',
            barcode: '',
            amount: '300',
            discount: '0',
            quantity: '2',
            unitPrice: '150',
          },
        ],
      },
    };
    const page = fixture.componentInstance;
    const dialog = transactionDialog();
    page.repeatTransaction(original);
    fixture.detectChanges();
    expect(dialog.querySelector('output#finance-transaction-amount')?.textContent).toMatch(
      /^1[\s,]?100[.,]00$/,
    );
    expect(dialog.querySelector<HTMLInputElement>('#item-0-code')?.value).toBe('012345');
    expect(dialog.querySelector<HTMLInputElement>('#item-1-price')?.value).toBe('150');
    expect(dialog.querySelector('.file')).toBeNull();
    expect(page.pendingFiles()).toEqual([]);
    expect(service.createTransaction).not.toHaveBeenCalled();
    entries()[0].submit();
    expect(service.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: '1100.00',
        receipt: expect.objectContaining({
          discount: '0.00',
          items: [
            expect.objectContaining({ name: 'Cheese', discount: '0.00' }),
            expect.objectContaining({ name: 'Shampoo', discount: '0.00' }),
          ],
        }),
      }),
    );
    expect(original.receipt.discount).toBe('100');
    jest.restoreAllMocks();
  });

  it('keeps the repeated draft after a failed save and lets the user retry', () => {
    const now = jest
      .spyOn(Temporal.Now, 'zonedDateTimeISO')
      .mockReturnValue(Temporal.ZonedDateTime.from('2026-09-20T10:45+04:00[Asia/Yerevan]'));
    service.createTransaction.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    const dialog = transactionDialog();
    fixture.componentInstance.repeatTransaction(TRANSACTION);
    fixture.detectChanges();
    entries()[0].form.controls.description.setValue('Сохранить после ошибки');
    const submit = (): void => {
      dialog
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    submit();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('finance.error.rate');
    expect(entries()[0].form.controls.description.value).toBe('Сохранить после ошибки');
    submit();
    expect(service.createTransaction).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(false);
    now.mockRestore();
  });

  it('asks for a valid category when repeating an archived or uncategorized operation', () => {
    const dialog = transactionDialog();
    fixture.componentInstance.month.set({
      ...MONTH,
      categories: MONTH.categories.map((category) => ({ ...category, archived: true })),
    });
    fixture.componentInstance.repeatTransaction(TRANSACTION);
    fixture.detectChanges();
    expect(entries()[0].form.controls.categoryId.value).toBe('');
    expect(dialog.textContent).toContain('finance.transaction.repeatCategoryUnavailable');
    dialog
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(service.createTransaction).not.toHaveBeenCalled();
    expect(service.restoreCategory).not.toHaveBeenCalled();
    fixture.componentInstance.closeTransactionEditor();
    fixture.componentInstance.repeatTransaction({ ...TRANSACTION, categoryId: null });
    fixture.detectChanges();
    expect(entries()[0].form.controls.categoryId.value).toBe('');
    expect(entries()[0].form.controls.amount.value).toBe('10');
  });

  it('creates the month automatically with the selected language and shows the unified tab row', () => {
    expect(service.ensure).toHaveBeenCalledWith('ru');
    const root = fixture.nativeElement as HTMLElement;
    const statistics = root.querySelector('#finance-statistics-tab-assets')!;
    expect(statistics.closest('fieldset')?.querySelector('legend')?.textContent).toBe(
      root
        .querySelector('#finance-statistics-tab-income')
        ?.closest('fieldset')
        ?.querySelector('legend')?.textContent,
    );
    expect(root.querySelectorAll('#finance-panel-summary .finance-budget')).toHaveLength(3);
    expect(root.querySelector('ds-site-select')).not.toBeNull();
    expect(root.querySelector<HTMLInputElement>('.finance-name-input')?.value).toBe('Еда');
    expect(root.querySelector<HTMLInputElement>('#finance-opening')?.value).toBe('0');
  });

  it('does not save an unchanged scientific-zero opening balance', () => {
    const page = fixture.componentInstance;
    page.saveOpeningBalance();
    expect(service.updateOpeningBalance).not.toHaveBeenCalled();
  });

  it('marks the category archive control as destructive', () => {
    const root = fixture.nativeElement as HTMLElement;
    expect(
      root.querySelector('.finance-category-table .finance-icon-button-danger'),
    ).not.toBeNull();
  });

  it('keeps a blank category plan unset when creating a category', () => {
    const page = fixture.componentInstance;
    page.updateNewCategoryDraft('income', 'name', 'Bonus');
    page.createCategoryInline('income');
    expect(service.createCategory).toHaveBeenCalledWith('income', 'Bonus', null);
  });

  it('saves an inline category name without a separate edit action', () => {
    const page = fixture.componentInstance;
    const category = MONTH.categories[0];
    page.updateCategoryDraft(category, 'name', 'Продукты');
    page.saveCategoryInline(category);
    expect(service.updateCategory).toHaveBeenCalledWith('food', 'Продукты', null, 0);
  });

  it('changes the month currency directly from the design-system select', () => {
    const page = fixture.componentInstance;
    page.selectCurrency('EUR');
    expect(service.changeCurrency).toHaveBeenCalledWith('EUR');
    expect(service.transactions).toHaveBeenCalledTimes(2);
  });

  function entries(): FinanceTransactionEntryComponent[] {
    return fixture.debugElement
      .queryAll(By.directive(FinanceTransactionEntryComponent))
      .map((node) => node.componentInstance as FinanceTransactionEntryComponent);
  }

  function removalDialog(): HTMLDialogElement {
    const dialog = fixture.nativeElement.querySelector(
      '.finance-removal-dialog',
    ) as HTMLDialogElement;
    dialog.showModal = () => dialog.setAttribute('open', '');
    dialog.close = () => dialog.removeAttribute('open');
    return dialog;
  }

  function transactionDialog(): HTMLDialogElement {
    const dialog = fixture.nativeElement.querySelector(
      'dialog[aria-labelledby="finance-transaction-title"]',
    ) as HTMLDialogElement;
    dialog.showModal = () => dialog.setAttribute('open', '');
    dialog.close = () => dialog.removeAttribute('open');
    return dialog;
  }

  function openTransaction(kind: 'expense' | 'income' = 'expense'): HTMLDialogElement {
    const dialog = transactionDialog();
    fixture.componentInstance.openTransactionCreation(kind);
    fixture.detectChanges();
    return dialog;
  }

  function addAnotherButton(dialog: HTMLDialogElement): HTMLButtonElement {
    return [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Добавить и продолжить',
    )!;
  }

  it('shows a localized month and year beside the overview title', () => {
    const root = fixture.nativeElement as HTMLElement;
    const label = root.querySelector('.finance-month-label');
    expect(label?.textContent).toContain(
      new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date('2026-09-01T00:00:00Z'),
      ),
    );
    TestBed.inject(I18nService).switchLanguage('en').subscribe();
    fixture.detectChanges();
    expect(label?.textContent).toContain(
      new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date('2026-09-01T00:00:00Z'),
      ),
    );
  });

  it('opens the category removal dialog and archives only after choosing archive', () => {
    const dialog = removalDialog();
    const root = fixture.nativeElement as HTMLElement;
    root
      .querySelector<HTMLButtonElement>('.finance-category-table .finance-icon-button-danger')
      ?.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(service.archiveCategory).not.toHaveBeenCalled();
    dialog.querySelector<HTMLButtonElement>('.btn-outline-secondary')?.click();
    expect(service.archiveCategory).toHaveBeenCalledWith('food');
    expect(service.deleteCategoryPermanently).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);
  });

  it('permanently deletes only the selected category and refreshes the operations', () => {
    const dialog = removalDialog();
    fixture.componentInstance.openCategoryRemoval(MONTH.categories[0]);
    fixture.detectChanges();
    dialog.querySelector<HTMLButtonElement>('.btn-outline-danger')?.click();
    expect(service.deleteCategoryPermanently).toHaveBeenCalledWith('food');
    expect(service.archiveCategory).not.toHaveBeenCalled();
    expect(service.transactions).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(false);
  });

  it('keeps the removal dialog open with an error when deletion fails', () => {
    service.deleteCategoryPermanently.mockReturnValue(throwError(() => ({ status: 500 })));
    const dialog = removalDialog();
    fixture.componentInstance.openCategoryRemoval(MONTH.categories[0]);
    fixture.detectChanges();
    dialog.querySelector<HTMLButtonElement>('.btn-outline-danger')?.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')).not.toBeNull();
    expect(fixture.componentInstance.saving()).toBe(false);
  });

  it('separates operations into expense and income columns with creation controls', () => {
    const page = fixture.componentInstance;
    page.transactions.set([
      TRANSACTION,
      {
        ...TRANSACTION,
        id: 'income',
        kind: 'income',
        categoryId: 'salary',
        categoryName: 'Зарплата',
      },
    ]);
    page.setTab('transactions');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const columns = root.querySelectorAll('.finance-transactions-column');
    expect(columns).toHaveLength(3);
    expect(columns[0].querySelectorAll('.finance-transaction-row')).toHaveLength(1);
    expect(columns[0].textContent).toContain('Еда');
    expect(columns[1].querySelectorAll('.finance-transaction-row')).toHaveLength(1);
    expect(columns[1].textContent).toContain('Зарплата');
    const buttons = root.querySelectorAll<HTMLButtonElement>('.finance-add-transaction');
    expect(buttons).toHaveLength(2);
    const dialog = transactionDialog();
    buttons[1].click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(fixture.componentInstance.transactionEditor()?.kind).toBe('income');
    expect(
      entries()[0]
        .categoryOptions()
        .map((option) => option.value),
    ).toEqual(['', 'salary']);
  });

  it('creates an expense in the account display zone and closes it after saving', () => {
    const dialog = openTransaction();
    const expense = entries()[0];
    expense.form.setValue({
      categoryId: 'food',
      amount: '12.5',
      currency: 'USD',
      dateTime: '2026-09-15T16:00',
      description: ' Lunch ',
    });
    fixture.detectChanges();
    const form = fixture.nativeElement.querySelector(
      'app-finance-transaction-entry form',
    ) as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(service.createTransaction).toHaveBeenCalledWith({
      categoryId: 'food',
      amount: '12.5',
      currency: 'USD',
      occurredAt: '2026-09-15T12:00:00Z',
      description: 'Lunch',
    });
    expect(dialog.open).toBe(false);
    expect(fixture.componentInstance.transactionEditor()).toBeNull();
    expect(service.transactions).toHaveBeenCalledTimes(2);
  });

  it('adds consecutive expenses without reentering the category, currency, date or time', () => {
    const pending = new Subject<FinanceTransaction>();
    service.createTransaction.mockReturnValueOnce(pending);
    const dialog = openTransaction();
    const form = entries()[0].form;
    const settings = { categoryId: 'food', currency: 'EUR', dateTime: '2026-09-15T16:25' } as const;
    form.setValue({ ...settings, amount: '12,5', description: 'Lunch' });
    fixture.detectChanges();

    const addAnother = addAnotherButton(dialog);
    expect(addAnother).toBeDefined();
    addAnother.click();
    fixture.detectChanges();
    expect(addAnother.disabled).toBe(true);
    addAnother.click();
    expect(service.createTransaction).toHaveBeenCalledTimes(1);
    expect(service.createTransaction).toHaveBeenCalledWith({
      categoryId: 'food',
      currency: 'EUR',
      occurredAt: '2026-09-15T12:25:00Z',
      amount: '12.5',
      description: 'Lunch',
    });
    expect(form.getRawValue()).toEqual({ ...settings, amount: '12,5', description: 'Lunch' });

    pending.next(TRANSACTION);
    pending.complete();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain(
      'finance.transaction.added',
    );
    expect(form.getRawValue()).toEqual({ ...settings, amount: '', description: '' });
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
    expect(service.transactions).toHaveBeenCalledTimes(2);

    form.controls.amount.setValue('3');
    addAnotherButton(dialog).click();
    fixture.detectChanges();
    expect(service.createTransaction).toHaveBeenCalledTimes(2);
    expect(service.createTransaction).toHaveBeenLastCalledWith({
      categoryId: 'food',
      currency: 'EUR',
      occurredAt: '2026-09-15T12:25:00Z',
      amount: '3',
      description: '',
    });
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(dialog.open).toBe(false);
  });

  it('keeps the income draft through validation and server errors when adding another', () => {
    service.createTransaction.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    const dialog = openTransaction('income');
    const form = entries()[0].form;
    const draft = {
      categoryId: 'salary',
      currency: 'EUR',
      dateTime: '2026-09-15T16:25',
      amount: '25',
      description: 'Bonus',
    } as const;
    form.setValue({ ...draft, amount: '' });
    fixture.detectChanges();
    addAnotherButton(dialog).click();
    fixture.detectChanges();
    expect(service.createTransaction).not.toHaveBeenCalled();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('finance.error.entry');

    form.controls.amount.setValue(draft.amount);
    addAnotherButton(dialog).click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('finance.error.rate');
    expect(form.getRawValue()).toEqual(draft);

    addAnotherButton(dialog).click();
    fixture.detectChanges();
    expect(service.createTransaction).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
    expect(form.controls.amount.value).toBe('');
  });

  it('reloads month boundaries and wall times when the account zone changes', () => {
    service.transactions.mockReturnValue(of([TRANSACTION]));
    fixture.componentInstance.transactions.set([TRANSACTION]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Asia/Yerevan');
    expect(root.querySelector('.finance-transaction-row')?.textContent).toContain('16:00');
    accountTimeZone.set('UTC');
    fixture.detectChanges();
    expect(root.querySelector('.finance-transaction-row')?.textContent).toContain('12:00');
    expect(service.updateTransaction).not.toHaveBeenCalled();
    expect(service.ensure).toHaveBeenCalledTimes(2);
  });

  it('defers a zone refresh until the open draft is finished', () => {
    openTransaction();
    entries()[0].form.controls.description.setValue('Unsaved');
    accountTimeZone.set('UTC');
    fixture.detectChanges();
    expect(service.ensure).toHaveBeenCalledTimes(1);
    expect(entries()[0].form.controls.description.value).toBe('Unsaved');
    fixture.componentInstance.saveTransaction({
      categoryId: 'food',
      amount: '10',
      currency: 'RUB',
      dateTime: '2026-09-15T16:00',
      description: 'Unsaved',
    });
    fixture.detectChanges();
    expect(service.ensure).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.timeZone()).toBe('UTC');
  });

  it('rejects an operation from the next local calendar month even when UTC is still September', () => {
    openTransaction();
    fixture.componentInstance.saveTransaction({
      categoryId: 'food',
      amount: '10',
      currency: 'RUB',
      dateTime: '2026-10-01T02:00',
      description: '',
    });
    expect(service.createTransaction).not.toHaveBeenCalled();
  });

  it('accepts the first hours of a local month and saves the preceding UTC date', () => {
    fixture.componentInstance.month.set({ ...MONTH, periodStart: '2026-11-01' });
    openTransaction();
    fixture.componentInstance.saveTransaction({
      categoryId: 'food',
      amount: '10',
      currency: 'RUB',
      dateTime: '2026-11-01T02:00',
      description: '',
    });
    expect(service.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        occurredAt: '2026-10-31T22:00:00Z',
      }),
    );
  });

  it('preserves a linked month and UTC timestamp when editing across a changed local boundary', () => {
    const page = fixture.componentInstance;
    page.month.set({ ...MONTH, periodStart: '2026-10-01' });
    page.selectedPeriod.set('2026-10-01');
    page.currentPeriod.set('2026-11-01');
    const transaction = {
      ...TRANSACTION,
      occurredAt: '2026-10-31T22:00:30Z',
      createdAt: '2026-11-04T12:00:00Z',
    };
    transactionDialog();
    page.openTransactionEdit(transaction);
    fixture.detectChanges();
    const editor = entries()[0];
    expect(editor.form.controls.dateTime.value).toBe('2026-11-01T02:00');
    editor.form.controls.description.setValue('Corrected');
    editor.submit();
    expect(service.updateTransaction).toHaveBeenCalledWith(
      'transaction',
      1,
      expect.objectContaining({ occurredAt: transaction.occurredAt, description: 'Corrected' }),
      '2026-10-01',
    );
  });

  it('opens an operation in the dialog with its existing values and version', () => {
    const page = fixture.componentInstance;
    page.transactions.set([TRANSACTION]);
    page.setTab('transactions');
    fixture.detectChanges();
    const dialog = transactionDialog();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.finance-transaction-edit')?.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    const editor = entries()[0];
    expect(editor.form.getRawValue()).toEqual({
      categoryId: 'food',
      amount: '10',
      currency: 'RUB',
      dateTime: '2026-09-15T16:00',
      description: 'Обед',
    });
    editor.form.controls.amount.setValue('25');
    editor.submit();
    expect(service.updateTransaction).toHaveBeenCalledWith(
      'transaction',
      1,
      expect.objectContaining({ amount: '25', categoryId: 'food' }),
    );
    expect(dialog.open).toBe(false);
  });

  it('shows preserved uncategorized operations in their original income or expense column', () => {
    const page = fixture.componentInstance;
    page.transactions.set([{ ...TRANSACTION, categoryId: null, categoryName: '' }]);
    page.setTab('transactions');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.finance-transactions-column')?.textContent).toContain(
      'Без категории',
    );
    expect(root.querySelectorAll('.finance-transaction-row')).toHaveLength(1);
  });

  it('shows currency symbols in the summary selector and formatted amounts', () => {
    expect(fixture.componentInstance.currencyOptions.map((option) => option.label)).toEqual([
      '֏',
      '₽',
      '$',
      '€',
    ]);
    expect(fixture.componentInstance.money('10', 'RUB')).toContain('₽');
    expect(fixture.componentInstance.money('10', 'AMD')).toContain('֏');
    const root = fixture.nativeElement as HTMLElement;
    expect(
      [...root.querySelectorAll('.finance-balance-symbol')].map((node) => node.textContent?.trim()),
    ).toEqual(['₽', '₽']);
    expect(root.querySelector('.finance-balance-number')?.textContent).toContain('0,00');
  });

  it('saves a localized negative opening balance while keeping the currency beside it', async () => {
    service.updateOpeningBalance.mockReturnValueOnce(of({ ...MONTH, openingBalance: '-12.5' }));
    const root = fixture.nativeElement as HTMLElement;
    const opening = root.querySelector<HTMLInputElement>('#finance-opening')!;
    opening.value = '-12,5';
    opening.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    opening.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(service.updateOpeningBalance).toHaveBeenCalledWith('-12.5');
    expect(opening.value).toBe('-12.5');
    expect(root.querySelector('#finance-opening-currency')?.textContent).toContain('₽');
  });

  it('rejects an operation date outside the current month before sending it', () => {
    openTransaction();
    fixture.componentInstance.saveTransaction({
      categoryId: 'food',
      amount: '10',
      currency: 'RUB',
      dateTime: '2026-08-31T12:00',
      description: '',
    });
    expect(service.createTransaction).not.toHaveBeenCalled();
    expect(fixture.componentInstance.errorKey()).toBe('finance.error.date');
  });

  it('preserves the open dialog draft during an asynchronous retry', () => {
    const dialog = openTransaction();
    const expense = entries()[0];
    expense.form.controls.amount.setValue('12');
    expense.form.controls.description.setValue('Unsaved expense');
    fixture.componentInstance.errorKey.set('finance.error.load');
    fixture.detectChanges();
    const retry = new Subject<FinanceMonth>();
    service.ensure.mockReturnValueOnce(retry);
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.alert button')?.click();
    fixture.detectChanges();
    expect(entries()[0].form.controls.amount.value).toBe('12');
    retry.next(MONTH);
    retry.complete();
    fixture.detectChanges();
    expect(entries()[0].form.controls.amount.value).toBe('12');
    expect(entries()[0].form.controls.description.value).toBe('Unsaved expense');
    expect(dialog.open).toBe(true);
  });

  it('keeps the dialog and authored values when the API rejects saving', () => {
    service.createTransaction.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    const dialog = openTransaction();
    const expense = entries()[0];
    expense.form.setValue({
      categoryId: 'food',
      amount: '12,5',
      currency: 'RUB',
      dateTime: '2026-09-15T12:00',
      description: 'Lunch',
    });
    expense.submit();
    fixture.detectChanges();
    expect(service.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ amount: '12.5' }),
    );
    expect(expense.form.controls.amount.value).toBe('12,5');
    expect(expense.form.controls.description.value).toBe('Lunch');
    expect(dialog.querySelector('[role="alert"]')).not.toBeNull();
    expect(dialog.open).toBe(true);
  });

  it('cancels creation without saving and starts a new empty draft on reopening', () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    const dialog = openTransaction();
    entries()[0].form.controls.amount.setValue('77');
    entries()[0].form.controls.description.setValue('Cancelled draft');
    dialog
      .querySelector<HTMLButtonElement>('.finance-entry-actions button[type="button"]')
      ?.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(false);
    expect(service.createTransaction).not.toHaveBeenCalled();
    openTransaction('income');
    expect(entries()[0].form.controls.amount.value).toBe('');
    expect(entries()[0].form.controls.description.value).toBe('');
    confirm.mockRestore();
  });

  it('protects an operation draft on cancel and treats a full revert as clean', () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const dialog = openTransaction();
    const description = dialog.querySelector<HTMLTextAreaElement>('textarea')!;
    description.value = 'Unsaved operation';
    description.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(true);
    expect(description.value).toBe('Unsaved operation');
    description.value = '';
    description.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    dialog
      .querySelector<HTMLButtonElement>('.finance-entry-actions button[type="button"]')!
      .click();
    fixture.detectChanges();
    expect(dialog.open).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it('keeps failed opening balance and category drafts when retry reloads the month', () => {
    service.updateOpeningBalance.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    service.updateCategory.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    const page = fixture.componentInstance;
    page.openingDraft.set('123');
    page.saveOpeningBalance();
    page.updateCategoryDraft(MONTH.categories[0], 'name', 'Unsaved name');
    page.updateCategoryDraft(MONTH.categories[0], 'plan', '456');
    page.saveCategoryInline(MONTH.categories[0]);
    page.initialize();
    expect(page.openingDraft()).toBe('123');
    expect(page.categoryDrafts()['food']).toEqual({ name: 'Unsaved name', plan: '456' });
  });

  it('ignores an older transaction response after the filter changes', () => {
    const older = new Subject<readonly FinanceTransaction[]>();
    const newer = new Subject<readonly FinanceTransaction[]>();
    service.transactions.mockReturnValueOnce(older).mockReturnValueOnce(newer);
    const page = fixture.componentInstance;
    page.setIncludeDeleted(true);
    page.setIncludeDeleted(false);
    newer.next([TRANSACTION]);
    older.next([{ ...TRANSACTION, id: 'deleted', deleted: true }]);
    expect(page.transactions()).toEqual([TRANSACTION]);
  });

  it('keeps history responses attached to the selected operation', () => {
    const older = new Subject<readonly FinanceRevision[]>();
    const newer = new Subject<readonly FinanceRevision[]>();
    service.revisions.mockReturnValueOnce(older).mockReturnValueOnce(newer);
    const page = fixture.componentInstance;
    const other = { ...TRANSACTION, id: 'other' };
    page.showRevisions(TRANSACTION);
    page.showRevisions(other);
    newer.next([]);
    older.error({ status: 500 });
    expect(page.revisionsFor()).toEqual(other);
    expect(page.revisions()).toEqual([]);
    expect(page.errorKey()).toBeNull();
  });

  it('toggles history, replaces the selected operation, and cancels a closed request', () => {
    const pending = new Subject<readonly FinanceRevision[]>();
    service.revisions.mockReturnValueOnce(pending);
    const page = fixture.componentInstance;
    page.transactions.set([TRANSACTION, { ...TRANSACTION, id: 'other' }]);
    page.setTab('transactions');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const buttons = root.querySelectorAll<HTMLButtonElement>('.finance-history-button');
    buttons[0].click();
    fixture.detectChanges();
    expect(root.querySelector('#finance-history [role="status"]')).not.toBeNull();
    expect(root.querySelector('#finance-history')?.closest('tr')?.previousElementSibling).toBe(
      buttons[0].closest('tr'),
    );
    expect(buttons[0].getAttribute('aria-expanded')).toBe('true');
    buttons[0].click();
    fixture.detectChanges();
    expect(root.querySelector('#finance-history')).toBeNull();
    expect(buttons[0].getAttribute('aria-expanded')).toBe('false');
    expect(service.revisions).toHaveBeenCalledTimes(1);
    pending.error({ status: 500 });
    expect(page.revisionsErrorKey()).toBeNull();
    buttons[0].click();
    buttons[1].click();
    fixture.detectChanges();
    expect(root.querySelectorAll('#finance-history')).toHaveLength(1);
    expect(page.revisionsFor()?.id).toBe('other');
    expect(root.querySelector('#finance-history')?.closest('tr')?.previousElementSibling).toBe(
      buttons[1].closest('tr'),
    );
    expect(buttons[0].getAttribute('aria-expanded')).toBe('false');
    expect(buttons[1].getAttribute('aria-expanded')).toBe('true');
  });

  it('cancels a pending retry when a mutation returns newer month data', () => {
    const pending = new Subject<FinanceMonth>();
    service.ensure.mockReturnValueOnce(pending);
    const updated = { ...MONTH, currency: 'EUR' as const };
    service.changeCurrency.mockReturnValueOnce(of(updated));
    const page = fixture.componentInstance;
    page.initialize();
    page.selectCurrency('EUR');
    pending.next(MONTH);
    expect(page.month()?.currency).toBe('EUR');
    expect(page.loading()).toBe(false);
  });

  it('waits for the transaction month refresh before allowing currency changes', () => {
    const pending = new Subject<FinanceMonth>();
    service.month.mockReturnValueOnce(pending);
    const dialog = openTransaction();
    const expense = entries()[0];
    expense.form.controls.categoryId.setValue('food');
    expense.form.controls.amount.setValue('10');
    expense.submit();
    const page = fixture.componentInstance;
    expect(page.saving()).toBe(true);
    expect(dialog.open).toBe(false);
    page.selectCurrency('EUR');
    expect(service.changeCurrency).not.toHaveBeenCalled();
    pending.next(MONTH);
    pending.complete();
    expect(page.saving()).toBe(false);
    page.selectCurrency('EUR');
    expect(service.changeCurrency).toHaveBeenCalledWith('EUR');
  });
});
