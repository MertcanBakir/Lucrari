import AsyncStorage from '@react-native-async-storage/async-storage';
import { readOfflineCache, setOfflineCacheOwner, writeOfflineCache } from '@/services/offline-cache';

beforeEach(async () => { await AsyncStorage.clear(); await setOfflineCacheOwner(null); });

it('serves only the current account and deletes the previous account on switch or sign-out', async () => {
  await setOfflineCacheOwner('alice');
  await writeOfflineCache('alice', 'portfolio', { balance: 5 });
  expect((await readOfflineCache<{ balance: number }>('alice', 'portfolio'))?.data.balance).toBe(5);
  await setOfflineCacheOwner('bob');
  expect(await readOfflineCache('alice', 'portfolio')).toBeNull();
  await writeOfflineCache('alice', 'portfolio', { balance: 99 });
  expect(await readOfflineCache('bob', 'portfolio')).toBeNull();
  await writeOfflineCache('bob', 'watchlist-membership', ['asset']);
  await setOfflineCacheOwner(null);
  expect(await readOfflineCache('bob', 'watchlist-membership')).toBeNull();
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('lucrari:offline:v1:'))).toEqual([]);
});
