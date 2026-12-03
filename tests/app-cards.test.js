// app.js 層級：未登入看不到學習卡與 Quizlet iframe；登入允許帳號後 L10–L14 可直接看 Quizlet 學習卡。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { ALLOWED_EMAIL } from '../js/google-config.js';
globalThis.crypto ||= webcrypto;
const store = new Map(); globalThis.localStorage = { getItem:k => store.get(k) ?? null, setItem:(k,v) => store.set(k,v) };
const manifest = readFileSync(new URL('../content/manifest.json', import.meta.url), 'utf8');
let email = ALLOWED_EMAIL;
globalThis.fetch = async url => {
 if (String(url).endsWith('manifest.json')) return { ok:true, json:async () => JSON.parse(manifest) };
 if (String(url).includes('userinfo')) return { ok:true, json:async () => ({ email, email_verified:true }) };
 return { ok:true, json:async () => ({ files:[] }) };
};
const location = { hash:'#/cards/10', protocol:'https:', host:'example.test' }; globalThis.location = location;
const listeners = {};
globalThis.window = { location, addEventListener:(type, fn) => { listeners[type] = fn; } };
const dummy = () => ({ textContent:'', innerHTML:'' });
let content = dummy();
const app = {
 _html:'', get innerHTML() { return this._html; }, set innerHTML(v) { this._html = v; content = dummy(); },
 querySelector(sel) { return sel === '#content' ? content : sel === '.breadcrumbs' ? { after() {} } : null; }, prepend() {}
};
globalThis.document = {
 querySelector: sel => sel === '#app' ? app : dummy(),
 createElement: () => ({ setAttribute() {}, querySelector: () => null, innerHTML:'' }),
 head: { appendChild: el => el.onload?.() }
};
let tokenCallback;
globalThis.google = { accounts:{ oauth2:{ initTokenClient:config => ({ requestAccessToken:() => config.callback({ access_token:'token', expires_in:3600 }) }), hasGrantedAllScopes:() => true, revoke:() => {} } } };
window.google = google; globalThis.gapi = { load:(_, o) => o.callback() };
await import('../js/app.js');
const go = hash => { location.hash = hash; listeners.hashchange(); };
const page = () => app.innerHTML + content.innerHTML;

// 未登入
for (const hash of ['#/cards/10', '#/cards/14', '#/cards/15', '#/cards']) { go(hash); assert.doesNotMatch(page(), /<iframe|quizlet/i, `signed-out ${hash}`); }
go('#/cards/10'); assert.match(page(), /學習卡準備中/);
go('#/cards'); assert.doesNotMatch(page(), /已開放/);

// 登入允許帳號（尚未選資料夾、Drive 沒有學習卡）
const { signIn, getState, signOut } = await import('../js/google-auth.js');
await signIn(); await new Promise(r => setTimeout(r, 0));
assert.equal(getState().status, 'signed-in');
const { QUIZLET_FLASHCARD_EMBEDS } = await import('../js/quizlet-embed.js');
for (const id of ['10','11','12','13','14']) {
 go(`#/cards/${id}`);
 assert.ok(content.innerHTML.includes(`<iframe src="${QUIZLET_FLASHCARD_EMBEDS[id]}"`.replace(/&/g, '&amp;')), `signed-in L${id}`);
 assert.doesNotMatch(content.innerHTML, /目前沒有學習卡|重點摘要/);
 assert.doesNotMatch(app.innerHTML, /自學版|考前重點/);
}
go('#/cards/15'); assert.doesNotMatch(page(), /<iframe/); assert.match(page(), /尚未開放/);
go('#/cards/demo'); assert.doesNotMatch(page(), /<iframe/);
go('#/cards');
assert.equal((app.innerHTML.match(/已開放/g) || []).length, 5);
assert.doesNotMatch(app.innerHTML, /<iframe/);
assert.doesNotMatch(app.innerHTML, /自學版|考前重點/);
go('#/quiz/10'); assert.doesNotMatch(page(), /<iframe/);
go('#/quiz'); assert.doesNotMatch(app.innerHTML, /已開放/);

// 登出後 iframe 消失
go('#/cards/10'); signOut();
assert.doesNotMatch(page(), /<iframe|quizlet/i);
// 其他帳號（不是 ALLOWED_EMAIL）不會登入成功，也看不到 iframe
email = 'other@example.com'; await signIn(); await new Promise(r => setTimeout(r, 0));
assert.notEqual(getState().status, 'signed-in');
go('#/cards/10'); assert.doesNotMatch(page(), /<iframe|quizlet/i);
signOut();
console.log('app-cards tests passed');
process.exit(0);
