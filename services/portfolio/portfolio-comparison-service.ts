import { getSupabaseClient } from '@/services/supabase/client';
import { createPortfolioOperationError } from '@/utils/portfolio-errors';
import { approximatePeriodReturn, benchmarkLevel, benchmarkReturn } from '@/utils/portfolio-return';
import type { ChartRange } from '@/types/portfolio-chart';
import type { CurrencyCode, ExtendedMarketType } from '@/types/database';

export type Benchmark = 'BIST100' | 'NASDAQ100' | 'USDTRY' | 'TR_CPI' | 'US_CPI';
export const BENCHMARKS: { id: Benchmark; label: string; color: string }[] = [
  { id: 'BIST100', label: 'BIST 100', color: '#ad55d4' }, { id: 'NASDAQ100', label: 'NASDAQ 100', color: '#3588e8' },
  { id: 'USDTRY', label: 'Dolar', color: '#dc9d22' }, { id: 'TR_CPI', label: 'Türkiye enflasyonu', color: '#e85c67' },
  { id: 'US_CPI', label: 'ABD enflasyonu', color: '#29a994' },
];
export type ComparisonPoint = { date: string; at: string; portfolio: number | null } & Record<Benchmark, number | null>;
type Snapshot = { date: string; at: string | null; value: number | null; currency: CurrencyCode; fx: number | null; partial: boolean };
type Flow = { at: string; amount: number; currency: CurrencyCode; fx: number | null; type: 'BUY' | 'SELL' };
type Market = { date: string; series: string; value: number };
type Inflation = { series: string; value: number; base: string; month: string };
type Inputs = { snapshots: Snapshot[]; flows: Flow[]; market: Market[]; inflation: Inflation[] };
function converted(value: number | null, from: CurrencyCode, to: CurrencyCode, fx: number | null) {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  if (from === to) return value;
  if (fx === null || !Number.isFinite(fx) || fx <= 0) return null;
  return to === 'TRY' ? value * fx : value / fx;
}
function quote(rows: Market[], date: string): number | null {
  let low = 0; let high = rows.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (rows[mid].date < date) low = mid + 1; else high = mid;
  }
  const row = rows[low - 1];
  if (!row) return null;
  const age = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${row.date}T00:00:00Z`)) / 86400000;
  return age >= 1 && age <= 7 ? row.value : null;
}
// End of the Istanbul calendar day, inclusive (Turkey currently uses UTC+03:00).
// Values captured after midnight can include changes from the next day, so
// calendar-based Modified Dietz returns remain approximate.
function dayEnd(date: string): number {
  return Date.parse(`${date}T21:00:00Z`) - 1;
}
export function buildComparison(inputs: Inputs, currency: CurrencyCode): ComparisonPoint[] {
  // A return cannot bridge a missing valuation. Start from the latest
  // continuous interval and use the same new baseline for every series.
  const all = [...inputs.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  let start = 0;
  const flowsByInterval: { at: number; amount: number }[][] = all.map(() => []);
  for (const flow of inputs.flows) {
    const at = Date.parse(flow.at);
    let low = 0; let high = all.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (dayEnd(all[mid].date) < at) low = mid + 1; else high = mid;
    }
    if (low > 0 && low < all.length) flowsByInterval[low].push({ at, amount: (converted(flow.amount, flow.currency, currency, flow.fx) ?? NaN) * (flow.type === 'BUY' ? 1 : -1) });
  }
  const usable = (s: Snapshot) => Number.isFinite(dayEnd(s.date)) && !s.partial && converted(s.value, s.currency, currency, s.fx) !== null;
  for (let i = 0; i < all.length; i++) {
    if (!usable(all[i])) { start = i + 1; continue; }
    if (i > start) {
      const prev = all[i - 1];
      const from = dayEnd(prev.date); const to = dayEnd(all[i].date);
      const flows = flowsByInterval[i];
      const step = approximatePeriodReturn(converted(prev.value, prev.currency, currency, prev.fx), converted(all[i].value, all[i].currency, currency, all[i].fx), from, to, flows);
      if (!usable(prev) || to - from > 48 * 3600000 || step === null || step < -100) start = i;
    }
  }
  while (start < all.length && (converted(all[start].value, all[start].currency, currency, all[start].fx) ?? 0) <= 0) start++;
  const snapshots = all.slice(start);
  if (snapshots.length < 2) return [];
  const marketBySeries = new Map<string, Market[]>();
  for (const row of inputs.market) { const list = marketBySeries.get(row.series) ?? []; list.push(row); marketBySeries.set(row.series, list); }
  const levels = snapshots.map(s => {
    const fx = quote(marketBySeries.get('USDTRY') ?? [], s.date);
    const inflation = (series: string) => {
      let latest: Inflation | null = null;
      for (const row of inputs.inflation) {
        // A completed reference month is available from the next calendar month.
        if (row.series === series && row.month.slice(0, 7) < s.date.slice(0, 7) && (!latest || row.month > latest.month)) latest = row;
      }
      return latest;
    };
    const tr = inflation('TR_CPI'); const us = inflation('US_CPI');
    return { BIST100: benchmarkLevel(quote(marketBySeries.get('BIST100') ?? [], s.date), fx, currency === 'USD' ? 'DIVIDE' : 'NONE'),
      NASDAQ100: benchmarkLevel(quote(marketBySeries.get('NASDAQ100') ?? [], s.date), fx, currency === 'TRY' ? 'MULTIPLY' : 'NONE'),
      USDTRY: currency === 'TRY' ? fx : null, TR_CPI: tr?.value ?? null, US_CPI: us?.value ?? null,
      trBase: tr?.base, usBase: us?.base };
  });
  const initial = snapshots[0];
  const initialValue = initial ? converted(initial.value, initial.currency, currency, initial.fx) : null;
  let factor: number | null = initialValue !== null && initialValue > 0 && Number.isFinite(dayEnd(initial.date)) && !initial.partial ? 1 : null;
  return snapshots.map((s, index) => {
    if (index > 0) {
      const prev = snapshots[index - 1];
      const from = dayEnd(prev.date); const to = dayEnd(s.date);
      const flows = flowsByInterval[start + index];
      const step = s.partial || prev.partial || to - from > 48 * 3600000 ? null : approximatePeriodReturn(converted(prev.value, prev.currency, currency, prev.fx), converted(s.value, s.currency, currency, s.fx), from, to, flows);
      factor = factor !== null && step !== null && step >= -100 ? factor * (1 + step / 100) : null;
    }
    const v = levels[index]; const base = levels[0];
    return { date: s.date, at: s.at ?? '', portfolio: factor === null ? null : (factor - 1) * 100,
      BIST100: benchmarkReturn(base.BIST100, v.BIST100), NASDAQ100: benchmarkReturn(base.NASDAQ100, v.NASDAQ100), USDTRY: benchmarkReturn(base.USDTRY, v.USDTRY),
      TR_CPI: v.trBase === base.trBase ? benchmarkReturn(base.TR_CPI, v.TR_CPI) : null,
      US_CPI: v.usBase === base.usBase ? benchmarkReturn(base.US_CPI, v.US_CPI) : null };
  });
}
export async function fetchComparison(portfolioId: string, market: ExtendedMarketType, range: ChartRange, currency: CurrencyCode): Promise<ComparisonPoint[]> {
  const { data, error } = await getSupabaseClient().rpc('get_portfolio_comparison_inputs', { p_portfolio_id: portfolioId, p_market: market, p_range: range });
  if (error) throw createPortfolioOperationError('Karşılaştırma yüklenemedi', error);
  if (!data || Array.isArray(data) || typeof data !== 'object' || !['snapshots', 'flows', 'market', 'inflation'].every(k => Array.isArray(data[k]))) throw createPortfolioOperationError('Karşılaştırma verisi doğrulanamadı');
  return buildComparison(data as unknown as Inputs, currency);
}
