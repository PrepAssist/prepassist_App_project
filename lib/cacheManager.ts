import * as RNFS from 'react-native-fs';
import { Platform } from 'react-native';

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  expiresAt?: number;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const memoryCache = new Map<string, CacheEntry<any>>();

const getCacheDir = () => {
  if (Platform.OS === 'web' || !RNFS.CachesDirectoryPath) {return null;}
  return `${RNFS.CachesDirectoryPath}/app_cache`;
};

const sanitizeKey = (key: string): string => {
  return key.replace(/[^a-zA-Z0-9_-]/g, '_');
};

let cacheDirEnsured = false;
const ensureCacheDir = async (dir: string) => {
  if (cacheDirEnsured) {return;}
  try {
    const exists = await RNFS.exists(dir);
    if (!exists) {
      await RNFS.mkdir(dir);
    }
    cacheDirEnsured = true;
  } catch (e) {
    console.warn('[cacheManager] mkdir error:', e);
  }
};

export const cacheManager = {
  async get<T>(key: string): Promise<T | null> {
    try {
      // 1. Check in-memory cache first
      const mem = memoryCache.get(key);
      if (mem) {
        if (mem.expiresAt && Date.now() > mem.expiresAt) {
          memoryCache.delete(key);
          return null;
        }
        return mem.data as T;
      }

      // 2. Check disk file cache
      const cacheDir = getCacheDir();
      if (!cacheDir) {return null;}

      const filePath = `${cacheDir}/${sanitizeKey(key)}.json`;
      const fileExists = await RNFS.exists(filePath);
      if (!fileExists) {return null;}

      const raw = await RNFS.readFile(filePath, 'utf8');
      if (!raw) {return null;}

      const entry: CacheEntry<T> = JSON.parse(raw);
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        try { await RNFS.unlink(filePath); } catch {}
        return null;
      }

      // Populate memory cache
      memoryCache.set(key, entry);
      return entry.data;
    } catch (e) {
      console.warn(`[cacheManager] read error for key ${key}:`, e);
      return null;
    }
  },

  async set<T>(key: string, data: T, ttlMs: number = DEFAULT_TTL_MS): Promise<void> {
    try {
      const entry: CacheEntry<T> = {
        data,
        timestamp: Date.now(),
        expiresAt: ttlMs > 0 ? Date.now() + ttlMs : undefined,
      };

      // Always save to memory cache
      memoryCache.set(key, entry);

      const cacheDir = getCacheDir();
      if (!cacheDir) {return;}

      await ensureCacheDir(cacheDir);
      const filePath = `${cacheDir}/${sanitizeKey(key)}.json`;
      await RNFS.writeFile(filePath, JSON.stringify(entry), 'utf8');
    } catch (e) {
      console.warn(`[cacheManager] write error for key ${key}:`, e);
    }
  },

  async remove(key: string): Promise<void> {
    try {
      memoryCache.delete(key);
      const cacheDir = getCacheDir();
      if (!cacheDir) {return;}

      const filePath = `${cacheDir}/${sanitizeKey(key)}.json`;
      const fileExists = await RNFS.exists(filePath);
      if (fileExists) {
        await RNFS.unlink(filePath);
      }
    } catch (e) {
      console.warn(`[cacheManager] remove error for key ${key}:`, e);
    }
  },

  async clearPrefix(prefix: string): Promise<void> {
    try {
      const sanitizedPrefix = sanitizeKey(prefix);
      for (const k of Array.from(memoryCache.keys())) {
        if (k.startsWith(prefix)) {
          memoryCache.delete(k);
        }
      }

      const cacheDir = getCacheDir();
      if (!cacheDir) {return;}

      const exists = await RNFS.exists(cacheDir);
      if (!exists) {return;}

      const files = await RNFS.readDir(cacheDir);
      for (const file of files) {
        if (file.name.startsWith(sanitizedPrefix)) {
          try { await RNFS.unlink(file.path); } catch {}
        }
      }
    } catch (e) {
      console.warn(`[cacheManager] clearPrefix error for ${prefix}:`, e);
    }
  },
};

export default cacheManager;
