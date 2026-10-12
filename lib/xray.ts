
import { xrayProcessFileAPI, xrayQueryAPI } from './api';

export async function analyzeDocumentNatively(uri: string, mimeType: string, subject: string, _userId?: string) {
  const fileName = uri.split('/').pop() || 'document.pdf';
  return await xrayProcessFileAPI(uri, fileName, mimeType, subject);
}

export async function querySentenceInsight(
  sentence: string,
  subject: string,
  localContext?: string,
  sectionHeading?: string | null
) {
  return await xrayQueryAPI({
    sentence,
    subject,
    local_context: localContext,
    section_heading: sectionHeading,
  });
}

export { xrayProcessFileAPI, xrayQueryAPI };

