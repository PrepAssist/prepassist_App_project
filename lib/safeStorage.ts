import { Platform } from 'react-native';

const memoryStore = new Map<string, string>();

import AsyncStorage from '@react-native-async-storage/async-storage';
const rawAsyncStorage: any = AsyncStorage;

const safeStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      if (rawAsyncStorage && rawAsyncStorage.getItem) {
        const val = await Promise.race([
          rawAsyncStorage.getItem(key),
          new Promise<null>((res) => setTimeout(() => res(null), 1500))
        ]);
        if (val !== null && val !== undefined) {
          memoryStore.set(key, val);
          return val;
        }
      }
    } catch (e) {
      console.log(`[safeStorage] getItem fallback for ${key}:`, e);
    }
    return memoryStore.get(key) ?? null;
  },

  setItem: async (key: string, value: string): Promise<void> => {
    memoryStore.set(key, value);
    // Guard against massive payloads (>200KB) causing native Java JNI OutOfMemoryError in AsyncStorageModule
    if (typeof value === 'string' && value.length > 200 * 1024) {
      return;
    }
    try {
      if (rawAsyncStorage && rawAsyncStorage.setItem) {
        await rawAsyncStorage.setItem(key, value);
      }
    } catch (e) {
      console.log(`[safeStorage] setItem fallback for ${key}:`, e);
    }
  },

  removeItem: async (key: string): Promise<void> => {
    memoryStore.delete(key);
    try {
      if (rawAsyncStorage && rawAsyncStorage.removeItem) {
        await rawAsyncStorage.removeItem(key);
      }
    } catch (e) {
      console.log(`[safeStorage] removeItem fallback for ${key}:`, e);
    }
  },

  clear: async (): Promise<void> => {
    memoryStore.clear();
    try {
      if (rawAsyncStorage && rawAsyncStorage.clear) {
        await rawAsyncStorage.clear();
      }
    } catch (e) {
      console.log('[safeStorage] clear fallback:', e);
    }
  },

  getAllKeys: async (): Promise<string[]> => {
    try {
      if (rawAsyncStorage && rawAsyncStorage.getAllKeys) {
        const keys = await rawAsyncStorage.getAllKeys();
        if (keys && keys.length > 0) return keys;
      }
    } catch (e) {
      console.log('[safeStorage] getAllKeys fallback:', e);
    }
    return Array.from(memoryStore.keys());
  },

  multiGet: async (keys: string[]): Promise<[string, string | null][]> => {
    try {
      if (rawAsyncStorage && rawAsyncStorage.multiGet) {
        const res = await rawAsyncStorage.multiGet(keys);
        if (res) return res;
      }
    } catch (e) {
      console.log('[safeStorage] multiGet fallback:', e);
    }
    return keys.map(k => [k, memoryStore.get(k) ?? null]);
  },

  multiSet: async (keyValuePairs: [string, string][]): Promise<void> => {
    keyValuePairs.forEach(([k, v]) => memoryStore.set(k, v));
    try {
      if (rawAsyncStorage && rawAsyncStorage.multiSet) {
        await rawAsyncStorage.multiSet(keyValuePairs);
      }
    } catch (e) {
      console.log('[safeStorage] multiSet fallback:', e);
    }
  },

  multiRemove: async (keys: string[]): Promise<void> => {
    keys.forEach(k => memoryStore.delete(k));
    try {
      if (rawAsyncStorage && rawAsyncStorage.multiRemove) {
        await rawAsyncStorage.multiRemove(keys);
      }
    } catch (e) {
      console.log('[safeStorage] multiRemove fallback:', e);
    }
  }
};

export default safeStorage;
