import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AgentScreen from '@/app/(tabs)/agent';
import { useAuth } from '@/context/auth-context';
import { useAnalysis } from '@/hooks/use-analysis';
import { authenticateRegisteredAccount } from '@/services/auth/auth-service';
import { analysis, report } from '../fixtures/ui/fixtures';

jest.mock('@/context/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/hooks/use-analysis', () => ({ useAnalysis: jest.fn() }));
jest.mock('@/services/auth/auth-service', () => ({ authenticateRegisteredAccount: jest.fn() }));
jest.mock('@/utils/logger', () => ({
  createScopedLogger: () => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

function makeAgent() {
  return {
    userId: 'user-a', isAuthReady: true, isAuthenticated: true, retryAuth: jest.fn(),
    availability: { status: 'ready' as const, ready: true, refresh: jest.fn() },
    connections: { items: [], isLoading: false, error: null, refresh: jest.fn(),
      create: jest.fn(), verify: jest.fn(), remove: jest.fn() },
    providers: { providers: [], unavailable: {} },
    modelSelection: { authType: 'personal_chatgpt', quickModel: 'm', deepModel: 'm',
      availableModels: [{ id: 'm', name: 'Test model' }] },
    isProvidersLoading: false, providersError: null, isAccessDenied: false,
    history: [], cachedReports: { items: [], lastSyncedAt: null }, historyTotalCount: 0, isHistoryLoading: false, isHistoryRefreshing: false, historyError: null,
    hasMoreHistory: false, isLoadingMore: false, loadMoreError: null, selectedAnalysis: null, selectedReport: null,
    isSelectedLoading: false, selectedError: null, isStarting: false, startError: null, canRetryStart: false,
    refreshDashboard: jest.fn(), refreshProviders: jest.fn(), loadMoreHistory: jest.fn(),
    openAnalysis: jest.fn(), closeAnalysis: jest.fn(), refreshSelected: jest.fn(),
    startNewAnalysis: jest.fn(), retryStart: jest.fn(), clearStartError: jest.fn(),
  } satisfies ReturnType<typeof useAnalysis>;
}

it('shows server state and blocks analysis actions while EC2 is stopped', () => {
  const state = makeAgent();
  jest.mocked(useAnalysis).mockReturnValue({
    ...state, availability: { status: 'stopped', ready: false, refresh: state.availability.refresh },
  });
  render(<AgentScreen />);
  expect(screen.getByText(/Analiz servisi kapalı/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Yeni analiz oluştur')).toBeDisabled();
  expect(screen.queryByText('Henüz analiz yok')).toBeNull();
  expect(screen.queryByText('API Bağlantıları')).toBeNull();
  fireEvent.press(screen.getByText('Sunucu durumunu yenile'));
  expect(state.availability.refresh).toHaveBeenCalledTimes(1);
});

it('opens a saved report while EC2 is stopped without offering refresh', () => {
  const state = makeAgent();
  const saved = { record: analysis, report };
  const hook = jest.mocked(useAnalysis).mockReturnValue({
    ...state, availability: { status: 'stopped', ready: false, refresh: state.availability.refresh },
    cachedReports: { items: [saved], lastSyncedAt: '2026-12-03T10:00:00Z' },
    selectedAnalysis: analysis, selectedReport: report,
  });
  const view = render(<AgentScreen />);
  expect(screen.getByText(/Kaydedilmiş raporlar/)).toBeOnTheScreen();
  expect(screen.getByText(/Son eşitleme/)).toBeOnTheScreen();
  fireEvent.press(screen.getByLabelText('AAPL analizini aç'));
  expect(state.openAnalysis).toHaveBeenCalledWith(analysis);
  expect(screen.queryByRole('button', { name: 'Yenile' })).toBeNull();
  hook.mockReturnValue({ ...state, availability: { status: 'stopped', ready: false, refresh: state.availability.refresh }, cachedReports: { items: [saved], lastSyncedAt: null } });
  view.rerender(<AgentScreen />);
  expect(screen.getByText('Son eşitleme —')).toBeOnTheScreen();
  hook.mockReturnValue({ ...state, availability: { status: 'stopped', ready: false, refresh: state.availability.refresh }, cachedReports: { items: [], lastSyncedAt: null } });
  view.rerender(<AgentScreen />);
  expect(screen.getByText('Kaydedilmiş rapor yok')).toBeOnTheScreen();
});

const setUser = (id: string, isGuest = false) => jest.mocked(useAuth).mockReturnValue({
  user: { id, is_anonymous: isGuest },
} as ReturnType<typeof useAuth>);

beforeEach(() => setUser('user-a'));

it('exposes model catalogue and analysis creation, then closes session-owned forms on account switch', async () => {
  const state = makeAgent();
  const hook = jest.mocked(useAnalysis).mockReturnValue(state);
  const view = render(<AgentScreen />);
  fireEvent.press(screen.getByLabelText(/Kullanılabilir AI modelleri/));
  expect(screen.getByText('Test model')).toBeOnTheScreen();
  expect(screen.getByText('Henüz analiz yok')).toBeOnTheScreen();
  fireEvent.press(screen.getByLabelText('Yeni analiz oluştur'));
  expect(await screen.findByPlaceholderText('AAPL')).toBeOnTheScreen();
  fireEvent.press(screen.getByLabelText('Kapat'));
  expect(screen.queryByPlaceholderText('AAPL')).toBeNull();
  fireEvent.press(screen.getByText('API Bağlantıları'));
  await waitFor(() => expect(state.connections.refresh).toHaveBeenCalled());
  expect(screen.getByRole('header', { name: 'API Bağlantıları' })).toBeOnTheScreen();
  setUser('user-b');
  hook.mockReturnValue({ ...state, userId: 'user-b' });
  view.rerender(<AgentScreen />);
  expect(screen.queryByRole('header', { name: 'API Bağlantıları' })).toBeNull();
});

it('guides denied guest accounts to sign-in and offers auth retry', () => {
  const state = makeAgent();
  setUser('guest-a', true);
  const hook = jest.mocked(useAnalysis).mockReturnValue({ ...state, isAccessDenied: true, modelSelection: null, providers: null });
  const view = render(<AgentScreen />);
  expect(screen.getByText('Analizlerini görmek için giriş yap')).toBeOnTheScreen();
  expect(screen.getByLabelText('Yeni analiz oluştur')).toBeDisabled();
  fireEvent.press(screen.getByText('Giriş Yap veya Hesap Oluştur'));
  expect(screen.getByLabelText('E-posta')).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: 'Kapat' }));
  hook.mockReturnValue({ ...state, isAuthenticated: false });
  view.rerender(<AgentScreen />);
  fireEvent.press(screen.getByRole('button', { name: 'Tekrar Dene' }));
  expect(state.retryAuth).toHaveBeenCalledTimes(1);
  expect(authenticateRegisteredAccount).not.toHaveBeenCalled();
});

it('keeps data visible for background errors and retries history and model loading', async () => {
  const state = makeAgent();
  const hook = jest.mocked(useAnalysis).mockReturnValue({
    ...state, history: [analysis], historyTotalCount: 1, historyError: 'Dashboard unreachable',
    loadMoreError: 'Page unavailable', providersError: 'Catalog unavailable',
  });
  const view = render(<AgentScreen />);
  fireEvent.press(screen.getByLabelText('AAPL analizini aç'));
  expect(state.openAnalysis).toHaveBeenCalledWith(analysis);
  fireEvent.press(screen.getByText('Yenile'));
  expect(state.refreshProviders).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Dashboard unreachable')).toBeOnTheScreen();
  expect(screen.getByText('Page unavailable')).toBeOnTheScreen();
  const [dashboardRetry, footerRetry] = screen.getAllByRole('button', { name: 'Tekrar Dene' });
  fireEvent.press(dashboardRetry);
  expect(state.refreshDashboard).toHaveBeenCalledTimes(1);
  fireEvent.press(footerRetry);
  expect(state.loadMoreHistory).toHaveBeenCalledTimes(1);
  hook.mockReturnValue({ ...state, historyError: 'History unavailable' });
  view.rerender(<AgentScreen />);
  expect(screen.getByText('Geçmiş yüklenemedi')).toBeOnTheScreen();
  hook.mockReturnValue({ ...state, isAuthReady: false, isHistoryLoading: true });
  view.rerender(<AgentScreen />);
  expect(screen.getByText(/Oturum hazırlanıyor/)).toBeOnTheScreen();
  expect(screen.getByText(/Analizlerin yükleniyor/)).toBeOnTheScreen();
});

it('shows loading and unavailable connection summaries and opens the signed-out account form', async () => {
  const state = makeAgent();
  const hook = jest.mocked(useAnalysis).mockReturnValue({ ...state, connections: { ...state.connections, isLoading: true } });
  const view = render(<AgentScreen />);
  expect(screen.getByText('Bağlantılar yükleniyor…')).toBeOnTheScreen();
  hook.mockReturnValue({ ...state, connections: { ...state.connections, error: 'offline' } });
  view.rerender(<AgentScreen />);
  expect(screen.getByText('Bağlantı durumunu görüntüleyin')).toBeOnTheScreen();
  hook.mockReturnValue({ ...state, isLoadingMore: true, historyTotalCount: null });
  view.rerender(<AgentScreen />);
  expect(screen.getByText('Geçmiş ve devam eden raporlar')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Yeni Analiz'));
  expect(await screen.findByPlaceholderText('AAPL')).toBeOnTheScreen();
  fireEvent.press(screen.getByLabelText('Kapat'));
  hook.mockReturnValue({ ...state, isAuthenticated: false, modelSelection: null, providers: null });
  jest.mocked(useAuth).mockReturnValue({ user: null } as ReturnType<typeof useAuth>);
  view.rerender(<AgentScreen />);
  fireEvent.press(screen.getByText('Giriş Yap veya Hesap Oluştur'));
  expect(screen.getByLabelText('E-posta')).toBeOnTheScreen();
});

it('updates the Agent version badge and hides it for legacy responses', () => {
  const state = makeAgent();
  const hook = jest.mocked(useAnalysis).mockReturnValue({
    ...state, availability: { ...state.availability, version: 'v1.4.2' },
  });
  const view = render(<AgentScreen />);
  expect(screen.getByLabelText('FinBotAgents sürümü v1.4.2')).toBeOnTheScreen();
  hook.mockReturnValue(state);
  view.rerender(<AgentScreen />);
  expect(screen.queryByText('v1.4.2')).toBeNull();
});
