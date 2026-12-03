import { getState, subscribe, signIn, signOut, openPicker } from './google-auth.js';
import { getChapterContent } from './drive-content.js';
import { cleanData, cleanLatex } from './latex.js';
import { route, startRouter } from './router.js';
import { renderQuiz, renderWrongBook } from './quiz.js';
import { renderCards } from './cards.js';
import { renderAudio } from './audio.js';
import { uploadAudioFiles } from './audio-upload.js';
import { uploadQuizFiles, quizUploadHtml } from './quiz-upload.js';
import { uploadCardFiles, cardsUploadHtml } from './cards-upload.js';
import { ALLOWED_EMAIL } from './google-config.js';
import { quizletEmbedUrlFor } from './quizlet-embed.js';
const app = document.querySelector('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const features = { quiz: {name:'測驗', en:'PRACTICE', icon:'✎', desc:'練習題目，掌握學習進度', color:'rose'}, audio: {name:'語音', en:'LISTEN', icon:'♫', desc:'利用零碎時間，隨時複習', color:'blue'}, cards: {name:'學習卡摘要', en:'REVIEW', icon:'▤', desc:'整理重點，反覆加深印象', color:'gold'}, handout: {name:'講義', en:'NOTES', icon:'▧', desc:'自學版、考前重點', color:'sage'} };
const isOwner = () => { const s = getState(); return s.status === 'signed-in' && String(s.email).trim().toLowerCase() === ALLOWED_EMAIL; };
// 學習卡：Drive 有檔案，或已用允許帳號登入且該堂次有 Quizlet 組（嵌入 iframe 只對這個登入狀態開放）。
const hasContent = (type, id) => !!getChapterContent(id)[type] || (type === 'cards' && isOwner() && !!quizletEmbedUrlFor(id));
let manifest, sequence = 0, uploadItems = [], uploading = false, quizUploadItems = [], quizUploading = false, cardsUploadItems = [], cardsUploading = false;
async function load(path, json = true) { const response = await fetch(path); if (!response.ok) throw new Error(`無法載入 ${path}`); return json ? cleanData(await response.json()) : cleanLatex(await response.text()); }
function crumb(items) { return `<nav class="breadcrumbs" aria-label="目前位置"><a href="#/">首頁</a>${items.map(x => `<span>/</span>${x.href ? `<a href="${x.href}">${esc(x.label)}</a>` : `<strong>${esc(x.label)}</strong>`}`).join('')}</nav>`; }
function updateChrome(hematology) {
 document.title = hematology ? '血液學期末考' : '選擇科目';
 document.querySelector('.brand-name').innerHTML = hematology ? '血液學期末考<small>HEMATOLOGY REVIEW</small>' : '';
 document.querySelector('.top-label').textContent = hematology ? '12/21 期末複習' : '';
 document.querySelector('.footer-name').textContent = hematology ? '✳　血液學期末考刷題網' : '✳';
}
function subjectCover() {
 const locked = ['血液實驗', '血庫學', '微免', '病理學', '生物晶片', '生物資訊學'];
 app.innerHTML = `<section class="hero"><div class="hero-copy"><span class="eyebrow"><span class="eyebrow-dot"></span> YOUR STUDY COMPANION</span><h1>選擇科目</h1></div><div class="hero-art" aria-hidden="true"><div class="art-circle"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><div class="art-core">✳</div><span class="art-spark spark-one">✦</span><span class="art-spark spark-two">✳</span></div><span class="art-caption">A LITTLE PROGRESS<br>EVERY DAY.</span></div></section><div class="subject-grid"><a class="subject-card subject-open" href="#/hematology"><strong>血液學</strong><span class="subject-arrow" aria-hidden="true">↗</span></a>${locked.map(name => `<article class="subject-card subject-locked"><strong>${esc(name)}</strong><span class="chapter-badge">尚未開放</span></article>`).join('')}</div>`;
}
function home() { app.innerHTML = `<div class="function-page">${crumb([{label:'血液學'}])}<section class="hero"><div class="hero-copy"><span class="eyebrow"><span class="eyebrow-dot"></span> YOUR STUDY COMPANION</span><h1>血液學期末考</h1><p class="hero-subtitle">12/21 堂次 10–15</p></div><div class="hero-art" aria-hidden="true"><div class="art-circle"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><div class="art-core">✳</div><span class="art-spark spark-one">✦</span><span class="art-spark spark-two">✳</span></div><span class="art-caption">A LITTLE PROGRESS<br>EVERY DAY.</span></div></section><div class="home-heading"><div><span class="eyebrow">CHOOSE YOUR WAY</span><h2>今天想怎麼複習？</h2></div><p>選擇功能後，再選擇堂次</p></div><div class="feature-grid">${Object.entries(features).map(([key,f], i) => `<a class="feature-card ${f.color}" href="#/${key}"><div class="feature-top"><span class="feature-icon">${f.icon}</span><span class="feature-num">0${i+1} / 04</span></div><div><span class="feature-en">${f.en}</span><h3>${f.name}</h3><p>${f.desc}</p></div><span class="arrow-circle">↗</span></a>`).join('')}</div></div>`; }
function lectureLinks(c) {
 const item = (url, label) => url ? `<a class="pdf" href="${esc(url)}" target="_blank" rel="noopener">${label} ↗</a>` : `<span>${label}尚未製作</span>`;
 return `<div class="lecture-links">${item(c.selfStudyUrl || c.pdfUrl, '自學版')}${item(c.examFocusUrl, '考前重點')}</div>`;
}
function handoutPage() { app.innerHTML = `${crumb([{label:'血液學',href:'#/hematology'},{label:'講義'}])}<div class="page-heading"><div><span class="eyebrow">NOTES / CHAPTERS</span><h1>選擇堂次</h1><p>選擇想要複習的堂次。</p></div></div><div class="chapter-grid">${manifest.chapters.filter(c => ['10','11','12','13','14','15'].includes(c.id)).map(c => `<article class="chapter"><div class="chapter-top"><span>CHAPTER ${esc(c.id)}</span></div><div class="chapter-main"><span class="chapter-no">${esc(c.id)}</span><div><h2>堂次 ${esc(c.id)}</h2>${c.title ? `<p>${esc(c.title)}</p>` : ''}</div></div><div class="chapter-bottom">${lectureLinks(c)}</div></article>`).join('')}</div>`; }
function chaptersPage(type) { const f = features[type]; app.innerHTML = `${crumb([{label:f.name}])}<div class="page-heading"><div><span class="eyebrow">${f.en} / CHAPTERS</span><h1>選擇堂次</h1><p>選擇想要複習的章節，開始${f.name}。</p></div>${type === 'quiz' ? '<a class="secondary wrong-link" href="#/quiz/wrong">查看錯題本 <span>↗</span></a>' : ''}</div><div class="chapter-grid">${manifest.chapters.filter(c => c.id !== 'demo').map(c => { const available = hasContent(type, c.id), selfStudyUrl = c.selfStudyUrl || c.pdfUrl; return `<article class="chapter ${available ? '' : 'locked'}"><div class="chapter-top"><span>CHAPTER ${esc(c.id)}</span><span class="chapter-badge">${available ? '已開放' : selfStudyUrl ? '準備中' : '尚未開放'}</span></div><div class="chapter-main"><span class="chapter-no">${esc(c.id)}</span><div><h2>堂次 ${esc(c.id)}</h2>${c.title ? `<p>${esc(c.title)}</p>` : ''}</div></div><div class="chapter-bottom">${available ? `<a href="#/${type}/${encodeURIComponent(c.id)}">開始${f.name} →</a>` : `<span>${type === 'cards' ? (selfStudyUrl ? '學習卡準備中' : '尚未開放') : selfStudyUrl ? '講義已有，題庫準備中' : '尚未開放'}</span>`}</div></article>`; }).join('')}</div>${manifest.chapters.some(c => c.status === 'demo') ? `<div class="demo-divider"><span>DEMO AREA</span><p>想先看看功能怎麼使用？</p></div>${manifest.chapters.filter(c => c.status === 'demo').map(c => `<a class="demo-card" href="#/${type}/${encodeURIComponent(c.id)}"><span class="demo-icon">✳</span><span><small>DEMO · 非考試內容</small><strong>${esc(c.title)}</strong><em>用示例資料體驗${f.name}功能</em></span><span class="demo-arrow">↗</span></a>`).join('')}` : ''}`; }
function authPanel() {
 const state = getState(); const signedIn = state.status === 'signed-in';
 const panel = document.createElement('section'); panel.className = 'auth-panel'; panel.setAttribute('aria-label', 'Google 登入');
 panel.innerHTML = `<span>${signedIn ? `已登入：${esc(state.email)}` : state.status === 'signing-in' ? '正在登入 Google…' : '登入 Google 後才能讀取私人題庫'}</span><div class="auth-actions">${signedIn ? '<button class="secondary" data-auth="picker">選擇「測驗與語音」資料夾</button><button class="secondary" data-auth="out">登出</button>' : `<button class="secondary" data-auth="in" ${state.status === 'signing-in' ? 'disabled' : ''}>使用 Google 登入</button>`}</div>${state.message ? `<p role="status">${esc(state.message)}</p>` : ''}${audioUploadHtml(state)}${route()[0] === 'quiz' && !route()[1] ? quizUploadHtml(state, quizUploadItems, quizUploading) : ''}${route()[0] === 'cards' && !route()[1] ? cardsUploadHtml(state, cardsUploadItems, cardsUploading) : ''}`;
 panel.querySelector('[data-auth=in]')?.addEventListener('click', signIn); panel.querySelector('[data-auth=out]')?.addEventListener('click', signOut); panel.querySelector('[data-auth=picker]')?.addEventListener('click', openPicker);
 panel.querySelector('#audio-upload-input')?.addEventListener('change', handleAudioUpload);
 panel.querySelector('#quiz-upload-input')?.addEventListener('change', handleQuizUpload);
 panel.querySelector('#cards-upload-input')?.addEventListener('change', handleCardsUpload);
 const homeGrid = app.querySelector('.feature-grid'); if (homeGrid) homeGrid.after(panel); else { const breadcrumbs = app.querySelector('.breadcrumbs'); if (breadcrumbs) breadcrumbs.after(panel); else app.prepend(panel); }
}
function audioUploadHtml(state) {
 if (route()[0] !== 'audio' || route()[1] || state.status !== 'signed-in' || String(state.email).trim().toLowerCase() !== ALLOWED_EMAIL) return '';
 const ready = state.folderGranted && !uploading;
 return `<div class="audio-upload"><label for="audio-upload-input">放入語音</label> <input id="audio-upload-input" type="file" accept="audio/mpeg,.mp3" multiple ${ready ? '' : 'disabled'}><p>${state.folderGranted ? '請選擇 L10_語音.mp3 至 L14_語音.mp3（檔名需完全相同）。' : '請先按上方「選擇「測驗與語音」資料夾」，才能放入語音。'}</p>${uploadItems.length ? `<ul role="status">${uploadItems.map(item => `<li>${esc(item.name)}：${esc(item.message)}</li>`).join('')}</ul>` : ''}</div>`;
}
async function handleAudioUpload(event) {
 const input = event.target, files = Array.from(input.files || []); input.value = '';
 if (!files.length || uploading) return;
 uploading = true; uploadItems = []; render();
 try { await uploadAudioFiles(files, items => { uploadItems = items; render(); }); } finally { uploading = false; render(); }
}
async function handleQuizUpload(event) {
 const files = Array.from(event.target.files || []); event.target.value = '';
 if (!files.length || quizUploading) return;
 quizUploading = true; quizUploadItems = []; render();
 try { await uploadQuizFiles(files, items => { quizUploadItems = items; render(); }); } finally { quizUploading = false; render(); }
}
async function handleCardsUpload(event) {
 const files = Array.from(event.target.files || []); event.target.value = '';
 if (!files.length || cardsUploading) return;
 cardsUploading = true; cardsUploadItems = []; render();
 try { await uploadCardFiles(files, items => { cardsUploadItems = items; render(); }); } finally { cardsUploading = false; render(); }
}
async function renderRoute() { const token = ++sequence, parts = route(), [type,id,mode] = parts; if (!manifest) return; updateChrome(type === 'hematology' || !!features[type]); if (!type) { subjectCover(); return; } if (type === 'hematology' && !id) { home(); return; } if (!features[type]) { app.innerHTML = `${crumb([])}<div class="empty">找不到這個頁面。<br><a href="#/">回首頁</a></div>`; return; } if (type === 'handout') { handoutPage(); return; } if (!id) { chaptersPage(type); return; } if (type === 'quiz' && id === 'wrong') { app.innerHTML = `${crumb([{label:'測驗',href:'#/quiz'},{label:'錯題本'}])}<div id="content"></div>`; renderWrongBook(app.querySelector('#content'), manifest.chapters); return; } const chapter = manifest.chapters.find(c => c.id === id); if (!chapter || !hasContent(type, id)) { app.innerHTML = `${crumb([{label:features[type].name,href:`#/${type}`},{label:'尚未開放'}])}<div class="empty">${type === 'cards' ? ((chapter?.selfStudyUrl || chapter?.pdfUrl) ? '學習卡準備中' : '尚未開放') : (chapter?.selfStudyUrl || chapter?.pdfUrl) ? '講義已有，題庫準備中' : '尚未開放'}</div>`; return; }
 const title = id === 'demo' ? chapter.title : `堂次 ${id} ${chapter.title || ''}`; app.innerHTML = `${chapter.status === 'demo' ? '<div class="demo-banner">✳ &nbsp; 示例畫面，不是考試內容</div>' : ''}${crumb([{label:features[type].name,href:`#/${type}`},{label:title}])}<div class="detail-title"><span class="eyebrow">${id === 'demo' ? 'DEMO CHAPTER' : `CHAPTER ${esc(id)}`}</span><h1>${esc(title)}</h1></div><div id="content"><p class="loading">正在載入內容…</p></div>`;
 try { const content = getChapterContent(id); const data = content[type], summary = content.summary || '';  if (token !== sequence) return; const root = app.querySelector('#content'); if (type === 'quiz') renderQuiz(root, chapter, data, mode === 'wrong'); if (type === 'cards') renderCards(root, chapter, data, summary, { quizletEmbedEnabled: isOwner() }); if (type === 'audio') renderAudio(root, chapter, content.audio, { neighbors: manifest.chapters.map(c => ({ id: c.id, title: c.title, hasAudio: !!getChapterContent(c.id).audio })) }); } catch { if (token === sequence) app.querySelector('#content').innerHTML = '<div class="empty">內容載入失敗，請確認檔案存在，並透過本機伺服器開啟網站。</div>'; }
}
function render() { const parts = route(); renderRoute(); if (parts[0] === 'hematology' || features[parts[0]]) authPanel(); }
subscribe(render);
try { manifest = await load('content/manifest.json'); startRouter(render); } catch { app.innerHTML = '<div class="empty">無法載入內容。請透過本機伺服器開啟網站，詳見 README。</div>'; }
