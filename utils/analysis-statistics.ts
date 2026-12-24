import type { AnalysisStatistics, AnalysisStatisticsPartialField } from '@/types/analysis';

const PARTIAL_FIELDS: AnalysisStatisticsPartialField[] = ['input_tokens', 'output_tokens', 'http_requests', 'fallbacks'];
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isNullableNumber = (value: unknown): value is number | null | undefined => value == null || isNumber(value);
const isCount = (value: unknown): value is number => isNumber(value) && Number.isInteger(value);
const isNullableCount = (value: unknown): value is number | null | undefined => value == null || isCount(value);

export function normalizeAnalysisStatistics(raw: unknown): AnalysisStatistics | null {
  if (!isObject(raw) || !isObject(raw.summary) || !Array.isArray(raw.timeline)) return null;
  const s = raw.summary;
  if (!isNullableNumber(s.total_seconds) || !isNullableNumber(s.pre_analysis_seconds) ||
      !isNullableNumber(s.parallel_seconds) || !isCount(s.llm_calls) || !isCount(s.input_tokens) ||
      !isCount(s.output_tokens) || !isNullableCount(s.http_requests) || !isNullableCount(s.retries) ||
      !isNullableCount(s.timeouts) || !isNullableCount(s.fallbacks) || !Array.isArray(s.partial_fields) ||
      !s.partial_fields.every((field: unknown) => typeof field === 'string')) return null;
  const ids = new Set<string>();
  const timeline: AnalysisStatistics['timeline'] = [];
  for (const item of raw.timeline) {
    if (!isObject(item) || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id) ||
        typeof item.label !== 'string' || !item.label.trim() || !isNumber(item.start_seconds) ||
        !isNumber(item.end_seconds) || item.end_seconds < item.start_seconds || !isNumber(item.duration_seconds)) return null;
    ids.add(item.id);
    timeline.push({ id: item.id, label: item.label, startSeconds: item.start_seconds, endSeconds: item.end_seconds, durationSeconds: item.duration_seconds });
  }
  return {
    summary: {
      totalSeconds: s.total_seconds ?? null, preAnalysisSeconds: s.pre_analysis_seconds ?? null, parallelSeconds: s.parallel_seconds ?? null,
      llmCalls: s.llm_calls, inputTokens: s.input_tokens, outputTokens: s.output_tokens,
      httpRequests: s.http_requests ?? null, retries: s.retries ?? null, timeouts: s.timeouts ?? null, fallbacks: s.fallbacks ?? null,
      partialFields: s.partial_fields.filter((field: string): field is AnalysisStatisticsPartialField => PARTIAL_FIELDS.includes(field as AnalysisStatisticsPartialField)),
    },
    timeline,
  };
}

export function getTimelineGeometry(statistics: AnalysisStatistics) {
  const axisEnd = Math.max(statistics.summary.totalSeconds ?? 0, ...statistics.timeline.map((item) => item.endSeconds), 0);
  return {
    axisEnd,
    bars: statistics.timeline.map((item) => ({
      ...item,
      startRatio: axisEnd > 0 ? item.startSeconds / axisEnd : 0,
      widthRatio: axisEnd > 0 ? (item.endSeconds - item.startSeconds) / axisEnd : 0,
    })),
  };
}
