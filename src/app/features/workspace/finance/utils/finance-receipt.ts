import type { FinanceCurrency, FinanceCategory } from '../models/finance.model';
import type { Receipt, ReceiptItem, ReceiptTax } from '../models/finance-receipt.model';
import { decimalForInput } from './finance-decimal';

export interface DiscountInput {
  discount: string;
  mode: 'money' | 'percent' | 'paid';
}

export interface LineInput extends ReceiptItem, DiscountInput {}

export interface LineResult {
  item: ReceiptItem;
  price: string;
  gross: bigint;
  net: bigint;
  invalidField: 'name' | 'quantity' | 'amount' | 'unitPrice' | 'discount' | null;
  valid: boolean;
}

const quantityScale = 1_000_000n;
const currencyPlaces = (currency: FinanceCurrency): number => (currency === 'AMD' ? 0 : 2);

function parse(value: string, places: number): bigint | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,18}(\.\d{1,12})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  if (/[1-9]/.test(fraction.slice(places))) return null;
  return BigInt(whole + fraction.slice(0, places).padEnd(places, '0'));
}

export function cents(value: string, currency: FinanceCurrency): bigint | null {
  return parse(value, currencyPlaces(currency));
}

export function moneyInput(value: bigint, currency: FinanceCurrency): string {
  if (currency === 'AMD') return value.toString();
  const digits = (value < 0n ? -value : value).toString().padStart(3, '0');
  return (value < 0n ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2);
}

function roundRatio(value: bigint, denominator: bigint): bigint {
  return (value + denominator / 2n) / denominator;
}

function discountAmount(
  input: DiscountInput,
  total: bigint,
  currency: FinanceCurrency,
): bigint | null {
  if (!input.discount.trim()) return 0n;
  if (input.mode === 'percent') {
    const percent = parse(input.discount, 4);
    return percent === null || percent > 1_000_000n
      ? null
      : roundRatio(total * percent, 1_000_000n);
  }
  const amount = cents(input.discount, currency);
  if (amount === null || amount > total) return null;
  return input.mode === 'paid' ? total - amount : amount;
}

export function calculateLine(line: LineInput, currency: FinanceCurrency): LineResult {
  const quantity = parse(line.quantity, 6);
  const unitPrice = cents(line.unitPrice, currency);
  const calculated = !!line.unitPrice.trim();
  const amount = calculated
    ? quantity && unitPrice !== null
      ? roundRatio(quantity * unitPrice, quantityScale)
      : null
    : cents(line.amount, currency);
  const gross = amount ?? 0n;
  const reduction = discountAmount(line, gross, currency);
  const price =
    quantity && amount !== null
      ? moneyInput(roundRatio(gross * quantityScale, quantity), currency)
      : '';
  const item: ReceiptItem = {
    name: line.name.trim(),
    barcode: line.barcode.trim(),
    unit: line.unit,
    quantity: line.quantity.trim().replace(',', '.'),
    unitPrice: calculated && unitPrice !== null ? moneyInput(unitPrice, currency) : '',
    amount: amount === null ? '' : moneyInput(gross, currency),
    discount: moneyInput(reduction ?? 0n, currency),
    categoryId: line.categoryId,
  };
  let invalidField: LineResult['invalidField'] = null;
  if (!item.name) invalidField = 'name';
  else if ((item.quantity || item.unit || calculated) && !quantity) invalidField = 'quantity';
  else if (amount === null || cents(item.amount, currency) === null)
    invalidField = calculated ? 'unitPrice' : 'amount';
  else if (reduction === null) invalidField = 'discount';
  return { item, price, gross, net: gross - (reduction ?? 0n), invalidField, valid: !invalidField };
}

// Allocate the last minor units deterministically, including when several lines tie.
function distribute(amounts: bigint[], subtotal: bigint, adjustment: bigint): bigint[] {
  if (!adjustment || !subtotal) return amounts;
  const sign = adjustment < 0n ? -1n : 1n;
  const units = sign * adjustment;
  const shares = amounts.map((amount) => (amount * units) / subtotal);
  const pending = units - shares.reduce((sum, n) => sum + n, 0n);
  const order = amounts
    .map((amount, index) => ({ index, remainder: (amount * units) % subtotal }))
    .sort((a, b) => Number(b.remainder - a.remainder));
  for (const { index } of order.slice(0, Number(pending))) shares[index] += 1n;
  return amounts.map((amount, index) => amount + sign * shares[index]);
}

const fullRate = 1_000_000n;
export const receiptTaxLimit = 20;

function calculateTaxes(taxes: ReceiptTax[], base: bigint, currency: FinanceCurrency) {
  let fixed = 0n;
  let rates = 0n;
  const rows = taxes.map((tax) => {
    const percent = tax.mode === 'percent';
    const places = percent ? 4 : currencyPlaces(currency);
    const value = tax.value.trim().replace(',', '.');
    const raw = parse(value, places) ?? 0n;
    const valid =
      raw > 0n &&
      (!percent || raw <= fullRate) &&
      (value.split('.')[1]?.length ?? 0) <= places &&
      tax.name.trim().length <= 80;
    const units = valid ? raw : 0n;
    if (tax.included) {
      if (percent) rates += units;
      else fixed += units;
    }
    return { tax: { ...tax, name: tax.name.trim(), value }, valid, units };
  });
  // Included rates share a net base. Added rates each use the same discounted price.
  const net = base > fixed ? base - fixed : 0n;
  let included = 0n;
  let added = 0n;
  const amounts = rows.map(({ tax, units }) => {
    const amount =
      tax.mode === 'money'
        ? units
        : tax.included
          ? roundRatio(net * units, fullRate + rates)
          : roundRatio(base * units, fullRate);
    if (tax.included) included += amount;
    else added += amount;
    return amount;
  });
  return {
    rows,
    amounts,
    included,
    added,
    valid: included <= base && rows.length <= receiptTaxLimit && rows.every((row) => row.valid),
  };
}

export function calculateReceipt(
  lines: LineInput[],
  offer: DiscountInput,
  currency: FinanceCurrency,
  taxes: ReceiptTax[] = [],
) {
  const computed = lines.map((line) => calculateLine(line, currency));
  const subtotal = computed.reduce((sum, line) => sum + line.net, 0n);
  const discount = discountAmount(offer, subtotal, currency);
  const base = subtotal - (discount ?? 0n);
  const tax = calculateTaxes(taxes, base, currency);
  const total = base + tax.added;
  const discounted = distribute(
    computed.map((line) => line.net),
    subtotal,
    -(discount ?? 0n),
  );
  const receipt: Receipt = {
    items: computed.map((line) => line.item),
    discount: moneyInput(discount ?? 0n, currency),
    ...(taxes.length ? { taxes: tax.rows.map((row) => row.tax) } : {}),
  };
  const validTotal = base > 0n && cents(moneyInput(total, currency), currency) !== null;
  const validDetails = tax.valid && discount !== null && computed.every((line) => line.valid);
  return {
    lines: computed,
    total,
    discount: discount ?? 0n,
    savings: computed.reduce((sum, line) => sum + line.gross, 0n) - base,
    base,
    tax,
    receipt,
    discounted,
    paid: distribute(discounted, base, tax.added),
    validDiscount: discount !== null,
    invalidTotal: validDetails && !validTotal,
    valid: validDetails && validTotal,
  };
}

export function editLine(item?: ReceiptItem): LineInput {
  return {
    name: item?.name ?? '',
    barcode: item?.barcode ?? '',
    quantity: decimalForInput(item?.quantity ?? ''),
    unit: item?.unit ?? '',
    unitPrice: decimalForInput(item?.unitPrice ?? ''),
    amount: item?.unitPrice ? '' : decimalForInput(item?.amount ?? ''),
    discount: item && Number(item.discount) ? decimalForInput(item.discount) : '',
    mode: 'money',
    categoryId: item?.categoryId ?? '',
  };
}

export function allocation(
  receipt: Receipt | null | undefined,
  amount: string,
  currency: FinanceCurrency,
  categoryId: string,
): Map<string, bigint> {
  if (!receipt) return new Map([[categoryId, cents(decimalForInput(amount), currency) ?? 0n]]);
  const totals = new Map<string, bigint>();
  const result = calculateReceipt(
    receipt.items.map(editLine),
    { mode: 'money', discount: decimalForInput(receipt.discount) },
    currency,
    receipt.taxes,
  );
  result.lines.forEach(({ item }, index) => {
    const category = item.categoryId || categoryId;
    totals.set(category, (totals.get(category) ?? 0n) + result.paid[index]);
  });
  return totals;
}

export function repeatReceipt(
  receipt: Receipt,
  previous: readonly FinanceCategory[],
  current: readonly FinanceCategory[],
): Receipt {
  const lookup = new Map(previous.map((row) => [row.id, row.stableId]));
  return {
    discount: '0',
    ...(receipt.taxes?.length ? { taxes: receipt.taxes.map((tax) => ({ ...tax })) } : {}),
    items: receipt.items.map((item) => ({
      ...item,
      discount: '0',
      categoryId: item.categoryId
        ? (current.find(
            (row) =>
              !row.archived &&
              row.kind === 'expense' &&
              row.stableId === lookup.get(item.categoryId),
          )?.id ?? '')
        : '',
    })),
  };
}

export function sameReceipt(a?: Receipt | null, b?: Receipt | null): boolean {
  if (!a || !b) return !a && !b;
  return (
    decimalForInput(a.discount) === decimalForInput(b.discount) &&
    (a.taxes?.length ?? 0) === (b.taxes?.length ?? 0) &&
    (a.taxes ?? []).every((tax, index) => {
      const other = b.taxes?.[index];
      return (
        !!other &&
        tax.name === other.name &&
        tax.mode === other.mode &&
        tax.included === other.included &&
        decimalForInput(tax.value) === decimalForInput(other.value)
      );
    }) &&
    a.items.length === b.items.length &&
    a.items.every((item, index) => {
      const other = b.items[index];
      return (
        item.name === other.name &&
        item.barcode === other.barcode &&
        item.unit === other.unit &&
        item.categoryId === other.categoryId &&
        decimalForInput(item.quantity) === decimalForInput(other.quantity) &&
        decimalForInput(item.unitPrice) === decimalForInput(other.unitPrice) &&
        decimalForInput(item.amount) === decimalForInput(other.amount) &&
        decimalForInput(item.discount) === decimalForInput(other.discount)
      );
    })
  );
}
