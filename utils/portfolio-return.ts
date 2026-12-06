/** Cash flows are positive for purchases and negative for sales. */
export interface InvestmentFlow {
  amount: number;
  at: number;
}

/**
 * Modified Dietz return over two supplied valuation boundaries. A missing valuation or
 * unusable capital base is not a zero return. Percentages are returned in units
 * of 100 (10 means 10%).
 */
export function approximatePeriodReturn(
  startValue: number | null,
  endValue: number | null,
  startAt: number,
  endAt: number,
  flows: readonly InvestmentFlow[],
): number | null {
  if (startValue === null || endValue === null || !Number.isFinite(startValue) || !Number.isFinite(endValue) ||
      startValue < 0 || endValue < 0 || !Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) return null;
  let netFlow = 0;
  let weightedFlow = 0;
  for (const flow of flows) {
    if (!Number.isFinite(flow.amount) || !Number.isFinite(flow.at) || flow.at <= startAt || flow.at > endAt) return null;
    netFlow += flow.amount;
    weightedFlow += flow.amount * (endAt - flow.at) / (endAt - startAt);
  }
  const capital = startValue + weightedFlow;
  if (capital <= 0) return null;
  const result = (endValue - startValue - netFlow) / capital * 100;
  return Number.isFinite(result) ? result : null;
}

/** Converts a benchmark level before rebasing its return to a common start. */
export function benchmarkLevel(level: number | null, fx: number | null, operation: 'NONE' | 'MULTIPLY' | 'DIVIDE'): number | null {
  if (level === null || !Number.isFinite(level) || level <= 0) return null;
  if (operation === 'NONE') return level;
  if (fx === null || !Number.isFinite(fx) || fx <= 0) return null;
  const result = operation === 'MULTIPLY' ? level * fx : level / fx;
  return Number.isFinite(result) ? result : null;
}

export function benchmarkReturn(start: number | null, current: number | null): number | null {
  if (start === null || current === null || !Number.isFinite(start) || !Number.isFinite(current) || start <= 0 || current <= 0) return null;
  const result = (current / start - 1) * 100;
  return Number.isFinite(result) ? result : null;
}

export interface ReturnValuation {
  date: string;
  at: number;
  value: number | null;
}
export interface ReturnPoint {
  date: string;
  value: number | null;
}

/** Chains interval returns; once continuity is lost, later values cannot be rebased silently. */
export function buildInvestmentReturnSeries(valuations: readonly ReturnValuation[], flows: readonly InvestmentFlow[]): ReturnPoint[] {
  if (!valuations.length) return [];
  let factor: number | null = valuations[0].value !== null && valuations[0].value > 0 && Number.isFinite(valuations[0].value) ? 1 : null;
  const result: ReturnPoint[] = [{ date: valuations[0].date, value: factor === null ? null : 0 }];
  let flowIndex = 0;
  for (let i = 1; i < valuations.length; i++) {
    const start = valuations[i - 1];
    const end = valuations[i];
    while (flowIndex < flows.length && flows[flowIndex].at <= start.at) flowIndex++;
    const interval: InvestmentFlow[] = [];
    while (flowIndex < flows.length && flows[flowIndex].at <= end.at) interval.push(flows[flowIndex++]);
    const step = approximatePeriodReturn(start.value, end.value, start.at, end.at, interval);
    factor = factor !== null && step !== null && step >= -100 ? factor * (1 + step / 100) : null;
    result.push({ date: end.date, value: factor === null || !Number.isFinite(factor) ? null : (factor - 1) * 100 });
  }
  return result;
}
