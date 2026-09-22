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

function parseUrlToPayload(rawUrl: string): SharePayload | null {
  if (!rawUrl || typeof rawUrl !== 'string') {return null;}
  try {
    const trimmed = rawUrl.trim();
    // 1. Custom URL Scheme (prepassist://share?...)
    if (trimmed.startsWith('prepassist://')) {
      const queryString = trimmed.includes('?') ? trimmed.split('?')[1] : '';
      const params = new URLSearchParams(queryString);
      let url = params.get('url') || undefined;
      const text = params.get('text') || undefined;
      let fileUri = params.get('fileUri');
      let fileName = params.get('fileName') || 'Shared File';
      let mimeType = params.get('mimeType') || 'application/octet-stream';
      const size = Number(params.get('size')) || 0;

      // Clean up URL if present
      if (url) {
        url = url.trim().replace(/[.,;:!)]+$/, '');
        if (url.startsWith('www.')) {
          url = `https://${url}`;
        }
      }

      // If url is actually a local file URL, convert to fileUri
      if (url && (url.startsWith('file://') || url.startsWith('content://'))) {
        fileUri = url;
        url = undefined;
        if (fileName === 'Shared File') {
          const decoded = decodeURIComponent(fileUri);
          fileName = decoded.split('?')[0].split('/').pop() || 'Shared File';
        }
      }

      // If fileUri is actually a web URL, convert it back to url candidate
      if (fileUri && (fileUri.startsWith('http://') || fileUri.startsWith('https://') || fileUri.startsWith('www.'))) {
        url = fileUri.startsWith('www.') ? `https://${fileUri}` : fileUri;
        fileUri = null;
      }

      if (fileUri) {
        const ext = (fileName.split('.').pop() || '').toLowerCase();
        const isImg = mimeType.startsWith('image/') || ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'bmp'].includes(ext);
        const resolvedMime = isImg
          ? (mimeType.startsWith('image/') ? mimeType : `image/${ext === 'jpg' ? 'jpeg' : ext}`)
          : (ext === 'pdf' ? 'application/pdf' : mimeType);
        return {
          type: isImg ? 'image' : 'document',
          files: [{ uri: fileUri, name: fileName, mimeType: resolvedMime, size }],
        };
      }

      if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
        return {
          type: 'link',
          url,
          text: text || url,
        };
      }

      if (text) {
        const urlMatch = text.match(/https?:\/\/[^\s]+|www\.[^\s]+/i);
        if (urlMatch) {
          let matchedUrl = urlMatch[0].replace(/[.,;:!)]+$/, '');
          if (matchedUrl.startsWith('www.')) {
            matchedUrl = `https://${matchedUrl}`;
          }
          return {
            type: 'link',
            url: matchedUrl,
            text,
          };
        }
        return {
          type: 'text',
          text,
        };
      }
    }

    // 2. Direct Web URLs (http:// or https:// or www.)
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('www.')) {
      const cleanUrl = (trimmed.startsWith('www.') ? `https://${trimmed}` : trimmed).replace(/[.,;:!)]+$/, '');
      return {
        type: 'link',
        url: cleanUrl,
        text: cleanUrl,
      };
    }

    // 3. File URLs (file:// or content://)
    if (trimmed.startsWith('file://') || trimmed.startsWith('content://')) {
      const decoded = decodeURIComponent(trimmed);
      const cleanPath = decoded.split('?')[0];
      const name = cleanPath.split('/').pop() || 'Shared File';
      const ext = (name.split('.').pop() || '').toLowerCase();
      const isImg = ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'bmp'].includes(ext);
      const type = isImg ? 'image' : 'document';
      const mimeType = isImg
        ? `image/${ext === 'jpg' ? 'jpeg' : ext}`
        : ext === 'pdf'
        ? 'application/pdf'
        : ext === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/octet-stream';

      return {
        type,
        files: [
          {
            uri: trimmed,
            name,
            mimeType,
            size: 0,
          },
        ],
      };
    }
  } catch (e) {
    console.warn('[ShareIntent] parseUrlToPayload error:', e);
  }
  return null;
}

const _handledInitialUrls = new Set<string>();

export async function getInitialShareIntent(): Promise<SharePayload | null> {
  if (ShareIntentModule?.getInitialShareIntent) {
    try {
      const payload = await ShareIntentModule.getInitialShareIntent();
      if (payload) {return payload;}
    } catch (err) {
      console.warn('[ShareIntent] Failed to get initial share intent:', err);
    }
  }

  if (Platform.OS === 'ios') {
    try {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl && !_handledInitialUrls.has(initialUrl)) {
        _handledInitialUrls.add(initialUrl);
        const parsed = parseUrlToPayload(initialUrl);
        if (parsed) {return parsed;}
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

  let lastPayloadHash = '';
  let lastEmitTimestamp = 0;

  const emitOnce = (p: SharePayload) => {
    if (!p) {return;}
    const fileUri = p.files?.[0]?.uri || '';
    const hash = `${p.type}_${p.url || ''}_${fileUri}_${p.text || ''}`;
    const now = Date.now();
    if (hash === lastPayloadHash && now - lastEmitTimestamp < 500) {return;} // Debounce duplicate events within 500ms
    lastPayloadHash = hash;
    lastEmitTimestamp = now;
    callback(p);
  };

  if (eventEmitter) {
    const sub = eventEmitter.addListener('onShareIntentReceived', (payload: SharePayload) => {
      if (payload) {
        emitOnce(payload);
      }
    });
    subscriptions.push(sub);
  }

  if (Platform.OS === 'ios') {
    const linkSub = Linking.addEventListener('url', (event) => {
      if (event.url) {
        _handledInitialUrls.add(event.url);
        const parsed = parseUrlToPayload(event.url);
        if (parsed) {
          emitOnce(parsed);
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

export interface PendingShareDestination {
  routeName: string;
  params: Record<string, any>;
}

let _pendingShareDestination: PendingShareDestination | null = null;

export function getPendingShareDestination(): PendingShareDestination | null {
  return _pendingShareDestination;
}

export function setPendingShareDestination(dest: PendingShareDestination | null): void {
  _pendingShareDestination = dest;
}

export function clearPendingShareDestination(): void {
  _pendingShareDestination = null;
}

