import { getState, subscribe, signIn, signOut, openPicker, preloadGoogle, openFilePicker, restoreSession } from './google-auth.js';
import { pickMimeTypes, downloadPickedFiles } from './drive-pick.js';
import { getChapterContent, hydrateCachedDriveContent, hasCachedContent } from './drive-content.js';
import { cleanData, cleanLatex } from './latex.js';
import { route, startRouter } from './router.js';
import { renderQuiz, renderWrongBook } from './quiz.js';
import { renderCards } from './cards.js';
import { renderAudio } from './audio.js';
import { uploadAudioFiles, audioUploadHtml } from './audio-upload.js';
import { uploadQuizFiles, quizUploadHtml } from './quiz-upload.js';
import { uploadCardFiles, cardsUploadHtml } from './cards-upload.js';
import { ALLOWED_EMAIL } from './google-config.js';
import { quizletEmbedUrlFor } from './quizlet-embed.js';
import { SUBJECTS, formatChapterLabel, subjectRoute } from './subjects.js';
const app = document.querySelector('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const features = { quiz: {name:'測驗', en:'PRACTICE', icon:'✎', desc:'練習題目，掌握學習進度', color:'rose'}, audio: {name:'語音', en:'LISTEN', icon:'♫', desc:'利用零碎時間，隨時複習', color:'blue'}, cards: {name:'學習卡摘要', en:'REVIEW', icon:'▤', desc:'整理重點，反覆加深印象', color:'gold'}, handout: {name:'講義', en:'NOTES', icon:'▧', desc:'自學版、考前重點', color:'sage'} };
const isOwner = () => { const s = getState(); return s.status === 'signed-in' && String(s.email).trim().toLowerCase() === ALLOWED_EMAIL; };
// 學習卡：Drive 有檔案（學習卡或摘要），或血液學已用允許帳號登入且該堂次有 Quizlet 組（嵌入 iframe 只對這個登入狀態開放）。
const hasContent = (type, id, subjectId = 'hematology') => {
 const content = getChapterContent(id, subjectId);
 if (content[type]) return true;
 if (type === 'cards' && content.summary) return true;
 return type === 'cards' && subjectId === 'hematology' && isOwner() && !!quizletEmbedUrlFor(id);
};
let manifest, sequence = 0;
let uploadItems = { hematology: [], pathology: [] }, uploading = false;
let quizUploadItems = { hematology: [], pathology: [] }, quizUploading = false;
let cardsUploadItems = { hematology: [], pathology: [] }, cardsUploading = false;
async function load(path, json = true) { const response = await fetch(path); if (!response.ok) throw new Error(`無法載入 ${path}`); return json ? cleanData(await response.json()) : cleanLatex(await response.text()); }
function chaptersFor(subjectId) { return subjectId === 'pathology' ? SUBJECTS.pathology.chapters : (manifest?.chapters || []); }
function parseRoute(parts) {
 if (!parts.length) return { kind:'cover', subjectId:null };
 const [first, second, third, fourth] = parts;
 if (first === 'hematology') return second ? { kind:'not-found', subjectId:'hematology' } : { kind:'home', subjectId:'hematology' };
 if (features[first]) return { kind:'feature', subjectId:'hematology', type:first, id:second, mode:third };
 if (first === 'pathology') {
  if (!second) return { kind:'home', subjectId:'pathology' };
  if (SUBJECTS.pathology.features.includes(second)) return { kind:'feature', subjectId:'pathology', type:second, id:third, mode:fourth };
  return { kind:'not-found', subjectId:'pathology' };
 }
 return { kind:'not-found', subjectId:null };
}
function crumb(items) { return `<nav class="breadcrumbs" aria-label="目前位置"><a href="#/">首頁</a>${items.map(x => `<span>/</span>${x.href ? `<a href="${x.href}">${esc(x.label)}</a>` : `<strong>${esc(x.label)}</strong>`}`).join('')}</nav>`; }
function updateChrome(subjectId) {
 const subject = subjectId ? SUBJECTS[subjectId] : null;
 document.title = subject ? subject.title : '選擇科目';
 document.querySelector('.brand-name').innerHTML = subject ? `${esc(subject.title)}<small>${esc(subject.brandEn)}</small>` : '';
 document.querySelector('.top-label').textContent = subject ? subject.topLabel : '';
 document.querySelector('.footer-name').textContent = subject ? subject.footerName : '✳';
}
const LAST_VISIT_KEY = 'study_last_visit_v1';
function getLastVisit() {
 try {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(LAST_VISIT_KEY);
  const parsed = raw ? JSON.parse(raw) : null;
  return parsed?.hash && parsed?.label ? parsed : null;
 } catch { return null; }
}
function saveLastVisit(parsed) {
 if (!parsed || parsed.kind === 'cover' || parsed.kind === 'not-found') return;
 try {
  if (typeof localStorage === 'undefined') return;
  const hash = window.location.hash || '#/';
  if (hash === '#/' || hash === '#') return;
  const subject = parsed.subjectId ? SUBJECTS[parsed.subjectId] : null;
  const parts = [];
  if (subject) parts.push(subject.name);
  if (parsed.kind === 'feature' && features[parsed.type]) parts.push(features[parsed.type].name);
  if (parsed.id === 'wrong') parts.push('錯題本');
  else if (parsed.id) {
   const ch = chaptersFor(parsed.subjectId).find(c => c.id === parsed.id);
   parts.push(ch ? formatChapterLabel(ch, parsed.subjectId) : `堂次 ${parsed.id}`);
  }
  if (!parts.length) return;
  localStorage.setItem(LAST_VISIT_KEY, JSON.stringify({ hash, label: parts.join(' · '), updatedAt: Date.now() }));
 } catch {}
}
function subjectCover() {
 const locked = ['血液實驗', '血庫學', '微免', '生物晶片', '生物資訊學'];
 const last = getLastVisit();
 const resumeHtml = last ? `<a class="resume-card" href="${esc(last.hash)}"><div><small>CONTINUE · 繼續上次進度</small><strong>${esc(last.label)}</strong></div><span class="subject-arrow" aria-hidden="true">→</span></a>` : '';
 app.innerHTML = `<section class="hero"><div class="hero-copy"><span class="eyebrow"><span class="eyebrow-dot"></span> YOUR STUDY COMPANION</span><h1>選擇科目</h1></div><div class="hero-art" aria-hidden="true"><div class="art-circle"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><div class="art-core">✳</div><span class="art-spark spark-one">✦</span><span class="art-spark spark-two">✳</span></div><span class="art-caption">A LITTLE PROGRESS<br>EVERY DAY.</span></div></section>${resumeHtml}<div class="subject-grid"><a class="subject-card subject-open" href="#/hematology"><strong>血液學</strong><span class="subject-arrow" aria-hidden="true">↗</span></a><a class="subject-card subject-open" href="#/pathology"><strong>病理學</strong><span class="subject-arrow" aria-hidden="true">↗</span></a>${locked.map(name => `<article class="subject-card subject-locked"><strong>${esc(name)}</strong><span class="chapter-badge">尚未開放</span></article>`).join('')}</div>`;
}
function home(subjectId = 'hematology') {
 const subject = SUBJECTS[subjectId];
 const featureKeys = subject.features;
 const total = String(featureKeys.length).padStart(2, '0');
 const pageClass = subjectId === 'pathology' ? 'function-page pathology-page' : 'function-page';
 app.innerHTML = `<div class="${pageClass}">${crumb([{label:subject.name}])}<section class="hero"><div class="hero-copy"><span class="eyebrow"><span class="eyebrow-dot"></span> YOUR STUDY COMPANION</span><h1>${esc(subject.title)}</h1><p class="hero-subtitle">${esc(subject.subtitle)}</p></div><div class="hero-art" aria-hidden="true"><div class="art-circle"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><div class="art-core">✳</div><span class="art-spark spark-one">✦</span><span class="art-spark spark-two">✳</span></div><span class="art-caption">A LITTLE PROGRESS<br>EVERY DAY.</span></div></section><div class="home-heading"><div><span class="eyebrow">CHOOSE YOUR WAY</span><h2>今天想怎麼複習？</h2></div><p>選擇功能後，再選擇堂次</p></div><div class="feature-grid">${featureKeys.map((key, i) => { const f = features[key]; return `<a class="feature-card ${f.color}" href="${subjectRoute(subjectId, key)}"><div class="feature-top"><span class="feature-icon">${f.icon}</span><span class="feature-num">0${i+1} / ${total}</span></div><div><span class="feature-en">${f.en}</span><h3>${f.name}</h3><p>${f.desc}</p></div><span class="arrow-circle">↗</span></a>`; }).join('')}</div></div>`;
}
function lectureLinks(c) {
 const item = (url, label) => url ? `<a class="pdf" href="${esc(url)}" target="_blank" rel="noopener">${label} ↗</a>` : `<span>${label}尚未製作</span>`;
 return `<div class="lecture-links">${item(c.selfStudyUrl || c.pdfUrl, '自學版')}${item(c.examFocusUrl, '考前重點')}</div>`;
}
function handoutPage() { app.innerHTML = `${crumb([{label:'血液學',href:'#/hematology'},{label:'講義'}])}<div class="page-heading"><div><span class="eyebrow">NOTES / CHAPTERS</span><h1>選擇堂次</h1><p>選擇想要複習的堂次。</p></div></div><div class="chapter-grid">${manifest.chapters.filter(c => ['10','11','12','13','14','15'].includes(c.id)).map(c => `<article class="chapter"><div class="chapter-top"><span>CHAPTER ${esc(c.id)}</span></div><div class="chapter-main"><span class="chapter-no">${esc(c.id)}</span><div><h2>堂次 ${esc(c.id)}</h2>${c.title ? `<p>${esc(c.title)}</p>` : ''}</div></div><div class="chapter-bottom">${lectureLinks(c)}</div></article>`).join('')}</div>`; }
function chaptersPage(subjectId, type) {
 const f = features[type], subject = SUBJECTS[subjectId], chapters = chaptersFor(subjectId);
 const isPathology = subjectId === 'pathology';
 const crumbs = isPathology ? [{label:subject.name, href:subject.homeHref}, {label:f.name}] : [{label:f.name}];
 const wrongHref = subjectRoute(subjectId, 'quiz', 'wrong');
 const cards = chapters.filter(c => c.id !== 'demo').map(c => {
  const available = hasContent(type, c.id, subjectId), selfStudyUrl = c.selfStudyUrl || c.pdfUrl;
  const href = subjectRoute(subjectId, type, c.id);
  if (isPathology) {
   return `<article class="chapter chapter-code ${available ? '' : 'locked'}"><div class="chapter-top"><span>堂次</span><span class="chapter-badge">${available ? '已開放' : '尚未開放'}</span></div><div class="chapter-main"><span class="chapter-no">${esc(c.id)}</span><div><h2>${esc(c.title).replace(/\//g, '/<wbr>')}</h2></div></div><div class="chapter-bottom">${available ? `<a href="${href}">開始${f.name} →</a>` : '<span>尚未開放</span>'}</div></article>`;
  }
  return `<article class="chapter ${available ? '' : 'locked'}"><div class="chapter-top"><span>CHAPTER ${esc(c.id)}</span><span class="chapter-badge">${available ? '已開放' : selfStudyUrl ? '準備中' : '尚未開放'}</span></div><div class="chapter-main"><span class="chapter-no">${esc(c.id)}</span><div><h2>堂次 ${esc(c.id)}</h2>${c.title ? `<p>${esc(c.title)}</p>` : ''}</div></div><div class="chapter-bottom">${available ? `<a href="${href}">開始${f.name} →</a>` : `<span>${type === 'cards' ? (selfStudyUrl ? '學習卡準備中' : '尚未開放') : selfStudyUrl ? '講義已有，題庫準備中' : '尚未開放'}</span>`}</div></article>`;
 }).join('');
 const demo = !isPathology && chapters.some(c => c.status === 'demo') ? `<div class="demo-divider"><span>DEMO AREA</span><p>想先看看功能怎麼使用？</p></div>${chapters.filter(c => c.status === 'demo').map(c => `<a class="demo-card" href="${subjectRoute(subjectId, type, c.id)}"><span class="demo-icon">✳</span><span><small>DEMO · 非考試內容</small><strong>${esc(c.title)}</strong><em>用示例資料體驗${f.name}功能</em></span><span class="demo-arrow">↗</span></a>`).join('')}` : '';
 const body = `${crumb(crumbs)}<div class="page-heading"><div><span class="eyebrow">${f.en} / CHAPTERS</span><h1>選擇堂次</h1><p>選擇想要複習的章節，開始${f.name}。</p></div>${type === 'quiz' ? `<a class="secondary wrong-link" href="${wrongHref}">查看錯題本 <span>↗</span></a>` : ''}</div><div class="chapter-grid${isPathology ? ' chapter-grid-code' : ''}">${cards}</div>${demo}`;
 app.innerHTML = isPathology ? `<div class="pathology-page">${body}</div>` : body;
}
function authPanel(parsed) {
 const state = getState(), signedIn = state.status === 'signed-in';
 if (!signedIn) preloadGoogle();
 const subjectId = parsed.subjectId || 'hematology';
 const isChapterList = parsed.kind === 'feature' && !parsed.id;
 const panel = document.createElement('section'); panel.className = 'auth-panel'; panel.setAttribute('aria-label', 'Google 登入');
 panel.innerHTML = `<span>${signedIn ? `已登入：${esc(state.email)}` : state.status === 'signing-in' ? '正在登入 Google…' : hasCachedContent() ? '已載入本機快取題庫（免登入即可刷題；有新題庫時再同步）' : '登入 Google 後才能讀取私人題庫'}</span><div class="auth-actions">${signedIn ? '<button class="secondary" data-auth="picker">選擇「測驗與語音」資料夾</button><button class="secondary" data-auth="out">登出</button>' : `<button class="secondary" data-auth="in" >${state.status === 'signing-in' ? '重新登入 Google' : hasCachedContent() ? '同步 Google Drive' : '使用 Google 登入'}</button>`}</div>${state.message ? `<p role="status">${esc(state.message)}</p>` : ''}${isChapterList && parsed.type === 'audio' ? audioUploadHtml(state, uploadItems[subjectId], uploading, subjectId) : ''}${isChapterList && parsed.type === 'quiz' ? quizUploadHtml(state, quizUploadItems[subjectId], quizUploading, subjectId) : ''}${isChapterList && parsed.type === 'cards' ? cardsUploadHtml(state, cardsUploadItems[subjectId], cardsUploading, subjectId) : ''}`;
 panel.querySelector('[data-auth=in]')?.addEventListener('click', signIn); panel.querySelector('[data-auth=out]')?.addEventListener('click', signOut); panel.querySelector('[data-auth=picker]')?.addEventListener('click', openPicker);
 for (const type of ['audio', 'quiz', 'cards']) panel.querySelector(`[data-drive-pick=${type}]`)?.addEventListener('click', () => pickFromDrive(type, subjectId));
 panel.querySelector('#audio-upload-input')?.addEventListener('change', event => handleAudioUpload(event, subjectId));
 panel.querySelector('#quiz-upload-input')?.addEventListener('change', event => handleQuizUpload(event, subjectId));
 panel.querySelector('#cards-upload-input')?.addEventListener('change', event => handleCardsUpload(event, subjectId));
 const homeGrid = app.querySelector('.feature-grid'); if (homeGrid) homeGrid.after(panel); else { const breadcrumbs = app.querySelector('.breadcrumbs'); if (breadcrumbs) breadcrumbs.after(panel); else app.prepend(panel); }
}
const driveKinds = {
 audio: { run: uploadAudioFiles, items: () => uploadItems, get busy() { return uploading; }, set busy(v) { uploading = v; } },
 quiz: { run: uploadQuizFiles, items: () => quizUploadItems, get busy() { return quizUploading; }, set busy(v) { quizUploading = v; } },
 cards: { run: uploadCardFiles, items: () => cardsUploadItems, get busy() { return cardsUploading; }, set busy(v) { cardsUploading = v; } }
};
// 從 Google 雲端硬碟選檔：下載後走和本機選檔完全相同的驗證、對應堂次與寫入流程。
async function pickFromDrive(type, subjectId) {
 const kind = driveKinds[type]; if (!kind || kind.busy) return;
 const docs = await openFilePicker(pickMimeTypes(type, subjectId), subjectId);
 if (!docs.length || kind.busy) return;
 const show = items => { kind.items()[subjectId] = items; render(); };
 kind.busy = true; show(docs.map(d => ({ name:d.name, status:'waiting', message:'等待從雲端硬碟下載' })));
 try {
  const status = new Map(docs.map(d => [d.name, { name:d.name, status:'waiting', message:'等待從雲端硬碟下載' }]));
  const { files, failures } = await downloadPickedFiles(docs, item => { status.set(item.name, item); show([...status.values()]); });
  if (!files.length) { show(failures); return; }
  await kind.run(files, items => show([...failures, ...items]), undefined, subjectId);
 } finally { kind.busy = false; render(); }
}
async function handleAudioUpload(event, subjectId) {
 const input = event.target, files = Array.from(input.files || []); input.value = '';
 if (!files.length || uploading) return;
 uploading = true; uploadItems[subjectId] = []; render();
 try { await uploadAudioFiles(files, items => { uploadItems[subjectId] = items; render(); }, undefined, subjectId); } finally { uploading = false; render(); }
}
async function handleQuizUpload(event, subjectId) {
 const files = Array.from(event.target.files || []); event.target.value = '';
 if (!files.length || quizUploading) return;
 quizUploading = true; quizUploadItems[subjectId] = []; render();
 try { await uploadQuizFiles(files, items => { quizUploadItems[subjectId] = items; render(); }, undefined, subjectId); } finally { quizUploading = false; render(); }
}
async function handleCardsUpload(event, subjectId) {
 const files = Array.from(event.target.files || []); event.target.value = '';
 if (!files.length || cardsUploading) return;
 cardsUploading = true; cardsUploadItems[subjectId] = []; render();
 try { await uploadCardFiles(files, items => { cardsUploadItems[subjectId] = items; render(); }, undefined, subjectId); } finally { cardsUploading = false; render(); }
}
async function renderRoute(parsed) {
 const token = ++sequence;
 if (!manifest) return;
 const subjectId = parsed.subjectId;
 updateChrome(parsed.kind === 'home' || parsed.kind === 'feature' ? subjectId : null);
 if (parsed.kind === 'cover') { subjectCover(); return; }
 if (parsed.kind === 'home') { home(subjectId); return; }
 if (parsed.kind !== 'feature') { app.innerHTML = `${crumb([])}<div class="empty">找不到這個頁面。<br><a href="#/">回首頁</a></div>`; return; }
 const { type, id, mode } = parsed;
 const subject = SUBJECTS[subjectId], isPathology = subjectId === 'pathology';
 const chapters = chaptersFor(subjectId);
 const subjectPrefixCrumbs = isPathology ? [{label:subject.name, href:subject.homeHref}] : [];
 if (type === 'handout') { handoutPage(); return; }
 if (!id) { chaptersPage(subjectId, type); return; }
 if (type === 'quiz' && id === 'wrong') {
  const html = `${crumb([...subjectPrefixCrumbs, {label:'測驗', href:subjectRoute(subjectId, 'quiz')}, {label:'錯題本'}])}<div id="content"></div>`;
  app.innerHTML = isPathology ? `<div class="pathology-page">${html}</div>` : html;
  renderWrongBook(app.querySelector('#content'), chapters, { subjectId });
  return;
 }
 const chapter = chapters.find(c => c.id === id);
 if (!chapter || !hasContent(type, id, subjectId)) {
  const emptyText = isPathology ? '尚未開放' : (type === 'cards' ? ((chapter?.selfStudyUrl || chapter?.pdfUrl) ? '學習卡準備中' : '尚未開放') : (chapter?.selfStudyUrl || chapter?.pdfUrl) ? '講義已有，題庫準備中' : '尚未開放');
  const html = `${crumb([...subjectPrefixCrumbs, {label:features[type].name, href:subjectRoute(subjectId, type)}, {label:'尚未開放'}])}<div class="empty">${emptyText}</div>`;
  app.innerHTML = isPathology ? `<div class="pathology-page">${html}</div>` : html;
  return;
 }
 const title = formatChapterLabel(chapter, subjectId);
 const eyebrow = isPathology ? `PATHOLOGY · ${esc(id)}` : (id === 'demo' ? 'DEMO CHAPTER' : `CHAPTER ${esc(id)}`);
 const detailHtml = `${chapter.status === 'demo' ? '<div class="demo-banner">✳ &nbsp; 示例畫面，不是考試內容</div>' : ''}${crumb([...subjectPrefixCrumbs, {label:features[type].name, href:subjectRoute(subjectId, type)}, {label:title}])}<div class="detail-title"><span class="eyebrow">${eyebrow}</span><h1>${esc(title)}</h1></div><div id="content"><p class="loading">正在載入內容…</p></div>`;
 app.innerHTML = isPathology ? `<div class="pathology-page">${detailHtml}</div>` : detailHtml;
 try {
  const content = getChapterContent(id, subjectId); const data = content[type], summary = content.summary || '';
  if (token !== sequence) return;
  const root = app.querySelector('#content');
  if (type === 'quiz') renderQuiz(root, chapter, data, mode === 'wrong', { subjectId });
  if (type === 'cards') renderCards(root, chapter, data, summary, { quizletEmbedEnabled: isOwner(), subjectId });
  if (type === 'audio') renderAudio(root, chapter, content.audio, { subjectId, subjectTitle: subject.title, audioBaseHash: subjectRoute(subjectId, 'audio'), neighbors: chapters.map(c => ({ id: c.id, title: c.title, hasAudio: !!getChapterContent(c.id, subjectId).audio })) });
 } catch {
  if (token === sequence) app.querySelector('#content').innerHTML = '<div class="empty">內容載入失敗，請確認檔案存在，並透過本機伺服器開啟網站。</div>';
 }
}
function render() { const parsed = parseRoute(route()); saveLastVisit(parsed); renderRoute(parsed); if (parsed.kind === 'home' || parsed.kind === 'feature') authPanel(parsed); }
subscribe(render);
try { manifest = await load('content/manifest.json'); await hydrateCachedDriveContent().catch(() => {}); restoreSession().catch(() => {}); startRouter(render); } catch { app.innerHTML = '<div class="empty">無法載入內容。請透過本機伺服器開啟網站，詳見 README。</div>'; }
