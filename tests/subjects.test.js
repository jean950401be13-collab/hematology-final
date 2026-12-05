import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  SUBJECTS,
  PATHOLOGY_CHAPTERS,
  PATHOLOGY_CHAPTER_IDS,
  chapterFilename,
  parseSubjectFilename,
  isValidSubjectFilename,
  subjectRoute
} from '../js/subjects.js';
import { storage, storageKey, subjectStorage } from '../js/storage.js';
import { ROOT_FOLDER_ID, ALLOWED_EMAIL } from '../js/google-config.js';
import { chapterWriteTarget, chapterFileInfo, isAllowedFilename, FOLDER_MIME_TYPE } from '../js/drive-files.js';
import { writeChapterFile } from '../js/drive-write.js';
import { loadDriveContent, getChapterContent, clearDriveContent } from '../js/drive-content.js';
import { signIn, openPicker, signOut } from '../js/google-auth.js';
import { planQuizUploads, quizUploadHtml, uploadQuizFiles, validateQuiz } from '../js/quiz-upload.js';
import { planCardUploads, cardsUploadHtml, uploadCardFiles, validateCards } from '../js/cards-upload.js';
import { planAudioUploads, audioUploadHtml, uploadAudioFiles } from '../js/audio-upload.js';
import { renderQuiz, renderWrongBook } from '../js/quiz.js';
import { renderCards } from '../js/cards.js';
import { renderAudio } from '../js/audio.js';

globalThis.crypto ||= webcrypto;

// 1. 科目設定與堂次清單
assert.equal(SUBJECTS.hematology.id, 'hematology');
assert.equal(SUBJECTS.hematology.name, '血液學');
assert.equal(SUBJECTS.hematology.driveSubfolder, null);
assert.equal(SUBJECTS.hematology.storagePrefix, 'hematology-final:');
assert.deepEqual(SUBJECTS.hematology.features, ['quiz', 'audio', 'cards', 'handout']);

assert.equal(SUBJECTS.pathology.id, 'pathology');
assert.equal(SUBJECTS.pathology.name, '病理學');
assert.equal(SUBJECTS.pathology.title, '病理學期末考');
assert.equal(SUBJECTS.pathology.brandEn, 'PATHOLOGY REVIEW');
assert.equal(SUBJECTS.pathology.topLabel, '12/18 期末複習');
assert.equal(SUBJECTS.pathology.subtitle, '12/18 期末複習');
assert.equal(SUBJECTS.pathology.driveSubfolder, '病理學');
assert.equal(SUBJECTS.pathology.storagePrefix, 'pathology:');
assert.deepEqual(SUBJECTS.pathology.features, ['quiz', 'audio', 'cards']);
assert.equal(PATHOLOGY_CHAPTERS.length, 8);
assert.deepEqual(PATHOLOGY_CHAPTER_IDS, ['1106', '1113', '1120', '1127', '1204', '1204M', '1211', 'Endocrine']);
assert.ok(PATHOLOGY_CHAPTER_IDS.every(id => typeof id === 'string'));
assert.notEqual(
  PATHOLOGY_CHAPTERS.find(c => c.id === '1204').title,
  PATHOLOGY_CHAPTERS.find(c => c.id === '1204M').title
);
assert.equal(subjectRoute('hematology', 'quiz', '10'), '#/quiz/10');
assert.equal(subjectRoute('pathology', 'quiz', '1106'), '#/pathology/quiz/1106');
assert.equal(subjectRoute('pathology', 'cards', 'Endocrine'), '#/pathology/cards/Endocrine');
assert.equal(subjectRoute('pathology', 'audio', '1204M'), '#/pathology/audio/1204M');

// 2. 檔名規則與兩科互斥（含 1204 vs 1204M）
for (const id of PATHOLOGY_CHAPTER_IDS) {
  for (const [kind, suffix] of [['quiz', '測驗.json'], ['cards', '學習卡.json'], ['summary', '摘要.md'], ['audio', '語音.mp3']]) {
    const filename = `${id}_${suffix}`;
    assert.equal(chapterFilename(id, kind, 'pathology'), filename);
    assert.deepEqual(parseSubjectFilename(filename, 'pathology'), { subject: 'pathology', chapter: id, kind, name: filename });
    assert.equal(isValidSubjectFilename(filename, 'pathology'), true);
    // 血液學必須拒絕病理檔名
    assert.equal(parseSubjectFilename(filename, 'hematology'), null, `hematology must reject ${filename}`);
    assert.equal(isAllowedFilename(ROOT_FOLDER_ID, filename), false);
    assert.equal(chapterFileInfo(filename, 'hematology'), null);
    assert.deepEqual(chapterFileInfo(filename, 'pathology'), { chapter: id, kind });
  }
}

// 1204 與 1204M 嚴格區分
assert.equal(parseSubjectFilename('1204_測驗.json', 'pathology').chapter, '1204');
assert.equal(parseSubjectFilename('1204M_測驗.json', 'pathology').chapter, '1204M');
assert.equal(parseSubjectFilename('1204m_測驗.json', 'pathology'), null);
assert.equal(parseSubjectFilename('endocrine_學習卡.json', 'pathology'), null);
assert.equal(parseSubjectFilename('1205_測驗.json', 'pathology'), null);

// 病理必須拒絕血液學檔名
for (const hemName of ['L10_測驗.json', 'L14_學習卡.json', 'L12_摘要.md', 'L11_語音.mp3', 'L15_測驗.json', 'progress.json']) {
  assert.equal(parseSubjectFilename(hemName, 'pathology'), null, `pathology must reject ${hemName}`);
  assert.equal(isAllowedFilename('sub-id', hemName, 'pathology', 'sub-id'), false);
}

// 病理目標與寫入權限檢查
assert.deepEqual(chapterWriteTarget('1106', 'quiz', 'pathology', 'patho-folder-1'), {
  parent: 'patho-folder-1',
  subfolder: '病理學',
  subject: 'pathology',
  name: '1106_測驗.json',
  mimeType: 'application/json'
});
assert.equal(isAllowedFilename('patho-folder-1', '1106_測驗.json', 'pathology', 'patho-folder-1'), true);
assert.equal(isAllowedFilename('wrong-folder', '1106_測驗.json', 'pathology', 'patho-folder-1'), false);
assert.equal(isAllowedFilename(ROOT_FOLDER_ID, '1106_測驗.json', 'pathology', 'patho-folder-1'), false);
assert.throws(() => chapterWriteTarget('10', 'quiz', 'pathology'));
assert.throws(() => chapterWriteTarget('1106', 'quiz', 'hematology'));
assert.throws(() => chapterWriteTarget(1106, 'quiz', 'pathology'));

// 3. localStorage key 前綴分離且血液學逐字不變
assert.equal(storageKey('wrong', 'hematology'), 'hematology-final:wrong');
assert.equal(storageKey('quiz:10', 'hematology'), 'hematology-final:quiz:10');
assert.equal(storageKey('cards:10', 'hematology'), 'hematology-final:cards:10');
assert.equal(storageKey('audio:10', 'hematology'), 'hematology-final:audio:10');
assert.equal(storage.key('wrong'), 'hematology-final:wrong');

assert.equal(storageKey('wrong', 'pathology'), 'pathology:wrong');
assert.equal(storageKey('quiz:1106', 'pathology'), 'pathology:quiz:1106');
assert.equal(storageKey('quiz:1204', 'pathology'), 'pathology:quiz:1204');
assert.equal(storageKey('quiz:1204M', 'pathology'), 'pathology:quiz:1204M');
assert.equal(storageKey('cards:Endocrine', 'pathology'), 'pathology:cards:Endocrine');
assert.equal(storageKey('audio:1204M', 'pathology'), 'pathology:audio:1204M');
assert.equal(storageKey('audio:rate', 'pathology'), 'pathology:audio:rate');

const rawStore = new Map();
globalThis.localStorage = {
  getItem: k => rawStore.get(k) ?? null,
  setItem: (k, v) => rawStore.set(k, v)
};
const hemStore = subjectStorage('hematology');
const pathStore = subjectStorage('pathology');
hemStore.set('wrong', { '10:0': { chapterId: '10', index: 0 } });
pathStore.set('wrong', { '1204:0': { chapterId: '1204', index: 0 }, '1204M:0': { chapterId: '1204M', index: 0 } });
assert.deepEqual(JSON.parse(rawStore.get('hematology-final:wrong')), { '10:0': { chapterId: '10', index: 0 } });
assert.deepEqual(JSON.parse(rawStore.get('pathology:wrong')), {
  '1204:0': { chapterId: '1204', index: 0 },
  '1204M:0': { chapterId: '1204M', index: 0 }
});

// 4. 測驗／錯題本／學習卡／語音播放位置與速度分科隔離（使用假資料）
class FakeQuizRoot {
  set innerHTML(value) {
    this.html = value;
    this.elements = new Map();
    for (const m of value.matchAll(/<(button|input|textarea|select)\b([^>]*)>/g)) {
      const attrs = m[2];
      const action = /data-action="([^"]+)"/.exec(attrs)?.[1];
      const option = /data-option="([^"]+)"/.exec(attrs)?.[1];
      const key = action ? `[data-action="${action}"]` : option !== undefined ? `[data-option="${option}"]` : m[1] === 'select' ? 'select' : attrs.includes('id="quiz-response"') ? '#quiz-response' : null;
      if (key) {
        const el = { value: 'all', dataset: { option }, listeners: {}, addEventListener(t, fn) { this.listeners[t] = fn; }, click() { this.listeners.click?.(); } };
        this.elements.set(key, el);
      }
    }
    this.wrongList = { innerHTML: '' };
  }
  get innerHTML() { return this.html; }
  querySelector(s) { return s === '.wrong-list' ? this.wrongList : this.elements.get(s) || null; }
  querySelectorAll(s) { return [...this.elements.entries()].filter(([k]) => s === '[data-option]' && k.startsWith('[data-option=')).map(([, v]) => v); }
}

const demoQuestion = {
  type: 'single',
  question: 'Q1 示範題',
  options: [
    { text: '正確選項', isCorrect: true, rationale: '示範解析' },
    { text: '錯誤選項', isCorrect: false, rationale: '示範解析' }
  ]
};
rawStore.clear();
const qRoot = new FakeQuizRoot();
renderQuiz(qRoot, { id: '1106' }, { questions: [demoQuestion] }, false, { subjectId: 'pathology' });
qRoot.querySelector('[data-option="1"]').click();
assert.ok(JSON.parse(rawStore.get('pathology:wrong'))['1106:0']);
assert.equal(JSON.parse(rawStore.get('pathology:quiz:1106'))['0'], false);
assert.equal(rawStore.get('hematology-final:wrong'), undefined);
assert.equal(rawStore.get('hematology-final:quiz:1106'), undefined);

// 錯題本在病理只列病理題，連結帶 #/pathology/quiz/.../wrong
hemStore.set('wrong', { '10:0': { chapterId: '10', index: 0 } });
pathStore.set('wrong', { '1204M:0': { chapterId: '1204M', index: 0 } });
const wbRoot = new FakeQuizRoot();
renderWrongBook(wbRoot, PATHOLOGY_CHAPTERS, { subjectId: 'pathology' });
assert.match(wbRoot.wrongList.innerHTML, /#\/pathology\/quiz\/1204M\/wrong/);
assert.doesNotMatch(wbRoot.wrongList.innerHTML, /#\/quiz\/10\/wrong/);
assert.doesNotMatch(wbRoot.wrongList.innerHTML, /堂次 10/);

// 學習卡標記分科
class FakeCardNode {
  constructor() { this.html = ''; this.textContent = ''; this.nodes = new Map(); this.onclick = null; this.dataset = {}; }
  set innerHTML(value) {
    this.html = value;
    this.nodes = new Map();
    this.nodes.set('.card-count', new FakeCardNode());
    if (value.includes('class="card-area"')) this.nodes.set('.card-area', new FakeCardNode());
    if (value.includes('class="flashcard"')) this.nodes.set('.flashcard', new FakeCardNode());
    if (/\bprev\b/.test(value)) this.nodes.set('.prev', new FakeCardNode());
    if (/\bnext\b/.test(value)) this.nodes.set('.next', new FakeCardNode());
    const marks = [...value.matchAll(/class="mark[^"]*" data-mark="([^"]+)"/g)].map(m => { const n = new FakeCardNode(); n.dataset = { mark: m[1] }; return n; });
    this.nodes.set('.mark', marks);
  }
  get innerHTML() { return this.html; }
  querySelector(s) { return this.nodes.get(s) || null; }
  querySelectorAll(s) { const v = this.nodes.get(s); return Array.isArray(v) ? v : v ? [v] : []; }
}
const cRoot = new FakeCardNode();
renderCards(cRoot, { id: 'Endocrine' }, { cards: [{ front: '示範正面', back: '示範背面' }] }, '示範摘要', { subjectId: 'pathology', quizletEmbedEnabled: true });
assert.doesNotMatch(cRoot.html, /<iframe/);
cRoot.querySelector('.card-area').querySelectorAll('.mark')[1].onclick();
assert.deepEqual(JSON.parse(rawStore.get('pathology:cards:Endocrine')), { '0': 'known' });
assert.equal(rawStore.get('hematology-final:cards:Endocrine'), undefined);

// 語音播放位置與速度分科
const prevWindow = globalThis.window;
const prevDocument = globalThis.document;
const prevMutationObserver = globalThis.MutationObserver;
const winListeners = {};
globalThis.window = { addEventListener: (t, fn) => { winListeners[t] = fn; }, removeEventListener: () => {} };
globalThis.document = { body: {} };
globalThis.MutationObserver = class { observe() {} disconnect() {} };
function makeAudioRoot() {
  const audioListeners = {};
  const audioEl = {
    currentTime: 0, duration: 120, paused: true, ended: false, playbackRate: 1, src: '',
    addEventListener(t, fn) { audioListeners[t] = fn; },
    play() { this.paused = false; }, pause() { this.paused = true; },
    trigger(t) { audioListeners[t]?.(); }
  };
  let selectChange;
  const selectEl = { addEventListener(t, fn) { if (t === 'change') selectChange = fn; }, change(v) { selectChange?.({ target: { value: v } }); } };
  const playEl = { setAttribute() {}, firstElementChild: { textContent: '' }, addEventListener() {} };
  const rangeEl = { disabled: true, max: 0, value: 0, addEventListener() {} };
  const span = () => ({ textContent: '' });
  const root = {
    isConnected: true, html: '',
    set innerHTML(v) { this.html = v; }, get innerHTML() { return this.html; },
    querySelector(s) {
      if (s === 'audio') return audioEl;
      if (s === '.audio-play') return playEl;
      if (s === 'input') return rangeEl;
      if (s === '.audio-current') return span();
      if (s === '.audio-duration') return span();
      if (s === 'select') return selectEl;
      return null;
    }
  };
  return { root, audioEl, selectEl };
}

const pAudio = makeAudioRoot();
renderAudio(pAudio.root, { id: '1204M', title: '男性下泌尿道 Male LUT' }, 'blob:p-1204m', {
  subjectId: 'pathology',
  subjectTitle: '病理學期末考',
  neighbors: [{ id: '1204', hasAudio: true }, { id: '1204M', hasAudio: true }, { id: 'Endocrine', hasAudio: true }]
});
assert.match(pAudio.root.html, /病理學期末考/);
assert.match(pAudio.root.html, /audio-art-code/);
assert.match(pAudio.root.html, /#\/pathology\/audio\/1204"/);
assert.match(pAudio.root.html, /#\/pathology\/audio\/Endocrine"/);
pAudio.audioEl.currentTime = 42;
pAudio.audioEl.trigger('timeupdate');
pAudio.selectEl.change('1.5');
assert.equal(JSON.parse(rawStore.get('pathology:audio:1204M')), 42);
assert.equal(JSON.parse(rawStore.get('pathology:audio:rate')), 1.5);
assert.equal(rawStore.get('hematology-final:audio:1204M'), undefined);
assert.equal(rawStore.get('hematology-final:audio:rate'), undefined);

// 重新進入病理語音時應還原病理的速度與位置；血液學仍維持預設 1x
const pAudio2 = makeAudioRoot();
renderAudio(pAudio2.root, { id: '1204M', title: '男性下泌尿道 Male LUT' }, 'blob:p-1204m', { subjectId: 'pathology' });
assert.equal(pAudio2.audioEl.playbackRate, 1.5);
pAudio2.audioEl.trigger('loadedmetadata');
assert.equal(pAudio2.audioEl.currentTime, 42);

const hAudio = makeAudioRoot();
renderAudio(hAudio.root, { id: '10', title: '血小板與初級止血' }, 'blob:h-10', { subjectId: 'hematology' });
assert.equal(hAudio.audioEl.playbackRate, 1);
assert.match(hAudio.root.html, /血液學期末考/);
assert.doesNotMatch(hAudio.root.html, /audio-art-code/);

globalThis.window = prevWindow;
globalThis.document = prevDocument;
globalThis.MutationObserver = prevMutationObserver;

// 5. 上傳計畫與 HTML（病理 vs 血液學互斥，驗證仍維持 validateQuiz / validateCards）
const signedIn = { status: 'signed-in', email: ALLOWED_EMAIL, folderGranted: true };
const makeFile = (name, data = 'x') => {
  const blob = new Blob([typeof data === 'string' ? data : JSON.stringify(data)], { type: 'application/json' });
  Object.defineProperty(blob, 'name', { value: name });
  return blob;
};
const sampleQuiz = { title: '示範測驗', questions: [demoQuestion] };
const sampleCards = { title: '示範學習卡', cards: [{ front: 'Q1 示範正面', back: 'A1 示範背面' }] };

// Quiz upload
assert.match(quizUploadHtml(signedIn, [], false, 'pathology'), /1106_測驗\.json/);
assert.match(quizUploadHtml(signedIn, [], false, 'hematology'), /L10_測驗\.json/);
assert.deepEqual(
  planQuizUploads(PATHOLOGY_CHAPTER_IDS.map(id => makeFile(`${id}_測驗.json`, sampleQuiz)), 'pathology').map(x => x.chapter),
  PATHOLOGY_CHAPTER_IDS
);
assert.ok(planQuizUploads([makeFile('L10_測驗.json', sampleQuiz)], 'pathology')[0].error);
assert.ok(planQuizUploads([makeFile('1106_測驗.json', sampleQuiz)], 'hematology')[0].error);
assert.ok(planQuizUploads([makeFile('Endocrine_測驗.json', sampleQuiz)], 'hematology')[0].error);

let qCalls = [], qCache = {};
const qDeps = {
  writeChapterFile: async (...args) => qCalls.push(args),
  getDriveAccess: () => 'token',
  loadDriveContent: async () => { qCache['pathology:1204M'] = { quiz: sampleQuiz }; return true; },
  getChapterContent: (id, subj) => qCache[`${subj}:${id}`] || {}
};
const qRes = await uploadQuizFiles([
  makeFile('1106_測驗.json', { questions: [{ type: 'bad' }] }),
  makeFile('L10_測驗.json', sampleQuiz),
  makeFile('1204M_測驗.json', sampleQuiz)
], () => {}, qDeps, 'pathology');
assert.deepEqual(qRes.map(x => x.status), ['error', 'error', 'done']);
assert.equal(qCalls.length, 1);
assert.equal(qCalls[0][0], '1204M');
assert.equal(qCalls[0][1], 'quiz');
assert.equal(qCalls[0][3], 'pathology');
assert.equal(validateQuiz(sampleQuiz), true);

// Cards & summary upload
assert.match(cardsUploadHtml(signedIn, [], false, 'pathology'), /\.md/);
assert.doesNotMatch(cardsUploadHtml(signedIn, [], false, 'hematology'), /\.md/);
const pCardPlan = planCardUploads([
  makeFile('1106_學習卡.json', sampleCards),
  makeFile('Endocrine_學習卡.json', sampleCards),
  makeFile('1106_摘要.md', '# 重點\n- 項目'),
  makeFile('L10_學習卡.json', sampleCards),
  makeFile('L10_摘要.md', '# 錯科')
], 'pathology');
assert.equal(pCardPlan[0].chapter, '1106'); assert.equal(pCardPlan[0].kind, 'cards');
assert.equal(pCardPlan[1].chapter, 'Endocrine'); assert.equal(pCardPlan[1].kind, 'cards');
assert.equal(pCardPlan[2].chapter, '1106'); assert.equal(pCardPlan[2].kind, 'summary');
assert.ok(pCardPlan[3].error);
assert.ok(pCardPlan[4].error);
assert.ok(planCardUploads([makeFile('1106_學習卡.json', sampleCards)], 'hematology')[0].error);
assert.ok(planCardUploads([makeFile('1106_摘要.md', '# x')], 'hematology')[0].error);

let cCalls = [], cCache = {}, pendingCardWrite = null;
const cDeps = {
  writeChapterFile: async (ch, kind, body, subj) => {
    cCalls.push([ch, kind, body, subj]);
    pendingCardWrite = { ch, kind, body, subj };
  },
  getDriveAccess: () => 'token',
  loadDriveContent: async () => {
    if (pendingCardWrite) {
      const { ch, kind, body, subj } = pendingCardWrite;
      cCache[`${subj}:${ch}`] ||= {};
      cCache[`${subj}:${ch}`][kind] = kind === 'summary' ? body : { ...sampleCards };
      pendingCardWrite = null;
    }
    return true;
  },
  getChapterContent: (id, subj) => cCache[`${subj}:${id}`] || {}
};
const cRes = await uploadCardFiles([
  makeFile('1113_學習卡.json', { cards: [{ front: '少背面' }] }),
  makeFile('Endocrine_學習卡.json', sampleCards),
  makeFile('1106_摘要.md', '# 示範摘要')
], () => {}, cDeps, 'pathology');
assert.deepEqual(cRes.map(x => x.status), ['error', 'done', 'done']);
assert.equal(cCalls.length, 2);
assert.deepEqual([cCalls[0][0], cCalls[0][1], cCalls[0][3]], ['Endocrine', 'cards', 'pathology']);
assert.deepEqual([cCalls[1][0], cCalls[1][1], cCalls[1][2], cCalls[1][3]], ['1106', 'summary', '# 示範摘要', 'pathology']);
assert.equal(validateCards(sampleCards), true);

// Audio upload
assert.match(audioUploadHtml(signedIn, [], false, 'pathology'), /1204M_語音\.mp3/);
assert.match(audioUploadHtml(signedIn, [], false, 'hematology'), /L10_語音\.mp3/);
assert.deepEqual(
  planAudioUploads(PATHOLOGY_CHAPTER_IDS.map(id => ({ name: `${id}_語音.mp3`, size: 10 })), 'pathology').map(x => x.chapter),
  PATHOLOGY_CHAPTER_IDS
);
assert.ok(planAudioUploads([{ name: 'L10_語音.mp3', size: 10 }], 'pathology')[0].error);
assert.ok(planAudioUploads([{ name: '1204M_語音.mp3', size: 10 }], 'hematology')[0].error);
let aCalls = [], aCache = {};
const aDeps = {
  writeChapterFile: async (ch, kind, body, subj) => { aCalls.push([ch, kind, subj]); aCache[`${subj}:${ch}`] = { audio: 'blob:ok' }; },
  getDriveAccess: () => 'token',
  loadDriveContent: async () => true,
  getChapterContent: (id, subj) => aCache[`${subj}:${id}`] || {}
};
const aRes = await uploadAudioFiles([{ name: '1204M_語音.mp3', size: 10 }, { name: 'L10_語音.mp3', size: 10 }], () => {}, aDeps, 'pathology');
assert.deepEqual(aRes.map(x => x.status), ['done', 'error']);
assert.deepEqual(aCalls, [['1204M', 'audio', 'pathology']]);

// 6. Drive 子資料夾「病理學」find-or-create 寫入與雙科快取隔離
let driveCalls = [], createdFolder = false;
const SUBFOLDER_ID = 'app-created-pathology-folder';
globalThis.fetch = async (url, options = {}) => {
  driveCalls.push({ url: String(url), ...options });
  const u = String(url);
  if (u.includes('userinfo')) return { ok: true, json: async () => ({ email: ALLOWED_EMAIL, email_verified: true }) };
  // 建立子資料夾
  if (options.method === 'POST' && u.includes('/drive/v3/files?fields=id,name')) {
    createdFolder = true;
    return { ok: true, json: async () => ({ id: SUBFOLDER_ID, name: '病理學' }) };
  }
  // 檔案上傳
  if (u.includes('/upload/drive/v3/files')) return { ok: true, json: async () => ({ id: 'file-written' }) };
  // 媒體下載
  if (u.includes('alt=media')) {
    if (u.includes('/hem-10-quiz')) return { ok: true, json: async () => ({ title: '血10', questions: [demoQuestion] }) };
    if (u.includes('/path-1106-quiz')) return { ok: true, json: async () => ({ title: '病1106', questions: [demoQuestion] }) };
    if (u.includes('/path-1204-quiz')) return { ok: true, json: async () => ({ title: '病1204', questions: [demoQuestion] }) };
    if (u.includes('/path-1204m-quiz')) return { ok: true, json: async () => ({ title: '病1204M', questions: [demoQuestion] }) };
    if (u.includes('/path-endo-summary')) return { ok: true, text: async () => '# 內分泌示範摘要' };
    return { ok: false, status: 404 };
  }
  const q = new URL(u).searchParams.get('q') || '';
  // 子資料夾搜尋
  if (q.includes(`mimeType = '${FOLDER_MIME_TYPE}'`)) {
    return { ok: true, json: async () => ({ files: createdFolder ? [{ id: SUBFOLDER_ID, name: '病理學' }] : [] }) };
  }
  // 寫入前搜尋既有檔
  if (q.includes("name = '1106_測驗.json'")) {
    return { ok: true, json: async () => ({ files: [] }) };
  }
  // 列出根目錄「測驗與語音」
  if (q.includes(`'${ROOT_FOLDER_ID}' in parents`)) {
    return {
      ok: true,
      json: async () => ({
        files: [
          { id: 'hem-10-quiz', name: 'L10_測驗.json', mimeType: 'application/json' },
          { id: 'stray-patho-at-root', name: '1106_測驗.json', mimeType: 'application/json' },
          ...(createdFolder ? [{ id: SUBFOLDER_ID, name: '病理學', mimeType: FOLDER_MIME_TYPE }] : [])
        ]
      })
    };
  }
  // 列出子資料夾「病理學」
  if (q.includes(`'${SUBFOLDER_ID}' in parents`)) {
    return {
      ok: true,
      json: async () => ({
        files: [
          { id: 'path-1106-quiz', name: '1106_測驗.json', mimeType: 'application/json' },
          { id: 'path-1204-quiz', name: '1204_測驗.json', mimeType: 'application/json' },
          { id: 'path-1204m-quiz', name: '1204M_測驗.json', mimeType: 'application/json' },
          { id: 'path-endo-summary', name: 'Endocrine_摘要.md', mimeType: 'text/markdown' },
          { id: 'stray-hem-in-sub', name: 'L10_測驗.json', mimeType: 'application/json' }
        ]
      })
    };
  }
  return { ok: true, json: async () => ({ files: [] }) };
};

let pickerCallback;
globalThis.document = { createElement: () => ({}), head: { appendChild: el => el.onload() } };
globalThis.window = { location: { protocol: 'https:', host: 'example.test' } };
globalThis.google = {
  accounts: {
    oauth2: {
      initTokenClient: config => ({ requestAccessToken: () => config.callback({ access_token: 'tok', expires_in: 3600 }) }),
      hasGrantedAllScopes: () => true,
      revoke: () => {}
    }
  },
  picker: {
    ViewId: { FOLDERS: 'folders' },
    Action: { PICKED: 'picked' },
    DocsView: class { setIncludeFolders() { return this; } setSelectFolderEnabled() { return this; } setMimeTypes() { return this; } setParent() { return this; } },
    PickerBuilder: class { addView() { return this; } setOAuthToken() { return this; } setDeveloperKey() { return this; } setAppId() { return this; } setOrigin() { return this; } setTitle() { return this; } setCallback(fn) { pickerCallback = fn; return this; } build() { return this; } setVisible() {} }
  }
};
window.google = google;
globalThis.gapi = { load: (_, o) => o.callback() };

// 未登入寫入病理檔應拒絕
await assert.rejects(writeChapterFile('1106', 'quiz', sampleQuiz, 'pathology'), /access/i);

await signIn();
await new Promise(r => setTimeout(r, 0));
openPicker();
await pickerCallback({ action: 'picked', docs: [{ id: ROOT_FOLDER_ID }] });

// 尚未建立「病理學」子資料夾前：只讀到血液學 L10，不讀根目錄誤放的 1106
assert.equal(getChapterContent('10', 'hematology').quiz.title, '血10');
assert.equal(getChapterContent('1106', 'hematology').quiz, undefined);
assert.equal(getChapterContent('1106', 'pathology').quiz, undefined);

// 寫入第一個病理檔：應自動在 ROOT_FOLDER_ID 底下建立「病理學」子資料夾，並將 1106_測驗.json 寫入該子資料夾
driveCalls = [];
await writeChapterFile('1106', 'quiz', sampleQuiz, 'pathology');
assert.equal(createdFolder, true);
const folderCreate = driveCalls.find(c => c.method === 'POST' && c.url.includes('/drive/v3/files?fields=id,name'));
assert.ok(folderCreate);
assert.deepEqual(JSON.parse(folderCreate.body), { name: '病理學', mimeType: FOLDER_MIME_TYPE, parents: [ROOT_FOLDER_ID] });
const fileUpload = driveCalls.find(c => c.method === 'POST' && c.url.includes('uploadType=multipart'));
assert.ok(fileUpload);
assert.ok((await fileUpload.body.text()).includes(JSON.stringify({ name: '1106_測驗.json', mimeType: 'application/json', parents: [SUBFOLDER_ID] })));

// 第二次寫入時子資料夾已存在，不重複建立
driveCalls = [];
await writeChapterFile('1106', 'quiz', sampleQuiz, 'pathology');
assert.equal(driveCalls.some(c => c.method === 'POST' && c.url.includes('/drive/v3/files?fields=id,name')), false);

// 重新載入 Drive 內容：兩科分開快取，1204 與 1204M 不互相覆蓋，子資料夾內誤放的 L10 不覆蓋血液學
const loaded = await loadDriveContent();
assert.equal(loaded, true);
assert.equal(getChapterContent('10', 'hematology').quiz.title, '血10');
assert.equal(getChapterContent('10', 'pathology').quiz, undefined);
assert.equal(getChapterContent('1106', 'hematology').quiz, undefined);
assert.equal(getChapterContent('1106', 'pathology').quiz.title, '病1106');
assert.equal(getChapterContent('1204', 'pathology').quiz.title, '病1204');
assert.equal(getChapterContent('1204M', 'pathology').quiz.title, '病1204M');
assert.equal(getChapterContent('Endocrine', 'pathology').summary, '# 內分泌示範摘要');

clearDriveContent();
assert.equal(getChapterContent('1106', 'pathology').quiz, undefined);
assert.equal(getChapterContent('10', 'hematology').quiz, undefined);
signOut();

console.log('subjects tests passed');
process.exit(0);
