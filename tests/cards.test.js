import assert from 'node:assert/strict';
import { renderCards, cardFigureHtml, cardText } from '../js/cards.js';
import { isAllowedQuizletEmbedUrl, quizletEmbedHtml, QUIZLET_EMBED_ENABLED, QUIZLET_FLASHCARD_EMBEDS, quizletEmbedUrlFor } from '../js/quizlet-embed.js';

const store = new Map();
globalThis.localStorage = {getItem:k => store.get(k) ?? null, setItem:(k,v) => store.set(k,v)};

class Node {
 constructor() { this.html = ''; this.textContent = ''; this.nodes = new Map(); this.onclick = null; this.dataset = {}; }
 set innerHTML(value) {
  this.html = value;
  this.nodes = new Map();
  const count = new Node();
  this.nodes.set('.card-count', count);
  if (value.includes('class="card-area"')) {
   const area = new Node();
   const inner = /<div class="card-area">([\s\S]*?)<\/div>/.exec(value);
   if (inner) area.innerHTML = inner[1];
   this.nodes.set('.card-area', area);
  }
  if (value.includes('class="flashcard"')) this.nodes.set('.flashcard', new Node());
  if (/\bprev\b/.test(value)) this.nodes.set('.prev', new Node());
  if (/\bnext\b/.test(value)) this.nodes.set('.next', new Node());
  const marks = [...value.matchAll(/class="mark[^"]*" data-mark="([^"]+)"/g)].map(m => { const n = new Node(); n.dataset = {mark:m[1]}; return n; });
  this.nodes.set('.mark', marks);
 }
 get innerHTML() { return this.html; }
 querySelector(sel) { return this.nodes.get(sel) || null; }
 querySelectorAll(sel) { const v = this.nodes.get(sel); return Array.isArray(v) ? v : v ? [v] : []; }
}

assert.equal(QUIZLET_EMBED_ENABLED, false);
assert.equal(isAllowedQuizletEmbedUrl('https://quizlet.com/123456/embed'), true);
assert.equal(isAllowedQuizletEmbedUrl('https://www.quizlet.com/tw/123456/example-title/embed?i=abc'), true);
assert.equal(isAllowedQuizletEmbedUrl('http://quizlet.com/123456/embed'), false);
assert.equal(isAllowedQuizletEmbedUrl('https://quizlet.com.evil.test/embed'), false);
assert.equal(isAllowedQuizletEmbedUrl('https://example.com/embed'), false);
assert.equal(isAllowedQuizletEmbedUrl('https://quizlet.com/123456/flashcards'), false);
assert.equal(isAllowedQuizletEmbedUrl('https://user:pass@quizlet.com/123/embed'), false);
assert.equal(quizletEmbedHtml('https://quizlet.com/123/embed'), '');
assert.match(quizletEmbedHtml('https://quizlet.com/123/embed', {quizletEmbedEnabled:true}), /iframe src="https:\/\/quizlet.com\/123\/embed"/);
assert.equal(quizletEmbedHtml('https://evil.test/embed', {quizletEmbedEnabled:true}), '');

assert.equal(cardFigureHtml({image:'https://notebooklm.googleusercontent.com/x'}), '');
assert.match(cardFigureHtml({image:'data:image/png;base64,abc',alt:'<x>',source:'來源'}), /src="data:image\/png/);
assert.match(cardFigureHtml({image:'data:image/png;base64,abc',alt:'<x>'}), /&lt;x&gt;/);
assert.equal(cardText('見 $\\alpha$ 與 $\\beta$'), '見 α 與 β');
assert.match(cardText('第一行\n第二行'), /第一行<br>第二行/);

const example = {title:'示例（非課程內容）',cards:[
 {front:'正面 $\\alpha$',back:'背面 $\\beta$',unverified:true,figure:{image:'data:image/png;base64,abc',alt:'示意圖'}},
 {term:'詞',definition:'義'}
]};
let root = new Node();
renderCards(root, {id:'10'}, example, '摘要 **重點**');
assert.match(root.html, /重點摘要/);
assert.match(root.html, /學習卡/);
assert.doesNotMatch(root.html, /<iframe/);
assert.doesNotMatch(root.html, /quizlet-embed/);
const area = root.querySelector('.card-area');
assert.match(area.html, /待核對：解析尚未完全對上簡報/);
assert.match(area.html, /src="data:image\/png/);
assert.match(area.html, /正面 α/);
assert.match(area.html, /正面 \/ QUESTION/);
area.querySelector('.flashcard').onclick();
assert.match(root.querySelector('.card-area').html, /背面 β/);
assert.match(root.querySelector('.card-area').html, /背面 \/ ANSWER/);
root.querySelector('.card-area').querySelector('.next').onclick();
assert.match(root.querySelector('.card-area').html, /詞/);
assert.doesNotMatch(root.querySelector('.card-area').html, /待核對/);

root = new Node();
renderCards(root, {id:'11'}, {cards:[], quizletEmbed:'https://quizlet.com/999/embed'}, '');
assert.match(root.querySelector('.card-area').html, /目前沒有學習卡/);
assert.doesNotMatch(root.html, /<iframe/);

root = new Node();
renderCards(root, {id:'11'}, {cards:[{front:'A',back:'B'}], quizletEmbed:'https://quizlet.com/999/example/embed'}, '摘要', {quizletEmbedEnabled:true});
assert.match(root.html, /iframe src="https:\/\/quizlet.com\/999\/example\/embed"/);
assert.match(root.querySelector('.card-area').html, />A</);
assert.match(root.html, /Quizlet 學習卡/);

root = new Node();
renderCards(root, {id:'12'}, {cards:[{front:'A',back:'B',figure:{image:'https://evil.test/x.png'}}]}, '');
assert.doesNotMatch(root.querySelector('.card-area').html, /<img/);

root = new Node();
renderCards(root, {id:'13'}, {cards:[{front:'Q',back:'A',figure:{image:'data:image/jpeg;base64,abc',alt:'f',side:'back'}}]}, '');
assert.doesNotMatch(root.querySelector('.card-area').html, /<img/);
root.querySelector('.card-area').querySelector('.flashcard').onclick();
assert.match(root.querySelector('.card-area').html, /src="data:image\/jpeg/);

// 堂次對照表
assert.deepEqual(Object.keys(QUIZLET_FLASHCARD_EMBEDS), ['10','11','12','13','14']);
assert.ok(Object.isFrozen(QUIZLET_FLASHCARD_EMBEDS));
for (const id of Object.keys(QUIZLET_FLASHCARD_EMBEDS)) { assert.equal(isAllowedQuizletEmbedUrl(QUIZLET_FLASHCARD_EMBEDS[id]), true, id); assert.equal(quizletEmbedUrlFor(id), QUIZLET_FLASHCARD_EMBEDS[id]); }
for (const id of ['15','demo','9','16','','__proto__','constructor','toString', 10, undefined]) assert.equal(quizletEmbedUrlFor(id), '', String(id));
assert.equal(quizletEmbedUrlFor('10'), 'https://quizlet.com/1242839125/flashcards/embed?i=52pjre&x=1jj1');
assert.equal(quizletEmbedUrlFor('14'), 'https://quizlet.com/1242843897/flashcards/embed?i=52pjre&x=1jj1');

// 未登入（沒傳 quizletEmbedEnabled）：即使對照表有網址、Drive JSON 也有，都不能有 iframe
for (const id of ['10','11','12','13','14']) {
 for (const data of [undefined, {cards:[]}, {cards:[{front:'A',back:'B'}], quizletEmbed:QUIZLET_FLASHCARD_EMBEDS[id]}]) {
  for (const opts of [undefined, {}, {quizletEmbedEnabled:false}]) {
   root = new Node(); renderCards(root, {id}, data, '', opts);
   assert.doesNotMatch(root.html, /<iframe|quizlet/i, `signed-out L${id}`);
  }
 }
}
// 登入（app.js 傳 quizletEmbedEnabled:true）、Drive 沒有學習卡：只顯示 Quizlet iframe，不留空的卡片區
for (const id of ['10','11','12','13','14']) {
 root = new Node(); renderCards(root, {id}, undefined, '', {quizletEmbedEnabled:true});
 assert.ok(root.html.includes(`<iframe src="${QUIZLET_FLASHCARD_EMBEDS[id]}"`.replace(/&/g,'&amp;')), `signed-in L${id}`);
 assert.match(root.html, /sandbox="allow-scripts allow-same-origin allow-popups allow-forms"/);
 assert.match(root.html, /referrerpolicy="no-referrer"/);
 assert.doesNotMatch(root.html, /目前沒有學習卡|card-area|重點摘要/);
}
// 登入、L15 或 demo：沒有對照表網址 → 不嵌入，維持原本的空狀態
for (const id of ['15','demo']) { root = new Node(); renderCards(root, {id}, undefined, '', {quizletEmbedEnabled:true}); assert.doesNotMatch(root.html, /<iframe/); assert.match(root.querySelector('.card-area').html, /目前沒有學習卡/); }
// 登入、Drive 有學習卡：翻面卡與 iframe 都在；Drive 的 quizletEmbed 通過檢查時優先
root = new Node(); renderCards(root, {id:'10'}, {cards:[{front:'A',back:'B'}]}, '', {quizletEmbedEnabled:true});
assert.match(root.querySelector('.card-area').html, />A</); assert.ok(root.html.includes('1242839125'));
root = new Node(); renderCards(root, {id:'10'}, {cards:[{front:'A',back:'B'}], quizletEmbed:'https://quizlet.com/777/flashcards/embed'}, '', {quizletEmbedEnabled:true});
assert.ok(root.html.includes('/777/flashcards/embed') && !root.html.includes('1242839125'));
root = new Node(); renderCards(root, {id:'10'}, {cards:[{front:'A',back:'B'}], quizletEmbed:'https://evil.test/embed'}, '', {quizletEmbedEnabled:true});
assert.ok(root.html.includes('1242839125') && !root.html.includes('evil.test'));
// 全域旗標仍是關閉
assert.equal(QUIZLET_EMBED_ENABLED, false);
console.log('cards tests passed');
