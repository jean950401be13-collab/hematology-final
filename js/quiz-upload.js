import { writeChapterFile } from './drive-write.js';
import { loadDriveContent, getChapterContent } from './drive-content.js';
import { getDriveAccess } from './google-auth.js';
import { ALLOWED_EMAIL } from './google-config.js';
import { parseSubjectFilename, requireSubject, uploadFilenamesFor } from './subjects.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function quizUploadHtml(state, items = [], uploading = false, subjectId = 'hematology') {
 if (state.status !== 'signed-in' || String(state.email).trim().toLowerCase() !== ALLOWED_EMAIL) return '';
 requireSubject(subjectId);
 const ready = state.folderGranted && !uploading;
 const hint = subjectId === 'pathology'
  ? '請選擇病理堂次 <堂次代碼>_測驗.json（如 1106_測驗.json、1204M_測驗.json、Endocrine_測驗.json，檔名需完全相同）。'
  : '請選擇 L10_測驗.json 至 L14_測驗.json（檔名需完全相同）。';
 return `<div class="audio-upload"><label for="quiz-upload-input">放入測驗</label> <input id="quiz-upload-input" type="file" accept="application/json,.json" multiple ${ready ? '' : 'disabled'}> <button type="button" class="secondary" data-drive-pick="quiz" ${ready ? '' : 'disabled'}>從 Google 雲端硬碟選擇</button><p>${state.folderGranted ? esc(hint) : '請先按上方「選擇「測驗與語音」資料夾」，才能放入測驗。'}</p>${items.length ? `<ul role="status">${items.map(item => `<li>${esc(item.name)}：${esc(item.message)}</li>`).join('')}</ul>` : ''}</div>`;
}

export const QUIZ_UPLOAD_CHAPTERS = uploadFilenamesFor('hematology', 'quiz');
export function planQuizUploads(files, subjectId = 'hematology') {
 requireSubject(subjectId);
 const seen = new Set();
 const badNameError = subjectId === 'pathology'
  ? '檔名不符，只接受病理堂次 <堂次代碼>_測驗.json（如 1106_測驗.json、Endocrine_測驗.json）'
  : '檔名不符，只接受 L10_測驗.json 至 L14_測驗.json';
 return Array.from(files, file => {
  const info = parseSubjectFilename(file.name, subjectId, ['quiz'], { uploadOnly:true });
  if (!info) return { file, name:file.name, error:badNameError };
  if (seen.has(info.name)) return { file, name:info.name, error:'重複選取同一個檔案' };
  seen.add(info.name);
  if (!file.size) return { file, name:info.name, error:'檔案是空的' };
  return { file, name:info.name, chapter:info.chapter };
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
const defaultDeps = { writeChapterFile, loadDriveContent, getChapterContent, getDriveAccess };
export async function uploadQuizFiles(files, onUpdate, deps = defaultDeps, subjectId = 'hematology') {
 const d = { ...defaultDeps, ...(deps || {}) };
 const plan = planQuizUploads(files, subjectId), items = plan.map(p => ({ name:p.name, status:p.error ? 'error' : 'waiting', message:p.error || '等待上傳' }));
 const emit = () => onUpdate(items.map(item => ({ ...item })));
 emit();
 for (let i = 0; i < plan.length; i++) {
  const p = plan[i]; if (p.error) continue;
  try {
   let data; try { data = JSON.parse(await p.file.text()); } catch { throw new Error('JSON 格式不正確'); }
   validateQuiz(data);
   items[i] = { ...items[i], status:'uploading', message:'上傳中，請稍候，不要關閉頁面…' }; emit();
   await d.writeChapterFile(p.chapter, 'quiz', p.file, subjectId);
   items[i] = { ...items[i], status:'written', message:'已寫入 Drive，正在確認網站能讀取…' }; emit();
   if (!d.getDriveAccess()) throw new Error('登入已逾時，無法確認；請重新登入後再確認');
   const previous = d.getChapterContent(p.chapter, subjectId).quiz;
   const loaded = await d.loadDriveContent();
   if (!loaded || !d.getChapterContent(p.chapter, subjectId).quiz || d.getChapterContent(p.chapter, subjectId).quiz === previous) throw new Error(`已寫入，但網站尚未讀到堂次 ${p.chapter} 測驗`);
   items[i] = { ...items[i], status:'done', message:`成功：堂次 ${p.chapter} 測驗已寫入並讀取` };
  } catch (error) { items[i] = { ...items[i], status:'error', message:`失敗：${error.message}` }; }
  emit();
 }
 return items;
}
