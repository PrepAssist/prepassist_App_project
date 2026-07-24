import AsyncStorage from '@react-native-async-storage/async-storage';

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  expiresAt?: number;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours default TTL

export const cacheManager = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await AsyncStorage.getItem(`cache_${key}`);
      if (!raw) return null;
      const entry: CacheEntry<T> = JSON.parse(raw);
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        await AsyncStorage.removeItem(`cache_${key}`);
        return null;
      }
      return entry.data;
    } catch (e) {
      console.warn(`Cache read error for key ${key}:`, e);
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
      await AsyncStorage.setItem(`cache_${key}`, JSON.stringify(entry));
    } catch (e) {
      console.warn(`Cache write error for key ${key}:`, e);
    }
  },

  async remove(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(`cache_${key}`);
    } catch (e) {
      console.warn(`Cache remove error for key ${key}:`, e);
    }
  },

  async clearPrefix(prefix: string): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const matchingKeys = keys.filter((k: string) => k.startsWith(`cache_${prefix}`));
      for (const k of matchingKeys) {
        await AsyncStorage.removeItem(k);
      }
    } catch (e) {
      console.warn(`Cache clearPrefix error for ${prefix}:`, e);
    }
  }
};

export default cacheManager;
