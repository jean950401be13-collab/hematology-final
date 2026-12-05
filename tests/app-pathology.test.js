// app.js 層級：首頁開放血液學與病理學；病理學路由、頂欄標題、8 堂清單、無講義頁。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { ALLOWED_EMAIL, ROOT_FOLDER_ID } from '../js/google-config.js';
import { FOLDER_MIME_TYPE } from '../js/drive-files.js';

globalThis.crypto ||= webcrypto;
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const manifest = readFileSync(new URL('../content/manifest.json', import.meta.url), 'utf8');
const SUBFOLDER_ID = 'patho-sub-1';
const demoQuiz = {
  title: '病理示範',
  questions: [{ type: 'single', question: 'Q1 示範題', options: [{ text: 'A', isCorrect: true, rationale: '對' }] }]
};

globalThis.fetch = async url => {
  const u = String(url);
  if (u.endsWith('manifest.json')) return { ok: true, json: async () => JSON.parse(manifest) };
  if (u.includes('userinfo')) return { ok: true, json: async () => ({ email: ALLOWED_EMAIL, email_verified: true }) };
  if (u.includes('/p-1106-q?alt=media')) return { ok: true, json: async () => demoQuiz };
  if (u.includes('/p-endo-s?alt=media')) return { ok: true, text: async () => '# 內分泌重點\n- 示範條目' };
  const q = u.includes('?') ? new URL(u).searchParams.get('q') || '' : '';
  if (q.includes(`'${ROOT_FOLDER_ID}' in parents`)) {
    return { ok: true, json: async () => ({ files: [{ id: SUBFOLDER_ID, name: '病理學', mimeType: FOLDER_MIME_TYPE }] }) };
  }
  if (q.includes(`'${SUBFOLDER_ID}' in parents`)) {
    return {
      ok: true,
      json: async () => ({
        files: [
          { id: 'p-1106-q', name: '1106_測驗.json', mimeType: 'application/json' },
          { id: 'p-endo-s', name: 'Endocrine_摘要.md', mimeType: 'text/markdown' }
        ]
      })
    };
  }
  return { ok: true, json: async () => ({ files: [] }) };
};

const location = { hash: '#/', protocol: 'https:', host: 'example.test' };
globalThis.location = location;
const listeners = {};
globalThis.window = { location, addEventListener: (t, fn) => { listeners[t] = fn; }, removeEventListener: () => {} };
const chrome = { '.brand-name': { innerHTML: '' }, '.top-label': { textContent: '' }, '.footer-name': { textContent: '' } };
const dummy = () => ({ textContent: '', innerHTML: '', querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [] });
let content = dummy();
const app = {
  _html: '',
  get innerHTML() { return this._html; },
  set innerHTML(v) { this._html = v; content = dummy(); },
  querySelector(sel) { return sel === '#content' ? content : sel === '.breadcrumbs' ? { after() {} } : sel === '.feature-grid' ? { after() {} } : null; },
  prepend() {}
};
globalThis.document = {
  title: '',
  querySelector: sel => sel === '#app' ? app : chrome[sel] || dummy(),
  createElement: () => ({ setAttribute() {}, querySelector: () => null, innerHTML: '' }),
  head: { appendChild: el => el.onload?.() }
};
let pickerCallback;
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

await import('../js/app.js');
const go = hash => { location.hash = hash; listeners.hashchange(); };

// 1. 首頁：血液學與病理學皆可點，其餘 5 科維持尚未開放
go('#/');
assert.equal(document.title, '選擇科目');
assert.match(app.innerHTML, /<a class="subject-card subject-open" href="#\/hematology"><strong>血液學<\/strong>/);
assert.match(app.innerHTML, /<a class="subject-card subject-open" href="#\/pathology"><strong>病理學<\/strong>/);
assert.doesNotMatch(app.innerHTML, /subject-locked"><strong>病理學/);
assert.equal((app.innerHTML.match(/subject-locked/g) || []).length, 5);

// 2. 病理封面與頂欄資訊
go('#/pathology');
assert.equal(document.title, '病理學期末考');
assert.equal(chrome['.brand-name'].innerHTML, '病理學期末考<small>PATHOLOGY REVIEW</small>');
assert.equal(chrome['.top-label'].textContent, '12/18 期末複習');
assert.match(app.innerHTML, /<h1>病理學期末考<\/h1>/);
assert.match(app.innerHTML, /12\/18 期末複習/);
assert.match(app.innerHTML, /href="#\/pathology\/quiz"/);
assert.match(app.innerHTML, /href="#\/pathology\/audio"/);
assert.match(app.innerHTML, /href="#\/pathology\/cards"/);
assert.doesNotMatch(app.innerHTML, /handout|講義/);

// 病理不提供講義路由
go('#/pathology/handout');
assert.match(app.innerHTML, /找不到這個頁面/);

// 3. 病理堂次頁（未登入：8 堂全部顯示尚未開放）
go('#/pathology/quiz');
for (const code of ['1106', '1113', '1120', '1127', '1204', '1204M', '1211', 'Endocrine']) {
  assert.ok(app.innerHTML.includes(`>${code}<`), `missing ${code}`);
}
assert.match(app.innerHTML, /href="#\/pathology\/quiz\/wrong"/);
assert.equal((app.innerHTML.match(/已開放/g) || []).length, 0);

// 4. 登入並選資料夾後，讀到「病理學」子資料夾內的 1106 測驗與 Endocrine 摘要
const { signIn, openPicker, signOut } = await import('../js/google-auth.js');
await signIn();
await new Promise(r => setTimeout(r, 0));
openPicker();
await pickerCallback({ action: 'picked', docs: [{ id: ROOT_FOLDER_ID }] });

go('#/pathology/quiz');
assert.equal((app.innerHTML.match(/已開放/g) || []).length, 1);
assert.match(app.innerHTML, /href="#\/pathology\/quiz\/1106"/);

go('#/pathology/quiz/1106');
assert.match(content.innerHTML, /Q1 示範題/);

go('#/pathology/cards');
assert.equal((app.innerHTML.match(/已開放/g) || []).length, 1);
assert.match(app.innerHTML, /href="#\/pathology\/cards\/Endocrine"/);

go('#/pathology/cards/Endocrine');
assert.match(content.innerHTML, /內分泌重點/);
assert.doesNotMatch(content.innerHTML, /<iframe/);

// 5. 切回血液學確認標題與路由正常
go('#/hematology');
assert.equal(document.title, '血液學期末考');
assert.equal(chrome['.brand-name'].innerHTML, '血液學期末考<small>HEMATOLOGY REVIEW</small>');
assert.equal(chrome['.top-label'].textContent, '12/21 期末複習');
assert.match(app.innerHTML, /href="#\/handout"/);

signOut();
console.log('app-pathology tests passed');
process.exit(0);
