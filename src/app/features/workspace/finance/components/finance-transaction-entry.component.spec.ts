import { chooseSiteSelectOption } from '@alittlemore.dev/design-system/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideI18nTesting } from '../../../../testing/i18n-testing';
import { FinanceTransactionEntryComponent } from './finance-transaction-entry.component';

describe('FinanceTransactionEntryComponent', () => {
  let fixture: ComponentFixture<FinanceTransactionEntryComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FinanceTransactionEntryComponent],
      providers: [
        provideI18nTesting({ 'finance.receipt.total': 'Items subtotal', 'finance.total': 'Total' }),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FinanceTransactionEntryComponent);
    fixture.componentRef.setInput('inputId', 'entry');
    fixture.componentRef.setInput('initialValue', {
      categoryId: '',
      amount: '',
      currency: 'RUB',
      dateTime: '2026-09-15T12:00',
      description: '',
    });
    fixture.componentRef.setInput('categories', [{ id: 'food', name: 'Food' }]);
    fixture.componentRef.setInput('min', '2026-09-01T00:00');
    fixture.componentRef.setInput('max', '2026-09-30T23:59');
    fixture.componentRef.setInput('timeZone', 'Asia/Yerevan');
    fixture.componentRef.setInput('saving', false);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('does not offer retained archived line categories as a new parent', () => {
    fixture.componentRef.setInput('categories', [
      { id: 'food', name: 'Food' },
      { id: 'old', name: 'Old', archived: true },
    ]);
    fixture.detectChanges();
    expect(fixture.componentInstance.categoryOptions().map((option) => option.value)).toEqual([
      '',
      'food',
    ]);
  });

  it('waits for a save attempt before showing errors while editing', () => {
    const amount = fixture.nativeElement.querySelector('#entry-amount') as HTMLInputElement;
    const category = fixture.nativeElement.querySelector('#entry-category') as HTMLButtonElement;
    amount.value = '0';
    amount.dispatchEvent(new Event('input', { bubbles: true }));
    amount.dispatchEvent(new Event('blur'));
    category.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(amount.classList).not.toContain('is-invalid');
    expect(amount.getAttribute('aria-invalid')).not.toBe('true');
    expect(category.getAttribute('aria-invalid')).not.toBe('true');

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    expect(amount.classList).toContain('is-invalid');
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(category.getAttribute('aria-invalid')).toBe('true');

    fixture.componentInstance.form.controls.categoryId.setValue('food');
    amount.value = '25';
    amount.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(amount.classList).not.toContain('is-invalid');
    expect(category.getAttribute('aria-invalid')).not.toBe('true');
  });

  it('hides previous validation errors when opening another transaction draft', () => {
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();

    fixture.componentRef.setInput('initialValue', {
      categoryId: '',
      amount: '',
      currency: 'USD',
      dateTime: '',
      description: '',
    });
    fixture.detectChanges();
    const amount = fixture.nativeElement.querySelector('#entry-amount') as HTMLInputElement;
    amount.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(amount.classList).not.toContain('is-invalid');
  });

  it.each(['', 'unfinished', '01.10.2026 12:00'])(
    'shows date errors only after a save attempt for %p',
    (value) => {
      const submitted = jest.fn();
      fixture.componentInstance.submitted.subscribe(submitted);
      fixture.componentInstance.form.controls.categoryId.setValue('food');
      fixture.componentInstance.form.controls.amount.setValue('25');
      fixture.detectChanges();
      const date = fixture.nativeElement.querySelector('#entry-date') as HTMLInputElement;
      date.value = value;
      date.dispatchEvent(new Event('input', { bubbles: true }));
      date.dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
      expect(date.getAttribute('aria-invalid')).not.toBe('true');

      const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      fixture.detectChanges();

      expect(submitted).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('.finance-entry-error')).not.toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="datetime-picker-validation-message"]'),
      ).not.toBeNull();
      expect(date.getAttribute('aria-invalid')).toBe('true');

      date.value = '16.09.2026 12:00';
      date.dispatchEvent(new Event('input', { bubbles: true }));
      date.dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(submitted).toHaveBeenCalledWith(
        expect.objectContaining({ dateTime: '2026-09-16T12:00', amount: '25' }),
      );
    },
  );

  it('blocks incomplete and nonpositive amounts with visible feedback', () => {
    const submitted = jest.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(submitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    fixture.componentInstance.form.controls.categoryId.setValue('food');
    fixture.componentInstance.form.controls.amount.setValue('0');
    fixture.componentInstance.submit();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('rejects a category that disappeared while a draft was open', () => {
    const submitted = jest.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentInstance.form.controls.categoryId.setValue('food');
    fixture.componentInstance.form.controls.amount.setValue('10');
    fixture.componentRef.setInput('categories', []);
    fixture.detectChanges();
    fixture.componentInstance.submit();
    fixture.detectChanges();
    expect(submitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('disables editing during save without resetting the authored values', () => {
    const amount = fixture.nativeElement.querySelector('#entry-amount') as HTMLInputElement;
    amount.value = '25';
    amount.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();
    expect(amount.disabled).toBe(true);
    fixture.componentRef.setInput('saving', false);
    fixture.detectChanges();
    expect(amount.disabled).toBe(false);
    expect(amount.value).toBe('25');
  });

  it('accepts the decimal comma for localized amount input', () => {
    const submitted = jest.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentInstance.form.controls.categoryId.setValue('food');
    fixture.componentInstance.form.controls.amount.setValue('12,5');
    fixture.componentInstance.submit();
    expect(submitted).toHaveBeenCalledWith(expect.objectContaining({ amount: '12,5' }));
  });

  it('hides browser-local shortcuts when the tracker uses another zone', () => {
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    fixture.componentRef.setInput(
      'timeZone',
      browserZone === 'Asia/Yerevan' ? 'Pacific/Honolulu' : 'Asia/Yerevan',
    );
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = () => dialog.setAttribute('open', '');
    dialog.close = () => dialog.removeAttribute('open');
    const trigger = fixture.nativeElement.querySelector(
      '[data-testid="temporal-picker-field-trigger"]',
    ) as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="date-picker-now"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="date-picker-today"]')).toBeNull();
    fixture.componentRef.setInput('timeZone', browserZone);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="date-picker-now"]')).not.toBeNull();
  });

  it('keeps closed month fields fixed and requires each category total to match', () => {
    const entry = fixture.componentInstance;
    fixture.componentRef.setInput('initialValue', {
      ...entry.initialValue(),
      amount: '90',
      categoryId: 'food',
    });
    fixture.componentRef.setInput('expense', true);
    fixture.componentRef.setInput('locked', true);
    fixture.componentRef.setInput('categories', [
      { id: 'food', name: 'Food' },
      { id: 'other', name: 'Other' },
    ]);
    fixture.detectChanges();
    const submit = jest.fn();
    entry.submitted.subscribe(submit);
    const root = fixture.nativeElement as HTMLElement;
    chooseSiteSelectOption(fixture, '#entry-mode', 'detailed');
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('#entry-amount')!.disabled).toBe(true);
    const editor = entry.receiptEditor()!;
    const row = editor.lines.at(0);
    row.patchValue({ name: 'Tea', amount: '99' });
    entry.submit();
    expect(submit).not.toHaveBeenCalled();
    editor.toggleSplit();
    row.patchValue({ discount: '9', categoryId: 'other' });
    entry.submit();
    expect(submit).not.toHaveBeenCalled();
    expect(editor.differences()).toHaveLength(2);
    row.patchValue({ categoryId: '' });
    entry.submit();
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: '90.00',
        receipt: expect.objectContaining({ items: [expect.objectContaining({ name: 'Tea' })] }),
      }),
    );
  });

  it('opens the itemized editor and submits the calculated total in the expense currency', () => {
    const entry = fixture.componentInstance;
    const submit = jest.fn();
    entry.submitted.subscribe(submit);
    fixture.componentRef.setInput('expense', true);
    fixture.detectChanges();
    entry.form.controls.categoryId.setValue('food');
    const root = fixture.nativeElement as HTMLElement;
    chooseSiteSelectOption(fixture, '#entry-mode', 'detailed');
    fixture.detectChanges();
    const input = (selector: string, value: string) => {
      const field = root.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };
    input('#item-0-name', 'Tea');
    input('#item-0-qty', '0.75');
    input('#item-0-price', '180');
    expect(root.querySelector('input#entry-amount')).toBeNull();
    expect(root.querySelector('output#entry-amount')!.textContent).toMatch(/^135[.,]00$/);
    entry.submit();
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: '135.00',
        receipt: expect.objectContaining({
          items: [expect.objectContaining({ unitPrice: '180.00', quantity: '0.75' })],
        }),
      }),
    );
  });

  it('points to the missing product instead of rejecting a positive receipt total', () => {
    const entry = fixture.componentInstance;
    fixture.componentRef.setInput('expense', true);
    fixture.detectChanges();
    entry.form.controls.categoryId.setValue('food');
    chooseSiteSelectOption(fixture, '#entry-mode', 'detailed');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const editor = entry.receiptEditor()!;
    editor.lines.at(0).patchValue({ name: 'Tea', amount: '350' });
    editor.add();
    fixture.detectChanges();
    const submit = root.querySelector<HTMLButtonElement>('button[type=submit]')!;
    submit.focus();
    submit.click();
    fixture.detectChanges();
    const name = root.querySelector<HTMLInputElement>('#item-1-name')!;
    expect(document.activeElement).toBe(name);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(root.querySelectorAll('[role=alert]')).toHaveLength(1);
    editor.lines.at(1).patchValue({ name: 'Milk', amount: '50', discount: '60' });
    submit.click();
    fixture.detectChanges();
    const discount = root.querySelector<HTMLInputElement>('#item-1-discount')!;
    expect(discount.closest('[hidden]')).toBeNull();
    expect(document.activeElement).toBe(discount);
    editor.lines.at(1).controls.discount.setValue('10');
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')).toBeNull();
  });

  it('distinguishes the payable total from the item subtotal when tax is added without discounts', () => {
    const entry = fixture.componentInstance;
    fixture.componentRef.setInput('expense', true);
    fixture.detectChanges();
    chooseSiteSelectOption(fixture, '#entry-mode', 'detailed');
    fixture.detectChanges();
    const editor = entry.receiptEditor()!;
    editor.lines.at(0).patchValue({ name: 'Bread', amount: '100' });
    editor.addTax();
    editor.taxes.at(0).patchValue({ value: '5' });
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const total = root.querySelector('output#entry-amount')!;
    const label = root.querySelector('label[for="entry-amount"]')!.textContent!.trim();
    expect(total.textContent).toMatch(/^105[.,]00$/);
    expect(root.querySelector('.receipt')!.textContent).toContain('100');
    expect(label).toBe('Total');
    expect(root.querySelector('.receipt')!.textContent).toContain('Items subtotal');
  });
});
