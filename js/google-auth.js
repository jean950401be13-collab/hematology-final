import { CLIENT_ID, PICKER_API_KEY, APP_ID, SCOPES, ALLOWED_EMAIL, ROOT_FOLDER_ID, PATHOLOGY_UPLOAD_SOURCE_FOLDER_ID } from './google-config.js';
import { clearDriveContent, loadDriveContent } from './drive-content.js';

let token = null, expiresAt = 0, expiryTimer, client, requested = false, generation = 0;
let state = { status: 'signed-out', email: '', folderGranted: false, message: '' };
const listeners = new Set();
let selected = new Set();
function update(patch) { state = { ...state, ...patch }; listeners.forEach(fn => fn({ ...state })); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getState() { if (token && Date.now() >= expiresAt) signOut(); return { ...state }; }
export function getDriveAccess() {
 if (!token || Date.now() >= expiresAt) { if (token) signOut(); return null; }
 return state.status === 'signed-in' && state.email.trim().toLowerCase() === ALLOWED_EMAIL && state.folderGranted && selected.size ? token : null;
}
function reset(revoke = true) {
 generation++; clearTimeout(expiryTimer); clearTimeout(signInTimer); const old = token; token = null; expiresAt = 0; selected.clear(); clearDriveContent();
 if (revoke && old && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(old, () => {});
}
export function signOut() { reset(); update({ status:'signed-out', email:'', folderGranted:false, message:'' }); }
const SCRIPT_TIMEOUT_MS = 10000, SIGN_IN_TIMEOUT_MS = 120000;
let gis, picker, signInTimer;
function script(src) { return new Promise((resolve, reject) => { const el = document.createElement('script'); const timer = setTimeout(reject, SCRIPT_TIMEOUT_MS, new Error('timeout')); el.src = src; el.async = true; el.onload = () => { clearTimeout(timer); resolve(); }; el.onerror = e => { clearTimeout(timer); reject(e); }; document.head.appendChild(el); }); }
function loadGis() {
 if (!gis) gis = script('https://accounts.google.com/gsi/client').catch(err => { gis = null; throw err; });
 return gis;
}
function loadPicker() {
 if (!picker) picker = script('https://apis.google.com/js/api.js').then(() => new Promise((resolve, reject) => gapi.load('picker', { callback: resolve, onerror: reject, timeout: 15000, ontimeout: reject }))).catch(err => { picker = null; throw err; });
 return picker;
}
// Call once the page is rendered so the Google script is already loaded when the user taps the button
// (iOS only lets a popup open synchronously inside the tap).
export function preloadGoogle() { loadGis().catch(() => {}); }
function fail(message) { reset(); update({ status:'signed-out', email:'', folderGranted:false, message }); }
function getClient() {
 if (!client) client = google.accounts.oauth2.initTokenClient({ client_id:CLIENT_ID, scope:SCOPES, login_hint:ALLOWED_EMAIL, include_granted_scopes:false, callback:handleToken, error_callback:err => {
  if (state.status !== 'signing-in') return;
  fail(err?.type === 'popup_failed_to_open' ? '瀏覽器擋住了 Google 登入視窗。請用 Safari 直接開啟本網站，並允許彈出式視窗後再按一次。' : 'Google 登入未完成，請再試一次。');
 } });
 return client;
}
function request() {
 const current = generation;
 signInTimer = setTimeout(() => { if (current === generation && state.status === 'signing-in') fail('Google 登入逾時，請再按一次「使用 Google 登入」。'); }, SIGN_IN_TIMEOUT_MS);
 getClient().requestAccessToken({ prompt: requested ? '' : 'consent' }); requested = true;
}
export function signIn() {
 // Never early-return while signing in: the button must always be able to retry.
 reset(); update({ status:'signing-in', email:'', folderGranted:false, message:'' }); const current = generation;
 // Fast path: the script is preloaded, so requestAccessToken runs inside the user's tap and the popup opens.
 if (window.google?.accounts?.oauth2) { try { request(); } catch { fail('無法開啟 Google 登入，請再試一次。'); } return Promise.resolve(); }
 return loadGis().then(() => { if (current === generation) request(); }).catch(() => { if (current === generation) fail('無法載入 Google 登入服務，請檢查網路後再按一次。'); });
}
async function handleToken(response) {
 if (state.status !== 'signing-in') { if (response.access_token) google.accounts.oauth2.revoke(response.access_token, () => {}); return; }
 if (response.error || !response.access_token) { reset(); update({ status:'signed-out', message:'Google 登入未完成，請再試一次。' }); return; }
 clearTimeout(signInTimer); loadPicker().catch(() => {}); token = response.access_token; expiresAt = Date.now() + Number(response.expires_in || 0) * 1000; const current = generation;
 if (!google.accounts.oauth2.hasGrantedAllScopes(response, 'https://www.googleapis.com/auth/drive.file')) { reset(); update({ status:'signed-out', message:'需要同意 Google Drive 檔案權限才能讀取題庫。' }); return; }
 try {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers:{ Authorization:`Bearer ${token}` } }); if (!res.ok) throw new Error();
  const user = await res.json(); if (current !== generation) return;
  const email = String(user.email || '').trim().toLowerCase();
  if (email !== ALLOWED_EMAIL || user.email_verified !== true) { reset(); update({ status:'refused', email, folderGranted:false, message:'此 Google 帳號沒有使用權限，請改用 jean950401@gmail.com 登入。' }); return; }
  if (Date.now() >= expiresAt) { signOut(); return; }
  expiryTimer = setTimeout(signOut, Math.min(expiresAt - Date.now(), 2147483647));
  update({ status:'signed-in', email, folderGranted:false, message:'' });
 } catch { if (current === generation) { reset(); update({ status:'signed-out', email:'', folderGranted:false, message:'無法驗證 Google 帳號，請再試一次。' }); } }
}
export async function openPicker() {
 if (state.status !== 'signed-in' || !token || Date.now() >= expiresAt) { if (token && Date.now() >= expiresAt) signOut(); return; }
 const current = generation;
 if (!window.google?.picker) { try { await loadPicker(); } catch { update({ message:'無法載入 Google 資料夾選擇器，請再試一次。' }); return; } if (current !== generation || state.status !== 'signed-in' || !token) return; }
 const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder').setParent(ROOT_FOLDER_ID);
 new google.picker.PickerBuilder().addView(view).setOAuthToken(token).setDeveloperKey(PICKER_API_KEY).setAppId(APP_ID).setOrigin(window.location.protocol + '//' + window.location.host).setTitle('選擇「測驗與語音」資料夾').setCallback(async data => {
  if (current !== generation || state.status !== 'signed-in' || Date.now() >= expiresAt) return;
  if (data.action !== google.picker.Action.PICKED) return;
  const ids = (data.docs || []).map(doc => doc.id);
  if (!ids.length || ids.some(id => id !== ROOT_FOLDER_ID)) { selected.clear(); clearDriveContent(); update({ folderGranted:false, message:'只能選擇「測驗與語音」資料夾。' }); return; }
  selected = new Set(ids); clearDriveContent(); update({ folderGranted:true, message:'正在讀取 Drive 內容…' });
  const result = await loadDriveContent(); if (current !== generation || !getDriveAccess()) return;
  update({ message:result ? '' : 'Drive 資料夾目前沒有內容，或尚未授權讀取。' });
 }).build().setVisible(true);
}
// Multi-select Drive file picker for the upload entries. Resolves to [{ id, name, mimeType }] ([] if cancelled).
export async function openFilePicker(mimeTypes, subjectId = 'hematology') {
 if (state.status !== 'signed-in' || !token || Date.now() >= expiresAt) { if (token && Date.now() >= expiresAt) signOut(); return []; }
 const current = generation;
 if (!window.google?.picker) { try { await loadPicker(); } catch { update({ message:'無法載入 Google 檔案選擇器，請再試一次。' }); return []; } if (current !== generation || state.status !== 'signed-in' || !token) return []; }
 return new Promise(resolve => {
  const view = new google.picker.DocsView(google.picker.ViewId.DOCS).setIncludeFolders(false).setSelectFolderEnabled(false).setMimeTypes(mimeTypes.join(','));
  if (subjectId === 'pathology') view.setParent(PATHOLOGY_UPLOAD_SOURCE_FOLDER_ID);
  new google.picker.PickerBuilder().addView(view).enableFeature(google.picker.Feature.MULTISELECT_ENABLED).setOAuthToken(token).setDeveloperKey(PICKER_API_KEY).setAppId(APP_ID).setOrigin(window.location.protocol + '//' + window.location.host).setTitle('從 Google 雲端硬碟選擇檔案').setCallback(data => {
   if (data.action === google.picker.Action.PICKED) resolve(current === generation ? (data.docs || []).map(d => ({ id:d.id, name:d.name, mimeType:d.mimeType })) : []);
   else if (data.action === google.picker.Action.CANCEL) resolve([]);
  }).build().setVisible(true);
 });
}
