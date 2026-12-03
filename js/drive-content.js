import { CHAPTER_FOLDERS } from './google-config.js';
import { getDriveAccess } from './google-auth.js';
import { cleanData, cleanLatex } from './latex.js';

let cache = {}, version = 0;
const names = { '測驗.json':'quiz', '學習卡.json':'cards', '摘要.md':'summary', '語音.mp3':'audio' };
export function getChapterContent(id) { return cache[id] || {}; }
export function clearDriveContent() { version++; for (const chapter of Object.values(cache)) if (chapter.audio) URL.revokeObjectURL(chapter.audio); cache = {}; }
// TODO: progress.json 的 Drive 寫入尚未實作；進度仍由 storage.js 保存在本機。
export async function loadDriveContent() {
 const token = getDriveAccess(); if (!token) return false;
 const current = version; let found = false, missing = false;
 const headers = { Authorization:`Bearer ${token}` };
 await Promise.all(Object.entries(CHAPTER_FOLDERS).map(async ([chapter, folder]) => {
  try {
   const q = encodeURIComponent(`'${folder}' in parents and trashed=false`);
   const response = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType)&pageSize=50`, { headers });
   if (!response.ok) throw new Error();
   const listing = await response.json(); const files = (listing.files || []).filter(file => Object.hasOwn(names, file.name));
   if (!files.length) missing = true;
   await Promise.all(files.map(async file => {
    try {
     if (current !== version || !getDriveAccess()) return;
     const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, { headers }); if (!res.ok) throw new Error();
     const type = names[file.name]; let value;
     if (type === 'audio') value = await res.blob();
     else if (type === 'summary') value = cleanLatex(await res.text());
     else value = cleanData(await res.json());
     if (current !== version || !getDriveAccess()) return;
     if (type === 'audio') value = URL.createObjectURL(value);
     cache[chapter] ||= {}; if (type === 'audio' && cache[chapter].audio) URL.revokeObjectURL(cache[chapter].audio);
     cache[chapter][type] = value; found = true;
    } catch { missing = true; }
   }));
  } catch { missing = true; }
 }));
 return found && !missing;
}
