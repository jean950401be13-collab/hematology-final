import { ROOT_FOLDER_ID } from './google-config.js';
import { chapterFileInfo } from './drive-files.js';
import { getDriveAccess } from './google-auth.js';
import { cleanData, cleanLatex } from './latex.js';

let cache = {}, version = 0;
export function getChapterContent(id) { return cache[id] || {}; }
export function clearDriveContent() { version++; for (const chapter of Object.values(cache)) if (chapter.audio) URL.revokeObjectURL(chapter.audio); cache = {}; }
export async function loadDriveContent() {
 const token = getDriveAccess(); if (!token) return false;
 const current = version, headers = { Authorization:`Bearer ${token}` };
 let found = false, pageToken;
 try {
  do {
   const params = new URLSearchParams({ q:`'${ROOT_FOLDER_ID}' in parents and trashed=false`, fields:'nextPageToken,files(id,name,mimeType)', pageSize:'100' });
   if (pageToken) params.set('pageToken', pageToken);
   const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, { headers });
   if (!response.ok) throw new Error('Drive list failed');
   const listing = await response.json();
   await Promise.all((listing.files || []).map(async file => {
    const info = chapterFileInfo(file.name); if (!info || current !== version || getDriveAccess() !== token) return;
    try {
     const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, { headers });
     if (!res.ok) return;
     let value = info.kind === 'audio' ? await res.blob() : info.kind === 'summary' ? cleanLatex(await res.text()) : cleanData(await res.json());
     if (current !== version || getDriveAccess() !== token) return;
     if (info.kind === 'audio') value = URL.createObjectURL(value);
     cache[info.chapter] ||= {};
     if (info.kind === 'audio' && cache[info.chapter].audio) URL.revokeObjectURL(cache[info.chapter].audio);
     cache[info.chapter][info.kind] = value; found = true;
    } catch { /* Ignore unreadable files. */ }
   }));
   pageToken = listing.nextPageToken;
  } while (pageToken && current === version && getDriveAccess() === token);
 } catch { /* Empty or unreadable folders are reported to the user. */ }
 return found;
}
