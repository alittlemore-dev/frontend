import { formatFinanceAmount, formatFinanceMoney } from './finance-format';

describe('Finance totals', () => {
  it('shows exact minor units on large payments after a one-cent tax', () => {
    const amount = '100000000000000.01';
    expect(formatFinanceAmount(amount, 'USD', 'en-US')).toBe('100,000,000,000,000.01');
    expect(formatFinanceMoney(amount, 'USD', 'en-US')).toContain('100,000,000,000,000.01');
  });
});
