import { writeChapterFile } from './drive-write.js';
import { loadDriveContent, getChapterContent } from './drive-content.js';
import { getDriveAccess } from './google-auth.js';
import { ALLOWED_EMAIL } from './google-config.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function quizUploadHtml(state, items = [], uploading = false) {
 if (state.status !== 'signed-in' || String(state.email).trim().toLowerCase() !== ALLOWED_EMAIL) return '';
 const ready = state.folderGranted && !uploading;
 return `<div class="audio-upload"><label for="quiz-upload-input">放入測驗</label> <input id="quiz-upload-input" type="file" accept="application/json,.json" multiple ${ready ? '' : 'disabled'}><p>${state.folderGranted ? '請選擇 L10_測驗.json 至 L14_測驗.json（檔名需完全相同）。' : '請先按上方「選擇「測驗與語音」資料夾」，才能放入測驗。'}</p>${items.length ? `<ul role="status">${items.map(item => `<li>${esc(item.name)}：${esc(item.message)}</li>`).join('')}</ul>` : ''}</div>`;
}

export const QUIZ_UPLOAD_CHAPTERS = Object.freeze(Object.fromEntries(['10','11','12','13','14'].map(id => [id, `L${id}_測驗.json`])));
const byName = new Map(Object.entries(QUIZ_UPLOAD_CHAPTERS).map(([id, name]) => [name, id]));
export function planQuizUploads(files) {
 const seen = new Set();
 return Array.from(files, file => {
  const name = file.name, chapter = byName.get(name);
  if (!chapter) return { file, name, error:'檔名不符，只接受 L10_測驗.json 至 L14_測驗.json' };
  if (seen.has(name)) return { file, name, error:'重複選取同一個檔案' };
  seen.add(name);
  if (!file.size) return { file, name, error:'檔案是空的' };
  return { file, name, chapter };
 });
}
export function validateQuiz(data) {
 if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) throw new Error('缺少 questions 陣列');
 for (const [i, q] of data.questions.entries()) {
  const fail = () => { throw new Error(`第 ${i + 1} 題格式不正確`); };
  if (!q || typeof q !== 'object' || !['single','multiple','fill','short'].includes(q.type) || typeof q.question !== 'string') fail();
  if (q.figure !== undefined && (!q.figure || typeof q.figure !== 'object' || typeof q.figure.image !== 'string' || !q.figure.image.startsWith('data:image/'))) fail();
  if (['single','multiple'].includes(q.type) && (!Array.isArray(q.options) || !q.options.length || q.options.some(o => !o || typeof o.text !== 'string' || typeof o.isCorrect !== 'boolean' || typeof o.rationale !== 'string'))) fail();
  if (q.type === 'fill' && (typeof q.answer !== 'string' || !Array.isArray(q.acceptableAnswers) || q.acceptableAnswers.some(x => typeof x !== 'string') || typeof q.rationale !== 'string')) fail();
  if (q.type === 'short' && (typeof q.modelAnswer !== 'string' || !Array.isArray(q.keyPoints) || q.keyPoints.some(x => typeof x !== 'string') || typeof q.rationale !== 'string')) fail();
 }
 return true;
}
export async function uploadQuizFiles(files, onUpdate, deps = { writeChapterFile, loadDriveContent, getChapterContent, getDriveAccess }) {
 const plan = planQuizUploads(files), items = plan.map(p => ({ name:p.name, status:p.error ? 'error' : 'waiting', message:p.error || '等待上傳' }));
 const emit = () => onUpdate(items.map(item => ({ ...item })));
 emit();
 for (let i = 0; i < plan.length; i++) {
  const p = plan[i]; if (p.error) continue;
  try {
   let data; try { data = JSON.parse(await p.file.text()); } catch { throw new Error('JSON 格式不正確'); }
   validateQuiz(data);
   items[i] = { ...items[i], status:'uploading', message:'上傳中，請稍候，不要關閉頁面…' }; emit();
   await deps.writeChapterFile(p.chapter, 'quiz', p.file);
   items[i] = { ...items[i], status:'written', message:'已寫入 Drive，正在確認網站能讀取…' }; emit();
   if (!deps.getDriveAccess()) throw new Error('登入已逾時，無法確認；請重新登入後再確認');
   const previous = deps.getChapterContent(p.chapter).quiz;
   const loaded = await deps.loadDriveContent();
   if (!loaded || !deps.getChapterContent(p.chapter).quiz || deps.getChapterContent(p.chapter).quiz === previous) throw new Error(`已寫入，但網站尚未讀到堂次 ${p.chapter} 測驗`);
   items[i] = { ...items[i], status:'done', message:`成功：堂次 ${p.chapter} 測驗已寫入並讀取` };
  } catch (error) { items[i] = { ...items[i], status:'error', message:`失敗：${error.message}` }; }
  emit();
 }
 return items;
}
