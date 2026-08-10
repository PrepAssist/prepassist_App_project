import { db } from "./firebase";
import { collection, addDoc, getDocs, deleteDoc, doc, query, where, orderBy, serverTimestamp } from "firebase/firestore";

export interface RAGHistoryEntry {
   id?: string;
   userId: string;
   query: string;
   answer: string;
   createdAt?: any;
}

export interface RAGKnowledgeEntry {
   id?: string;
   userId: string;
   text: string;
   sourceName: string;
   createdAt?: any;
}

export const saveRagHistory = async (userId: string, queryText: string, answer: string): Promise<string> => {
   if (!userId) throw new Error("Authentication Required.");
   
   try {
      const docRef = await addDoc(collection(db, "users", userId, "rag_notes"), {
         userId,
         query: queryText,
         answer,
         createdAt: serverTimestamp()
      });
      return docRef.id;
   } catch (error) {
      console.error("[RAG History] Failed saving:", error);
      throw error;
   }
};

export const fetchRagHistory = async (userId: string): Promise<RAGHistoryEntry[]> => {
   if (!userId) return [];
   
   try {
      const q = query(
         collection(db, "users", userId, "rag_notes")
      );
      
      const snapshot = await getDocs(q);
      const items = snapshot.docs.map(doc => ({
         id: doc.id,
         ...doc.data()
      })) as RAGHistoryEntry[];

      return items.sort((a, b) => {
         const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt || 0);
         const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt || 0);
         return timeB - timeA;
      });
   } catch (error) {
      console.error("[RAG History] Failed fetching:", error);
      return [];
   }
};

export const saveCustomKnowledge = async (userId: string, text: string, sourceName: string = "Custom Context"): Promise<string> => {
   if (!userId) throw new Error("Authentication Required.");
   try {
      const docRef = await addDoc(collection(db, "users", userId, "rag_knowledge"), {
         userId,
         text,
         sourceName,
         createdAt: serverTimestamp()
      });
      return docRef.id;
   } catch (error) {
      console.error("[RAG Knowledge] Failed saving:", error);
      throw error;
   }
};

export const fetchCustomKnowledge = async (userId: string): Promise<RAGKnowledgeEntry[]> => {
   if (!userId) return [];
   try {
      const q = query(
         collection(db, "users", userId, "rag_knowledge")
      );
      const snapshot = await getDocs(q);
      const items = snapshot.docs.map(doc => ({
         id: doc.id,
         ...doc.data()
      })) as RAGKnowledgeEntry[];

      return items.sort((a, b) => {
         const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt || 0);
         const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt || 0);
         return timeB - timeA;
      });
   } catch (error) {
      console.error("[RAG Knowledge] Failed fetching:", error);
      return [];
   }
};

export const deleteCustomKnowledge = async (userId: string, docId: string): Promise<void> => {
   if (!userId || !docId) return;
   try {
      await deleteDoc(doc(db, "users", userId, "rag_knowledge", docId));
   } catch (error) {
      console.error("[RAG Knowledge] Failed deleting:", error);
   }
};
