import {
  checkSupabaseHealth,
  clearSupabaseHealthCache,
  getSupabaseHealthCacheSnapshot,
  subscribeSupabaseHealth,
  SUPABASE_HEALTH_CACHE_TTL_MS,
} from '@/services/supabase/health';
import { getSupabaseClient } from '@/services/supabase/client';
import { getSupabaseConfig, validateSupabaseConfig } from '@/services/supabase/config';
import { deferred } from '../fixtures/helpers/deferred';
import { logger } from '@/utils/logger';

jest.mock('@/services/supabase/config', () => ({
  ...jest.requireActual('@/services/supabase/config'),
  getSupabaseConfig: jest.fn(),
  validateSupabaseConfig: jest.fn(),
}));
jest.mock('@/services/supabase/client', () => ({ getSupabaseClient: jest.fn() }));

const endpoint = 'https://health-test.supabase.co';
const key = 'sb_publishable_123456789012345';
const select = jest.fn();
const limit = jest.fn();
const from = jest.fn();
const selectColumns = jest.fn();
const getSession = jest.fn();
const configuration = {
  isValid: true, url: endpoint, anonKey: key, keyType: 'publishable' as const, errors: [], warnings: [],
};
let fetchHealth: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(validateSupabaseConfig).mockReturnValue(configuration);
  jest.mocked(getSupabaseConfig).mockReturnValue({ url: endpoint, anonKey: key, isConfigured: true });
  jest.mocked(getSupabaseClient).mockReturnValue({
    from,
    auth: { getSession },
  } as unknown as ReturnType<typeof getSupabaseClient>);
  from.mockReturnValue({ select: selectColumns });
  selectColumns.mockReturnValue({ limit });
  limit.mockReturnValue({ abortSignal: select });
  select.mockResolvedValue({ data: [{ id: 'test' }], error: null });
  getSession.mockResolvedValue({ data: { session: null }, error: null });
  fetchHealth = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
  clearSupabaseHealthCache();
  logger.clearLogs();
  logger.setSilent(true);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  clearSupabaseHealthCache();
  logger.clearLogs();
  logger.setSilent(false);
});

it('reports invalid configuration before attempting network or database access', async () => {
  jest.mocked(validateSupabaseConfig).mockReturnValue({
    ...configuration, isValid: false, url: null, errors: ['missing URL'],
  });
  const report = await checkSupabaseHealth();
  expect(report).toMatchObject({ overallStatus: 'unconfigured', isConfigured: false, averageLatencyMs: null });
  expect(report.checks).toEqual([expect.objectContaining({ id: 'config', status: 'fail' })]);
  expect(getSupabaseHealthCacheSnapshot()?.report).toBe(report);
  expect(fetchHealth).not.toHaveBeenCalled();
  expect(getSupabaseClient).not.toHaveBeenCalled();
});

it('deduplicates concurrent checks, serves fresh cache, and refreshes after TTL or on demand', async () => {
  const gateway = deferred<Response>();
  fetchHealth.mockReturnValueOnce(gateway.promise);
  const brokenSubscriber = subscribeSupabaseHealth(() => { throw new Error('subscriber failure'); });
  const listener = jest.fn();
  const unsubscribe = subscribeSupabaseHealth(listener);
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000);

  const first = checkSupabaseHealth();
  const second = checkSupabaseHealth({ forceRefresh: true });
  gateway.resolve(new Response(null, { status: 200 }));
  const report = await first;
  expect(await second).toBe(report);
  expect(await checkSupabaseHealth()).toBe(report);
  expect(fetchHealth).toHaveBeenCalledTimes(1);
  expect(fetchHealth).toHaveBeenCalledWith(`${endpoint}/auth/v1/health`, expect.objectContaining({
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  }));
  expect(report.overallStatus).toBe('healthy');
  expect(from).toHaveBeenCalledWith('instruments');
  expect(selectColumns).toHaveBeenCalledWith('id');
  expect(limit).toHaveBeenCalledWith(1);
  expect(select).toHaveBeenCalledWith(expect.any(AbortSignal));
  expect(report.checks.map(({ id, status }) => [id, status])).toEqual([
    ['config', 'pass'], ['gateway', 'pass'], ['rest_db', 'pass'], ['auth', 'pass'],
  ]);
  expect(listener).toHaveBeenCalledWith(report);

  unsubscribe();
  brokenSubscriber();
  now.mockReturnValue(1000 + SUPABASE_HEALTH_CACHE_TTL_MS);
  expect(await checkSupabaseHealth()).not.toBe(report);
  await checkSupabaseHealth({ forceRefresh: true });
  expect(fetchHealth).toHaveBeenCalledTimes(3);
  expect(listener).toHaveBeenCalledTimes(1);
});

it.each([
  [401, '42P01', 'auth error', 'unhealthy', ['fail', 'fail', 'warn']],
  [200, 'PGRST205', null, 'unhealthy', ['pass', 'fail', 'pass']],
  [200, '42703', null, 'unhealthy', ['pass', 'fail', 'pass']],
  [200, 'PGRST204', null, 'unhealthy', ['pass', 'fail', 'pass']],
  [200, '42501', null, 'unhealthy', ['pass', 'fail', 'pass']],
  [503, 'PGRST301', null, 'degraded', ['warn', 'warn', 'pass']],
  [200, 'OTHER', null, 'degraded', ['pass', 'warn', 'pass']],
] as const)('classifies gateway %i and database %s', async (http, dbCode, authError, overall, statuses) => {
  fetchHealth.mockResolvedValue(new Response(null, { status: http }));
  select.mockResolvedValue({ data: null, error: { code: dbCode, message: 'database response' } });
  getSession.mockResolvedValue({
    data: { session: { user: { email: 'tester@example.test' } } },
    error: authError ? { message: authError } : null,
  });
  const report = await checkSupabaseHealth();
  expect(report.checks[0].status).toBe('pass');
  expect(report.overallStatus).toBe(overall);
  expect(report.checks.slice(1).map(({ status }) => status)).toEqual(statuses);
});

it('reports thrown gateway, database and auth failures together', async () => {
  jest.useFakeTimers();
  fetchHealth.mockRejectedValue(new Error('gateway offline'));
  select.mockRejectedValue('database offline');
  getSession.mockRejectedValue(new Error('auth offline'));
  const report = await checkSupabaseHealth();
  expect(report).toMatchObject({ overallStatus: 'unhealthy', averageLatencyMs: null });
  expect(report.checks.slice(1).map(({ status, latencyMs }) => [status, latencyMs]))
    .toEqual([['fail', null], ['fail', null], ['fail', null]]);
  expect(report.checks[1].message).toContain('gateway offline');
  expect(report.checks[3].message).toContain('auth offline');
});

it('warns on slow responses and configuration warnings without exposing credentials', async () => {
  jest.mocked(validateSupabaseConfig).mockReturnValue({ ...configuration, warnings: ['legacy key'] });
  jest.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(2000)
    .mockReturnValueOnce(2000).mockReturnValueOnce(3300)
    .mockReturnValueOnce(3300).mockReturnValueOnce(4700);
  select.mockResolvedValueOnce({ data: [], error: null });
  getSession.mockResolvedValueOnce({ data: { session: { user: {} } }, error: null });
  const report = await checkSupabaseHealth();
  expect(report.overallStatus).toBe('degraded');
  expect(report.checks.map(({ status }) => status)).toEqual(['warn', 'warn', 'warn', 'warn']);
  expect(JSON.stringify(report)).not.toContain(key);
  expect(report.checks[3].message).toContain('Anonim');
  expect(JSON.parse(logger.exportLogs())).toEqual(expect.arrayContaining([
    expect.objectContaining({ event: 'supabase.health.rest.unhealthy', context: { status: 'warn', code: null } }),
  ]));
});

it.each([
  ['table does not exist', 'fail'],
  ['Table DOES NOT EXIST', 'fail'],
  ['JWT expired', 'warn'],
  ['jwt expired', 'warn'],
  ['permission denied', 'fail'],
  ['Permission Denied', 'fail'],
] as const)('interprets PostgREST fallback message %s', async (message, expected) => {
  select.mockResolvedValueOnce({ data: null, error: { code: 'OTHER', message } });
  expect((await checkSupabaseHealth()).checks[2].status).toBe(expected);
});

it('exports the PostgREST error code without logging the raw error message', async () => {
  select.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'permission denied' } });
  await checkSupabaseHealth();
  const entry = JSON.parse(logger.exportLogs()).find((item: { event: string }) => item.event === 'supabase.health.rest.unhealthy');
  expect(entry).toMatchObject({ level: 'warn', scope: 'SupabaseHealth', context: { status: 'fail', code: '42501' } });
  expect(entry.message).not.toContain('permission denied');
});

it('times out a stalled PostgREST query, aborts it, and releases the in-flight check', async () => {
  jest.useFakeTimers();
  const stalled = deferred<{ error: null }>();
  select.mockReturnValueOnce(stalled.promise);
  const first = checkSupabaseHealth();
  await jest.advanceTimersByTimeAsync(6000);
  const report = await first;
  expect(report.checks[2]).toMatchObject({ status: 'fail', details: { code: 'TIMEOUT' } });
  expect(select.mock.calls[0][0].aborted).toBe(true);
  expect(JSON.parse(logger.exportLogs())).toEqual(expect.arrayContaining([
    expect.objectContaining({ event: 'supabase.health.rest.unhealthy', context: expect.objectContaining({ code: 'TIMEOUT' }) }),
  ]));
  await checkSupabaseHealth({ forceRefresh: true });
  expect(select).toHaveBeenCalledTimes(2);
  stalled.resolve({ error: null });
});

it('times out a stalled auth session check and releases the in-flight check', async () => {
  jest.useFakeTimers();
  const stalled = deferred<{ data: { session: null }; error: null }>();
  getSession.mockReturnValueOnce(stalled.promise);
  const first = checkSupabaseHealth();
  await jest.advanceTimersByTimeAsync(6000);
  const report = await first;
  expect(report.checks[3]).toMatchObject({ status: 'fail', details: { code: 'TIMEOUT' } });
  await checkSupabaseHealth({ forceRefresh: true });
  expect(getSession).toHaveBeenCalledTimes(2);
  stalled.resolve({ data: { session: null }, error: null });
});

it('treats an empty instruments table as a successful PostgREST query', async () => {
  select.mockResolvedValueOnce({ data: [], error: null });
  const report = await checkSupabaseHealth();
  expect(report.checks[2]).toMatchObject({ status: 'pass' });
  expect(report.checks[2].message).toContain('instruments tablosu sorgulanabilir');
});

it('uses diagnostic fallback text when low-level errors have no standard shape', async () => {
  jest.useFakeTimers();
  fetchHealth.mockRejectedValueOnce('gateway down');
  select.mockRejectedValueOnce(new Error('query down'));
  getSession.mockRejectedValueOnce('auth down');
  const report = await checkSupabaseHealth();
  expect(report.checks[1].message).toContain('Bilinmeyen ağ hatası');
  expect(report.checks[2].message).toContain('query down');
  expect(report.checks[3].message).toContain('Auth servisine ulaşılamadı');
  jest.mocked(validateSupabaseConfig).mockReturnValue({ ...configuration, isValid: false, errors: [] });
  const unconfigured = await checkSupabaseHealth({ forceRefresh: true });
  expect(unconfigured.checks[0].message).toContain('Anon Key eksik');
});
