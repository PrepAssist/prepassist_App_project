
import { xrayProcessFileAPI } from './api';

export async function analyzeDocumentNatively(uri: string, mimeType: string, subject: string, _userId?: string) {
  const fileName = uri.split('/').pop() || 'document.pdf';
  return await xrayProcessFileAPI(uri, fileName, mimeType, subject);
}

