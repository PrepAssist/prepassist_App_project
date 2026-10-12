import { getMarkdownContent } from './normalize-content';
import { collection, deleteDoc, doc, getDocs, query, where, onSnapshot, updateDoc, writeBatch } from 'firebase/firestore';
import { deleteObject, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import * as FileSystem from 'react-native-fs';
import { db, storage, auth } from './firebase';
import { API_BASE_URL } from './api';

export type NoteType = 'text' | 'file' | 'camera' | 'url' | 'langchain';

export interface CloudNote {
  id?: string;
  userId: string;
  title: string;
  subject: string;
  categoryType: 'core' | 'optional' | 'other';
  type: NoteType;
  content: string;
  fileUrl?: string;
  sourceUrl?: string;
  size?: number;
  fileSizeBytes?: number;
  tags?: string[];
  createdAt?: number;
  isStaged?: boolean;
  isStarred?: boolean;
  isMerged?: boolean;
  lastMergedTimestamp?: number;
  lastIgnoredTimestamp?: number;
  hasUpdates?: boolean;
  updatesList?: any[];
  ignoredUpdateIds?: string[];
  mergedSources?: { title: string; source: string; date: string; excerpt?: string; content?: string; imageUrl?: string }[];
  isExtracting?: boolean;
  jobId?: string;
}

export const uploadNoteStorage = async (uri: string, userId: string, fileName: string): Promise<string> => {
  try {
    const ext = fileName.split('.').pop();
    const cleanName = `${userId}/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
    const storageRef = ref(storage, `cloud_vault/${cleanName}`);

    const rawPath = uri.startsWith('file://') ? uri.replace('file://', '') : uri;
    const decodedPath = decodeURIComponent(rawPath);

    let filePath = '';
    if (await FileSystem.exists(decodedPath)) {
      filePath = decodedPath;
    } else if (await FileSystem.exists(rawPath)) {
      filePath = rawPath;
    } else {
      throw new Error('File no longer exists on device disk. Please re-select the document.');
    }

    const response = await fetch(`file://${filePath}`);
    const blob = await response.blob();

    await uploadBytes(storageRef, blob);
    const publicUrl = await getDownloadURL(storageRef);

    return publicUrl;
  } catch (error) {
    console.error('Storage Upload Error:', error);
    throw error;
  }
};

export const saveCloudNote = async (note: CloudNote): Promise<string> => {
  try {
    const noteId = note.id || 'local_' + Date.now().toString(36);
    const token = await auth.currentUser?.getIdToken();

    let API_BASE = API_BASE_URL;

    let sanitizedContent = getMarkdownContent(note.content || '');
    if (typeof sanitizedContent === 'string' && sanitizedContent.length > 900000) {
      sanitizedContent = sanitizedContent.substring(0, 900000);
    }
    const payload = {
      ...note,
      content: sanitizedContent,
      id: noteId,
      createdAt: note.createdAt || Date.now(),
    };

    const res = await fetch(`${API_BASE}/api/notes/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error('Save Note Server Error Response:', res.status, err);
      const errMsg = typeof err.detail === 'string' ? err.detail : (err.error || err.message || "We couldn't save your notes to the cloud. Please check your internet connection and try again.");
      throw new Error(errMsg);
    }

    const data = await res.json();
    return data.id || noteId;
  } catch (error) {
    console.error('Cloud Vault Save Error:', error);
    throw error;
  }
};

export function sanitizeNoteUpdates(note: CloudNote): { sanitized: CloudNote; dirty: boolean } {
  const isMerged = !!(note.isMerged || note.lastMergedTimestamp || (note.mergedSources && note.mergedSources.length > 0));
  const ignoredSet = new Set(note.ignoredUpdateIds || []);
  const lastIgnored = typeof note.lastIgnoredTimestamp === 'number' ? note.lastIgnoredTimestamp : 0;
  const lastMerged = typeof note.lastMergedTimestamp === 'number' ? note.lastMergedTimestamp : 0;
  const cutoffTime = Math.max(lastIgnored, lastMerged);

  let dirty = false;
  const originalList = note.updatesList || [];

  const filteredList = originalList.filter((u: any) => {
    // 1. If note is merged, strictly NEVER accept raw/vault notes
    if (isMerged) {
      const isVault = u.type === 'vault' ||
        (u.source || '').toLowerCase().includes('raw notes') ||
        (u.source || '').toLowerCase().includes('user upload') ||
        (u.source || '').toLowerCase().includes('vault') ||
        (u.title || '').toLowerCase().includes('[personal vault]') ||
        (u.title || '').includes('[Vault Data]');
      if (isVault) {
        dirty = true;
        return false;
      }
    }

    // 2. If update was previously ignored
    if (u.id && ignoredSet.has(u.id)) {
      dirty = true;
      return false;
    }

    // 3. If update is older than cutoff timestamp (lastIgnored or lastMerged)
    if (cutoffTime > 0 && u.date) {
      const uTime = new Date(u.date).getTime();
      if (!isNaN(uTime) && uTime <= cutoffTime) {
        dirty = true;
        return false;
      }
    }

    return true;
  });

  const cappedList = filteredList.slice(0, 50);
  const shouldHaveUpdates = cappedList.length > 0;
  if (dirty || note.hasUpdates !== shouldHaveUpdates || cappedList.length !== originalList.length) {
    return {
      sanitized: {
        ...note,
        updatesList: cappedList,
        hasUpdates: shouldHaveUpdates,
      },
      dirty: true,
    };
  }

  return { sanitized: note, dirty: false };
}

export const fetchCloudNotes = async (userId: string): Promise<CloudNote[]> => {
  try {
    const q = query(collection(db, 'cloud_notes'), where('userId', '==', userId));
    const snap = await getDocs(q);
    const existing: CloudNote[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      let content = data.content;
      if (typeof content === 'string' && content.length > 900000) {
        content = content.substring(0, 900000);
      }
      const rawNote = { id: docSnap.id, ...data, content } as CloudNote;
      const { sanitized, dirty } = sanitizeNoteUpdates(rawNote);
      existing.push(sanitized);

      if (dirty && sanitized.id) {
        updateDoc(doc(db, 'cloud_notes', sanitized.id), {
          updatesList: sanitized.updatesList,
          hasUpdates: sanitized.hasUpdates,
        }).catch((e) => console.warn('[Sanitize Note] Auto-purge update failed:', e));
      }
    });

    // Sort desc by createdAt natively
    return existing.sort((a, b) => {
      const timeA = typeof a.createdAt === 'number' ? a.createdAt : 0;
      const timeB = typeof b.createdAt === 'number' ? b.createdAt : 0;
      return timeB - timeA;
    });
  } catch (error) {
    console.error('Cloud Vault Fetch Error:', error);
    throw error;
  }
};

export const subscribeCloudNotes = (
  userId: string,
  callback: (notes: CloudNote[]) => void
) => {
  const q = query(collection(db, 'cloud_notes'), where('userId', '==', userId));
  return onSnapshot(q, (snap) => {
    const existing: CloudNote[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      let content = data.content;
      if (typeof content === 'string' && content.length > 900000) {
        content = content.substring(0, 900000);
      }
      const rawNote = { id: docSnap.id, ...data, content } as CloudNote;
      const { sanitized, dirty } = sanitizeNoteUpdates(rawNote);
      existing.push(sanitized);

      if (dirty && sanitized.id) {
        updateDoc(doc(db, 'cloud_notes', sanitized.id), {
          updatesList: sanitized.updatesList,
          hasUpdates: sanitized.hasUpdates,
        }).catch((e) => console.warn('[Sanitize Note] Auto-purge update failed:', e));
      }
    });

    existing.sort((a, b) => {
      const timeA = typeof a.createdAt === 'number' ? a.createdAt : 0;
      const timeB = typeof b.createdAt === 'number' ? b.createdAt : 0;
      return timeB - timeA;
    });
    callback(existing);
  }, (error) => {
    console.error('Cloud Vault Subscribe Error:', error);
  });
};

export const deleteCloudNote = async (note: CloudNote): Promise<void> => {
  try {
    if (note.fileUrl && (note.fileUrl.includes('firebasestorage') || note.fileUrl.includes('google'))) {
      try {
        const qSameFile = query(collection(db, 'cloud_notes'), where('fileUrl', '==', note.fileUrl));
        const snap = await getDocs(qSameFile);

        // If this is the absolute last note using it, physically purge the blob
        if (snap.docs.length <= 1) {
          const fileRef = ref(storage, note.fileUrl);
          await deleteObject(fileRef);
        } else {
          console.log('File is shared by other notes. Skipping physical deletion.');
        }
      } catch (storageError) {
        console.error('Storage Purge Missed/Skipped:', storageError);
      }
    }

    if (note.id) {
      await deleteDoc(doc(db, 'cloud_notes', note.id));
      try {
        fetch(`${API_BASE_URL}/api/notes/${note.id}`, { method: 'DELETE' }).catch(() => {});
      } catch (_) {}
    }
  } catch (error) {
    console.error('Cloud Vault Deletion Error:', error);
    throw error;
  }
};

export const getCloudNoteWeight = (n: CloudNote): number => {
  return n.fileSizeBytes || n.size || 102400;
};

export const formatBytes = (bytes: number, decimals = 2) => {
  if (!+bytes) {return '0 Bytes';}
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

export const bulkDeleteCloudNotes = async (userId: string, noteIds: string[]): Promise<void> => {
  try {
    const batch = writeBatch(db);
    noteIds.forEach(id => {
      const sfRef = doc(db, 'cloud_notes', id);
      batch.delete(sfRef);
    });
    await batch.commit();

    try {
      noteIds.forEach(id => {
        fetch(`${API_BASE_URL}/api/notes/${id}`, { method: 'DELETE' }).catch(() => {});
      });
    } catch (_) {}
  } catch (error) {
    console.error('Cloud Vault Bulk Deletion Error:', error);
    throw error;
  }
};

export const bulkUpdateCloudNotes = async (userId: string, noteIds: string[], updatePayload: Partial<CloudNote>): Promise<void> => {
  try {
    const batch = writeBatch(db);
    noteIds.forEach(id => {
      const sfRef = doc(db, 'cloud_notes', id);
      batch.update(sfRef, updatePayload as any);
    });
    await batch.commit();
  } catch (error) {
    console.error('Cloud Vault Bulk Update Error:', error);
    throw error;
  }
};

