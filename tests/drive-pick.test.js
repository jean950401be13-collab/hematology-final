import assert from 'node:assert/strict';
import { PATHOLOGY_UPLOAD_SOURCE_FOLDER_ID, ALLOWED_EMAIL, ROOT_FOLDER_ID } from '../js/google-config.js';

let picked = {}, pickerCb, fetchCalls = [], fetchMode = 'ok';
globalThis.document = { createElement:() => ({}), head:{ appendChild:el => queueMicrotask(() => el.onload()) } };
globalThis.window = { location:{ protocol:'https:', host:'example.test' } };
const builder = class {
 addView(v){ picked.view = v; return this } enableFeature(f){ picked.feature = f; return this } setOAuthToken(t){ picked.token = t; return this }
 setDeveloperKey(k){ picked.key = k; return this } setAppId(a){ picked.appId = a; return this } setOrigin(){ return this } setTitle(){ return this }
 setCallback(fn){ pickerCb = fn; return this } build(){ return this } setVisible(){ picked.visible = true }
};
const google = { accounts:{ oauth2:{ initTokenClient:cfg => ({ requestAccessToken:() => cfg.callback({ access_token:'tok', expires_in:3600 }) }), hasGrantedAllScopes:() => true, revoke:() => {} } },
 picker:{ ViewId:{ DOCS:'docs', FOLDERS:'folders' }, Feature:{ MULTISELECT_ENABLED:'multiselect' }, Action:{ PICKED:'picked', CANCEL:'cancel' },
  DocsView:class { constructor(id){ this.id = id } setIncludeFolders(v){ this.folders = v; return this } setSelectFolderEnabled(v){ this.selectFolder = v; return this } setMimeTypes(m){ this.mimes = m; return this } setParent(p){ this.parent = p; return this } },
  PickerBuilder:builder } };
window.google = globalThis.google = google;
globalThis.gapi = { load:(_, o) => o.callback() };
globalThis.fetch = async (url, opts = {}) => {
 fetchCalls.push({ url, opts });
 if (url.includes('userinfo')) return { ok:true, json:async () => ({ email:ALLOWED_EMAIL, email_verified:true }) };
 if (url.includes('alt=media')) {
  if (fetchMode === 'fail' || url.includes('bad')) return { ok:false, status:404 };
  return { ok:true, blob:async () => new Blob([url.includes('md1') ? '# 摘要' : url.includes('audio') ? 'ID3' : JSON.stringify({ questions:[] })]) };
 }
 return { ok:true, json:async () => ({ files:[] }) };
};
const { signIn, signOut, openFilePicker, openPicker } = await import('../js/google-auth.js');
const { pickMimeTypes, downloadPickedFiles } = await import('../js/drive-pick.js');
const { planQuizUploads, quizUploadHtml } = await import('../js/quiz-upload.js');
const { planCardUploads, cardsUploadHtml } = await import('../js/cards-upload.js');
const { planAudioUploads, audioUploadHtml } = await import('../js/audio-upload.js');

// MIME filters per page; md matched by its real MIME type text/markdown.
assert.deepEqual(pickMimeTypes('quiz', 'pathology'), ['application/json']);
assert.deepEqual(pickMimeTypes('audio', 'pathology'), ['audio/mpeg', 'audio/mp3']);
assert.ok(pickMimeTypes('cards', 'pathology').includes('text/markdown'));
assert.ok(pickMimeTypes('cards', 'pathology').includes('application/json'));
assert.ok(!pickMimeTypes('cards', 'hematology').includes('text/markdown'));
assert.throws(() => pickMimeTypes('nope'));

// Not signed in: no picker, no files.
assert.deepEqual(await openFilePicker(['application/json'], 'pathology'), []);
assert.equal(picked.visible, undefined);
await signIn(); await new Promise(r => setTimeout(r, 0));
// Grant the root folder like the existing folder picker flow does (required before any Drive access).
openPicker(); await new Promise(r => setTimeout(r, 0)); await pickerCb({ action:'picked', docs:[{ id:ROOT_FOLDER_ID }] });

// Picker: multi-select, opens in the upload folder (pathology), filtered, same key/app id/token, no folders.
const p = openFilePicker(pickMimeTypes('cards', 'pathology'), 'pathology');
await new Promise(r => setTimeout(r, 0));
assert.equal(picked.visible, true);
assert.equal(picked.feature, 'multiselect');
assert.equal(picked.view.id, 'docs');
assert.equal(picked.view.parent, PATHOLOGY_UPLOAD_SOURCE_FOLDER_ID);
assert.equal(picked.view.mimes, 'application/json,text/markdown,text/x-markdown');
assert.equal(picked.view.folders, false);
assert.equal(picked.appId, '711221983323');
assert.equal(picked.token, 'tok');
assert.ok(picked.key);
pickerCb({ action:'picked', docs:[{ id:'a', name:'1106_測驗.json', mimeType:'application/json', extra:'x' }] });
assert.deepEqual(await p, [{ id:'a', name:'1106_測驗.json', mimeType:'application/json' }]);
const c = openFilePicker(['application/json'], 'pathology'); await new Promise(r => setTimeout(r, 0));
pickerCb({ action:'cancel' }); assert.deepEqual(await c, []);
// Hematology: no parent preset.
openFilePicker(['application/json'], 'hematology'); await new Promise(r => setTimeout(r, 0));
assert.equal(picked.view.parent, undefined);

// Download picked files, then map to chapters with the same planners as local upload.
fetchCalls.length = 0;
const docs = [
 { id:'q1', name:'1204M_測驗.json', mimeType:'application/json' },
 { id:'md1', name:'Endocrine_摘要.md', mimeType:'text/markdown' },
 { id:'audio1', name:'1106_語音.mp3', mimeType:'audio/mpeg' },
 { id:'bad', name:'1113_測驗.json', mimeType:'application/json' },
 { id:'', name:'x.json' }
];
const progress = [];
const { files, failures } = await downloadPickedFiles(docs, i => progress.push(i.name));
assert.equal(files.length, 3);
assert.equal(failures.length, 2);
assert.match(failures[0].message, /404/);
assert.ok(fetchCalls.filter(f => f.url.includes('alt=media')).every(f => f.opts.headers.Authorization === 'Bearer tok'));
assert.equal(await files[1].text(), '# 摘要');
const byName = n => files.filter(f => f.name === n);
assert.equal(planQuizUploads(byName('1204M_測驗.json'), 'pathology')[0].chapter, '1204M');
assert.equal(planCardUploads(byName('Endocrine_摘要.md'), 'pathology')[0].kind, 'summary');
assert.equal(planAudioUploads(byName('1106_語音.mp3'), 'pathology')[0].chapter, '1106');

// Button rendered next to the local file input; local input kept.
const st = { status:'signed-in', email:ALLOWED_EMAIL, folderGranted:true };
for (const [html, kind] of [[quizUploadHtml(st, [], false, 'pathology'), 'quiz'], [cardsUploadHtml(st, [], false, 'pathology'), 'cards'], [audioUploadHtml(st, [], false, 'pathology'), 'audio']]) {
 assert.match(html, new RegExp(`data-drive-pick="${kind}"`)); assert.match(html, /從 Google 雲端硬碟選擇/); assert.match(html, /type="file"/);
}
assert.match(quizUploadHtml({ ...st, folderGranted:false }, [], false, 'pathology'), /data-drive-pick="quiz" disabled/);
assert.equal(quizUploadHtml({ status:'signed-out', email:'' }, [], false, 'pathology'), '');

// Token expiry mid-download -> failure per file, nothing thrown.
signOut();
const r = await downloadPickedFiles([{ id:'q1', name:'1106_測驗.json' }]);
assert.equal(r.files.length, 0); assert.match(r.failures[0].message, /登入已逾時/);
console.log('drive-pick tests passed'); process.exit(0);
