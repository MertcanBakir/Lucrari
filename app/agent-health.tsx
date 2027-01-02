import { usePullRefresh } from '@/components/feedback/pull-refresh';
import { useNetworkStatus } from '@/context/network-context';
import { useRef, useState } from 'react';
import { Text } from '@/components/ui/app-text';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ServerManagementCard } from '@/components/health/server-management-card';
import { AgentHealthCard } from '@/components/health/agent-health-card';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useAppTheme } from '@/context/theme-context';
import { useAgentHealth } from '@/hooks/use-agent-health';

const messages = {
  stopped: 'Sunucu kapalı. API sağlık kontrolü yapılmıyor.',
  pending: 'Sunucu açılıyor',
  stopping: 'Sunucu kapanıyor',
  checking: 'Agent servisi kontrol ediliyor…',
  online: 'API çevrimiçi',
  unreachable: 'API’ye henüz ulaşılamıyor',
  forbidden: 'Kaynak ölçümleri yalnızca yapılandırılmış kişisel hesap sahibine açıktır.',
  unauthorized: 'Kaynak ölçümleri için geçerli bir oturum gerekli. Hesabınızla tekrar giriş yapın.',
  error: 'Sunucu durumu yönetim API’sinden doğrulanamadı.',
};

export default function AgentHealthScreen() {
  const { colorScheme } = useAppTheme();
  const theme = Colors[colorScheme];
  const { isOffline } = useNetworkStatus();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const health = useAgentHealth(true);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const pulling = useRef(false);

  const onPullRefresh = async () => {
    if (pulling.current) return;
    pulling.current = true;
    setPullRefreshing(true);
    try {
      await health.refresh();
    } finally {
      pulling.current = false;
      setPullRefreshing(false);
    }
  };

  const manual = usePullRefresh(pullRefreshing, onPullRefresh, health.status !== 'online' && health.status !== 'stopped', theme.tint);
  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {manual.indicator}
      <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Geri Dön" onPress={() => router.back()}
          style={[styles.button, { backgroundColor: theme.surfaceHighlight }]}>
          <IconSymbol name="chevron.left" size={18} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }]}>Agent servisi</Text>
        <View style={styles.headerSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.content} refreshControl={
        <RefreshControl refreshing={pullRefreshing} onRefresh={manual.pull} tintColor={theme.tint} colors={[theme.tint]} />
      }>
        {!isOffline && <ServerManagementCard server={health.server} />}
        <Text accessibilityLiveRegion="polite" style={[styles.status, { color: health.status === 'unreachable' ? theme.negative : theme.text }]}>
          {isOffline ? 'İnternet bağlantısı yok' : messages[health.status]}
        </Text>
        {health.status === 'online' && <AgentHealthCard resources={health.report?.resources ?? null} />}
        {health.checkedAt && <Text style={[styles.detail, { color: theme.textSecondary }]}>
          Son kontrol {health.checkedAt.toLocaleTimeString('tr-TR')}
        </Text>}
        <Text style={[styles.detail, { color: theme.textSecondary }]}>
          Sunucu çalışırken kaynaklar 12 saniye arayla kontrol edilir. Sunucu kapalıyken API sağlık isteği gönderilmez.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, gap: 12 },
  button: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  headerSpacer: { width: 36 },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '800' },
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  status: { fontSize: 16, fontWeight: '600', lineHeight: 24 },
  detail: { fontSize: 12, lineHeight: 18 },
});
