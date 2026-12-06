import { getDriveAccess } from './google-auth.js';

// Which Drive MIME types the Picker shows for each upload entry.
export const PICK_MIME_TYPES = {
 quiz: ['application/json'],
 cards: ['application/json', 'text/markdown', 'text/x-markdown'],
 cardsHematology: ['application/json'],
 audio: ['audio/mpeg', 'audio/mp3']
};
export function pickMimeTypes(type, subjectId = 'hematology') {
 const key = type === 'cards' && subjectId !== 'pathology' ? 'cardsHematology' : type;
 const types = PICK_MIME_TYPES[key]; if (!types) throw new Error('Unknown upload type');
 return types;
}
// Download picked Drive files (drive.file grants access to files chosen in the Picker) as File objects,
// so they go through exactly the same validation and write path as local files.
export async function downloadPickedFiles(docs, onProgress = () => {}, fetchFn = (...a) => fetch(...a)) {
 const files = [], failures = [];
 for (const doc of docs) {
  const name = String(doc?.name || ''), id = String(doc?.id || '');
  if (!id || !name) { failures.push({ name: name || '(未知檔案)', status:'error', message:'失敗：雲端硬碟沒有提供檔案資料' }); continue; }
  onProgress({ name, status:'downloading', message:'從雲端硬碟下載中，請稍候…' });
  try {
   const token = getDriveAccess(); if (!token) throw new Error('登入已逾時，請重新登入');
   const res = await fetchFn(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers:{ Authorization:`Bearer ${token}` } });
   if (!res.ok) throw new Error(`下載失敗（錯誤碼 ${res.status}）`);
   const blob = await res.blob();
   files.push(new File([blob], name, { type: doc.mimeType || blob.type || '' }));
  } catch (error) { failures.push({ name, status:'error', message:`失敗：${error.message}` }); }
 }
 return { files, failures };
}
