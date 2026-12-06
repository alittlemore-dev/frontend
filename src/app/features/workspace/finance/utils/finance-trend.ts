export interface FinanceTrendPoint {
  index: number;
  amount: number;
}

export type FinanceTrend = readonly [FinanceTrendPoint, FinanceTrendPoint];

export function financeTrend(amounts: readonly (number | null)[]): FinanceTrend | null {
  const points = amounts.flatMap((amount, index) => (amount === null ? [] : [{ index, amount }]));
  if (points.length < 3) return null;

  const meanIndex = points.reduce((sum, point) => sum + point.index, 0) / points.length;
  const meanAmount = points.reduce((sum, point) => sum + point.amount, 0) / points.length;
  const slope =
    points.reduce(
      (sum, point) => sum + (point.index - meanIndex) * (point.amount - meanAmount),
      0,
    ) / points.reduce((sum, point) => sum + (point.index - meanIndex) ** 2, 0);
  const fitted = ({ index }: FinanceTrendPoint) => ({
    index,
    amount: meanAmount + slope * (index - meanIndex),
  });
  return [fitted(points[0]), fitted(points[points.length - 1])];
}
