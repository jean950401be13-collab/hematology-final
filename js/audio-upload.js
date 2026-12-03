import { writeChapterFile } from './drive-write.js';
import { loadDriveContent, getChapterContent } from './drive-content.js';
import { getDriveAccess } from './google-auth.js';

// Only these exact filenames are accepted, and each maps to one fixed chapter.
export const AUDIO_UPLOAD_CHAPTERS = Object.freeze({ '10':'L10_語音.mp3', '11':'L11_語音.mp3', '12':'L12_語音.mp3', '13':'L13_語音.mp3', '14':'L14_語音.mp3' });
const byName = new Map(Object.entries(AUDIO_UPLOAD_CHAPTERS).map(([chapter, name]) => [name, chapter]));

export function planAudioUploads(files) {
 const seen = new Set();
 return Array.from(files, file => {
  const name = String(file.name).normalize('NFC'), chapter = byName.get(name);
  if (!chapter) return { file, name: file.name, error:'檔名不符，只接受 L10_語音.mp3 至 L14_語音.mp3' };
  if (seen.has(name)) return { file, name, error:'重複選取同一個檔案' };
  seen.add(name);
  if (!file.size) return { file, name, error:'檔案是空的' };
  return { file, name, chapter };
 });
}

// onUpdate(items) receives [{ name, status:'waiting'|'uploading'|'done'|'error', message }].
export async function uploadAudioFiles(files, onUpdate) {
 const plan = planAudioUploads(files);
 const items = plan.map(p => ({ name:p.name, status:p.error ? 'error' : 'waiting', message:p.error || '等待上傳' }));
 const emit = () => onUpdate(items.map(item => ({ ...item })));
 emit();
 for (let i = 0; i < plan.length; i++) {
  if (plan[i].error) continue;
  items[i] = { ...items[i], status:'uploading', message:'上傳中，檔案較大請稍候，不要關閉頁面…' }; emit();
  try {
   await writeChapterFile(plan[i].chapter, 'audio', plan[i].file);
   items[i] = { ...items[i], status:'written', message:'已寫入 Drive，正在確認網站能讀取…' };
  } catch (error) {
   const code = /\((\d{3})\)/.exec(String(error?.message))?.[1];
   items[i] = { ...items[i], status:'error', message:`失敗：寫入沒有完成${code ? `（錯誤碼 ${code}）` : ''}，請確認仍在登入並已選擇資料夾後再試一次` };
  }
  emit();
 }
 if (items.some(item => item.status === 'written') && getDriveAccess()) {
  let loaded = await loadDriveContent();
  if (plan.some((p, i) => items[i].status === 'written' && !getChapterContent(p.chapter).audio)) { await new Promise(r => setTimeout(r, 2000)); loaded = await loadDriveContent(); }
  plan.forEach((p, i) => {
   if (items[i].status !== 'written') return;
   items[i] = getChapterContent(p.chapter).audio ? { ...items[i], status:'done', message:`成功：堂次 ${p.chapter} 語音已寫入並讀取` } : { ...items[i], status:'error', message:`失敗：已寫入，但網站尚未讀到堂次 ${p.chapter} 語音${loaded ? '' : '（重新讀取未完成）'}` };
  });
 } else {
  plan.forEach((p, i) => { if (items[i].status === 'written') items[i] = { ...items[i], status:'error', message:'失敗：登入已逾時，無法確認；請重新登入後再確認' }; });
 }
 emit();
 return items;
}
