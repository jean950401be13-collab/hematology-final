import { subjectStorage } from './storage.js';
import { cleanLatex } from './latex.js';
import { quizletEmbedHtml, quizletEmbedUrlFor, isAllowedQuizletEmbedUrl } from './quizlet-embed.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }
function markdown(text) { let inList = false, html = ''; for (const line of text.split(/\r?\n/)) { const item = line.match(/^\s*[-*]\s+(.+)/); if (!item && inList) { html += '</ul>'; inList = false; } if (item) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inline(item[1])}</li>`; } else if (/^#{1,3}\s/.test(line)) { const n = line.match(/^#+/)[0].length + 2; html += `<h${n}>${inline(line.replace(/^#+\s*/,''))}</h${n}>`; } else if (line.trim()) html += `<p>${inline(line)}</p>`; } return html + (inList ? '</ul>' : ''); }
export function cardText(s) { return esc(cleanLatex(s)).replace(/\r\n?|\n/g, '<br>'); }
export function cardFigureHtml(figure) {
 if (typeof figure?.image !== 'string' || !figure.image.startsWith('data:image/')) return '';
 return `<figure class="nlm-figure"><img src="${esc(figure.image)}" alt="${esc(cleanLatex(figure.alt || ''))}">${figure.source ? `<figcaption>${esc(cleanLatex(figure.source))}</figcaption>` : ''}</figure>`;
}
function sideText(card, flipped) { return flipped ? (card.back ?? card.answer ?? card.definition) : (card.front ?? card.question ?? card.term); }
export function renderCards(root, chapter, data, summary, options = {}) {
  const subjectId = options.subjectId || 'hematology';
  const store = subjectStorage(subjectId);
  data = data || {}; const cards = data.cards || []; let i = 0, flipped = false; const marks = store.get(`cards:${chapter.id}`, {});
  const enabled = options.quizletEmbedEnabled === true;
  // Drive JSON 的 quizletEmbed（需通過網址檢查）優先，否則用血液學堂次對照表；兩者都只在 enabled 時才會輸出 iframe。
  const embedUrl = enabled ? (isAllowedQuizletEmbedUrl(data.quizletEmbed) ? data.quizletEmbed : (subjectId === 'hematology' ? quizletEmbedUrlFor(chapter.id) : '')) : '';
  const embed = quizletEmbedHtml(embedUrl, options);
  const embedOnly = !cards.length && !!embed;
  const summaryHtml = String(summary || '').trim() ? `<div class="section-head"><div><span class="eyebrow">STUDY NOTES</span><h2>重點摘要</h2><p>先整理重點，再用卡片檢視記憶。</p></div></div><section class="summary">${markdown(summary)}</section>` : '';
  const flashHtml = embedOnly ? '' : `<div class="section-head cards-heading"><div><span class="eyebrow">FLASHCARDS</span><h2>學習卡</h2><p>點擊卡片翻面，檢查自己的記憶。</p></div><span class="card-count"></span></div><div class="card-area"></div>`;
  root.innerHTML = `${summaryHtml}${flashHtml}${embed}`;
  if (embedOnly) return;
  const area = root.querySelector('.card-area');
  function draw() { if (!cards.length) { area.innerHTML = '<div class="empty">目前沒有學習卡。</div>'; return; } const card = cards[i]; root.querySelector('.card-count').textContent = `${String(i+1).padStart(2,'0')} / ${String(cards.length).padStart(2,'0')}`; area.innerHTML = `${card.unverified ? '<div class="nlm-unverified">待核對：解析尚未完全對上簡報</div>' : ''}${(card.figure?.side ?? 'front') === (flipped ? 'back' : 'front') ? cardFigureHtml(card.figure) : ''}<button class="flashcard" aria-label="翻轉卡片"><span class="card-face">${flipped ? '背面 / ANSWER' : '正面 / QUESTION'}</span><strong>${cardText(sideText(card, flipped))}</strong><span class="flip-hint">↻ &nbsp; 點擊翻面</span></button><div class="mark-row"><span>這張卡片的熟悉度</span><div><button class="mark ${marks[i] === 'unfamiliar' ? 'selected' : ''}" data-mark="unfamiliar">不熟</button><button class="mark ${marks[i] === 'known' ? 'selected' : ''}" data-mark="known">會了 ✓</button></div></div><div class="card-nav"><button class="secondary prev" ${i === 0 ? 'disabled' : ''}>← 上一張</button><button class="secondary next" ${i === cards.length-1 ? 'disabled' : ''}>下一張 →</button></div>`; area.querySelector('.flashcard').onclick = () => { flipped = !flipped; draw(); }; area.querySelector('.prev').onclick = () => { i--; flipped = false; draw(); }; area.querySelector('.next').onclick = () => { i++; flipped = false; draw(); }; area.querySelectorAll('.mark').forEach(b => b.onclick = () => { marks[i] = b.dataset.mark; store.set(`cards:${chapter.id}`, marks); draw(); }); }
  draw();
}
