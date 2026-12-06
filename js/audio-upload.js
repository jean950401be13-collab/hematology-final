import { writeChapterFile } from './drive-write.js';
import { loadDriveContent, getChapterContent } from './drive-content.js';
import { getDriveAccess } from './google-auth.js';
import { ALLOWED_EMAIL } from './google-config.js';
import { parseSubjectFilename, requireSubject, uploadFilenamesFor } from './subjects.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function audioUploadHtml(state, items = [], uploading = false, subjectId = 'hematology') {
 if (state.status !== 'signed-in' || String(state.email).trim().toLowerCase() !== ALLOWED_EMAIL) return '';
 requireSubject(subjectId);
 const ready = state.folderGranted && !uploading;
 const hint = subjectId === 'pathology'
  ? '請選擇病理堂次 <堂次代碼>_語音.mp3（如 1106_語音.mp3、1204M_語音.mp3、Endocrine_語音.mp3，檔名需完全相同）。'
  : '請選擇 L10_語音.mp3 至 L14_語音.mp3（檔名需完全相同）。';
 return `<div class="audio-upload"><label for="audio-upload-input">放入語音</label> <input id="audio-upload-input" type="file" accept="audio/mpeg,.mp3" multiple ${ready ? '' : 'disabled'}> <button type="button" class="secondary" data-drive-pick="audio" ${ready ? '' : 'disabled'}>從 Google 雲端硬碟選擇</button><p>${state.folderGranted ? esc(hint) : '請先按上方「選擇「測驗與語音」資料夾」，才能放入語音。'}</p>${items.length ? `<ul role="status">${items.map(item => `<li>${esc(item.name)}：${esc(item.message)}</li>`).join('')}</ul>` : ''}</div>`;
}

// Only these exact filenames are accepted, and each maps to one fixed chapter.
export const AUDIO_UPLOAD_CHAPTERS = uploadFilenamesFor('hematology', 'audio');

export function planAudioUploads(files, subjectId = 'hematology') {
 requireSubject(subjectId);
 const seen = new Set();
 const badNameError = subjectId === 'pathology'
  ? '檔名不符，只接受病理堂次 <堂次代碼>_語音.mp3（如 1106_語音.mp3、Endocrine_語音.mp3）'
  : '檔名不符，只接受 L10_語音.mp3 至 L14_語音.mp3';
 return Array.from(files, file => {
  const info = parseSubjectFilename(file.name, subjectId, ['audio'], { uploadOnly:true });
  if (!info) return { file, name: file.name, error: badNameError };
  if (seen.has(info.name)) return { file, name: info.name, error:'重複選取同一個檔案' };
  seen.add(info.name);
  if (!file.size) return { file, name: info.name, error:'檔案是空的' };
  return { file, name: info.name, chapter: info.chapter };
 });
}

const defaultDeps = { writeChapterFile, loadDriveContent, getChapterContent, getDriveAccess };
// onUpdate(items) receives [{ name, status:'waiting'|'uploading'|'done'|'error', message }].
export async function uploadAudioFiles(files, onUpdate, deps = defaultDeps, subjectId = 'hematology') {
 const d = { ...defaultDeps, ...(deps || {}) };
 const plan = planAudioUploads(files, subjectId);
 const items = plan.map(p => ({ name:p.name, status:p.error ? 'error' : 'waiting', message:p.error || '等待上傳' }));
 const emit = () => onUpdate(items.map(item => ({ ...item })));
 emit();
 for (let i = 0; i < plan.length; i++) {
  if (plan[i].error) continue;
  items[i] = { ...items[i], status:'uploading', message:'上傳中，檔案較大請稍候，不要關閉頁面…' }; emit();
  try {
   await d.writeChapterFile(plan[i].chapter, 'audio', plan[i].file, subjectId);
   items[i] = { ...items[i], status:'written', message:'已寫入 Drive，正在確認網站能讀取…' };
  } catch (error) {
   const code = /\((\d{3})\)/.exec(String(error?.message))?.[1];
   items[i] = { ...items[i], status:'error', message:`失敗：寫入沒有完成${code ? `（錯誤碼 ${code}）` : ''}，請確認仍在登入並已選擇資料夾後再試一次` };
  }
  emit();
 }
 if (items.some(item => item.status === 'written') && d.getDriveAccess()) {
  let loaded = await d.loadDriveContent();
  if (plan.some((p, i) => items[i].status === 'written' && !d.getChapterContent(p.chapter, subjectId).audio)) { await new Promise(r => setTimeout(r, 2000)); loaded = await d.loadDriveContent(); }
  plan.forEach((p, i) => {
   if (items[i].status !== 'written') return;
   items[i] = d.getChapterContent(p.chapter, subjectId).audio ? { ...items[i], status:'done', message:`成功：堂次 ${p.chapter} 語音已寫入並讀取` } : { ...items[i], status:'error', message:`失敗：已寫入，但網站尚未讀到堂次 ${p.chapter} 語音${loaded ? '' : '（重新讀取未完成）'}` };
  });
 } else {
  plan.forEach((p, i) => { if (items[i].status === 'written') items[i] = { ...items[i], status:'error', message:'失敗：登入已逾時，無法確認；請重新登入後再確認' }; });
 }
 emit();
 return items;
}
