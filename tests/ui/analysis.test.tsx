import { normalizeAnalysisReport, reportSectionsForDisplay } from '@/utils/analysis';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { AnalysisAccountModal } from '@/components/analysis/analysis-account-modal';
import { AnalysisConnectionsModal } from '@/components/analysis/analysis-connections-modal';
import { AnalysisCreateModal } from '@/components/analysis/analysis-create-modal';
import { AnalysisDetailModal } from '@/components/analysis/analysis-detail-modal';
import { AnalysisStatisticsView } from '@/components/analysis/analysis-statistics';
import { AnalysisHistoryCard } from '@/components/analysis/analysis-history-card';
import { SafeMarkdown } from '@/components/analysis/safe-markdown';
import { authenticateRegisteredAccount } from '@/services/auth/auth-service';
import type { AnalysisProvider, AnalysisStatistics } from '@/types/analysis';
import { analysis, date, report } from '../fixtures/ui/fixtures';

jest.mock('@/services/auth/auth-service', () => ({ authenticateRegisteredAccount: jest.fn() }));
jest.mock('@/utils/logger', () => ({
  createScopedLogger: () => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

const provider: AnalysisProvider = {
  provider: 'openai', models: ['test-model'], modelOptions: [{ id: 'test-model', name: 'Test model' }], authType: 'api_key',
};
const connection = { id: 'connection-1', provider: 'openai', name: 'Kişisel bağlantı', createdAt: date, verifiedAt: null };
const statistics: AnalysisStatistics = {
  summary: { totalSeconds: 100, preAnalysisSeconds: 10, parallelSeconds: null, llmCalls: 3, inputTokens: 1457, outputTokens: 50, httpRequests: 32, retries: null, timeouts: 0, fallbacks: 1, partialFields: ['input_tokens', 'http_requests'] },
  timeline: [
    { id: 'pre_analysis', label: 'Pre-analysis', startSeconds: 0, endSeconds: 10, durationSeconds: 10 },
    { id: 'run_0', label: 'Market Analyst', startSeconds: 10, endSeconds: 60, durationSeconds: 50 },
    { id: 'run_1', label: 'Market Analyst', startSeconds: 10, endSeconds: 30, durationSeconds: 20 },
  ],
};

function createConnections(items = [connection]) {
  return {
    items, error: null, isLoading: false, refresh: jest.fn().mockResolvedValue(undefined),
    create: jest.fn().mockResolvedValue(true), verify: jest.fn().mockResolvedValue(true),
    remove: jest.fn().mockResolvedValue(true),
  };
}

afterEach(() => jest.restoreAllMocks());

it('guides a new account through confirmation, then signs in', async () => {
  const authenticate = jest.mocked(authenticateRegisteredAccount);
  authenticate.mockReset().mockResolvedValueOnce('confirm-email').mockResolvedValueOnce('signed-in');
  const close = jest.fn();
  render(<AnalysisAccountModal onClose={close} />);
  expect(screen.getByRole('button', { name: 'Giriş Yap' })).toBeDisabled();
  fireEvent.press(screen.getByRole('button', { name: 'Yeni hesap oluştur' }));
  fireEvent.changeText(screen.getByLabelText('E-posta'), 'user@example.com');
  fireEvent.changeText(screen.getByLabelText('Parola'), 'test-password');
  fireEvent.press(screen.getByRole('button', { name: 'Hesap Oluştur' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/E-posta doğrulaması gerekiyor/);
  expect(authenticate).toHaveBeenCalledWith('sign-up', 'user@example.com', 'test-password');
  expect(screen.getByRole('button', { name: 'Giriş Yap' })).toBeDisabled();
  fireEvent.changeText(screen.getByLabelText('Parola'), 'test-password');
  fireEvent.press(screen.getByRole('button', { name: 'Giriş Yap' }));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
});

it('shows sign-in errors without closing the account form', async () => {
  jest.mocked(authenticateRegisteredAccount).mockReset().mockRejectedValue(new Error('Oturum açılamadı'));
  const close = jest.fn();
  render(<AnalysisAccountModal onClose={close} />);
  fireEvent.changeText(screen.getByLabelText('E-posta'), 'user@example.com');
  fireEvent.changeText(screen.getByLabelText('Parola'), 'wrong-password');
  fireEvent.press(screen.getByRole('button', { name: 'Giriş Yap' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Oturum açılamadı');
  expect(close).not.toHaveBeenCalled();
});

it('validates a connection form, clears the submitted key and confirms removal', async () => {
  const connections = createConnections();
  render(<AnalysisConnectionsModal providers={[provider]} isProvidersLoading={false}
    providersError={null} onRefreshProviders={jest.fn()} connections={connections} onClose={jest.fn()} />);
  fireEvent.press(screen.getByRole('button', { name: 'Bağlantıyı Kontrol Et' }));
  expect(connections.verify).toHaveBeenCalledWith(connection.id);
  fireEvent.press(screen.getByRole('button', { name: 'Kaldır' }));
  fireEvent.press(screen.getByRole('button', { name: 'Vazgeç' }));
  expect(connections.remove).not.toHaveBeenCalled();
  fireEvent.press(screen.getByRole('button', { name: 'Kaldır' }));
  fireEvent.press(screen.getByRole('button', { name: 'Kaldırmayı Onayla' }));
  expect(connections.remove).toHaveBeenCalledWith(connection.id);
  fireEvent.changeText(screen.getByLabelText('Bağlantı adı'), 'a'.repeat(81));
  fireEvent.changeText(screen.getByLabelText('API anahtarı'), 'mock-key');
  fireEvent.press(screen.getByRole('button', { name: 'Kontrol Et ve Ekle' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/kontrol edin/);
  fireEvent.changeText(screen.getByLabelText('Bağlantı adı'), ' Ev ');
  fireEvent.press(screen.getByRole('button', { name: 'Kontrol Et ve Ekle' }));
  await waitFor(() => expect(connections.create).toHaveBeenCalledWith('openai', 'Ev', 'mock-key'));
  expect(screen.queryByDisplayValue('mock-key')).toBeNull();
});

it('validates the analysis inputs and submits the selected model and horizon', async () => {
  const start = jest.fn().mockResolvedValue(true);
  const close = jest.fn();
  const props = {
    visible: true, modelSelection: { authType: 'personal_chatgpt' as const,
      quickModel: 'test-model', deepModel: 'test-model', availableModels: provider.modelOptions },
    apiProviders: [provider], connections: createConnections(), isProvidersLoading: false,
    providersError: null, isStarting: false, startError: null, canRetryStart: false,
    onClose: close, onStart: start, onRetry: jest.fn(), onRefreshProviders: jest.fn(), onClearStartError: jest.fn(),
  };
  const view = render(<AnalysisCreateModal {...props} />);
  expect(screen.getByRole('button', { name: 'Analizi Başlat' })).toBeDisabled();
  fireEvent.press(screen.getByText('Kısa (1 ay)'));
  fireEvent.press(screen.getByRole('button', { name: 'Analizi Başlat' }));
  expect(screen.getByText(/Geçerli bir sembol/)).toBeOnTheScreen();
  const macro = screen.getByRole('button', { name: 'Makro Analist' });
  expect(macro).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
  fireEvent.press(macro);
  expect(screen.getByRole('button', { name: 'Makro Analist' })).toHaveProp('accessibilityState', expect.objectContaining({ selected: false }));
  fireEvent.press(screen.getByRole('button', { name: 'Makro Analist' }));
  expect(screen.queryByText('Sosyal')).toBeNull();
  fireEvent.changeText(screen.getByPlaceholderText('AAPL'), ' aapl ');
  fireEvent.changeText(screen.getByPlaceholderText('YYYY-AA-GG'), '2026-02-31');
  fireEvent.press(screen.getByRole('button', { name: 'Analizi Başlat' }));
  expect(screen.getByText(/YYYY-AA-GG biçiminde/)).toBeOnTheScreen();
  fireEvent.changeText(screen.getByPlaceholderText('YYYY-AA-GG'), '2099-01-01');
  fireEvent.press(screen.getByRole('button', { name: 'Analizi Başlat' }));
  expect(screen.getByText(/Gelecek bir tarih/)).toBeOnTheScreen();
  fireEvent.changeText(screen.getByPlaceholderText('YYYY-AA-GG'), '2020-01-01');
  fireEvent.press(screen.getByRole('button', { name: 'Analizi Başlat' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith(expect.objectContaining({
    ticker: 'AAPL', authType: 'personal_chatgpt', analysisHorizon: 'short_1m',
    analysts: expect.arrayContaining(['market', 'macro', 'news', 'fundamentals']),
  })));
  expect(start.mock.calls[0][0].analysts).toHaveLength(4);
  view.rerender(<AnalysisCreateModal {...props} startError="Sunucu meşgul" canRetryStart />);
  expect(screen.getByText('Sunucu meşgul')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Aynı İstekle Tekrar Dene'));
  expect(props.onRetry).toHaveBeenCalledTimes(1);
});

it('opens analysis history and expands a completed report section', () => {
  const open = jest.fn();
  render(<AnalysisHistoryCard item={analysis} onPress={open} />);
  fireEvent.press(screen.getByLabelText('AAPL analizini aç'));
  expect(open).toHaveBeenCalledTimes(1);
  screen.unmount();
  const close = jest.fn();
  render(<AnalysisDetailModal analysis={analysis} report={report} isLoading={false}
    error={null} onClose={close} onRefresh={jest.fn()} />);
  expect(screen.getByText('Yatırım tavsiyesi değildir.')).toBeOnTheScreen();
  fireEvent.press(screen.getByLabelText('Analiz özeti bölümünü genişlet'));
  expect(screen.getByText('Rapor hazır')).toBeOnTheScreen();
  expect(screen.getByText('Nötr görüş')).toBeOnTheScreen();
  fireEvent.press(screen.getByLabelText('Analiz özeti bölümünü daralt'));
  expect(screen.queryByText('Rapor hazır')).toBeNull();
  fireEvent.press(screen.getByLabelText('Raporu kapat'));
  expect(close).toHaveBeenCalledTimes(1);
});

it('retains warnings and retry controls for unavailable reports', () => {
  const refresh = jest.fn();
  const props = { report: null, onClose: jest.fn(), onRefresh: refresh };
  const view = render(<AnalysisDetailModal {...props} analysis={{ ...analysis, status: 'running', stage: 'analysis' }}
    isLoading error={null} />);
  expect(screen.getByText('Analiz devam ediyor')).toBeOnTheScreen();
  view.rerender(<AnalysisDetailModal {...props} analysis={{ ...analysis, status: 'failed' }}
    isLoading={false} error="Rapor alınamadı" />);
  expect(screen.getByText('Analiz tamamlanamadı')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Tekrar Dene'));
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('renders safe Markdown blocks and lets the user open an HTTPS source', () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  render(<SafeMarkdown source={'# Özet\n\n> Alıntı\n\n- Bir\n- İki\n\n1. Üç\n\n**Kalın** ve *vurgulu* ve `kod`\n\n[Kaynak](https://example.com)\n\n---\n\n```\nexample()\n```'} />);
  expect(screen.getByText('Özet')).toBeOnTheScreen();
  expect(screen.getByText('Alıntı')).toBeOnTheScreen();
  expect(screen.getByText('Bir')).toBeOnTheScreen();
  expect(screen.getByText('example()')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Kaynak'));
  expect(open).toHaveBeenCalledWith('https://example.com');
});

it('requires two API bindings and sends them with the selected model', async () => {
  const start = jest.fn().mockResolvedValue(false);
  const connections = createConnections();
  const props = {
    visible: true, modelSelection: null, apiProviders: [provider], connections,
    isProvidersLoading: false, providersError: null, isStarting: false, startError: null, canRetryStart: false,
    onClose: jest.fn(), onStart: start, onRetry: jest.fn(), onRefreshProviders: jest.fn(), onClearStartError: jest.fn(),
  };
  const view = render(<AnalysisCreateModal {...props} />);
  fireEvent.changeText(screen.getByPlaceholderText('AAPL'), 'AAPL');
  fireEvent.press(screen.getByText('Kısa (1 ay)'));
  fireEvent.press(screen.getByText('English'));
  expect(screen.getByRole('button', { name: 'Analizi Başlat' })).toBeDisabled();
  for (const choice of screen.getAllByRole('button', { name: /Kişisel bağlantı/ })) {
    fireEvent.press(choice);
  }
  fireEvent.press(screen.getByRole('button', { name: 'Analizi Başlat' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith(expect.objectContaining({
    authType: 'api_key', language: 'en', analysts: ['market', 'macro', 'news', 'fundamentals'], quick: { connectionId: connection.id, model: 'test-model' },
    deep: { connectionId: connection.id, model: 'test-model' },
  })));
  view.rerender(<AnalysisCreateModal {...props} providersError="Katalog alınamadı" />);
  fireEvent.press(screen.getByText('Yeniden Dene'));
  expect(props.onRefreshProviders).toHaveBeenCalledTimes(1);
  view.rerender(<AnalysisCreateModal {...props} connections={{ ...connections, error: 'Bağlantılar alınamadı' }} />);
  fireEvent.press(screen.getByText('Yeniden Dene'));
  expect(connections.refresh).toHaveBeenCalledTimes(1);
});

it.each([
  ['current', ['market', 'macro', 'news', 'fundamentals'],
    [
      { code: 'macro', title: 'Makro Analist', content_markdown: 'Makroekonomik görünüm', parts: {} },
      { code: 'news', title: 'Haber Analisti', content_markdown: '## Yatırımcı Tepkisi\nHaberin yatırımcılar üzerindeki etkisi', parts: {} },
    ]],
  ['legacy', ['market', 'social', 'news'],
    [
      { code: 'sentiment', title: 'Yatırımcı Tepkisi', content_markdown: 'Geçmiş yatırımcı duyarlılığı', parts: {} },
      { code: 'news', title: 'Haber Analisti', content_markdown: 'Geçmiş haber analizi', parts: {} },
    ]],
] as const)('opens a %s report with its original section structure', (version, analysts, sections) => {
  const normalized = normalizeAnalysisReport({
    sections: [...sections, {
      code: 'disclaimer', title: 'Yasal uyarı', content_markdown: 'Yatırım tavsiyesi değildir.', parts: {},
    }],
    effective_config: {
      quick: { provider: 'chatgpt', model: 'quick-model' }, deep: { provider: 'chatgpt', model: 'deep-model' },
      research_rounds: 1, risk_rounds: 1, analysts, language: 'tr',
    },
    upstream_version: '0.7.0',
  });
  expect(normalized).not.toBeNull();
  render(<AnalysisDetailModal analysis={analysis} report={normalized} isLoading={false}
    error={null} onClose={jest.fn()} onRefresh={jest.fn()} />);
  expect(screen.getByText('Yatırım tavsiyesi değildir.')).toBeOnTheScreen();
  if (version === 'current') {
    fireEvent.press(screen.getByLabelText('Makro Analist bölümünü genişlet'));
    expect(screen.getByText('Makroekonomik görünüm')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Yatırımcı Tepkisi bölümünü genişlet')).toBeNull();
    fireEvent.press(screen.getByLabelText('Haber Analisti bölümünü genişlet'));
    expect(screen.getByText('Yatırımcı Tepkisi')).toBeOnTheScreen();
    expect(screen.getByText('Haberin yatırımcılar üzerindeki etkisi')).toBeOnTheScreen();
  } else {
    fireEvent.press(screen.getByLabelText('Yatırımcı Tepkisi bölümünü genişlet'));
    expect(screen.getByText('Geçmiş yatırımcı duyarlılığı')).toBeOnTheScreen();
    fireEvent.press(screen.getByLabelText('Haber Analisti bölümünü genişlet'));
    expect(screen.getByText('Geçmiş haber analizi')).toBeOnTheScreen();
  }
});

it('keeps report order, hides empty risk, and renders structured statistics before sources', () => {
  const sections = [
    { code: 'technical', title: 'Teknik', contentMarkdown: 'Teknik içerik', parts: {} },
    { code: 'fundamentals', title: 'Temel', contentMarkdown: 'Temel içerik', parts: {} },
    { code: 'bull', title: 'Bull', contentMarkdown: 'Bull içeriği', parts: {} },
    { code: 'bear', title: 'Bear', contentMarkdown: 'Bear içeriği', parts: {} },
    { code: 'risk', title: 'Risk', contentMarkdown: null, parts: {} },
    { code: 'final_assessment', title: 'Nihai', contentMarkdown: 'Karar\n\n#### Agent Çalışma İstatistikleri\n\n| Agent | Input |\n| --- | ---: |\n| Market | 1,457 |', parts: {} },
    { code: 'provenance', title: 'Kaynaklar', contentMarkdown: JSON.stringify({ configuration: { quick: { provider: 'openai', model: 'model-a' }, risk_rounds: 1 }, data_freshness: 'not_independently_verified' }), parts: {} },
    { code: 'disclaimer', title: 'Uyarı', contentMarkdown: 'Uyarı içeriği', parts: {} },
  ];
  render(<AnalysisDetailModal analysis={analysis} report={{ ...report, sections, statistics }} isLoading={false} error={null} onClose={jest.fn()} />);
  const buttons = screen.getAllByRole('button').map((button) => button.props.accessibilityLabel);
  expect(buttons.filter((name) => typeof name === 'string' && /bölümünü/.test(name))).toEqual([
    'Teknik bölümünü genişlet', 'Temel bölümünü genişlet', 'Bull bölümünü genişlet', 'Bear bölümünü genişlet',
    'Nihai bölümünü daralt', 'Agent Çalışma İstatistikleri bölümünü genişlet', 'Kaynaklar bölümünü genişlet', 'Uyarı bölümünü daralt',
  ]);
  expect(screen.queryByText(/Risk turu/)).toBeNull();
  fireEvent.press(screen.getByLabelText('Agent Çalışma İstatistikleri bölümünü genişlet'));
  expect(screen.getByText('1.457 + ?')).toBeOnTheScreen();
  fireEvent.press(screen.getByLabelText('Kaynaklar bölümünü genişlet'));
  expect(screen.getByText('model-a')).toBeOnTheScreen();
  expect(screen.getByText('Bağımsız olarak doğrulanmadı')).toBeOnTheScreen();
});

it('renders historical risk content and invalid provenance without losing text', () => {
  const sections = [
    { code: 'risk', title: 'Risk', contentMarkdown: 'Eski risk', parts: {} },
    { code: 'provenance', title: 'Kaynaklar', contentMarkdown: '{invalid json', parts: {} },
    { code: 'disclaimer', title: 'Uyarı', contentMarkdown: 'Uyarı', parts: {} },
  ];
  render(<AnalysisDetailModal analysis={analysis} report={{ ...report, sections }} isLoading={false} error={null} onClose={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('Risk bölümünü genişlet'));
  fireEvent.press(screen.getByLabelText('Kaynaklar bölümünü genişlet'));
  expect(screen.getByText('Eski risk')).toBeOnTheScreen();
  expect(screen.queryByText('Agent Çalışma İstatistikleri')).toBeNull();
  expect(screen.getByText('{invalid json')).toBeOnTheScreen();
  expect(screen.getByText(/Risk turu/)).toBeOnTheScreen();
});

it('places structured statistics before provenance without reordering other sections', () => {
  const section = (code: string) => ({ code, title: code, contentMarkdown: code, parts: {} });
  const original = ['technical', 'final_assessment', 'provenance', 'statistics', 'disclaimer'].map(section);
  expect(reportSectionsForDisplay(original, true).map((item) => item.code)).toEqual([
    'technical', 'final_assessment', 'report_agent_statistics', 'provenance', 'disclaimer',
  ]);
  expect(original.map((item) => item.code)).toEqual(['technical', 'final_assessment', 'provenance', 'statistics', 'disclaimer']);
});

it('shows partial and unavailable measurements and positions repeated parallel runs on a shared axis', () => {
  render(<AnalysisStatisticsView statistics={statistics} />);
  expect(screen.getByText('32 + ?')).toBeOnTheScreen();
  expect(screen.getByText('1.457 + ?')).toBeOnTheScreen();
  expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
  fireEvent(screen.getByTestId('timeline-track-pre_analysis'), 'layout', { nativeEvent: { layout: { width: 200, height: 12, x: 0, y: 0 } } });
  expect(screen.getByTestId('timeline-bar-run_0')).toHaveStyle({ left: 20, width: 100 });
  expect(screen.getByTestId('timeline-bar-run_1')).toHaveStyle({ left: 20, width: 40 });
  fireEvent.press(screen.getByLabelText('Market Analyst, süre 20 sn, ayrıntıları göster'));
  expect(screen.getByText('Başlangıç: 10 sn · Bitiş: 30 sn · Süre: 20 sn')).toBeOnTheScreen();
});

it('keeps the overview for an empty timeline and avoids division on a zero axis', () => {
  const view = render(<AnalysisStatisticsView statistics={{ ...statistics, timeline: [] }} />);
  expect(screen.getByText('Genel performans özeti')).toBeOnTheScreen();
  expect(screen.queryByText('Agent çalışma zaman çizelgesi')).toBeNull();
  view.rerender(<AnalysisStatisticsView statistics={{ ...statistics, summary: { ...statistics.summary, totalSeconds: 0 }, timeline: [{ id: 'zero', label: 'Agent', startSeconds: 0, endSeconds: 0, durationSeconds: 0 }] }} />);
  expect(screen.getByText('Zaman ekseni için süre ölçümü bulunmuyor.')).toBeOnTheScreen();
});

it('keeps a very short final run inside a narrow track and uses the latest end for the axis', () => {
  render(<AnalysisStatisticsView statistics={{ ...statistics, summary: { ...statistics.summary, totalSeconds: 10 }, timeline: [
    { id: 'short', label: 'Very long agent name for a narrow mobile screen', startSeconds: 99.99, endSeconds: 100, durationSeconds: 0.01 },
  ] }} />);
  fireEvent(screen.getByTestId('timeline-track-short'), 'layout', { nativeEvent: { layout: { width: 80, height: 12, x: 0, y: 0 } } });
  expect(screen.getByTestId('timeline-bar-short')).toHaveStyle({ left: 77, width: 3 });
  expect(screen.getByText('100 sn')).toBeOnTheScreen();
});

it('renders financial table cells and footnotes', () => {
  render(<SafeMarkdown source={'| Tür | Aralık | Temas* |\n| --- | ---: | ---: |\n| Destek | 137,60–144,29 | 4 |\n\n* Toplam temas açıklaması.'} />);
  expect(screen.getByLabelText('Tablo, yatay kaydırılabilir')).toBeOnTheScreen();
  expect(screen.getByText('137,60–144,29')).toBeOnTheScreen();
  expect(screen.getByText('Toplam temas açıklaması.')).toBeOnTheScreen();
});

it('does not split statistics headings inside code or before subsequent decision content', () => {
  const base = { code: 'final_assessment', title: 'Karar', parts: {} };
  for (const contentMarkdown of [
    '```\n#### Agent Çalışma İstatistikleri\nexample\n```',
    'Karar\n#### Agent Execution Statistics\nÖlçüm\n#### Sonuç\nDevam',
  ]) {
    const section = { ...base, contentMarkdown };
    expect(reportSectionsForDisplay([section])).toEqual([section]);
  }
});
