import { TextareaAutosizeDirective } from '../../../../shared/directives/textarea-autosize.directive';
import {
  LocalizedDatePickerComponent,
  LocalizedDateTimePickerComponent,
  LocalizedDateTimePickerLabels,
  SiteSelectComponent,
  SiteSelectOption,
} from '@alittlemore.dev/design-system';
import {
  afterNextRender,
  Injector,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { ReceiptEditorComponent } from './receipt-editor.component';
import { financeDatePickerLabels } from './asset-date.component';
import { I18nService } from '../../../../core/i18n/i18n.service';
import {
  WorkspaceFieldFocusService,
  WorkspaceFieldTargetDirective,
} from '../../form-field-focus.directive';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { FinanceCategory, FinanceCurrency, FinanceTransactionEntry } from '../models/finance.model';
import { formatFinanceAmount } from '../utils/finance-format';
import { FINANCE_CURRENCY_OPTIONS } from '../utils/finance-select-options';

@Component({
  selector: 'app-finance-transaction-entry',
  standalone: true,
  providers: [WorkspaceFieldFocusService],
  imports: [
    WorkspaceFieldTargetDirective,
    TextareaAutosizeDirective,
    ReceiptEditorComponent,
    ReactiveFormsModule,
    LocalizedDatePickerComponent,
    LocalizedDateTimePickerComponent,
    SiteSelectComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './finance-transaction-entry.component.html',
  styleUrl: './finance-transaction-entry.component.scss',
})
export class FinanceTransactionEntryComponent {
  private readonly injector = inject(Injector);
  private readonly fieldFocus = inject(WorkspaceFieldFocusService);
  readonly i18n = inject(I18nService);
  readonly inputId = input.required<string>();
  readonly initialValue = input.required<FinanceTransactionEntry>();
  readonly categories = input<readonly FinanceCategory[]>([]);
  readonly assetPositions = input<
    readonly { id: string; name: string; currency: FinanceCurrency }[] | null
  >(null);
  readonly dateLabels = computed(() => financeDatePickerLabels(this.i18n));
  private readonly availableCategories = computed(
    () =>
      this.assetPositions() ??
      this.categories().filter(
        (category) => !category.archived || category.id === this.initialValue().categoryId,
      ),
  );
  readonly min = input.required<string>();
  readonly max = input.required<string>();
  readonly timeZone = input.required<string>();
  readonly saving = input.required<boolean>();
  readonly saveError = input<string | null>(null);
  readonly hasFiles = input(false);
  readonly expense = input(false);
  readonly locked = input(false);
  readonly detailed = signal(false);
  readonly showItems = signal(false);
  readonly receiptEditor = viewChild(ReceiptEditorComponent);
  readonly editing = input(false);
  readonly allowAddAnother = input(false);
  readonly saveAttempted = signal(false);
  readonly submitted = output<FinanceTransactionEntry>();
  readonly addAnotherSubmitted = output<FinanceTransactionEntry>();
  readonly draftChanged = output<FinanceTransactionEntry>();
  readonly cancelled = output<void>();

  readonly form = new FormGroup({
    categoryId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    amount: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^(?=.*[1-9])\d+(?:[.,]\d+)?$/)],
    }),
    currency: new FormControl<FinanceCurrency>('USD', { nonNullable: true }),
    dateTime: new FormControl<string | null>(null, Validators.required),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(2000)],
    }),
  });

  readonly canSwitchMode = computed(
    () => this.expense() && (!this.locked() || !this.initialValue().receipt),
  );
  readonly modeOptions = computed<readonly SiteSelectOption[]>(() => {
    this.i18n.language();
    return ['simple', 'detailed'].map((value) => ({
      value,
      label: this.i18n.translate('finance.receipt.' + value),
    }));
  });

  readonly amountLabel = computed(() => {
    if (!this.detailed() || this.locked()) return 'finance.transaction.amount';
    return this.receiptEditor()?.result().tax.rows.length
      ? 'finance.total'
      : 'finance.receipt.total';
  });

  formattedTotal(): string {
    return formatFinanceAmount(
      this.receiptEditor()?.totalText() || '0',
      this.form.controls.currency.value,
      this.i18n.dateLocale(),
    );
  }

  readonly currencyOptions = FINANCE_CURRENCY_OPTIONS;
  readonly categoryOptions = computed<readonly SiteSelectOption[]>(() => [
    {
      value: '',
      label: this.i18n.translate('finance.category.choose'),
    },
    ...this.availableCategories().map((category) => ({ value: category.id, label: category.name })),
  ]);
  readonly dateTimeLabels = computed<LocalizedDateTimePickerLabels>(() => {
    this.i18n.language();
    // Picker shortcuts use browser wall time; transaction drafts use the account zone.
    const browserTime = this.timeZone() === Intl.DateTimeFormat().resolvedOptions().timeZone;
    return {
      placeholder: this.i18n.translate('finance.dateTime.placeholder'),
      openPicker: this.i18n.translate('finance.dateTime.open'),
      changeValue: this.i18n.translate('finance.dateTime.change'),
      dialog: this.i18n.translate('finance.dateTime.dialog'),
      dateTimeInput: this.i18n.translate('finance.dateTime.label'),
      previousMonth: this.i18n.translate('shared.datePicker.previousMonth'),
      nextMonth: this.i18n.translate('shared.datePicker.nextMonth'),
      openMonthYearPicker: this.i18n.translate('shared.datePicker.openMonthYearPicker'),
      previousYear: this.i18n.translate('shared.datePicker.previousYear'),
      nextYear: this.i18n.translate('shared.datePicker.nextYear'),
      hour: this.i18n.translate('finance.dateTime.hour'),
      minute: this.i18n.translate('finance.dateTime.minute'),
      dateFormatHint: this.i18n.translate('shared.datePicker.formatHint'),
      timeFormatHint: this.i18n.translate('finance.dateTime.timeFormat'),
      selectDate: this.i18n.translate('shared.datePicker.selectDate'),
      clear: this.i18n.translate('shared.datePicker.clear'),
      cancel: this.i18n.translate('shared.cancel'),
      done: this.i18n.translate('shared.datePicker.done'),
      today: browserTime ? this.i18n.translate('shared.datePicker.today') : '',
      now: browserTime ? this.i18n.translate('finance.dateTime.now') : '',
      keyboardHelp: this.i18n.translate('shared.datePicker.keyboardHelp'),
      invalidDateTime: this.i18n.translate('finance.error.date'),
      unavailableDateTime: this.i18n.translate('finance.error.date'),
      requiredDateTime: this.i18n.translate('finance.dateTime.required'),
    };
  });

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => {
      this.changed();
    });
    effect(() => {
      const value = this.initialValue();
      untracked(() => {
        this.form.reset(value, { emitEvent: false });
        this.saveAttempted.set(false);
        this.detailed.set(!!value.receipt);
        this.showItems.set(!!value.receipt);
      });
    });
    effect(() => {
      const saving = this.saving() || this.locked();
      const detailed = this.detailed();
      untracked(() => {
        if (saving) this.form.disable({ emitEvent: false });
        else {
          this.form.enable({ emitEvent: false });
          if (detailed) this.form.controls.amount.disable({ emitEvent: false });
        }
      });
    });
  }

  switchMode(detailed: boolean): void {
    if (detailed === this.detailed()) return;
    this.detailed.set(detailed);
    if (detailed) this.showItems.set(true);
    else {
      const editor = this.receiptEditor();
      editor?.stopScanning();
      if (editor?.valid() && !this.locked())
        this.form.controls.amount.setValue(editor.totalText(), { emitEvent: false });
    }
    this.changed();
  }

  private entry(): FinanceTransactionEntry {
    const value = this.form.getRawValue();
    const entry: FinanceTransactionEntry = { ...value, dateTime: value.dateTime ?? '' };
    if (this.detailed()) {
      const editor = this.receiptEditor();
      entry.amount = editor?.totalText() ?? '';
      entry.receipt = editor?.result().receipt ?? { items: [], discount: '0' };
    } else if (this.initialValue().receipt) entry.receipt = null;
    return entry;
  }

  changed(): void {
    this.draftChanged.emit(this.entry());
  }

  submit(addAnother = false): void {
    if (this.saving() || (this.locked() && !this.detailed() && !this.hasFiles())) return;
    this.saveAttempted.set(true);
    this.form.markAllAsTouched();
    if (
      !this.locked() &&
      !this.availableCategories().some(
        (category) => category.id === this.form.controls.categoryId.value,
      )
    ) {
      this.form.controls.categoryId.setErrors({ unavailable: true });
    }
    if (this.form.invalid) {
      afterNextRender(() => this.fieldFocus.focus(), { injector: this.injector });
      return;
    }
    const editor = this.receiptEditor();
    if (this.detailed() && !editor?.valid()) {
      editor?.focusIssue();
      return;
    }
    const entry = this.entry();
    if (addAnother) this.addAnotherSubmitted.emit(entry);
    else this.submitted.emit(entry);
  }
}
