import { CLIENT_ID, PICKER_API_KEY, APP_ID, SCOPES, ALLOWED_EMAIL, ROOT_FOLDER_ID, CHAPTER_FOLDERS } from './google-config.js';
import { clearDriveContent, loadDriveContent } from './drive-content.js';

let token = null, expiresAt = 0, expiryTimer, client, scripts, requested = false, generation = 0;
let state = { status: 'signed-out', email: '', folderGranted: false, message: '' };
const listeners = new Set();
const allowed = new Set([ROOT_FOLDER_ID, ...Object.values(CHAPTER_FOLDERS)]);
let selected = new Set();
function update(patch) { state = { ...state, ...patch }; listeners.forEach(fn => fn({ ...state })); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getState() { if (token && Date.now() >= expiresAt) signOut(); return { ...state }; }
export function getDriveAccess() {
 if (!token || Date.now() >= expiresAt) { if (token) signOut(); return null; }
 return state.status === 'signed-in' && state.email.trim().toLowerCase() === ALLOWED_EMAIL && state.folderGranted && selected.size ? token : null;
}
function reset(revoke = true) {
 generation++; clearTimeout(expiryTimer); const old = token; token = null; expiresAt = 0; selected.clear(); clearDriveContent();
 if (revoke && old && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(old, () => {});
}
export function signOut() { reset(); update({ status:'signed-out', email:'', folderGranted:false, message:'' }); }
function script(src) { return new Promise((resolve, reject) => { const el = document.createElement('script'); el.src = src; el.onload = resolve; el.onerror = reject; document.head.appendChild(el); }); }
function loadScripts() {
 if (!scripts) scripts = Promise.all([script('https://accounts.google.com/gsi/client'), script('https://apis.google.com/js/api.js')]).then(() => new Promise((resolve, reject) => gapi.load('picker', { callback: resolve, onerror: reject, timeout: 15000, ontimeout: reject }))).catch(err => { scripts = null; throw err; });
 return scripts;
}
export async function signIn() {
 if (state.status === 'signing-in') return;
 reset(); update({ status:'signing-in', email:'', folderGranted:false, message:'' }); const current = generation;
 try {
  await loadScripts(); if (current !== generation) return;
  if (!client) client = google.accounts.oauth2.initTokenClient({ client_id:CLIENT_ID, scope:SCOPES, login_hint:ALLOWED_EMAIL, include_granted_scopes:false, callback:handleToken, error_callback:() => { reset(); update({ status:'signed-out', email:'', folderGranted:false, message:'Google 登入未完成，請再試一次。' }); } });
  client.requestAccessToken({ prompt: requested ? '' : 'consent' }); requested = true;
 } catch { if (current === generation) { reset(); update({ status:'signed-out', email:'', folderGranted:false, message:'無法載入 Google 登入服務，請再試一次。' }); } }
}
async function handleToken(response) {
 if (state.status !== 'signing-in') { if (response.access_token) google.accounts.oauth2.revoke(response.access_token, () => {}); return; }
 if (response.error || !response.access_token) { reset(); update({ status:'signed-out', message:'Google 登入未完成，請再試一次。' }); return; }
 token = response.access_token; expiresAt = Date.now() + Number(response.expires_in || 0) * 1000; const current = generation;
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
export function openPicker() {
 if (state.status !== 'signed-in' || !token || Date.now() >= expiresAt) { if (token && Date.now() >= expiresAt) signOut(); return; }
 const current = generation;
 const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder').setParent(ROOT_FOLDER_ID);
 new google.picker.PickerBuilder().addView(view).setOAuthToken(token).setDeveloperKey(PICKER_API_KEY).setAppId(APP_ID).enableFeature(google.picker.Feature.MULTISELECT_ENABLED).setOrigin(window.location.protocol + '//' + window.location.host).setTitle('請選 1221_期末考 資料夾（可一起選 L10–L15）').setCallback(async data => {
  if (current !== generation || state.status !== 'signed-in' || Date.now() >= expiresAt) return;
  if (data.action !== google.picker.Action.PICKED) return;
  const ids = (data.docs || []).map(doc => doc.id);
  if (!ids.length || ids.some(id => !allowed.has(id))) { selected.clear(); clearDriveContent(); update({ folderGranted:false, message:'只能選擇 刷題網／血液學／1221_期末考 或其中的 L10–L15 資料夾。' }); return; }
  selected = new Set(ids); clearDriveContent(); update({ folderGranted:true, message:'正在讀取 Drive 內容…' });
  const result = await loadDriveContent(); if (current !== generation || !getDriveAccess()) return;
  update({ message:result ? '' : 'Drive 資料夾目前沒有內容，或尚未授權讀取。' });
 }).build().setVisible(true);
}
