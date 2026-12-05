import { approximatePeriodReturn, benchmarkLevel, benchmarkReturn } from '@/utils/portfolio-return';

describe('approximate investment return', () => {
  it('removes a midpoint purchase using its time weight', () => {
    expect(approximatePeriodReturn(100, 165, 0, 100, [{ amount: 50, at: 50 }])).toBe(12);
  });
  it('removes a midpoint sale using its time weight', () => {
    expect(approximatePeriodReturn(100, 66, 0, 100, [{ amount: -40, at: 50 }])).toBe(7.5);
  });
  it('does not invent results for missing values, invalid flows or zero capital', () => {
    expect(approximatePeriodReturn(null, 100, 0, 100, [])).toBeNull();
    expect(approximatePeriodReturn(0, 100, 0, 100, [])).toBeNull();
    expect(approximatePeriodReturn(100, 100, 0, 100, [{ amount: 10, at: 101 }])).toBeNull();
  });
});

describe('benchmark currency conversion', () => {
  it('converts BIST to dollars before calculating its return', () => {
    expect(benchmarkReturn(benchmarkLevel(10000, 40, 'DIVIDE'), benchmarkLevel(12000, 48, 'DIVIDE'))).toBe(0);
  });
  it('converts Nasdaq to lira before calculating its return', () => {
    expect(benchmarkReturn(benchmarkLevel(100, 40, 'MULTIPLY'), benchmarkLevel(110, 44, 'MULTIPLY'))).toBeCloseTo(21);
  });
  it('does not fill a missing or invalid exchange rate', () => {
    expect(benchmarkLevel(100, null, 'DIVIDE')).toBeNull();
    expect(benchmarkLevel(100, 0, 'MULTIPLY')).toBeNull();
    expect(benchmarkReturn(null, 100)).toBeNull();
  });
});

describe('chained return series', () => {
  const { buildInvestmentReturnSeries } = jest.requireActual<typeof import('@/utils/portfolio-return')>('@/utils/portfolio-return');
  it('chains returns and removes investments over each interval', () => {
    const result = buildInvestmentReturnSeries([
      { date: '1', at: 0, value: 100 }, { date: '2', at: 100, value: 165 }, { date: '3', at: 200, value: 181.5 },
    ], [{ at: 50, amount: 50 }]);
    expect(result[1].value).toBeCloseTo(12);
    expect(result[2].value).toBeCloseTo(23.2);
  });
  it('does not resume across missing valuations', () => {
    const result = buildInvestmentReturnSeries([
      { date: '1', at: 0, value: 100 }, { date: '2', at: 100, value: null }, { date: '3', at: 200, value: 110 },
    ], []);
    expect(result.map(p => p.value)).toEqual([0, null, null]);
  });
});
