import { subjectStorage } from './storage.js';
import { cleanLatex } from './latex.js';
import { formatChapterLabel, subjectRoute } from './subjects.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text = s => esc(cleanLatex(s).replace(/\s*～\s*/g, '～'));

export function renderQuiz(root, chapter, data, wrongOnly = false, options = {}) {
  const store = subjectStorage(options.subjectId || 'hematology');
  const all = data.questions || [];
  const wrong = store.get('wrong', {});
  let sequence = all.map((_, i) => i).filter(i => !wrongOnly || wrong[`${chapter.id}:${i}`]);
  let answers = {}, position = 0, hintOpen = false, reviewing = false, filter = 'wrong', menuOpen = false;
  const labels = { correct: '答對', wrong: '答錯', skipped: '跳過' };
  const multiple = q => q.type === 'multiple' || (q.options || []).filter(o => o.isCorrect).length > 1;
  const normalize = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();
  const state = i => answers[i]?.graded ? (answers[i].correct ? 'correct' : 'wrong') : 'skipped';
  function grade(i, correct) {
    const q = all[i], answer = answers[i];
    answer.graded = true;
    answer.correct = correct ?? q.options.every((o, j) => !!o.isCorrect === answer.selected.includes(j));
    const stats = store.get(`quiz:${chapter.id}`, {});
    stats[i] = answer.correct;
    store.set(`quiz:${chapter.id}`, stats);
    const savedWrong = store.get('wrong', {});
    if (answer.correct) delete savedWrong[`${chapter.id}:${i}`];
    else savedWrong[`${chapter.id}:${i}`] = { chapterId: chapter.id, index: i };
    store.set('wrong', savedWrong);
    hintOpen = false;
  }
  function showQuestion() {
    const i = sequence[position], q = all[i], answer = answers[i] || { selected: [], graded: false };
    const isMultiple = multiple(q), choice = q.type !== 'fill' && q.type !== 'short';
    const figure = typeof q.figure?.image === 'string' && q.figure.image.startsWith('data:image/') ? `<figure class="nlm-figure"><img src="${esc(q.figure.image)}" alt="${text(q.figure.alt || '')}">${q.figure.source ? `<figcaption>${text(q.figure.source)}</figcaption>` : ''}</figure>` : '';
    const response = choice ? `<div class="nlm-options">${q.options.map((o, j) => {

      const picked = answer.selected.includes(j);
      let kind = '', label = '';
      if (answer.graded) {
        if (o.isCorrect) { kind = ' correct'; label = picked ? '答對了！' : '正確答案'; }
        else if (picked) { kind = ' incorrect'; label = '答錯了'; }
        else kind = ' muted';
      }
      return `<button type="button" class="nlm-option${kind}" data-option="${j}" ${answer.graded || reviewing ? 'disabled' : ''} ${isMultiple && !answer.graded ? `aria-pressed="${picked}"` : ''}><span class="nlm-option-line">${isMultiple && !answer.graded ? `<span class="nlm-check" aria-hidden="true">${picked ? '✓' : ''}</span>` : ''}<span>${String.fromCharCode(65 + j)}.</span><span>${text(o.text)}</span></span>${label ? `<span class="nlm-result">${kind === ' correct' ? '✓' : '×'} <strong>${label}</strong></span>` : ''}${answer.graded && o.rationale ? `<span class="nlm-rationale">${text(o.rationale)}</span>` : ''}</button>`;
    }).join('')}</div>` : `<div class="nlm-response"><label for="quiz-response">${q.type === 'fill' ? '你的答案' : '你的回答'}</label>${q.type === 'fill' ? `<input id="quiz-response" value="${esc(answer.value || '')}" ${answer.graded || reviewing ? 'disabled' : ''}>` : `<textarea id="quiz-response" rows="4" ${answer.revealed || reviewing ? 'disabled' : ''}>${esc(answer.value || '')}</textarea>`}${!reviewing && !answer.graded && !answer.revealed ? `<button type="button" class="nlm-pill next" data-action="submit">${q.type === 'fill' ? '送出' : '看參考答案'}</button>` : ''}${answer.graded && q.type === 'fill' ? `<div class="nlm-feedback ${answer.correct ? 'correct' : 'incorrect'}"><strong>${answer.correct ? '答對了！' : '答錯了'}</strong><p>正確答案：${text(q.answer)}</p>${q.rationale ? `<p>${text(q.rationale)}</p>` : ''}</div>` : ''}${q.type === 'short' && answer.revealed ? `<div class="nlm-feedback"><strong>參考答案</strong><p>${text(q.modelAnswer)}</p>${q.keyPoints?.length ? `<strong>重點</strong><ul>${q.keyPoints.map(point => `<li>${text(point)}</li>`).join('')}</ul>` : ''}${q.rationale ? `<p>${text(q.rationale)}</p>` : ''}</div>${answer.graded ? `<p class="nlm-self-result">${answer.correct ? '自評：答對' : '自評：答錯'}</p>` : !reviewing ? '<div class="nlm-self-grade"><button type="button" class="nlm-pill outline" data-action="correct">我答對了</button><button type="button" class="nlm-pill outline" data-action="wrong">我答錯了</button></div>' : ''}` : ''}</div>`;
    root.innerHTML = `<div class="nlm-quiz"><div class="nlm-progress">${position + 1}/${sequence.length}</div>${q.unverified ? '<div class="nlm-unverified">待核對：解析尚未完全對上簡報</div>' : ''}<h2 class="nlm-question">${text(q.question)}</h2>${figure}${response}<div class="nlm-actions"><div>${!answer.graded && !reviewing && q.hint ? `<button type="button" class="nlm-pill nlm-hint-button ${hintOpen ? 'open' : ''}" data-action="hint" aria-expanded="${hintOpen}">提示 <span>${hintOpen ? '⌃' : '⌄'}</span></button>` : ''}${reviewing ? '<button type="button" class="nlm-pill outline" data-action="score">回分數頁</button>' : ''}</div><div class="nlm-nav">${position ? '<button type="button" class="nlm-pill outline" data-action="back">返回</button>' : ''}<button type="button" class="nlm-pill next" data-action="next">繼續</button></div></div>${hintOpen && !answer.graded && !reviewing && q.hint ? `<div class="nlm-hint"><span aria-hidden="true">💡</span><span>${text(q.hint)}</span></div>` : ''}</div>`;
    root.querySelector('#quiz-response')?.addEventListener('input', event => { answers[i] ||= { selected: [], graded: false }; answers[i].value = event.target.value; });
    root.querySelector('[data-action="submit"]')?.addEventListener('click', () => {
      answers[i] ||= { selected: [], graded: false, value: '' };
      if (q.type === 'fill') grade(i, [q.answer, ...(q.acceptableAnswers || [])].some(value => normalize(value) === normalize(answers[i].value)));
      else answers[i].revealed = true;
      showQuestion();
    });
    for (const action of ['correct', 'wrong']) root.querySelector(`[data-action="${action}"]`)?.addEventListener('click', () => { grade(i, action === 'correct'); showQuestion(); });
    root.querySelectorAll('[data-option]').forEach(button => button.addEventListener('click', () => {
      const j = Number(button.dataset.option);
      answers[i] ||= { selected: [], graded: false };
      if (isMultiple) {
        const selected = answers[i].selected;
        answers[i].selected = selected.includes(j) ? selected.filter(x => x !== j) : [...selected, j];
      } else { answers[i].selected = [j]; grade(i); }
      showQuestion();
    }));
    root.querySelector('[data-action="hint"]')?.addEventListener('click', () => { hintOpen = !hintOpen; showQuestion(); });
    root.querySelector('[data-action="back"]')?.addEventListener('click', () => { position--; hintOpen = false; showQuestion(); });
    root.querySelector('[data-action="score"]')?.addEventListener('click', showScore);
    root.querySelector('[data-action="next"]').addEventListener('click', () => {
      if (!reviewing && isMultiple && !answer.graded && answer.selected.length) { grade(i); showQuestion(); return; }
      hintOpen = false;
      if (position < sequence.length - 1) { position++; showQuestion(); }
      else showScore();
    });
  }
  function showScore() {
    reviewing = false; hintOpen = false;
    const counts = { correct: 0, wrong: 0, skipped: 0 };
    sequence.forEach(i => counts[state(i)]++);
    const total = sequence.length;
    root.innerHTML = `<div class="nlm-quiz nlm-score-wrap"><section class="nlm-score"><div class="nlm-score-top"><div><div class="nlm-score-title">你的分數</div><div class="nlm-score-number">${counts.correct}/${total} <span>(${Math.round(counts.correct / total * 100)}%)</span></div></div><button type="button" class="nlm-pill outline" data-action="review">查看</button></div><div class="nlm-bar" aria-label="答對 ${counts.correct}，答錯 ${counts.wrong}，跳過 ${counts.skipped}"><span class="bar-correct" style="width:${counts.correct / total * 100}%"></span><span class="bar-wrong" style="width:${counts.wrong / total * 100}%"></span><span class="bar-skipped" style="width:${counts.skipped / total * 100}%"></span></div><div class="nlm-legend">${Object.keys(labels).map(key => `<button type="button" class="nlm-legend-item ${filter === key ? 'selected' : ''}" data-filter="${key}" aria-pressed="${filter === key}"><span class="nlm-dot ${key}"></span>${labels[key]} (${counts[key]})</button>`).join('')}</div><div class="nlm-score-list"><strong>${labels[filter]} (${counts[filter]})</strong><ol>${sequence.filter(i => state(i) === filter).map(i => `<li value="${i + 1}">${all[i].unverified ? '<span class="nlm-unverified compact">待核對</span> ' : ''}${text(all[i].question)}</li>`).join('')}</ol></div></section><div class="nlm-retake"><span>再試一次</span><div class="nlm-menu-wrap"><button type="button" class="nlm-pill outline" data-action="menu" aria-expanded="${menuOpen}">再測一次 ${menuOpen ? '⌃' : '⌄'}</button>${menuOpen ? `<div class="nlm-menu"><button type="button" data-action="retry-wrong" ${counts.wrong ? '' : 'disabled'}>重新挑戰答錯的問題</button><button type="button" data-action="retry">再測一次</button></div>` : ''}</div></div></div>`;
    root.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => { filter = button.dataset.filter; showScore(); }));
    root.querySelector('[data-action="review"]').addEventListener('click', () => { reviewing = true; position = 0; menuOpen = false; showQuestion(); });
    root.querySelector('[data-action="menu"]').addEventListener('click', () => { menuOpen = !menuOpen; showScore(); });
    root.querySelector('[data-action="retry"]')?.addEventListener('click', () => restart(sequence));
    root.querySelector('[data-action="retry-wrong"]')?.addEventListener('click', () => restart(sequence.filter(i => state(i) === 'wrong')));
  }
  function restart(nextSequence) {
    if (!nextSequence.length) return;
    sequence = [...nextSequence]; answers = {}; position = 0; hintOpen = false; reviewing = false; menuOpen = false; filter = 'wrong'; showQuestion();
  }
  if (sequence.length) showQuestion();
  else root.innerHTML = '<div class="empty">目前沒有錯題，繼續保持！</div>';
}
export function renderWrongBook(root, chapters, options = {}) {
  const subjectId = options.subjectId || 'hematology';
  const store = subjectStorage(subjectId);
  const wrong = store.get('wrong', {});
  const chapterIds = new Set(chapters.map(c => c.id));
  const ids = [...new Set(Object.values(wrong).map(x => x.chapterId))].filter(x => chapterIds.has(x));
  root.innerHTML = `<div class="section-head"><div><span class="eyebrow">YOUR COLLECTION</span><h2>錯題本</h2><p>回顧做錯的題目，再試一次。</p></div></div><label class="filter">依堂次篩選 <select><option value="all">全部堂次</option>${chapters.map(c => `<option value="${esc(c.id)}">${esc(formatChapterLabel(c, subjectId))}</option>`).join('')}</select></label><div class="wrong-list"></div>`;
  const list = root.querySelector('.wrong-list');
  function update() { const id = root.querySelector('select').value; const filtered = ids.filter(x => id === 'all' || x === id); list.innerHTML = filtered.length ? filtered.map(x => { const c = chapters.find(ch => ch.id === x); if (!c) return ''; const count = Object.values(wrong).filter(w => w.chapterId === x).length; return `<a class="wrong-item" href="${subjectRoute(subjectId, 'quiz', x, 'wrong')}"><span><strong>${esc(formatChapterLabel(c, subjectId))}</strong><small>${count} 題待複習</small></span><span>重做錯題 →</span></a>`; }).join('') : '<div class="empty">這裡還沒有錯題。</div>'; }
  root.querySelector('select').addEventListener('change', update); update();
}
