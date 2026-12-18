/** Holdings valuation at current prices and FX, with optional manual cash.
 * Cash does not change on trades. Realized P/L is reported separately from wealth.
 */

import { formatCurrency, formatPercentage } from '@/utils/financial-formatters';
import type {
  PortfolioPosition,
  PortfolioCash,
  PortfolioRealizedPnl,
  CurrencyCode,
} from '@/types/database';
import type { FxRateInfo } from '@/services/portfolio/fx-rate-service';

export type CurrencyMode = 'TRY' | 'USD';
export type PnlMode = 'DAILY' | 'TOTAL';

export interface FxConversionResult {
  value: number | null;
  isAvailable: boolean;
}

/**
 * Converts a USD value to TRY using live exchange rate.
 * Returns null if rate is missing or invalid.
 */
export function convertUsdToTry(valueUsd: number, usdTryRate: number | null): number | null {
  if (usdTryRate === null || !Number.isFinite(usdTryRate) || usdTryRate <= 0) {
    return null;
  }
  return valueUsd * usdTryRate;
}

/**
 * Converts a TRY value to USD using live exchange rate.
 * Returns null if rate is missing or invalid.
 */
export function convertTryToUsd(valueTry: number, usdTryRate: number | null): number | null {
  if (usdTryRate === null || !Number.isFinite(usdTryRate) || usdTryRate <= 0) {
    return null;
  }
  return valueTry / usdTryRate;
}

/**
 * Formats a TRY value in the current currency mode (TRY or USD).
 * Returns '—' if value is null or if USD conversion rate is unavailable.
 */
export function formatPortfolioValue(
  valTry: number | null,
  mode: CurrencyMode,
  usdTryRate: number | null
): string {
  if (valTry === null || !Number.isFinite(valTry)) {
    return '—';
  }

  if (mode === 'USD') {
    const usdVal = convertTryToUsd(valTry, usdTryRate);
    if (usdVal === null) return '—';
    return formatCurrency(usdVal, 'USD');
  }

  return formatCurrency(valTry, 'TRY');
}

/**
 * Converts a monetary amount from a position's native currency to the target display currency mode.
 * Returns null if the amount is null or if the required USD/TRY exchange rate is missing/invalid.
 * Preserves exact zero (0) values without false null conversion.
 */
export function convertPositionMonetaryValue(
  amountNative: number | null,
  positionCurrency: CurrencyCode | undefined,
  targetCurrencyMode: CurrencyMode,
  usdTryRate: number | null
): number | null {
  if (amountNative === null || !Number.isFinite(amountNative)) {
    return null;
  }

  const posCurrency: CurrencyCode = positionCurrency || 'TRY';

  // If already matching target currency, return native value directly
  if (posCurrency === targetCurrencyMode) {
    return amountNative;
  }

  if (posCurrency === 'USD' && targetCurrencyMode === 'TRY') {
    return convertUsdToTry(amountNative, usdTryRate);
  }

  if (posCurrency === 'TRY' && targetCurrencyMode === 'USD') {
    return convertTryToUsd(amountNative, usdTryRate);
  }

  return null;
}

/**
 * Formats a converted monetary value in the target currency mode.
 * Returns '—' if conversion fails or if the value is null.
 * Correctly formats real zero values (e.g. '₺0,00' or '$0.00').
 */
export function formatConvertedCurrency(
  amountNative: number | null,
  positionCurrency: CurrencyCode | undefined,
  targetCurrencyMode: CurrencyMode,
  usdTryRate: number | null
): string {
  const converted = convertPositionMonetaryValue(amountNative, positionCurrency, targetCurrencyMode, usdTryRate);
  if (converted === null) {
    return '—';
  }
  return formatCurrency(converted, targetCurrencyMode);
}

/**
 * Formats a converted PnL monetary amount with sign and optional label prefix (e.g. "G: +₺1.200,00" or "T: +₺0,00").
 * Returns '—' if conversion is impossible or if the value is null.
 * Never converts a missing rate into 0.
 */
export function formatConvertedPnlAmount(
  amountNative: number | null,
  positionCurrency: CurrencyCode | undefined,
  targetCurrencyMode: CurrencyMode,
  usdTryRate: number | null,
  labelPrefix?: string
): string {
  const converted = convertPositionMonetaryValue(amountNative, positionCurrency, targetCurrencyMode, usdTryRate);
  if (converted === null) {
    return '—';
  }
  const sign = converted >= 0 ? '+' : '';
  const formatted = `${sign}${formatCurrency(converted, targetCurrencyMode)}`;
  return labelPrefix ? `${labelPrefix}: ${formatted}` : formatted;
}

/** Resolve a unit price change without treating absent market data as zero. */
export function resolveDailyChange(latestPrice: number, amount: number | null, percent: number | null): { amount: number | null; percent: number | null } {
  const price = Number.isFinite(latestPrice) && latestPrice > 0 ? latestPrice : null;
  const suppliedAmount = amount != null && Number.isFinite(Number(amount)) ? Number(amount) : null;
  const suppliedPercent = percent != null && Number.isFinite(Number(percent)) ? Number(percent) : null;
  const resolvedAmount = suppliedAmount ?? (price !== null && suppliedPercent !== null && suppliedPercent > -100
    ? price * suppliedPercent / (100 + suppliedPercent) : null);
  const priorPrice = price !== null && resolvedAmount !== null ? price - resolvedAmount : null;
  const resolvedPercent = suppliedPercent ?? (priorPrice !== null && priorPrice > 0 && resolvedAmount !== null
    ? resolvedAmount / priorPrice * 100 : null);
  return { amount: resolvedAmount, percent: resolvedPercent };
}

export interface PositionComputedMetrics {
  quantity: number;
  hasMarketPrice: boolean;
  latestPrice: number | null;
  averageCost: number;
  averageCostInCurrency: number | null;
  totalCostNative: number;
  totalCostInCurrency: number | null;
  marketValueNative: number | null;
  marketValueInCurrency: number | null;
  marketValueDisplay: string;
  unitCostDisplay: string;
  unrealizedPnlNative: number | null;
  unrealizedPnlInCurrency: number | null;
  unrealizedPnlPct: number | null;
  unrealizedPnlPctInCurrency: number | null;
  realizedPnlInCurrency: number | null;
  dailyChangePercent: number | null;
  dailyChangeAmountNative: number | null;
  dailyPnlNative: number | null;
  dailyChangeAmountDisplay: string;
  activePnlLabel: string;
  activePnlPercent: number | null;
  activePnlPercentDisplay: string;
  activePnlAmount: number | null;
  activePnlAmountDisplay: string;
  isPositive: boolean;
  isStale: boolean;
}

function resolvePositionCostInCurrency(
  position: PortfolioPosition,
  targetCurrency: CurrencyCode,
  totalCostNative: number,
  quantity: number
): { totalCost: number | null; averageCost: number | null } {
  const posCurrency: CurrencyCode = position.currency || 'TRY';
  const rawTotal = targetCurrency === 'TRY' ? position.remaining_cost_try : position.remaining_cost_usd;
  const rawAvg = targetCurrency === 'TRY' ? position.average_cost_try : position.average_cost_usd;

  if (rawTotal !== undefined) {
    const totalCost = rawTotal === null ? null : Number(rawTotal);
    const averageCost =
      rawAvg !== undefined
        ? (rawAvg === null ? null : Number(rawAvg))
        : (totalCost !== null && quantity > 0 ? totalCost / quantity : null);
    return {
      totalCost: totalCost !== null && Number.isFinite(totalCost) ? totalCost : null,
      averageCost: averageCost !== null && Number.isFinite(averageCost) ? averageCost : null,
    };
  }

  if (posCurrency === targetCurrency) {
    const avg = Number(position.average_cost);
    return {
      totalCost: totalCostNative,
      averageCost: Number.isFinite(avg) ? avg : (quantity > 0 ? totalCostNative / quantity : null),
    };
  }

  return { totalCost: null, averageCost: null };
}

export function resolvePositionRealizedPnlInCurrency(
  position: PortfolioPosition,
  targetCurrency: CurrencyCode
): number | null {
  const posCurrency: CurrencyCode = position.currency || 'TRY';
  const raw = targetCurrency === 'TRY' ? position.realized_pnl_try : position.realized_pnl_usd;
  if (raw !== undefined) {
    if (raw === null) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }
  const nativeRealized = Number(position.realized_pnl ?? 0);
  if (posCurrency === targetCurrency || nativeRealized === 0) {
    return Number.isFinite(nativeRealized) ? nativeRealized : null;
  }
  return null;
}

/**
 * Computes all display and financial metrics for a single position card / detail view.
 * If market price or historical FX cost basis is unavailable, never fabricates values.
 */
export function computePositionMetrics(
  position: PortfolioPosition,
  pnlMode: PnlMode,
  currencyMode: CurrencyMode,
  usdTryRate: number | null
): PositionComputedMetrics {
  const quantity = Number(position.quantity) || 0;
  const rawLatest = position.latest_price;
  const numLatest = rawLatest != null ? Number(rawLatest) : null;
  const hasMarketPrice = numLatest != null && Number.isFinite(numLatest) && numLatest > 0;
  const latestPrice = hasMarketPrice ? numLatest : null;

  const averageCost = Number(position.average_cost) || 0;
  const totalCostNative = Number(position.remaining_cost_basis) || (quantity * averageCost);

  const positionCurrency: CurrencyCode = position.currency || 'TRY';
  const isStale = Boolean(position.price_is_stale);

  const { totalCost: totalCostInCurrency, averageCost: averageCostInCurrency } =
    resolvePositionCostInCurrency(position, currencyMode, totalCostNative, quantity);
  const realizedPnlInCurrency = resolvePositionRealizedPnlInCurrency(position, currencyMode);
  const unitCostDisplay =
    averageCostInCurrency !== null ? formatCurrency(averageCostInCurrency, currencyMode) : '—';

  if (!hasMarketPrice || latestPrice === null) {
    return {
      quantity,
      hasMarketPrice: false,
      latestPrice: null,
      averageCost,
      averageCostInCurrency,
      totalCostNative,
      totalCostInCurrency,
      marketValueNative: null,
      marketValueInCurrency: null,
      marketValueDisplay: '—',
      unitCostDisplay,
      unrealizedPnlNative: null,
      unrealizedPnlInCurrency: null,
      unrealizedPnlPct: null,
      unrealizedPnlPctInCurrency: null,
      realizedPnlInCurrency,
      dailyChangePercent: null,
      dailyChangeAmountNative: null,
      dailyPnlNative: null,
      dailyChangeAmountDisplay: '—',
      activePnlLabel: pnlMode === 'DAILY' ? 'G' : 'T',
      activePnlPercent: null,
      activePnlPercentDisplay: '—',
      activePnlAmount: null,
      activePnlAmountDisplay: '—',
      isPositive: true,
      isStale,
    };
  }

  const marketValueNative = quantity * latestPrice;
  const marketValueInCurrency = convertPositionMonetaryValue(
    marketValueNative,
    positionCurrency,
    currencyMode,
    usdTryRate
  );
  const unrealizedPnlNative =
    position.unrealized_pnl != null
      ? Number(position.unrealized_pnl)
      : marketValueNative - totalCostNative;
  const unrealizedPnlPct =
    totalCostNative > 0 ? (unrealizedPnlNative / totalCostNative) * 100 : 0;

  const unrealizedPnlInCurrency =
    marketValueInCurrency !== null && totalCostInCurrency !== null
      ? marketValueInCurrency - totalCostInCurrency
      : null;
  const unrealizedPnlPctInCurrency =
    unrealizedPnlInCurrency !== null && totalCostInCurrency !== null && totalCostInCurrency > 0
      ? (unrealizedPnlInCurrency / totalCostInCurrency) * 100
      : null;

  const { percent: dailyChangePercent, amount: dailyChangeAmountNative } = resolveDailyChange(
    latestPrice, position.change_amount, position.change_percent
  );
  const dailyPnlNative = dailyChangeAmountNative !== null ? quantity * dailyChangeAmountNative : null;
  const dailyPnlInCurrency = convertPositionMonetaryValue(
    dailyPnlNative,
    positionCurrency,
    currencyMode,
    usdTryRate
  );

  const isDaily = pnlMode === 'DAILY';
  const activePnlPercent = isDaily ? dailyChangePercent : unrealizedPnlPctInCurrency;
  const activePnlAmount = isDaily ? dailyPnlInCurrency : unrealizedPnlInCurrency;
  const isPositive =
    activePnlAmount !== null
      ? activePnlAmount >= 0
      : activePnlPercent !== null
        ? activePnlPercent >= 0
        : true;

  const activePnlLabel = isDaily ? 'G' : 'T';
  const activePnlPercentDisplay =
    activePnlPercent !== null ? formatPercentage(activePnlPercent) : '—';
  const marketValueDisplay =
    marketValueInCurrency !== null ? formatCurrency(marketValueInCurrency, currencyMode) : '—';
  const dailyChangeAmountDisplay =
    dailyPnlInCurrency !== null
      ? `${dailyPnlInCurrency >= 0 ? '+' : ''}${formatCurrency(dailyPnlInCurrency, currencyMode)}`
      : '—';
  const activePnlAmountDisplay =
    activePnlAmount !== null
      ? `${activePnlLabel}: ${activePnlAmount >= 0 ? '+' : ''}${formatCurrency(activePnlAmount, currencyMode)}`
      : '—';

  return {
    quantity,
    hasMarketPrice: true,
    latestPrice,
    averageCost,
    averageCostInCurrency,
    totalCostNative,
    totalCostInCurrency,
    marketValueNative,
    marketValueInCurrency,
    marketValueDisplay,
    unitCostDisplay,
    unrealizedPnlNative,
    unrealizedPnlInCurrency,
    unrealizedPnlPct,
    unrealizedPnlPctInCurrency,
    realizedPnlInCurrency,
    dailyChangePercent,
    dailyChangeAmountNative,
    dailyPnlNative,
    dailyChangeAmountDisplay,
    activePnlLabel,
    activePnlPercent,
    activePnlPercentDisplay,
    activePnlAmount,
    activePnlAmountDisplay,
    isPositive,
    isStale,
  };
}

export type AllocationKey = 'BIST' | 'CRYPTO' | 'TEFAS' | 'NASDAQ' | 'FX' | 'CASH';

export interface AllocationItem {
  key: AllocationKey;
  label: string;
  fullName: string;
  pct: number;
  valueTry: number;
  dotColor: string;
}

export interface PortfolioStats {
  // 1. Positions Market Value
  positionsMarketValueTry: number | null; // null if partial valuation
  knownPositionsMarketValueTry: number;

  // 2. Cash Values
  cashValueTry: number | null; // null if USD cash exists and rate is missing
  knownCashValueTry: number;
  cashTry: number | null;
  cashUsd: number | null;

  // 3. Total Portfolio Value = Positions Market Value + Available Cash
  totalPortfolioValueTry: number | null; // null if partial valuation
  knownPortfolioValueTry: number;

  // 4. Position PnL and Cost Basis (Cost basis does NOT include cash)
  totalCostTry: number | null;
  totalCostUsd: number | null;
  unrealizedPnlTry: number | null;
  unrealizedPnlUsd: number | null;
  totalPnlPct: number | null;
  totalPnlPctUsd: number | null;
  dailyPnlTry: number | null;
  dailyPnlPct: number | null;
  totalRealizedPnlTry: number | null; // Includes sold-out instruments; never added to wealth.
  totalRealizedPnlUsd: number | null;

  // 5. Valuation Completeness & Diagnostics
  isValuationComplete: boolean;
  missingPriceCount: number;
  stalePriceCount: number;
  hasUsdExposure: boolean;
  isFxRateAvailable: boolean;
  isFxRateStale: boolean;
  fxRate: number | null;
  fxRateAt: string | null;
  valuationWarning: string | null;

  categoryValues: {
    BIST: number;
    CRYPTO: number;
    TEFAS: number;
    NASDAQ: number;
    FX: number;
    CASH: number;
  };
}

/** Portfolio valuation with moving average cost and optional manual cash. */
export function calculatePortfolioStats(
  positions: PortfolioPosition[],
  cash: PortfolioCash | null,
  fxRateInfo: FxRateInfo | null,
  realizedPnl: PortfolioRealizedPnl | null = null
): PortfolioStats {
  const fxRate = fxRateInfo?.rate ?? null;
  const isFxRateAvailable = Boolean(fxRateInfo?.isAvailable && fxRate !== null && fxRate > 0);
  const isFxRateStale = Boolean(fxRateInfo?.isStale);

  let knownPositionsMarketValueTry = 0;
  let knownPositionsMarketValueUsd = 0;
  let totalCostTry = 0;
  let totalCostUsd = 0;
  let hasMissingCostTry = false;
  let hasMissingCostUsd = false;
  let hasTryExposure = false;
  let dailyPnlTry = 0;
  let hasMissingDailyChange = false;

  let bistValueTry = 0;
  let cryptoValueTry = 0;
  let tefasValueTry = 0;
  let nasdaqValueTry = 0;
  let fxValueTry = 0;

  let missingPriceCount = 0;
  let stalePriceCount = 0;
  let hasUsdExposure = false;

  for (const p of positions) {
    const isUsd = p.currency === 'USD';
    if (isUsd) hasUsdExposure = true;
    else hasTryExposure = true;

    if (p.price_is_stale) stalePriceCount++;

    const rawLatest = p.latest_price;
    const numLatest = rawLatest != null ? Number(rawLatest) : null;
    const hasPrice = numLatest != null && Number.isFinite(numLatest) && numLatest > 0;

    if (!hasPrice) {
      missingPriceCount++;
    }

    const quantity = Number(p.quantity) || 0;
    const avgCost = Number(p.average_cost) || 0;
    const remainingCost = Number(p.remaining_cost_basis) || (quantity * avgCost);

    const { totalCost: posCostTry } = resolvePositionCostInCurrency(p, 'TRY', remainingCost, quantity);
    const { totalCost: posCostUsd } = resolvePositionCostInCurrency(p, 'USD', remainingCost, quantity);
    if (posCostTry === null) hasMissingCostTry = true;
    else totalCostTry += posCostTry;
    if (posCostUsd === null) hasMissingCostUsd = true;
    else totalCostUsd += posCostUsd;

    // Determine FX multiplier for current valuation
    const rateMultiplier = isUsd ? fxRate : 1;
    const usdMultiplier = isUsd ? 1 : (fxRate !== null && fxRate > 0 ? 1 / fxRate : null);

    if (hasPrice && numLatest !== null) {
      const posValueNative = quantity * numLatest;
      if (rateMultiplier !== null) {
        const posValueTry = posValueNative * rateMultiplier;
        knownPositionsMarketValueTry += posValueTry;

        const change = resolveDailyChange(numLatest, p.change_amount, p.change_percent);
        if (change.amount === null && quantity !== 0) hasMissingDailyChange = true;
        else if (change.amount !== null) dailyPnlTry += quantity * change.amount * rateMultiplier;

        if (p.market === 'BIST100') bistValueTry += posValueTry;
        else if (p.market === 'CRYPTO') cryptoValueTry += posValueTry;
        else if (p.market === 'TEFAS') tefasValueTry += posValueTry;
        else if (p.market === 'NASDAQ100') nasdaqValueTry += posValueTry;
        else if (p.market === 'FX') fxValueTry += posValueTry;
      }
      if (usdMultiplier !== null) {
        knownPositionsMarketValueUsd += posValueNative * usdMultiplier;
      }
    }
  }

  const rawCashTry = cash?.tryBalance ?? 0;
  const rawCashUsd = cash?.usdBalance ?? 0;
  let totalRealizedPnlTry: number | null = 0;
  let totalRealizedPnlUsd: number | null = 0;
  if (realizedPnl) {
    if (realizedPnl.totalTryPnl !== undefined || realizedPnl.totalUsdPnl !== undefined) {
      totalRealizedPnlTry = realizedPnl.totalTryPnl ?? null;
      totalRealizedPnlUsd = realizedPnl.totalUsdPnl ?? null;
    } else {
      // Legacy server or offline cache without totalTryPnl/totalUsdPnl cannot prove
      // cross-currency FX realized P/L (e.g. 0 USD P/L can still carry TRY FX P/L).
      totalRealizedPnlTry = null;
      totalRealizedPnlUsd = null;
    }
  }

  if (rawCashUsd != null && rawCashUsd > 0) {
    hasUsdExposure = true;
  }

  // Calculate Cash Value in TRY
  let cashValueTry: number | null = null;
  let knownCashValueTry = 0;

  if (rawCashTry !== null && rawCashUsd !== null) {
    knownCashValueTry += rawCashTry;
    if (rawCashUsd === 0) {
      cashValueTry = rawCashTry;
    } else if (fxRate !== null) {
      const usdInTry = rawCashUsd * fxRate;
      knownCashValueTry += usdInTry;
      cashValueTry = rawCashTry + usdInTry;
    } else {
      cashValueTry = null; // Cannot value USD cash without live FX rate
    }
  }

  // Valuation completeness assessment
  const hasMissingUsdRate = hasUsdExposure && !isFxRateAvailable;
  const isPositionsValuationComplete =
    missingPriceCount === 0 && (!positions.some((p) => p.currency === 'USD') || isFxRateAvailable);
  const isValuationComplete =
    isPositionsValuationComplete &&
    (cashValueTry !== null || (rawCashUsd ?? 0) === 0);

  let valuationWarning: string | null = null;
  if (missingPriceCount > 0) {
    valuationWarning = `${missingPriceCount} varlığın piyasa fiyatı henüz alınamadı, portföy toplamı kısmi gösteriliyor.`;
  } else if (hasMissingUsdRate) {
    valuationWarning = 'Canlı USD/TRY kuru alınamadı, USD varlıkların TRY toplamı eksik olabilir.';
  } else if (isFxRateStale && (hasUsdExposure || hasTryExposure)) {
    valuationWarning = 'USD/TRY kuru güncel olmayabilir.';
  } else if (stalePriceCount > 0) {
    valuationWarning = `${stalePriceCount} varlığın fiyatı güncel olmayabilir.`;
  }

  const positionsMarketValueTry = isPositionsValuationComplete ? knownPositionsMarketValueTry : null;
  const isPositionsValuationCompleteUsd =
    missingPriceCount === 0 && (!hasTryExposure || isFxRateAvailable);
  const positionsMarketValueUsd = isPositionsValuationCompleteUsd ? knownPositionsMarketValueUsd : null;
  const totalPortfolioValueTry =
    isValuationComplete && cashValueTry !== null && positionsMarketValueTry !== null
      ? positionsMarketValueTry + cashValueTry
      : null;
  const knownPortfolioValueTry = knownPositionsMarketValueTry + knownCashValueTry;

  const resolvedTotalCostTry = hasMissingCostTry ? null : totalCostTry;
  const resolvedTotalCostUsd = hasMissingCostUsd ? null : totalCostUsd;

  const unrealizedPnlTry =
    positionsMarketValueTry !== null && resolvedTotalCostTry !== null
      ? positionsMarketValueTry - resolvedTotalCostTry
      : null;
  const unrealizedPnlUsd =
    positionsMarketValueUsd !== null && resolvedTotalCostUsd !== null
      ? positionsMarketValueUsd - resolvedTotalCostUsd
      : null;
  const totalPnlPct =
    resolvedTotalCostTry !== null && resolvedTotalCostTry > 0 && unrealizedPnlTry !== null
      ? (unrealizedPnlTry / resolvedTotalCostTry) * 100
      : null;
  const totalPnlPctUsd =
    resolvedTotalCostUsd !== null && resolvedTotalCostUsd > 0 && unrealizedPnlUsd !== null
      ? (unrealizedPnlUsd / resolvedTotalCostUsd) * 100
      : null;
  const dailyPnlAvailable = isPositionsValuationComplete && !hasMissingDailyChange;
  const dailyPnlPct =
    dailyPnlAvailable && knownPositionsMarketValueTry - dailyPnlTry > 0
      ? (dailyPnlTry / (knownPositionsMarketValueTry - dailyPnlTry)) * 100 : null;

  return {
    positionsMarketValueTry,
    knownPositionsMarketValueTry,
    cashValueTry,
    knownCashValueTry,
    cashTry: rawCashTry,
    cashUsd: rawCashUsd,
    totalPortfolioValueTry,
    knownPortfolioValueTry,
    totalCostTry: resolvedTotalCostTry,
    totalCostUsd: resolvedTotalCostUsd,
    unrealizedPnlTry,
    unrealizedPnlUsd,
    totalPnlPct,
    totalPnlPctUsd,
    dailyPnlTry: dailyPnlAvailable ? dailyPnlTry : null,
    dailyPnlPct,
    totalRealizedPnlTry,
    totalRealizedPnlUsd,
    isValuationComplete,
    missingPriceCount,
    stalePriceCount,
    hasUsdExposure,
    isFxRateAvailable,
    isFxRateStale,
    fxRate,
    fxRateAt: fxRateInfo?.rateAt ?? null,
    valuationWarning,
    categoryValues: {
      BIST: bistValueTry,
      CRYPTO: cryptoValueTry,
      TEFAS: tefasValueTry,
      NASDAQ: nasdaqValueTry,
      FX: fxValueTry,
      CASH: cashValueTry ?? rawCashTry,
    },
  };
}

/** Portfolio valuation with moving average cost and optional manual cash. */
export function calculateAllocationItems(stats: PortfolioStats): AllocationItem[] {
  const cashTry = stats.cashValueTry ?? (stats.cashTry ?? 0);

  const rawList: Omit<AllocationItem, 'pct'>[] = [
    {
      key: 'BIST',
      label: 'BIST',
      fullName: 'BIST Hisseleri',
      dotColor: '#5F806F',
      valueTry: stats.categoryValues.BIST,
    },
    {
      key: 'CRYPTO',
      label: 'Kripto',
      fullName: 'Kripto Varlıklar',
      dotColor: '#B98B4D',
      valueTry: stats.categoryValues.CRYPTO,
    },
    {
      key: 'TEFAS',
      label: 'Fonlar',
      fullName: 'TEFAS Fonları',
      dotColor: '#667B96',
      valueTry: stats.categoryValues.TEFAS,
    },
    {
      key: 'NASDAQ',
      label: 'NASDAQ',
      fullName: 'ABD / Nasdaq Hisseleri',
      dotColor: '#725766',
      valueTry: stats.categoryValues.NASDAQ,
    },
    {
      key: 'FX',
      label: 'FX / Altın',
      fullName: 'FX & Kıymetli Madenler',
      dotColor: '#D0A567',
      valueTry: stats.categoryValues.FX,
    },
    {
      key: 'CASH',
      label: 'Nakit',
      fullName: 'Likit Serbest Nakit',
      dotColor: '#988F94',
      valueTry: cashTry,
    },
  ];

  const positiveItems = rawList.filter((item) => Number.isFinite(item.valueTry) && item.valueTry > 0);
  const totalPositiveAssets = positiveItems.reduce((sum, item) => sum + item.valueTry, 0);
  if (totalPositiveAssets <= 0) return [];
  const items = positiveItems.map((item) => {
    const exact = item.valueTry / totalPositiveAssets * 100;
    return { ...item, pct: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let remaining = 100 - items.reduce((sum, item) => sum + item.pct, 0);
  const ranked = [...items].sort((a, b) => b.remainder - a.remainder);
  for (const item of ranked) {
    if (remaining <= 0) break;
    item.pct += 1;
    remaining -= 1;
  }
  return items.map(({ remainder: _remainder, ...item }) => item);
}



