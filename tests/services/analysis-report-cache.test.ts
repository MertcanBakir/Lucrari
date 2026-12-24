import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  clearAnalysisReportCache,
  loadAnalysisReportCache,
  saveAnalysisReportCache,
} from '@/services/analysis/analysis-report-cache';
import type { AnalysisRecord, AnalysisReport } from '@/types/analysis';

const mockFiles = (jest.requireMock('expo-file-system') as { __files: Map<string, string> }).__files;

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(),
}));

const storage = jest.mocked(AsyncStorage);
const values = new Map<string, string>();
const report: AnalysisReport = {
  sections: [{ code: 'market', title: 'Market', contentMarkdown: 'ok', parts: {} }],
  effectiveConfig: { quick: { provider: 'openai', model: 'm' }, deep: { provider: 'openai', model: 'm' }, researchRounds: 1, riskRounds: 1, analysts: ['market'], language: 'tr' },
  upstreamVersion: '1',
};
const record = (id: string, day: number): AnalysisRecord => ({
  id, ticker: 'AAPL', status: 'success', stage: 'finished', createdAt: `2026-12-${String(day).padStart(2, '0')}T00:00:00Z`,
  startedAt: null, finishedAt: `2026-12-${String(day).padStart(2, '0')}T01:00:00Z`, analysisDate: '2026-12-01',
  errorCode: null, replayed: null,
});

beforeEach(async () => {
  values.clear();
  mockFiles.clear();
  storage.getItem.mockImplementation(async (key) => values.get(key) ?? null);
  storage.setItem.mockImplementation(async (key, value) => { values.set(key, value); });
  storage.removeItem.mockImplementation(async (key) => { values.delete(key); });
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  await clearAnalysisReportCache();
});

it('keeps the newest three complete reports and opens them after reload', async () => {
  for (let day = 1; day <= 4; day++) await saveAnalysisReportCache('user-a', record(`r${day}`, day), report);
  const result = await loadAnalysisReportCache('user-a');
  expect(result.items.map((item) => item.record.id)).toEqual(['r4', 'r3', 'r2']);
  expect(result.items[0].report.sections[0].title).toBe('Market');
});

it('preserves optional statistics in cached reports and accepts older cache entries', async () => {
  const statistics = {
    summary: { totalSeconds: null, preAnalysisSeconds: 3, parallelSeconds: null, llmCalls: 1, inputTokens: 20, outputTokens: 10, httpRequests: null, retries: null, timeouts: null, fallbacks: null, partialFields: ['input_tokens' as const] },
    timeline: [{ id: 'run_0', label: 'Market Analyst', startSeconds: 3, endSeconds: 5, durationSeconds: 2 }],
  };
  await saveAnalysisReportCache('user-a', record('r1', 1), report);
  await saveAnalysisReportCache('user-a', record('r2', 2), { ...report, statistics });
  const cached = await loadAnalysisReportCache('user-a');
  expect(cached.items[0].report.statistics).toEqual(statistics);
  expect(cached.items[1].report.statistics).toBeUndefined();
});

it('does not delete existing reports when index writing fails', async () => {
  await saveAnalysisReportCache('user-a', record('r1', 1), report);
  storage.setItem.mockRejectedValueOnce(new Error('disk full'));
  await expect(saveAnalysisReportCache('user-a', record('r2', 2), report)).rejects.toThrow('disk full');
  expect((await loadAnalysisReportCache('user-a')).items.map((item) => item.record.id)).toEqual(['r1']);
});

it('clears physical files when account changes', async () => {
  await saveAnalysisReportCache('user-a', record('r1', 1), report);
  expect(mockFiles.size).toBeGreaterThan(0);
  expect((await loadAnalysisReportCache('user-b')).items).toEqual([]);
  expect(mockFiles.size).toBe(0);
  expect((await loadAnalysisReportCache('user-a')).items).toEqual([]);
});

it('removes unreadable reports without crashing', async () => {
  await saveAnalysisReportCache('user-a', record('r1', 1), report);
  const path = [...mockFiles.keys()][0];
  mockFiles.set(path, '{bad json');
  expect((await loadAnalysisReportCache('user-a')).items).toEqual([]);
  expect(mockFiles.has(path)).toBe(false);
});

it('rejects stale writes before changing the index', async () => {
  await saveAnalysisReportCache('user-a', record('r1', 1), report);
  await saveAnalysisReportCache('user-a', record('r2', 2), report, () => false);
  expect((await loadAnalysisReportCache('user-a')).items.map((item) => item.record.id)).toEqual(['r1']);
});

it('does not persist reports on web', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  await saveAnalysisReportCache('user-a', record('r1', 1), report);
  expect((await loadAnalysisReportCache('user-a')).items).toEqual([]);
});
