import { buildComparison } from '@/services/portfolio/portfolio-comparison-service';

jest.mock('@/services/supabase/client', () => ({ getSupabaseClient: jest.fn() }));

describe('portfolio benchmark comparisons', () => {
  const inputs = {
    snapshots: [
      { date: '2026-01-02', at: '2026-01-02T12:00:00Z', value: 4000, currency: 'TRY' as const, fx: 40, partial: false },
      { date: '2026-01-03', at: '2026-01-03T12:00:00Z', value: 4800, currency: 'TRY' as const, fx: 48, partial: false },
    ], flows: [], market: [
      { date: '2026-01-01', series: 'BIST100', value: 10000 }, { date: '2026-01-01', series: 'USDTRY', value: 40 },
      { date: '2026-01-02', series: 'BIST100', value: 12000 }, { date: '2026-01-02', series: 'USDTRY', value: 48 },
    ], inflation: [],
  };
  it('converts the benchmark before rebasing and uses only prior closing prices', () => {
    const rows = buildComparison(inputs, 'USD');
    expect(rows[1].BIST100).toBe(0);
    expect(rows[1].portfolio).toBe(0);
    expect(rows[1].USDTRY).toBeNull();
  });
  it('sorts by snapshot date even when capture times are reversed or absent', () => {
    const snapshots = [
      { ...inputs.snapshots[1], date: '2026-12-07', at: '2026-12-06T21:05:00Z', value: 110 },
      { ...inputs.snapshots[0], date: '2026-12-06', at: '2026-12-06T21:30:00Z', value: 100 },
      { ...inputs.snapshots[1], date: '2026-12-08', at: null, value: 121 },
    ];
    const rows = buildComparison({ ...inputs, snapshots, flows: [] }, 'TRY');
    expect(rows.map(row => row.date)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
    expect(rows[1].portfolio).toBeCloseTo(10);
    expect(rows[2].portfolio).toBeCloseTo(21);
    expect(rows[0].at).toBe('2026-12-06T21:30:00Z');
  });
  it.each(['2026-12-06T21:00:00Z', '2026-12-06T21:10:00Z'])('assigns Istanbul midnight and later flows to the new day: %s', at => {
    const snapshots = [
      { ...inputs.snapshots[0], date: '2026-12-05', value: 100 },
      { ...inputs.snapshots[0], date: '2026-12-06', value: 100 },
      { ...inputs.snapshots[1], date: '2026-12-07', value: 150 },
    ];
    const flows = [{ at, amount: 50, currency: 'TRY' as const, fx: 40, type: 'BUY' as const }];
    const rows = buildComparison({ ...inputs, snapshots, flows }, 'TRY');
    expect(rows[1].portfolio).toBeCloseTo(0);
    expect(rows[2].portfolio).toBeCloseTo(0);
  });
  it('assigns a flow immediately before Istanbul midnight to the previous day', () => {
    const snapshots = [
      { ...inputs.snapshots[0], date: '2026-12-05', value: 100 },
      { ...inputs.snapshots[0], date: '2026-12-06', value: 150 },
      { ...inputs.snapshots[1], date: '2026-12-07', value: 150 },
    ];
    const flows = [{ at: '2026-12-06T20:59:59Z', amount: 50, currency: 'TRY' as const, fx: 40, type: 'BUY' as const }];
    const rows = buildComparison({ ...inputs, snapshots, flows }, 'TRY');
    expect(rows[1].portfolio).toBeCloseTo(0);
    expect(rows[2].portfolio).toBeCloseTo(0);
  });
  it('does not invent a portfolio return when the starting exchange rate is missing', () => {
    const rows = buildComparison({ ...inputs, snapshots: [{ ...inputs.snapshots[0], fx: null }, inputs.snapshots[1]] }, 'USD');
    expect(rows).toEqual([]);
  });
  it('preserves zero holdings after a complete sale', () => {
    const data = { ...inputs, snapshots: [inputs.snapshots[0], { ...inputs.snapshots[1], value: 0 }], flows: [{ at: '2026-01-03T06:00:00Z', amount: 4000, currency: 'TRY' as const, fx: 40, type: 'SELL' as const }] };
    expect(buildComparison(data, 'TRY')[1].portfolio).toBeCloseTo(0);
  });
  it('rebases portfolio and benchmarks at the latest complete segment after a gap', () => {
    const snapshots = [
      inputs.snapshots[0], { ...inputs.snapshots[1], value: null },
      { ...inputs.snapshots[1], date: '2026-01-04', at: '2026-01-04T12:00:00Z', value: 100 },
      { ...inputs.snapshots[1], date: '2026-01-05', at: '2026-01-05T12:00:00Z', value: 110 },
    ];
    const rows = buildComparison({ ...inputs, snapshots }, 'TRY');
    expect(rows.map(p => p.date)).toEqual(['2026-01-04', '2026-01-05']);
    expect(rows[0].portfolio).toBe(0);
    expect(rows[1].portfolio).toBeCloseTo(10);
    expect(rows[0].BIST100).toBe(0);
  });
  it('does not use a market close from after the snapshot', () => {
    const rows = buildComparison({ ...inputs, market: inputs.market.filter(p => p.date !== '2026-01-01') }, 'TRY');
    expect(rows[0].BIST100).toBeNull();
    expect(rows[1].BIST100).toBeNull();
  });
});

describe('benchmark reference dates', () => {
  const base = {
    snapshots: [
      { date: '2026-02-28', at: '2026-02-28T12:00:00Z', value: 100, currency: 'TRY' as const, fx: 40, partial: false },
      { date: '2026-03-01', at: '2026-03-01T12:00:00Z', value: 101, currency: 'TRY' as const, fx: 40, partial: false },
    ], flows: [], market: [], inflation: [
      { series: 'TR_CPI', month: '2026-02-01', value: 110, base: '2025' },
      { series: 'TR_CPI', month: '2026-01-01', value: 100, base: '2025' },
      { series: 'TR_CPI', month: '2026-03-01', value: 999, base: '2025' },
    ],
  };
  it('uses the latest completed reference month, independent of insertion order', () => {
    const rows = buildComparison(base, 'TRY');
    expect(rows[0].TR_CPI).toBe(0);
    expect(rows[1].TR_CPI).toBeCloseTo(10);
  });
  it('does not use the current or future reference month', () => {
    const rows = buildComparison({ ...base, inflation: base.inflation.filter(i => i.month !== '2026-01-01') }, 'TRY');
    expect(rows[0].TR_CPI).toBeNull();
    expect(rows[1].TR_CPI).toBeNull();
  });
  it('does not compare index values across different base periods', () => {
    const rows = buildComparison({ ...base, inflation: base.inflation.map(i => i.month === '2026-02-01' ? { ...i, base: '2026' } : i) }, 'TRY');
    expect(rows[1].TR_CPI).toBeNull();
  });
});

describe('comparison RPC validation', () => {
  const { fetchComparison } = jest.requireActual<typeof import('@/services/portfolio/portfolio-comparison-service')>('@/services/portfolio/portfolio-comparison-service');
  const { getSupabaseClient } = jest.requireMock('@/services/supabase/client');
  const rpc = jest.fn();
  beforeEach(() => { rpc.mockReset(); getSupabaseClient.mockReturnValue({ rpc }); });
  it('returns validated empty comparison arrays', async () => {
    rpc.mockResolvedValue({ data: { snapshots: [], flows: [], market: [], inflation: [] }, error: null });
    await expect(fetchComparison('p', 'ALL', '1M', 'TRY')).resolves.toEqual([]);
  });
  it.each([null, [], {}, { snapshots: [], flows: [], market: [], inflation: null }])('rejects malformed payload %#', async data => {
    rpc.mockResolvedValue({ data, error: null });
    await expect(fetchComparison('p', 'ALL', '1M', 'TRY')).rejects.toThrow();
  });
  it('reports RPC failures', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'offline' } });
    await expect(fetchComparison('p', 'ALL', '1M', 'TRY')).rejects.toThrow();
  });
});
