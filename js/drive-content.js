import { ROOT_FOLDER_ID } from './google-config.js';
import { FOLDER_MIME_TYPE, chapterFileInfo } from './drive-files.js';
import { getDriveAccess } from './google-auth.js';
import { cleanData, cleanLatex } from './latex.js';
import { SUBJECTS } from './subjects.js';

let cache = {}, version = 0;
export function getChapterContent(id, subjectId = 'hematology') { return cache[subjectId]?.[id] || {}; }
export function clearDriveContent() {
 version++;
 for (const subjectCache of Object.values(cache)) {
  for (const chapter of Object.values(subjectCache)) if (chapter.audio) URL.revokeObjectURL(chapter.audio);
 }
 cache = {};
}
async function loadFolder(folderId, subjectId, token, current, headers, onFolder) {
 let found = false, pageToken;
 do {
  const params = new URLSearchParams({ q:`'${folderId}' in parents and trashed=false`, fields:'nextPageToken,files(id,name,mimeType)', pageSize:'100' });
  if (pageToken) params.set('pageToken', pageToken);
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, { headers });
  if (!response.ok) throw new Error('Drive list failed');
  const listing = await response.json();
  await Promise.all((listing.files || []).map(async file => {
   if (current !== version || getDriveAccess() !== token) return;
   if (file.mimeType === FOLDER_MIME_TYPE) { onFolder?.(file); return; }
   const info = chapterFileInfo(file.name, subjectId); if (!info) return;
   try {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, { headers });
    if (!res.ok) return;
    let value = info.kind === 'audio' ? await res.blob() : info.kind === 'summary' ? cleanLatex(await res.text()) : cleanData(await res.json());
    if (current !== version || getDriveAccess() !== token) return;
    if (info.kind === 'audio') value = URL.createObjectURL(value);
    cache[subjectId] ||= {};
    cache[subjectId][info.chapter] ||= {};
    if (info.kind === 'audio' && cache[subjectId][info.chapter].audio) URL.revokeObjectURL(cache[subjectId][info.chapter].audio);
    cache[subjectId][info.chapter][info.kind] = value; found = true;
   } catch { /* Ignore unreadable files. */ }
  }));
  pageToken = listing.nextPageToken;
 } while (pageToken && current === version && getDriveAccess() === token);
 return found;
}
export async function loadDriveContent() {
 const token = getDriveAccess(); if (!token) return false;
 const current = version, headers = { Authorization:`Bearer ${token}` };
 const subfolders = Object.values(SUBJECTS).filter(s => s.driveSubfolder);
 const discovered = [];
 let found = false;
 try {
  found = await loadFolder(ROOT_FOLDER_ID, 'hematology', token, current, headers, file => {
   const match = subfolders.find(s => s.driveSubfolder === file.name);
   if (match && file.id) discovered.push({ subjectId:match.id, folderId:file.id });
  });
  for (const item of discovered) {
   if (current !== version || getDriveAccess() !== token) break;
   if (await loadFolder(item.folderId, item.subjectId, token, current, headers)) found = true;
  }
 } catch { /* Empty or unreadable folders are reported to the user. */ }
 return found;
}
