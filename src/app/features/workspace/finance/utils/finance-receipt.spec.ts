import { FINANCE_TEST_MONTH } from '../testing/finance-fixtures';
import {
  calculateLine,
  calculateReceipt,
  editLine,
  repeatReceipt,
  sameReceipt,
  allocation,
} from './finance-receipt';

describe('Itemized expenses', () => {
  const apples = { ...editLine(), name: 'Apples', quantity: '0,75', unit: 'kg' };
  it('preserves an entered total even when displaying a rounded price', () => {
    const weighed = calculateLine({ ...apples, unitPrice: '180' }, 'RUB');
    expect(weighed.item.amount).toBe('135.00');
    expect(calculateLine({ ...apples, amount: '135' }, 'RUB').price).toBe('180.00');
    const thirds = calculateLine({ ...apples, amount: '100', quantity: '3' }, 'RUB');
    expect(thirds.price).toBe('33.33');
    expect(calculateLine(editLine(thirds.item), 'RUB').gross).toBe(10000n);
    expect(calculateLine({ ...apples, unitPrice: '1', quantity: '0.5' }, 'AMD').item.amount).toBe(
      '1',
    );
  });
  it('allocates the whole discount after line reductions and repeats gross prices only', () => {
    const result = calculateReceipt(
      [
        { ...editLine(), name: 'Cheese', amount: '800', discount: '700', mode: 'paid' },
        {
          ...editLine(),
          name: 'Shampoo',
          unitPrice: '150',
          quantity: '2',
          barcode: '0123',
          categoryId: 'other',
        },
      ],
      { mode: 'percent', discount: '10' },
      'RUB',
    );
    expect(result.valid).toBe(true);
    expect(result.paid).toEqual([63000n, 27000n]);
    expect(result.total).toBe(90000n);
    expect(result.savings).toBe(20000n);
    const previous = { ...FINANCE_TEST_MONTH.categories[0], id: 'other' };
    const repeated = repeatReceipt(result.receipt, [previous], FINANCE_TEST_MONTH.categories);
    expect(repeated.items[1]).toMatchObject({
      categoryId: 'food',
      barcode: '0123',
      unitPrice: '150.00',
      quantity: '2',
    });
    expect(allocation(repeated, '', 'RUB', 'primary')).toEqual(
      new Map([
        ['primary', 80000n],
        ['food', 30000n],
      ]),
    );
    expect(repeatReceipt(result.receipt, [previous], []).items[1].categoryId).toBe('');
    expect(result.receipt.items[0].discount).toBe('100.00');
  });
  it('breaks identical remainders in receipt order', () => {
    const line = { ...editLine(), amount: '1', name: 'One' };
    const result = calculateReceipt([line, line, line], { mode: 'money', discount: '1' }, 'RUB');
    expect(result.paid).toEqual([66n, 67n, 67n]);
    expect(result.total).toBe(200n);
  });
  it('rejects invalid quantities, excess currency precision and impossible discounts', () => {
    for (const overrides of [
      { quantity: '0' },
      { amount: '1.001' },
      { discount: '11' },
      { mode: 'percent' as const, discount: '101' },
    ]) {
      expect(calculateLine({ ...apples, amount: '10', ...overrides }, 'RUB').valid).toBe(false);
    }
    expect(
      calculateReceipt([{ ...apples, amount: '1' }], { mode: 'paid', discount: '2' }, 'RUB').valid,
    ).toBe(false);
  });
});

describe('Receipt taxes', () => {
  const lines = [
    { ...editLine(), name: 'Fruit', amount: '800', discount: '100' },
    { ...editLine(), name: 'Soap', amount: '300', categoryId: 'other' },
  ];
  const offer = { mode: 'percent' as const, discount: '10' };
  const vat = { name: 'VAT', mode: 'percent' as const, value: '20', included: true };
  const sales = { ...vat, name: 'Sales', value: '7,5', included: false };
  const fixed = { ...sales, name: 'Local', mode: 'money' as const, value: '2.50' };

  it('uses a single discounted base, extracts included VAT and splits added taxes exactly once', () => {
    const result = calculateReceipt(lines, offer, 'RUB', [vat, sales, fixed]);
    expect(result.valid).toBe(true);
    expect(result.base).toBe(90000n);
    expect(result.savings).toBe(20000n);
    expect(result.tax.amounts).toEqual([15000n, 6750n, 250n]);
    expect(result.total).toBe(97000n);
    expect(result.receipt.taxes?.[1].value).toBe('7.5');
    expect(allocation(result.receipt, '970', 'RUB', 'food')).toEqual(
      new Map([
        ['food', 67900n],
        ['other', 29100n],
      ]),
    );
    const repeated = repeatReceipt(result.receipt, [], []);
    expect(allocation(repeated, '', 'RUB', 'food')).toEqual(new Map([['food', 118500n]]));
    expect(sameReceipt(result.receipt, { ...result.receipt, taxes: [vat] })).toBe(false);
  });
  it('extracts included rates from a common net price and rounds in the original currency', () => {
    const result = calculateReceipt(lines, offer, 'AMD', [
      { ...fixed, value: '150', included: true },
      vat,
      { ...vat, value: '5' },
      { ...sales, value: '0.5' },
    ]);
    expect(result.tax.amounts).toEqual([150n, 120n, 30n, 5n]);
    expect(result.paid).toEqual([634n, 271n]);
    expect(result.total).toBe(905n);
  });
  it('blocks impossible tax values and preserves pre-tax receipts', () => {
    for (const tax of [
      { ...vat, value: '0' },
      { ...vat, value: '0.00001' },
      { ...vat, value: '100.1' },
      { ...fixed, value: '901', included: true },
      { ...fixed, value: '1.001' },
    ]) {
      expect(calculateReceipt(lines, offer, 'RUB', [tax]).valid).toBe(false);
    }
    const { receipt } = calculateReceipt(lines, offer, 'RUB');
    expect(sameReceipt(receipt, { ...receipt, taxes: [] })).toBe(true);
  });
});
