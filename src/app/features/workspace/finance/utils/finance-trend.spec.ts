import { financeTrend } from './finance-trend';

describe('financeTrend', () => {
  it('fits the available points without treating a gap as a zero or compressing its index', () => {
    expect(financeTrend([10, null, 30, 40, null])).toEqual([
      { index: 0, amount: 10 },
      { index: 3, amount: 40 },
    ]);
  });

  it('needs three observations and accepts real zero amounts', () => {
    expect(financeTrend([10, null, 20])).toBeNull();
    expect(financeTrend([0, 0, 0])).toEqual([
      { index: 0, amount: 0 },
      { index: 2, amount: 0 },
    ]);
  });
});
