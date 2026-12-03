import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { AnalysisRecord, AnalysisReport } from '@/types/analysis';
import { isAnalysisSuccessful } from '@/utils/analysis';
import { generateUUID } from '@/utils/uuid';

const INDEX_KEY = 'lucrari:analysis-report-cache:v1';
const MAX_REPORTS = 3;

export interface CachedAnalysisReport {
  record: AnalysisRecord;
  report: AnalysisReport;
}

interface CacheEntry {
  record: AnalysisRecord;
  fileName: string;
}

interface CacheIndex {
  userId: string;
  lastSyncedAt: string;
  entries: CacheEntry[];
}

export interface AnalysisReportCacheSnapshot {
  items: CachedAnalysisReport[];
  lastSyncedAt: string | null;
}

let operationQueue: Promise<unknown> = Promise.resolve();

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = operationQueue.then(operation, operation);
  operationQueue = result.catch(() => undefined);
  return result;
}

async function directory() {
  // Calls to this helper are guarded on web.
  const location = new Directory(Paths.document, 'analysis-reports');
  location.create({ idempotent: true });
  return location;
}

async function fileFor(name: string) {
  return new File(await directory(), name);
}

async function readIndex(): Promise<CacheIndex | null> {
  const raw = await AsyncStorage.getItem(INDEX_KEY);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const index = value as Partial<CacheIndex>;
    if (typeof index.userId !== 'string' || typeof index.lastSyncedAt !== 'string' || !Array.isArray(index.entries)) return null;
    return {
      userId: index.userId,
      lastSyncedAt: index.lastSyncedAt,
      entries: index.entries.filter((entry): entry is CacheEntry =>
        Boolean(entry && typeof entry.fileName === 'string' && /^[\w-]+\.json$/.test(entry.fileName) &&
          entry.record && typeof entry.record.id === 'string')),
    };
  } catch {
    return null;
  }
}

async function deleteFiles(entries: CacheEntry[]) {
  if (Platform.OS === 'web') return;
  for (const entry of entries) {
    try {
      const file = await fileFor(entry.fileName);
      if (file.exists) file.delete();
    } catch {
      // A missing or unreadable old file must not block cleanup.
    }
  }
}

export async function clearAnalysisReportCache(): Promise<void> {
  return serialize(async () => {
    const index = await readIndex();
    await AsyncStorage.removeItem(INDEX_KEY);
    if (index) await deleteFiles(index.entries);
  });
}

export async function loadAnalysisReportCache(userId: string): Promise<AnalysisReportCacheSnapshot> {
  return serialize(async () => {
    if (Platform.OS === 'web') return { items: [], lastSyncedAt: null };
    const index = await readIndex();
    if (!index) return { items: [], lastSyncedAt: null };
    if (index.userId !== userId) {
      await AsyncStorage.removeItem(INDEX_KEY);
      await deleteFiles(index.entries);
      return { items: [], lastSyncedAt: null };
    }
    const items: CachedAnalysisReport[] = [];
    const validEntries: CacheEntry[] = [];
    for (const entry of index.entries) {
      try {
        const raw = await (await fileFor(entry.fileName)).text();
        const value: unknown = JSON.parse(raw);
        const report = (value as CachedAnalysisReport | null)?.report;
        if (!report || !Array.isArray(report.sections) || !report.effectiveConfig) throw new Error('Invalid cached report');
        items.push({ record: entry.record, report });
        validEntries.push(entry);
      } catch {
        // Corrupt files are excluded from the index and never shown as reports.
      }
    }
    if (validEntries.length !== index.entries.length) {
      await AsyncStorage.setItem(INDEX_KEY, JSON.stringify({ ...index, entries: validEntries }));
      await deleteFiles(index.entries.filter((entry) => !validEntries.includes(entry)));
    }
    return { items, lastSyncedAt: index.lastSyncedAt };
  });
}

export async function saveAnalysisReportCache(
  userId: string,
  record: AnalysisRecord,
  report: AnalysisReport,
  isCurrent: () => boolean = () => true
): Promise<AnalysisReportCacheSnapshot> {
  if (Platform.OS === 'web' || !isCurrent() || !isAnalysisSuccessful(record)) {
    return { items: [], lastSyncedAt: null };
  }
  return serialize(async () => {
    if (!isCurrent()) return { items: [], lastSyncedAt: null };
    const previous = await readIndex();
    const owned = previous?.userId === userId ? previous.entries : [];
    const fileName = `${generateUUID()}.json`;
    const file = await fileFor(fileName);
    file.write(JSON.stringify({ record, report }));
    if (!isCurrent()) {
      file.delete();
      return { items: [], lastSyncedAt: null };
    }
    const entries = [{ record, fileName }, ...owned.filter((entry) => entry.record.id !== record.id)]
      .sort((a, b) => Date.parse(b.record.finishedAt ?? b.record.createdAt) - Date.parse(a.record.finishedAt ?? a.record.createdAt));
    const lastSyncedAt = new Date().toISOString();
    try {
      await AsyncStorage.setItem(INDEX_KEY, JSON.stringify({ userId, lastSyncedAt, entries: entries.slice(0, MAX_REPORTS) }));
    } catch (error) {
      file.delete();
      throw error;
    }
    await deleteFiles([...entries.slice(MAX_REPORTS), ...owned.filter((entry) => entry.record.id === record.id), ...(previous && previous.userId !== userId ? previous.entries : [])]);
    return loadAnalysisReportCacheUnlocked(userId);
  });
}

async function loadAnalysisReportCacheUnlocked(userId: string): Promise<AnalysisReportCacheSnapshot> {
  const index = await readIndex();
  if (!index || index.userId !== userId) return { items: [], lastSyncedAt: null };
  const items: CachedAnalysisReport[] = [];
  for (const entry of index.entries) {
    try {
      const value = JSON.parse(await (await fileFor(entry.fileName)).text()) as CachedAnalysisReport;
      if (Array.isArray(value.report?.sections)) items.push({ record: entry.record, report: value.report });
    } catch { /* loadAnalysisReportCache cleans corrupt entries on the next read. */ }
  }
  return { items, lastSyncedAt: index.lastSyncedAt };
}
