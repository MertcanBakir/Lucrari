import { useState } from 'react';
import { Alert, Platform } from 'react-native';

import { haptics as Haptics } from '@/services/feedback/haptics';
import { createResetIntent } from '@/utils/mutation-intent';
import { isRetryablePortfolioTransportError } from '@/utils/portfolio-errors';
import { generateUUID } from '@/utils/uuid';

export function useAccountReset(resetAccount: (clientRequestId: string) => Promise<void>) {
  const [isResetting, setIsResetting] = useState(false);

  const executeResetWithIntent = async (clientRequestId: string) => {
    setIsResetting(true);
    try {
      await resetAccount(clientRequestId);

      if (Platform.OS !== 'web') {
        try {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch {
          // Haptics are optional.
        }
      }

      Alert.alert(
        'Yatırımlar Sıfırlandı',
        'Tüm yatırım işlemleriniz ve pozisyonlarınız başarıyla sıfırlandı. Mevcut oturumunuz korunarak portföyünüz temizlendi.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Hesap sıfırlama işlemi başarısız oldu.';
      if (isRetryablePortfolioTransportError(err)) {
        Alert.alert('İşlem Başarısız', msg, [
          { text: 'Vazgeç', style: 'cancel' },
          {
            text: 'Tekrar Dene',
            onPress: () => { void executeResetWithIntent(clientRequestId); },
          },
        ]);
      } else {
        Alert.alert('İşlem Başarısız', msg, [{ text: 'Tamam' }]);
      }
    } finally {
      setIsResetting(false);
    }
  };

  const requestReset = async () => {
    if (Platform.OS !== 'web') {
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch {
        // Haptics are optional.
      }
    }

    Alert.alert(
      'Hesabı ve Yatırımları Sıfırla',
      'Mevcut tüm portföy varlıklarınız, açık pozisyonlarınız ve işlem geçmişiniz kalıcı olarak sıfırlanacaktır. Bu işlem geri alınamaz.\n\nDevam etmek istiyor musunuz?',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Evet, Sıfırla',
          style: 'destructive',
          onPress: () => {
            const intent = createResetIntent(generateUUID);
            void executeResetWithIntent(intent.clientRequestId);
          },
        },
      ]
    );
  };

  return { isResetting, requestReset };
}
