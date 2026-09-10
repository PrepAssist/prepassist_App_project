import { NativeModules, NativeEventEmitter, Linking, Platform } from 'react-native';

export interface SharedFile {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface SharePayload {
  type: 'link' | 'image' | 'document' | 'text';
  url?: string;
  text?: string;
  subject?: string;
  files?: SharedFile[];
}

const { ShareIntentModule } = NativeModules;

const eventEmitter = ShareIntentModule
  ? new NativeEventEmitter(ShareIntentModule)
  : null;

function parseFileUrlToPayload(rawUrl: string): SharePayload | null {
  try {
    if (rawUrl.startsWith('file://')) {
      const decoded = decodeURIComponent(rawUrl);
      const name = decoded.split('/').pop() || 'Shared File';
      const ext = (name.split('.').pop() || '').toLowerCase();
      const isPdf = ext === 'pdf';
      const isImg = ['jpg', 'jpeg', 'png', 'heic', 'webp'].includes(ext);
      const type = isPdf ? 'document' : isImg ? 'image' : 'document';
      const mimeType = isPdf
        ? 'application/pdf'
        : isImg
        ? `image/${ext === 'jpg' ? 'jpeg' : ext}`
        : 'application/octet-stream';

      return {
        type,
        files: [
          {
            uri: rawUrl,
            name,
            mimeType,
            size: 0,
          },
        ],
      };
    }
  } catch (e) {
    console.warn('[ShareIntent] parseFileUrl error:', e);
  }
  return null;
}

export async function getInitialShareIntent(): Promise<SharePayload | null> {
  if (ShareIntentModule?.getInitialShareIntent) {
    try {
      const payload = await ShareIntentModule.getInitialShareIntent();
      if (payload) return payload;
    } catch (err) {
      console.warn('[ShareIntent] Failed to get initial share intent:', err);
    }
  }

  if (Platform.OS === 'ios') {
    try {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) {
        const parsed = parseFileUrlToPayload(initialUrl);
        if (parsed) return parsed;
      }
    } catch (err) {
      console.warn('[ShareIntent] Linking.getInitialURL error:', err);
    }
  }

  return null;
}

export function clearShareIntent(): void {
  if (ShareIntentModule?.clearShareIntent) {
    ShareIntentModule.clearShareIntent();
  }
}

export function subscribeToShareIntent(callback: (payload: SharePayload) => void): () => void {
  const subscriptions: Array<{ remove: () => void }> = [];

  if (eventEmitter) {
    const sub = eventEmitter.addListener('onShareIntentReceived', (payload: SharePayload) => {
      if (payload) {
        callback(payload);
      }
    });
    subscriptions.push(sub);
  }

  if (Platform.OS === 'ios') {
    const linkSub = Linking.addEventListener('url', (event) => {
      if (event.url) {
        const parsed = parseFileUrlToPayload(event.url);
        if (parsed) {
          callback(parsed);
        }
      }
    });
    subscriptions.push(linkSub);
  }

  return () => {
    subscriptions.forEach((s) => s.remove());
  };
}

let _pendingSharePayload: SharePayload | null = null;

export function getPendingSharePayload(): SharePayload | null {
  return _pendingSharePayload;
}

export function setPendingSharePayload(p: SharePayload | null): void {
  _pendingSharePayload = p;
}

export function clearPendingSharePayload(): void {
  _pendingSharePayload = null;
  clearShareIntent();
}
