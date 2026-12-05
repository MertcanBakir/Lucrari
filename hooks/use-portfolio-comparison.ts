import { useEffect, useState } from 'react';
import { ensureDefaultPortfolio } from '@/services/portfolio/portfolio-service';
import { fetchComparison, type ComparisonPoint } from '@/services/portfolio/portfolio-comparison-service';
import type { CurrencyCode, ExtendedMarketType } from '@/types/database';
import type { ChartRange } from '@/types/portfolio-chart';
export function usePortfolioComparison(userId: string | null, market: ExtendedMarketType, range: ChartRange, currency: CurrencyCode, enabled: boolean, revision: boolean) {
  const key = JSON.stringify([userId, market, range, currency, enabled]);
  const [state, setState] = useState<{ key: string; points: ComparisonPoint[]; loading: boolean; error: boolean }>({ key: '', points: [], loading: false, error: false });
  useEffect(() => {
    let active = true;
    if (!enabled || !userId || revision) return;
    setState({ key, points: [], loading: true, error: false });
    void (async () => { try {
      const portfolio = await ensureDefaultPortfolio(userId);
      const points = await fetchComparison(portfolio.id, market, range, currency);
      if (active) setState({ key, points, loading: false, error: false });
    } catch { if (active) setState({ key, points: [], loading: false, error: true }); } })();
    return () => { active = false; };
  }, [key, userId, market, range, currency, enabled, revision]);
  return { points: state.key === key ? state.points : [], loading: enabled && (revision || state.key !== key || state.loading), error: state.key === key && state.error };
}
