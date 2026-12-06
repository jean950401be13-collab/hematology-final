import assert from 'node:assert/strict';

// Fake browser: scripts load on demand, timers are captured so the sign-in timeout can be fired by hand.
let scriptMode = 'ok', appended = [], requests = [], errorCb, tokenCb, revoked = [];
const timers = [];
const realSetTimeout = globalThis.setTimeout, realClearTimeout = globalThis.clearTimeout;
globalThis.setTimeout = (fn, ms, ...a) => { if (ms >= 100000) { const t = { fn, ms, cleared:false }; timers.push(t); return t; } return realSetTimeout(fn, ms, ...a); };
globalThis.clearTimeout = t => { if (t && typeof t === 'object' && 'cleared' in t) t.cleared = true; else realClearTimeout(t); };
globalThis.document = { createElement:() => ({}), head:{ appendChild:el => { appended.push(el.src); queueMicrotask(() => { if (scriptMode === 'ok') { if (el.src.includes("gsi")) window.google = globalThis.google = google; el.onload(); } else el.onerror(new Error('blocked')); }); } } };
const google = { accounts:{ oauth2:{ initTokenClient:cfg => { errorCb = cfg.error_callback; tokenCb = cfg.callback; return { requestAccessToken:opts => requests.push(opts) }; }, hasGrantedAllScopes:() => true, revoke:t => revoked.push(t) } } };
globalThis.window = { location:{ protocol:'https:', host:'example.test' } };
globalThis.fetch = async () => ({ ok:true, json:async () => ({ email:'jean950401@gmail.com', email_verified:true }) });

const { signIn, getState, signOut, preloadGoogle } = await import('../js/google-auth.js');
const tick = () => new Promise(r => realSetTimeout(r, 0));
const liveTimer = () => timers.filter(t => !t.cleared && t.ms === 120000).length;

// 1. Not preloaded: scripts fail -> state returns to signed-out (button re-enabled), then a retry works.
scriptMode = 'fail';
await signIn();
assert.equal(getState().status, 'signed-out');
assert.match(getState().message, /無法載入/);
assert.equal(requests.length, 0);

// 2. Preloaded: requestAccessToken runs synchronously inside the click, before any await.
scriptMode = 'ok';
preloadGoogle(); await tick();
assert.ok(window.google?.accounts, 'GIS preloaded');
const p = signIn();
assert.equal(requests.length, 1, 'popup requested synchronously in the click handler');
assert.equal(getState().status, 'signing-in');
assert.equal(liveTimer(), 1, 'sign-in timeout armed');
await p;

// 3. Clicking again while "signing-in" is allowed and re-opens the popup.
signIn();
assert.equal(requests.length, 2);
assert.equal(getState().status, 'signing-in');
assert.equal(liveTimer(), 1, 'old timeout cleared, one live');

// 4. Popup closed / blocked -> back to signed-out with a message, timer cleared.
errorCb({ type:'popup_closed' });
assert.equal(getState().status, 'signed-out');
assert.match(getState().message, /未完成/);
assert.equal(liveTimer(), 0);
signIn(); errorCb({ type:'popup_failed_to_open' });
assert.match(getState().message, /Safari/);
assert.equal(getState().status, 'signed-out');

// 5. Timeout: nothing ever comes back -> state is reset by the timer.
signIn();
const t = timers.filter(x => !x.cleared && x.ms === 120000)[0];
t.fn();
assert.equal(getState().status, 'signed-out');
assert.match(getState().message, /逾時/);
// A late token after the timeout is discarded and revoked.
await tokenCb({ access_token:'late', expires_in:3600 });
assert.deepEqual(revoked, ['late']);
assert.equal(getState().status, 'signed-out');

// 6. Successful sign-in after all those failures.
signIn();
await tokenCb({ access_token:'good', expires_in:3600 });
assert.equal(getState().status, 'signed-in');
assert.equal(liveTimer(), 0);
assert.ok(appended.some(s => s.includes('api.js')), 'picker script loads after sign-in, not during the click');
signOut();
console.log('google-auth tests passed');
process.exit(0);
