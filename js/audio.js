import { storage } from './storage.js';
import { audioNeighbors, formatTime } from './audio-player-utils.js';

let activeCleanup;
const actions = ['play', 'pause', 'seekto', 'seekbackward', 'seekforward', 'previoustrack', 'nexttrack'];
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function renderAudio(root, chapter, src = chapter.audio, options = {}) {
 activeCleanup?.();
 const { previous, next } = audioNeighbors(options.neighbors || [], chapter.id);
 const title = chapter.id === 'demo' ? chapter.title || '示例音訊' : `堂次 ${chapter.id} ${chapter.title || ''}`.trim();
 const link = (item, label, icon) => item ? `<a class="audio-skip" href="#/audio/${encodeURIComponent(item.id)}" aria-label="${label}">${icon}</a>` : `<button class="audio-skip" type="button" disabled aria-label="${label}">${icon}</button>`;
 root.innerHTML = `<div class="section-head"><div><h2>語音複習</h2></div></div><section class="audio-panel" aria-label="語音播放器"><div class="audio-art" aria-hidden="true"><span>${escapeHtml(chapter.id === 'demo' ? '示例' : chapter.id)}</span></div><h3>${escapeHtml(title)}</h3><p>${chapter.id === 'demo' ? '示例音訊' : '血液學期末考'}</p><audio playsinline preload="metadata"></audio><div class="audio-progress"><input type="range" min="0" max="0" value="0" step="0.1" aria-label="播放進度" disabled><div class="audio-times"><span class="audio-current">0:00</span><span class="audio-duration">0:00</span></div></div><div class="audio-controls">${link(previous, '上一堂', '◀◀')}<button class="audio-play" type="button" aria-label="播放"><span aria-hidden="true">▶</span></button>${link(next, '下一堂', '▶▶')}</div><label class="speed">播放速度 <select aria-label="播放速度"><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select></label><p class="audio-note">自動記住播放位置，下次可以繼續聽</p></section>`;
 const audio = root.querySelector('audio'), play = root.querySelector('.audio-play'), range = root.querySelector('input'), current = root.querySelector('.audio-current'), duration = root.querySelector('.audio-duration');
 const session = 'mediaSession' in navigator ? navigator.mediaSession : null;
 let cleaned = false;
 const updatePosition = () => {
  current.textContent = formatTime(audio.currentTime);
  duration.textContent = formatTime(audio.duration);
  const valid = Number.isFinite(audio.duration) && audio.duration > 0;
  range.disabled = !valid;
  range.max = valid ? audio.duration : 0;
  range.value = valid ? Math.min(audio.currentTime, audio.duration) : 0;
  if (session && valid && session.setPositionState) { try { session.setPositionState({ duration: audio.duration, playbackRate: audio.playbackRate, position: Math.min(Math.max(audio.currentTime, 0), audio.duration) }); } catch {} }
 };
 const syncPlayback = () => {
  const playing = !audio.paused && !audio.ended;
  play.setAttribute('aria-label', playing ? '暫停' : '播放');
  play.firstElementChild.textContent = playing ? '❚❚' : '▶';
  if (session) { try { session.playbackState = playing ? 'playing' : 'paused'; } catch {} }
 };
 const seek = value => { if (Number.isFinite(audio.duration) && audio.duration > 0 && Number.isFinite(value)) audio.currentTime = Math.max(0, Math.min(value, audio.duration)); };
 const start = () => { const result = audio.play(); if (result?.catch) result.catch(() => syncPlayback()); };
 audio.addEventListener('loadedmetadata', () => { const saved = storage.get(`audio:${chapter.id}`, 0); if (saved > 0 && saved < audio.duration) audio.currentTime = saved; updatePosition(); });
 audio.addEventListener('timeupdate', () => { storage.set(`audio:${chapter.id}`, audio.currentTime); updatePosition(); });
 audio.addEventListener('durationchange', updatePosition);
 audio.addEventListener('play', syncPlayback);
 audio.addEventListener('pause', syncPlayback);
 audio.addEventListener('ended', () => { storage.set(`audio:${chapter.id}`, 0); syncPlayback(); });
 play.addEventListener('click', () => { if (audio.paused) start(); else audio.pause(); });
 range.addEventListener('input', () => seek(Number(range.value)));
 root.querySelector('select').addEventListener('change', event => { audio.playbackRate = Number(event.target.value); updatePosition(); });
 if (session) {
  try {
   const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
   const ctx = canvas.getContext('2d'); ctx.fillStyle = '#293c36'; ctx.fillRect(0, 0, 512, 512); ctx.fillStyle = '#d9e5d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 180px sans-serif'; ctx.fillText(chapter.id === 'demo' ? '示例' : chapter.id, 256, 256);
   session.metadata = new MediaMetadata({ title, artist: '血液學期末考', album: '語音複習', artwork: [{ src: canvas.toDataURL('image/png'), sizes: '512x512', type: 'image/png' }] });
  } catch { try { session.metadata = new MediaMetadata({ title, artist: '血液學期末考', album: '語音複習' }); } catch {} }
  const handlers = { play: start, pause: () => audio.pause(), seekto: details => seek(details.seekTime), seekbackward: () => seek(audio.currentTime - 15), seekforward: () => seek(audio.currentTime + 15), previoustrack: previous ? () => { location.hash = `#/audio/${encodeURIComponent(previous.id)}`; } : null, nexttrack: next ? () => { location.hash = `#/audio/${encodeURIComponent(next.id)}`; } : null };
  for (const action of actions) { try { const handler = handlers[action]; session.setActionHandler(action, handler ? details => { try { handler(details); } catch {} } : null); } catch {} }
  syncPlayback();
 }
 const observer = new MutationObserver(() => { if (!root.isConnected) cleanup(); });
 const cleanup = () => {
  if (cleaned) return; cleaned = true; observer.disconnect(); window.removeEventListener('hashchange', cleanup); audio.pause();
  if (session) { for (const action of actions) { try { session.setActionHandler(action, null); } catch {} } try { session.playbackState = 'none'; session.metadata = null; } catch {} }
  if (activeCleanup === cleanup) activeCleanup = null;
 };
 activeCleanup = cleanup;
 observer.observe(document.body, { childList: true, subtree: true });
 window.addEventListener('hashchange', cleanup);
 audio.src = src;
}
