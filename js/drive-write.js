import { getDriveAccess } from './google-auth.js';
import { ROOT_FOLDER_ID } from './google-config.js';
import { FOLDER_MIME_TYPE, chapterWriteTarget, progressWriteTarget, isAllowedFilename } from './drive-files.js';
import { requireSubject } from './subjects.js';
export { chapterWriteTarget, progressWriteTarget, isAllowedFilename, isAllowedParent } from './drive-files.js';

function serialize(body, mimeType) {
 if (mimeType === 'application/json') {
  if (body instanceof Blob) return body;
  const value = JSON.stringify(body); if (value === undefined) throw new Error('Invalid JSON body'); return value;
 }
 if (mimeType === 'text/markdown') { if (typeof body !== 'string') throw new Error('Summary must be a string'); return body; }
 if (!(body instanceof Blob) && !(body instanceof ArrayBuffer) && !(body instanceof Uint8Array)) throw new Error('Audio must be a Blob, ArrayBuffer, or Uint8Array');
 return body;
}
async function findOrCreateSubfolder(token, subfolderName) {
 const headers = { Authorization:`Bearer ${token}` };
 const q = encodeURIComponent(`'${ROOT_FOLDER_ID}' in parents and name = '${subfolderName}' and mimeType = '${FOLDER_MIME_TYPE}' and trashed=false`);
 const listing = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=10`, { headers });
 if (!listing.ok) throw new Error(`Drive subfolder search failed (${listing.status})`);
 const result = await listing.json();
 const existing = (result.files || []).find(file => file.name === subfolderName && file.id);
 if (getDriveAccess() !== token) throw new Error('Drive access expired');
 if (existing) return existing.id;
 const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
  method:'POST',
  headers:{ ...headers, 'Content-Type':'application/json; charset=UTF-8' },
  body:JSON.stringify({ name:subfolderName, mimeType:FOLDER_MIME_TYPE, parents:[ROOT_FOLDER_ID] })
 });
 if (!createRes.ok) throw new Error(`Drive subfolder create failed (${createRes.status})`);
 const created = await createRes.json();
 if (!created?.id) throw new Error('Drive subfolder create returned no id');
 return created.id;
}
async function write(target, body, subjectId = 'hematology', allowedSubfolderId = null) {
 if (!isAllowedFilename(target.parent, target.name, subjectId, allowedSubfolderId)) throw new Error('Drive destination is not allowed');
 const token = getDriveAccess(); if (!token) throw new Error('Drive access is required');
 const content = serialize(body, target.mimeType), headers = { Authorization:`Bearer ${token}` };
 const q = encodeURIComponent(`'${target.parent}' in parents and name = '${target.name}' and trashed=false`);
 const listing = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=10`, { headers });
 if (!listing.ok) throw new Error(`Drive search failed (${listing.status})`);
 const result = await listing.json();
 const existing = (result.files || []).find(file => file.name === target.name);
 if (getDriveAccess() !== token) throw new Error('Drive access expired');
 let response;
 if (existing) {
  response = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media`, { method:'PATCH', headers:{ ...headers, 'Content-Type':target.mimeType }, body:content });
 } else {
  const boundary = `drive-upload-${crypto.randomUUID()}`;
  const metadata = JSON.stringify({ name:target.name, mimeType:target.mimeType, parents:[target.parent] });
  const multipart = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${target.mimeType}\r\n\r\n`, content, `\r\n--${boundary}--\r\n`], { type:`multipart/related; boundary=${boundary}` });
  response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method:'POST', headers:{ ...headers, 'Content-Type':multipart.type }, body:multipart });
 }
 if (!response.ok) throw new Error(`Drive ${existing ? 'update' : 'create'} failed (${response.status})`);
 return response.json();
}
export async function writeChapterFile(chapterId, kind, body, subjectId = 'hematology') {
 const subject = requireSubject(subjectId);
 const previewTarget = chapterWriteTarget(chapterId, kind, subject.id);
 if (!subject.driveSubfolder) return write(previewTarget, body, subject.id);
 const token = getDriveAccess(); if (!token) throw new Error('Drive access is required');
 const folderId = await findOrCreateSubfolder(token, subject.driveSubfolder);
 return write(chapterWriteTarget(chapterId, kind, subject.id, folderId), body, subject.id, folderId);
}
export async function writeProgress(body) { return write(progressWriteTarget(), body); }
