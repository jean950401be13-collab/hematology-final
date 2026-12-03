// 全域預設仍是關閉；只有 app.js 確認已用允許帳號登入時，才會對單次繪製傳入 quizletEmbedEnabled:true。
export const QUIZLET_EMBED_ENABLED = false;

export function isAllowedQuizletEmbedUrl(url) {
 try {
  const parsed = new URL(String(url));
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (!['quizlet.com', 'www.quizlet.com'].includes(parsed.hostname)) return false;
  return /(?:^|\/)embed\/?$/.test(parsed.pathname);
 } catch { return false; }
}

// 這些是 Quizlet「嵌入 → 單詞卡」對話框複製來的公開組網址（堂次 10–14）。
// 此檔是公開程式，所以不能只靠這張表保護：iframe 只在 app.js 確認已用允許帳號登入時才會畫出（quizletEmbedEnabled）。
export const QUIZLET_FLASHCARD_EMBEDS = Object.freeze({
 '10': 'https://quizlet.com/1242839125/flashcards/embed?i=52pjre&x=1jj1',
 '11': 'https://quizlet.com/1242840681/flashcards/embed?i=52pjre&x=1jj1',
 '12': 'https://quizlet.com/1242842017/flashcards/embed?i=52pjre&x=1jj1',
 '13': 'https://quizlet.com/1242843448/flashcards/embed?i=52pjre&x=1jj1',
 '14': 'https://quizlet.com/1242843897/flashcards/embed?i=52pjre&x=1jj1'
});
export function quizletEmbedUrlFor(chapterId) {
 const url = typeof chapterId === 'string' && Object.hasOwn(QUIZLET_FLASHCARD_EMBEDS, chapterId) ? QUIZLET_FLASHCARD_EMBEDS[chapterId] : '';
 return isAllowedQuizletEmbedUrl(url) ? url : '';
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function quizletEmbedHtml(url, options = {}) {
 const enabled = options.quizletEmbedEnabled ?? options.enabled ?? QUIZLET_EMBED_ENABLED;
 if (!enabled || !isAllowedQuizletEmbedUrl(url)) return '';
 const src = new URL(String(url)).toString();
 return `<div class="quizlet-embed"><div class="section-head"><div><span class="eyebrow">QUIZLET</span><h2>Quizlet 學習卡</h2><p>同一組學習卡也可在 Quizlet 練習。</p></div></div><iframe src="${esc(src)}" title="Quizlet 學習卡" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" allow="fullscreen"></iframe></div>`;
}
