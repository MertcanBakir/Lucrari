import { useEffect, useState } from 'react';
import { ensureDefaultPortfolio } from '@/services/portfolio/portfolio-service';
import { fetchPortfolioChartReturn, type PortfolioChartReturn } from '@/services/portfolio/portfolio-chart-service';
import type { CurrencyCode, ExtendedMarketType } from '@/types/database';

export function usePortfolioChartReturn(userId: string | null, market: ExtendedMarketType, currency: CurrencyCode, revision: boolean) {
  const [state, setState] = useState<{ key: string; data: PortfolioChartReturn | null; loading: boolean; error: boolean }>({ key: '', data: null, loading: true, error: false });
  const key = JSON.stringify([userId, market, currency]);
  useEffect(() => {
    let active = true;
    if (!userId || revision) return;
    setState({ key, data: null, loading: true, error: false });
    void (async () => {
      try {
        const portfolio = await ensureDefaultPortfolio(userId);
        const data = await fetchPortfolioChartReturn(portfolio.id, market, currency);
        if (active) setState({ key, data, loading: false, error: false });
      } catch {
        if (active) setState({ key, data: null, loading: false, error: true });
      }
    })();
    return () => { active = false; };
  }, [userId, market, currency, key, revision]);
  return { data: state.key === key ? state.data : null, loading: Boolean(userId) && (revision || state.key !== key || state.loading), error: state.key === key && state.error };
}
