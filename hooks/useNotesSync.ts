import { useCallback, useRef } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, doc, getDocs, query, where, setDoc, updateDoc, deleteDoc, arrayUnion } from 'firebase/firestore';
import { API_BASE_URL } from '@/lib/api';
import type { TrackerNote } from '@/contexts/AppContext';
import { sanitizeNoteUpdates, type CloudNote as FirestoreCloudNote } from '@/lib/cloud_notes';
export { sanitizeNoteUpdates };

export interface NoteUpdate {
  id: string;
  note_id: string;
  title: string;
  source: string;
  date: string;
  excerpt: string;
  content: string;
  imageUrl?: string;
  status: 'pending' | 'merged' | 'ignored';
  created_at: string;
}

function cloudToLocal(n: FirestoreCloudNote): TrackerNote {
  return {
    id: n.id || 'unknown',
    title: n.title,
    content: n.content || '',
    subject: n.subject || 'Uncategorized',
    tags: n.tags || [],
    isStarred: n.isStarred || false,
    imageUri: n.fileUrl || undefined,
    fileUrl: n.fileUrl || undefined,
    sourceUrl: n.sourceUrl || undefined,
    type: n.type || undefined,
    createdAt: n.createdAt || Date.now(),
    cloudId: n.id,
    isStaged: n.isStaged || false,
    isExtracting: n.isExtracting || false,
    jobId: n.jobId || undefined,

    // RAG Metadata
    hasUpdates: n.hasUpdates || false,
    updatesList: n.updatesList || [],
    ignoredUpdateIds: n.ignoredUpdateIds || [],
    mergedSources: n.mergedSources || [],
    isMerged: n.isMerged || false,
    lastMergedTimestamp: n.lastMergedTimestamp,
    lastIgnoredTimestamp: n.lastIgnoredTimestamp,
  };
}

export function useNotesSync() {
  const { user } = useAuth();
  const syncing = useRef(false);

  const fetchCloudNotes = useCallback(async (): Promise<TrackerNote[]> => {
    if (!user) {return [];}
    try {
      const q = query(collection(db, 'cloud_notes'), where('userId', '==', user.uid));
      const snap = await getDocs(q);
      const all: FirestoreCloudNote[] = [];
      snap.forEach(d => {
        const rawNote = { id: d.id, ...d.data() } as FirestoreCloudNote;
        const { sanitized, dirty } = sanitizeNoteUpdates(rawNote);
        all.push(sanitized);

        if (dirty && sanitized.id) {
          updateDoc(doc(db, 'cloud_notes', sanitized.id), {
            updatesList: sanitized.updatesList,
            hasUpdates: sanitized.hasUpdates,
          }).catch(e => console.warn('[Sanitize Note] Auto-purge update failed:', e));
        }
      });
      return all.map(cloudToLocal).sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return [];
    }
  }, [user]);

  const createCloudNote = useCallback(
    async (note: Omit<TrackerNote, 'id' | 'createdAt'> & { id?: string }): Promise<string | null> => {
      if (!user) {return null;}
      try {
        const newId = note.id || ('local_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));

        // 900KB Firestore ceiling guard
        let sanitizedContent = note.content || '';
        if (typeof sanitizedContent === 'string' && sanitizedContent.length > 900000) {
          sanitizedContent = sanitizedContent.substring(0, 900000);
        }

        const payload: FirestoreCloudNote = {
          id: newId,
          userId: user.uid,
          title: note.title,
          content: sanitizedContent,
          subject: note.subject || 'Uncategorized',
          tags: note.tags || [],
          type: 'text',
          categoryType: 'core',
          isStaged: false, // Invariant: Notes Tracker notes have isStaged: false
          isStarred: note.isStarred || false,
          isMerged: note.isMerged || false,
          createdAt: Date.now(),
        };

        if (note.imageUri && !note.imageUri.startsWith('data:')) {
          payload.fileUrl = note.imageUri;
        }

        await setDoc(doc(db, 'cloud_notes', newId), payload);
        return newId;
      } catch (err) {
        console.error('Firebase Create Failed:', err);
        return null;
      }
    },
    [user],
  );

  const updateCloudNote = useCallback(
    async (id: string, patch: Partial<TrackerNote>): Promise<void> => {
      if (!user) {return;}
      try {
        const updatePayload: any = {};
        if (patch.title !== undefined) {updatePayload.title = patch.title;}
        if (patch.content !== undefined) {
          let c = patch.content;
          if (typeof c === 'string' && c.length > 900000) {
            c = c.substring(0, 900000);
          }
          updatePayload.content = c;
        }
        if (patch.subject !== undefined) {updatePayload.subject = patch.subject;}
        if (patch.tags !== undefined) {updatePayload.tags = patch.tags;}
        if (patch.isStarred !== undefined) {updatePayload.isStarred = patch.isStarred;}
        if (patch.isStaged !== undefined) {updatePayload.isStaged = patch.isStaged;}
        if (patch.isMerged !== undefined) {updatePayload.isMerged = patch.isMerged;}
        if (patch.lastMergedTimestamp !== undefined) {updatePayload.lastMergedTimestamp = patch.lastMergedTimestamp;}
        if (patch.lastIgnoredTimestamp !== undefined) {updatePayload.lastIgnoredTimestamp = patch.lastIgnoredTimestamp;}
        if (patch.imageUri !== undefined) {updatePayload.fileUrl = patch.imageUri;}
        if (patch.mergedSources !== undefined) {updatePayload.mergedSources = patch.mergedSources;}
        if (patch.hasUpdates !== undefined) {updatePayload.hasUpdates = patch.hasUpdates;}
        if (patch.updatesList !== undefined) {
          updatePayload.updatesList = Array.isArray(patch.updatesList) ? patch.updatesList.slice(0, 50) : [];
        }
        if (patch.ignoredUpdateIds !== undefined) {updatePayload.ignoredUpdateIds = patch.ignoredUpdateIds;}

        // Firestore strictly forbids undefined values anywhere in the payload.
        const removeUndefined = (obj: any): any => {
          if (Array.isArray(obj)) {return obj.map(removeUndefined);}
          if (obj !== null && typeof obj === 'object') {
            return Object.fromEntries(
              Object.entries(obj)
                .filter(([_, v]) => v !== undefined)
                .map(([k, v]) => [k, removeUndefined(v)])
            );
          }
          return obj;
        };
        const cleanPayload = removeUndefined(updatePayload);

        if (Object.keys(cleanPayload).length > 0) {
          await updateDoc(doc(db, 'cloud_notes', id), cleanPayload);
        }
      } catch (err) {
        console.error('updateCloudNote Error:', err);
      }
    },
    [user],
  );

  const deleteCloudNote = useCallback(
    async (id: string): Promise<void> => {
      if (!user) {return;}
      try {
        await deleteDoc(doc(db, 'cloud_notes', id));
        try {
          fetch(`${API_BASE_URL}/api/notes/${id}`, { method: 'DELETE' }).catch(() => {});
        } catch (_) {}
      } catch {
        // silent
      }
    },
    [user],
  );

  // ── Note Updates (RAG-pushed updates from Vector DB) ─────────────────────

  const fetchNoteUpdates = useCallback(async (): Promise<NoteUpdate[]> => {
    if (!user) {return [];}
    try {
      const q = query(collection(db, 'cloud_notes'), where('userId', '==', user.uid));
      const snap = await getDocs(q);
      const updates: NoteUpdate[] = [];

      snap.forEach(d => {
        const rawNote = { id: d.id, ...d.data() } as FirestoreCloudNote;
        const { sanitized } = sanitizeNoteUpdates(rawNote);
        if (sanitized.hasUpdates && sanitized.updatesList && sanitized.updatesList.length > 0) {
          const ignoredSet = new Set(sanitized.ignoredUpdateIds || []);

          sanitized.updatesList.forEach((u: any) => {
             if (!ignoredSet.has(u.id)) {
                 updates.push({
                   id: u.id,
                   note_id: d.id,
                   title: u.title || 'Update',
                   source: u.source || 'Global Vault',
                   date: u.date || new Date().toISOString(),
                   excerpt: u.excerpt || '',
                   content: u.content || '',
                   imageUrl: u.imageUrl || undefined,
                   status: 'pending',
                   created_at: new Date().toISOString(),
                 });
             }
          });
        }
      });

      return updates;
    } catch {
      return [];
    }
  }, [user]);

  const mergeNoteUpdate = useCallback(
    async (_updateId: string): Promise<void> => {
       // Legacy Supabase stub. Inside screens/notes.tsx, handleMergeAllUpdates explicitly updates Firebase natively.
    },
    [],
  );

  const ignoreNoteUpdate = useCallback(
    async (updateId: string, noteId?: string): Promise<void> => {
      if (!user) {return;}
      try {
        const now = Date.now();
        if (!noteId) {
            // If noteId is missing, find which note owns this update
            const q = query(collection(db, 'cloud_notes'), where('userId', '==', user.uid));
            const snap = await getDocs(q);
            for (const d of snap.docs) {
                const note = d.data() as FirestoreCloudNote;
                if (note.updatesList?.some((u: any) => u.id === updateId)) {
                    await updateDoc(doc(db, 'cloud_notes', d.id), {
                        ignoredUpdateIds: arrayUnion(updateId),
                        lastIgnoredTimestamp: now,
                    });
                    break;
                }
            }
        } else {
            await updateDoc(doc(db, 'cloud_notes', noteId), {
                ignoredUpdateIds: arrayUnion(updateId),
                lastIgnoredTimestamp: now,
            });
        }
      } catch {
        // silent
      }
    },
    [user],
  );

  return {
    fetchCloudNotes,
    createCloudNote,
    updateCloudNote,
    deleteCloudNote,
    fetchNoteUpdates,
    mergeNoteUpdate,
    ignoreNoteUpdate,
    syncing,
  };
}
