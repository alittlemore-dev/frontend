import {
  afterNextRender,
  Injector,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
  ElementRef,
  DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { SiteSelectComponent, SiteSelectOption } from '@alittlemore.dev/design-system';
import { Subscription, timer, switchMap } from 'rxjs';
import {
  WorkspaceFieldFocusService,
  WorkspaceFieldTargetDirective,
} from '../../form-field-focus.directive';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { FinanceCategory, FinanceCurrency, FinanceTransactionEntry } from '../models/finance.model';
import { ProductSuggestion, ReceiptItem, ReceiptTax } from '../models/finance-receipt.model';
import { FinanceDocumentsService } from '../services/finance-documents.service';
import { decimalForInput } from '../utils/finance-decimal';
import { formatFinanceAmount, formatFinanceMoney } from '../utils/finance-format';
import {
  calculateReceipt,
  receiptTaxLimit,
  allocation,
  editLine,
  moneyInput,
  DiscountInput,
} from '../utils/finance-receipt';
import { BarcodeScannerComponent } from './barcode-scanner.component';

function text(value = ''): FormControl<string> {
  return new FormControl(value, { nonNullable: true });
}
function mode(): FormControl<DiscountInput['mode']> {
  return new FormControl<DiscountInput['mode']>('money', { nonNullable: true });
}
function lineForm(item?: ReceiptItem) {
  const row = editLine(item);
  return new FormGroup({
    name: text(row.name),
    barcode: text(row.barcode),
    amount: text(row.amount),
    quantity: text(row.quantity),
    unit: text(row.unit),
    unitPrice: text(row.unitPrice),
    discount: text(row.discount),
    mode: mode(),
    categoryId: text(row.categoryId),
  });
}
function taxForm(tax?: ReceiptTax) {
  return new FormGroup({
    name: text(tax?.name),
    mode: new FormControl<ReceiptTax['mode']>(tax?.mode ?? 'percent', { nonNullable: true }),
    value: text(tax?.value ?? ''),
    included: new FormControl(tax?.included ?? false, { nonNullable: true }),
  });
}
type LineGroup = ReturnType<typeof lineForm>;

@Component({
  selector: 'app-receipt-editor',
  imports: [
    WorkspaceFieldTargetDirective,
    BarcodeScannerComponent,
    ReactiveFormsModule,
    SiteSelectComponent,
    TranslatePipe,
  ],
  templateUrl: './receipt-editor.component.html',
  styleUrl: './receipt-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptEditorComponent {
  readonly entry = input.required<FinanceTransactionEntry>();
  readonly currency = input<FinanceCurrency>('USD');
  readonly category = input.required<string>();
  readonly categories = input.required<readonly FinanceCategory[]>();
  readonly attempted = input.required<boolean>();
  readonly locked = input.required<boolean>();
  readonly changed = output<void>();
  private readonly injector = inject(Injector);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly fieldFocus = inject(WorkspaceFieldFocusService);
  private readonly api = inject(FinanceDocumentsService);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly names = viewChildren<ElementRef<HTMLInputElement>>('itemName');
  readonly lines = new FormArray<LineGroup>([]);
  readonly taxes = new FormArray<ReturnType<typeof taxForm>>([]);
  readonly taxLimit = receiptTaxLimit;
  readonly taxModes = computed(() => this.options(['percent', 'money'], 'tax'));
  readonly taxPositions = computed(() => this.options(['added', 'included'], 'tax'));
  private readonly taxNames = viewChildren<ElementRef<HTMLInputElement>>('taxName');
  readonly form = new FormGroup({
    items: this.lines,
    taxes: this.taxes,
    discount: text(),
    mode: mode(),
  });
  private readonly values = signal(this.form.getRawValue());
  readonly expanded = new WeakSet<LineGroup>();
  readonly offerOpen = signal(false);
  readonly split = signal(false);
  readonly result = computed(() =>
    calculateReceipt(this.values().items, this.values(), this.currency(), this.values().taxes),
  );
  readonly itemOptions = computed(() => {
    this.i18n.language();
    const options = this.categories().map(({ id, name }) => ({ value: id, label: name }));
    const parent = options.find((row) => row.value === this.category());
    return [
      {
        value: '',
        label:
          this.i18n.translate('finance.receipt.inherit') + (parent ? ' · ' + parent.label : ''),
      },
      ...options,
    ];
  });
  readonly units = computed(() => this.options(['none', 'pc', 'kg', 'g', 'l', 'ml'], 'unit'));
  readonly reductions = computed(() => this.options(['money', 'percent', 'paid'], 'mode'));
  readonly scanning = signal<LineGroup | null>(null);
  readonly photo = signal<File | null>(null);
  readonly recognized = signal<{ line: LineGroup; code: string } | null>(null);
  readonly suggestions = signal<ProductSuggestion[]>([]);
  readonly searching = signal<LineGroup | null>(null);
  readonly searchMessage = signal('');
  private searchRequest?: Subscription;
  readonly differences = computed(() => {
    if (!this.locked()) return [];
    const source = this.entry();
    const before = allocation(source.receipt, source.amount, this.currency(), source.categoryId);
    const result = this.result();
    const after = allocation(result.receipt, '0', this.currency(), source.categoryId);
    return [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
      const delta = (before.get(id) ?? 0n) - (after.get(id) ?? 0n);
      const name =
        this.categories().find((row) => row.id === id)?.name ??
        this.i18n.translate('finance.category.none');
      return delta === 0n
        ? []
        : [{ name, over: delta < 0n, amount: this.format(delta < 0n ? -delta : delta) }];
    });
  });
  readonly valid = computed(() => this.result().valid && !this.differences().length);

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.values.set(this.form.getRawValue());
      this.changed.emit();
    });
    effect(() => {
      const entry = this.entry();
      untracked(() => {
        this.clearSearch();
        this.stopScanning();
        this.recognized.set(null);
        this.lines.clear({ emitEvent: false });
        const previous = entry.receipt;
        for (const line of previous?.items ?? [undefined]) {
          const group = lineForm(line);
          this.lines.push(group, { emitEvent: false });
          if (line?.barcode || line?.quantity || Number(line?.discount)) this.expanded.add(group);
        }
        this.taxes.clear({ emitEvent: false });
        for (const tax of previous?.taxes ?? [])
          this.taxes.push(taxForm(tax), { emitEvent: false });
        this.offerOpen.set(!!Number(previous?.discount));
        this.split.set(!!previous?.items.some((item) => !!item.categoryId));
        this.form.controls.discount.reset(
          previous && Number(previous.discount) ? decimalForInput(previous.discount) : '',
          { emitEvent: false },
        );
        this.form.controls.mode.reset('money', { emitEvent: false });
        this.values.set(this.form.getRawValue());
      });
    });
  }

  private options(keys: string[], prefix: string): SiteSelectOption[] {
    this.i18n.language();
    return keys.map((key) => ({
      value: key === 'none' ? '' : key,
      label: this.i18n.translate('finance.receipt.' + prefix + '.' + key),
    }));
  }

  amountHint(amount: string): string {
    return amount ? formatFinanceAmount(amount, this.currency(), this.i18n.dateLocale()) : '';
  }

  lineTotalLabel(index: number): string | null {
    const { lines, discounted, paid } = this.result();
    const hasDiscount = discounted[index] < lines[index].gross;
    if (paid[index] > discounted[index]) {
      return hasDiscount ? 'finance.receipt.discountedWithTax' : 'finance.receipt.withTax';
    }
    return hasDiscount ? 'finance.receipt.tax.base' : null;
  }

  format(amount: bigint): string {
    return formatFinanceMoney(
      moneyInput(amount, this.currency()),
      this.currency(),
      this.i18n.dateLocale(),
    );
  }

  add(): void {
    this.clearSearch();
    this.lines.push(lineForm());
    setTimeout(() => this.names().at(-1)?.nativeElement.focus());
  }

  addTax(): void {
    this.clearSearch();
    this.taxes.push(taxForm());
    setTimeout(() => this.taxNames().at(-1)?.nativeElement.focus());
  }

  remove(index: number): void {
    this.clearSearch();
    if (this.scanning() === this.lines.at(index)) this.stopScanning();
    if (this.recognized()?.line === this.lines.at(index)) this.recognized.set(null);
    this.lines.removeAt(index);
    if (!this.lines.length) this.add();
  }

  toggleSplit(): void {
    this.split.update((on) => !on);
    if (!this.split()) for (const row of this.lines.controls) row.controls.categoryId.setValue('');
  }

  updatePrice(line: LineGroup, field: 'unitPrice' | 'amount'): void {
    if (field === 'amount') line.controls.unitPrice.setValue('');
    else {
      line.controls.amount.setValue('');
      if (!line.controls.quantity.value) line.controls.quantity.setValue('1');
    }
  }

  clearSearch(): void {
    this.searchRequest?.unsubscribe();
    this.suggestions.set([]);
    this.searching.set(null);
    this.searchMessage.set('');
  }

  toggleDetails(line: LineGroup): void {
    if (!this.expanded.delete(line)) this.expanded.add(line);
  }

  toggleScanner(line: LineGroup): void {
    if (this.scanning() === line && !this.photo()) {
      this.stopScanning();
      return;
    }
    this.startScanning(line, null);
  }

  readPhoto(line: LineGroup, input: HTMLInputElement): void {
    const photo = input.files?.[0];
    input.value = '';
    if (photo) this.startScanning(line, photo);
  }

  private startScanning(line: LineGroup, photo: File | null): void {
    this.clearSearch();
    this.recognized.set(null);
    this.expanded.add(line);
    this.photo.set(photo);
    this.scanning.set(line);
  }

  stopScanning(): void {
    this.scanning.set(null);
    this.photo.set(null);
  }

  scan(line: LineGroup, code: string): void {
    this.stopScanning();
    line.controls.barcode.setValue(code);
    this.recognized.set({ line, code });
    this.search(line, true);
  }

  search(line: LineGroup, byCode = false): void {
    this.clearSearch();
    if (this.recognized()?.line === line && this.recognized()?.code !== line.controls.barcode.value)
      this.recognized.set(null);
    const query = (byCode ? line.controls.barcode : line.controls.name).value.trim();
    if (query.length < 2) return;
    this.searching.set(line);
    this.searchRequest = timer(byCode ? 100 : 250)
      .pipe(
        switchMap(() => this.api.products(query)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (rows) => {
          if (byCode) {
            const found = rows.find((product) => product.barcode === query);
            if (found) this.pick(line, found);
            else this.searchMessage.set('finance.receipt.newBarcode');
          } else this.suggestions.set(rows.slice(0, 5));
        },
        error: () => this.searchMessage.set('finance.receipt.searchError'),
      });
  }

  suggestionPrice(product: ProductSuggestion): string {
    return product.unitPrice
      ? formatFinanceMoney(product.unitPrice, product.currency, this.i18n.dateLocale())
      : '';
  }

  readonly selected = new WeakMap<LineGroup, ProductSuggestion>();
  pick(line: LineGroup, product: ProductSuggestion): void {
    this.clearSearch();
    this.selected.set(line, product);
    if (product.unit || product.barcode) this.expanded.add(line);
    line.patchValue({
      name: product.name,
      barcode: product.barcode,
      unit: product.unit,
      quantity: line.controls.quantity.value || (product.unit ? '1' : ''),
    });
  }

  private readonly summaryIssue = viewChild<ElementRef<HTMLElement>>('summaryIssue');

  focusIssue(): void {
    const result = this.result();
    const index = result.lines.findIndex((row) => !row.valid);
    const field = result.lines[index]?.invalidField;
    let target: FormControl<string> | null = null;
    if (field) {
      const line = this.lines.at(index);
      if (field !== 'name' && field !== 'amount') {
        this.expanded.add(line);
        this.changeDetector.markForCheck();
      }
      target = line.controls[field];
    } else if (!result.validDiscount) {
      this.offerOpen.set(true);
      target = this.form.controls.discount;
    } else {
      const taxIndex = result.tax.rows.findIndex((row) => !row.valid);
      if (taxIndex >= 0) target = this.taxes.at(taxIndex).controls.value;
    }
    afterNextRender(
      () => {
        if (target) this.fieldFocus.focus(target);
        else {
          const summary = this.summaryIssue()?.nativeElement;
          summary?.scrollIntoView?.({ block: 'center' });
          summary?.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  totalText(): string {
    return moneyInput(this.result().total, this.currency());
  }
}
