import AsyncStorage from '@react-native-async-storage/async-storage';

const OWNER_KEY = 'lucrari:offline:owner';
const PREFIX = 'lucrari:offline:v1:';
export type OfflineCacheKind = 'portfolio' | 'calendar' | 'watchlist-page' | 'watchlist-membership' | 'calendar-membership' | 'calendar-ownership';

// One device owner at a time. This also prevents a delayed response from a previous account
// from writing data after a sign-out or account change.
let activeOwner: string | null | undefined;
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => undefined);
  return result;
}
export async function setOfflineCacheOwner(userId: string | null): Promise<void> {
  await serialized(async () => {
    const previous = await AsyncStorage.getItem(OWNER_KEY);
    if (previous && previous !== userId) {
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX)));
    }
    activeOwner = userId;
    if (userId) await AsyncStorage.setItem(OWNER_KEY, userId);
    else await AsyncStorage.removeItem(OWNER_KEY);
  });
}
function key(userId: string, kind: OfflineCacheKind, suffix = '') {
  return `${PREFIX}${userId}:${kind}:${suffix}`;
}
export async function readOfflineCache<T>(userId: string, kind: OfflineCacheKind, suffix = ''): Promise<{ data: T; lastSyncedAt: string } | null> {
  return serialized(async () => {
    if (!userId || activeOwner !== userId || await AsyncStorage.getItem(OWNER_KEY) !== userId) return null;
    try {
      const raw = await AsyncStorage.getItem(key(userId, kind, suffix));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.userId === userId && typeof parsed.lastSyncedAt === 'string' ? parsed : null;
    } catch { return null; }
  });
}
export async function writeOfflineCache<T>(userId: string, kind: OfflineCacheKind, data: T, suffix = ''): Promise<void> {
  await serialized(async () => {
    if (!userId || activeOwner !== userId || await AsyncStorage.getItem(OWNER_KEY) !== userId) return;
    await AsyncStorage.setItem(key(userId, kind, suffix), JSON.stringify({ userId, data, lastSyncedAt: new Date().toISOString() }));
  });
}
