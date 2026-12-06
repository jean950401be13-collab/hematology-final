import { writeChapterFile } from './drive-write.js';
import { loadDriveContent, getChapterContent } from './drive-content.js';
import { getDriveAccess } from './google-auth.js';
import { ALLOWED_EMAIL } from './google-config.js';
import { isAllowedQuizletEmbedUrl } from './quizlet-embed.js';
import { parseSubjectFilename, requireSubject, uploadFilenamesFor } from './subjects.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function cardsUploadHtml(state, items = [], uploading = false, subjectId = 'hematology') {
 if (state.status !== 'signed-in' || String(state.email).trim().toLowerCase() !== ALLOWED_EMAIL) return '';
 requireSubject(subjectId);
 const ready = state.folderGranted && !uploading;
 const isPathology = subjectId === 'pathology';
 const accept = isPathology ? 'application/json,.json,text/markdown,.md' : 'application/json,.json';
 const hint = isPathology
  ? '請選擇病理堂次 <堂次代碼>_學習卡.json 或 <堂次代碼>_摘要.md（如 1106_學習卡.json、Endocrine_摘要.md，檔名需完全相同）。'
  : '請選擇 L10_學習卡.json 至 L14_學習卡.json（檔名需完全相同）。';
 return `<div class="audio-upload"><label for="cards-upload-input">放入學習卡</label> <input id="cards-upload-input" type="file" accept="${accept}" multiple ${ready ? '' : 'disabled'}> <button type="button" class="secondary" data-drive-pick="cards" ${ready ? '' : 'disabled'}>從 Google 雲端硬碟選擇</button><p>${state.folderGranted ? esc(hint) : '請先按上方「選擇「測驗與語音」資料夾」，才能放入學習卡。'}</p>${items.length ? `<ul role="status">${items.map(item => `<li>${esc(item.name)}：${esc(item.message)}</li>`).join('')}</ul>` : ''}</div>`;
}

export const CARDS_UPLOAD_CHAPTERS = uploadFilenamesFor('hematology', 'cards');
export function planCardUploads(files, subjectId = 'hematology') {
 requireSubject(subjectId);
 const seen = new Set();
 const allowedKinds = subjectId === 'pathology' ? ['cards', 'summary'] : ['cards'];
 const badNameError = subjectId === 'pathology'
  ? '檔名不符，只接受病理堂次 <堂次代碼>_學習卡.json 或 <堂次代碼>_摘要.md'
  : '檔名不符，只接受 L10_學習卡.json 至 L14_學習卡.json';
 return Array.from(files, file => {
  const info = parseSubjectFilename(file.name, subjectId, allowedKinds, { uploadOnly:true });
  if (!info) return { file, name:file.name, error:badNameError };
  if (seen.has(info.name)) return { file, name:info.name, error:'重複選取同一個檔案' };
  seen.add(info.name);
  if (!file.size) return { file, name:info.name, error:'檔案是空的' };
  return { file, name:info.name, chapter:info.chapter, kind:info.kind };
 });
}
export function validateCards(data) {
 if (!data || typeof data !== 'object' || !Array.isArray(data.cards)) throw new Error('缺少 cards 陣列');
 if (data.title !== undefined && typeof data.title !== 'string') throw new Error('title 格式不正確');
 if (data.quizletEmbed != null && data.quizletEmbed !== '') {
  if (typeof data.quizletEmbed !== 'string' || !isAllowedQuizletEmbedUrl(data.quizletEmbed)) throw new Error('quizletEmbed 不是有效的 Quizlet 嵌入網址');
 }
 for (const [i, card] of data.cards.entries()) {
  const fail = () => { throw new Error(`第 ${i + 1} 張格式不正確`); };
  if (!card || typeof card !== 'object') fail();
  const front = card.front ?? card.question ?? card.term;
  const back = card.back ?? card.answer ?? card.definition;
  if (typeof front !== 'string' || typeof back !== 'string') fail();
  if (card.figure !== undefined && (!card.figure || typeof card.figure !== 'object' || typeof card.figure.image !== 'string' || !card.figure.image.startsWith('data:image/'))) fail();
  if (card.figure?.side !== undefined && !['front', 'back'].includes(card.figure.side)) fail();
  if (card.unverified !== undefined && typeof card.unverified !== 'boolean') fail();
 }
 return true;
}
const defaultDeps = { writeChapterFile, loadDriveContent, getChapterContent, getDriveAccess };
export async function uploadCardFiles(files, onUpdate, deps = defaultDeps, subjectId = 'hematology') {
 const d = { ...defaultDeps, ...(deps || {}) };
 const plan = planCardUploads(files, subjectId), items = plan.map(p => ({ name:p.name, status:p.error ? 'error' : 'waiting', message:p.error || '等待上傳' }));
 const emit = () => onUpdate(items.map(item => ({ ...item })));
 emit();
 for (let i = 0; i < plan.length; i++) {
  const p = plan[i]; if (p.error) continue;
  const kind = p.kind || 'cards';
  const label = kind === 'summary' ? '摘要' : '學習卡';
  try {
   let payload = p.file;
   if (kind === 'summary') {
    payload = await p.file.text();
    if (!payload.trim()) throw new Error('摘要內容是空的');
   } else {
    let data; try { data = JSON.parse(await p.file.text()); } catch { throw new Error('JSON 格式不正確'); }
    validateCards(data);
   }
   items[i] = { ...items[i], status:'uploading', message:'上傳中，請稍候，不要關閉頁面…' }; emit();
   await d.writeChapterFile(p.chapter, kind, payload, subjectId);
   items[i] = { ...items[i], status:'written', message:'已寫入 Drive，正在確認網站能讀取…' }; emit();
   if (!d.getDriveAccess()) throw new Error('登入已逾時，無法確認；請重新登入後再確認');
   const previous = d.getChapterContent(p.chapter, subjectId)[kind];
   const loaded = await d.loadDriveContent();
   const current = d.getChapterContent(p.chapter, subjectId)[kind];
   if (!loaded || !current || (kind === 'cards' && current === previous)) throw new Error(`已寫入，但網站尚未讀到堂次 ${p.chapter} ${label}`);
   items[i] = { ...items[i], status:'done', message:`成功：堂次 ${p.chapter} ${label}已寫入並讀取` };
  } catch (error) { items[i] = { ...items[i], status:'error', message:`失敗：${error.message}` }; }
  emit();
 }
 return items;
}
