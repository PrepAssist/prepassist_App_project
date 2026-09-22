const memoryStore = new Map<string, string>();

import AsyncStorage from '@react-native-async-storage/async-storage';
const rawAsyncStorage: any = AsyncStorage;
const CHUNK_SIZE = 150 * 1024; // 150KB per chunk to prevent Android SQLite/JNI cursor window errors

const safeStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      if (rawAsyncStorage && rawAsyncStorage.getItem) {
        // Check if value was stored in chunked format
        const chunkMeta = await rawAsyncStorage.getItem(`${key}__meta_chunks`);
        if (chunkMeta) {
          const numChunks = parseInt(chunkMeta, 10);
          if (!isNaN(numChunks) && numChunks > 0) {
            const chunkKeys = Array.from({ length: numChunks }, (_, i) => `${key}__chunk_${i}`);
            const chunks = await rawAsyncStorage.multiGet(chunkKeys);
            const fullVal = chunks.map((c: [string, string | null]) => c[1] || '').join('');
            if (fullVal) {
              memoryStore.set(key, fullVal);
              return fullVal;
            }
          }
        }

        const val = await rawAsyncStorage.getItem(key);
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
    try {
      if (rawAsyncStorage && rawAsyncStorage.setItem) {
        if (typeof value === 'string' && value.length > CHUNK_SIZE) {
          // Store in chunked format for payloads exceeding Android SQLite cursor limits
          const chunks: [string, string][] = [];
          let chunkIndex = 0;
          for (let i = 0; i < value.length; i += CHUNK_SIZE) {
            chunks.push([`${key}__chunk_${chunkIndex}`, value.substring(i, i + CHUNK_SIZE)]);
            chunkIndex++;
          }
          await rawAsyncStorage.multiSet(chunks);
          await rawAsyncStorage.setItem(`${key}__meta_chunks`, String(chunks.length));
          // Clean up standard single key if it existed before
          await rawAsyncStorage.removeItem(key).catch(() => {});
        } else {
          // If previously chunked, clean up chunks
          const oldMeta = await rawAsyncStorage.getItem(`${key}__meta_chunks`).catch(() => null);
          if (oldMeta) {
            const numChunks = parseInt(oldMeta, 10);
            if (!isNaN(numChunks)) {
              const chunkKeys = Array.from({ length: numChunks }, (_, i) => `${key}__chunk_${i}`);
              await rawAsyncStorage.multiRemove(chunkKeys).catch(() => {});
              await rawAsyncStorage.removeItem(`${key}__meta_chunks`).catch(() => {});
            }
          }
          await rawAsyncStorage.setItem(key, value);
        }
      }
    } catch (e) {
      console.log(`[safeStorage] setItem fallback for ${key}:`, e);
    }
  },

  removeItem: async (key: string): Promise<void> => {
    memoryStore.delete(key);
    try {
      if (rawAsyncStorage) {
        const oldMeta = await rawAsyncStorage.getItem(`${key}__meta_chunks`).catch(() => null);
        if (oldMeta) {
          const numChunks = parseInt(oldMeta, 10);
          if (!isNaN(numChunks)) {
            const chunkKeys = Array.from({ length: numChunks }, (_, i) => `${key}__chunk_${i}`);
            await rawAsyncStorage.multiRemove(chunkKeys).catch(() => {});
            await rawAsyncStorage.removeItem(`${key}__meta_chunks`).catch(() => {});
          }
        }
        if (rawAsyncStorage.removeItem) {
          await rawAsyncStorage.removeItem(key);
        }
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
        if (keys && keys.length > 0) {
          // Filter out internal chunk keys
          return keys.filter((k: string) => !k.includes('__chunk_') && !k.includes('__meta_chunks'));
        }
      }
    } catch (e) {
      console.log('[safeStorage] getAllKeys fallback:', e);
    }
    return Array.from(memoryStore.keys()).filter((k: string) => !k.includes('__chunk_') && !k.includes('__meta_chunks'));
  },

  multiGet: async (keys: string[]): Promise<[string, string | null][]> => {
    const results: [string, string | null][] = [];
    for (const key of keys) {
      const val = await safeStorage.getItem(key);
      results.push([key, val]);
    }
    return results;
  },

  multiSet: async (keyValuePairs: [string, string][]): Promise<void> => {
    for (const [k, v] of keyValuePairs) {
      await safeStorage.setItem(k, v);
    }
  },

  multiRemove: async (keys: string[]): Promise<void> => {
    for (const key of keys) {
      await safeStorage.removeItem(key);
    }
  },
};

export default safeStorage;

