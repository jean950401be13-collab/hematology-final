import assert from 'node:assert/strict';
import { renderQuiz } from '../js/quiz.js';
const store = new Map(); globalThis.localStorage = {getItem:k => store.get(k) ?? null, setItem:(k,v) => store.set(k,v)};
class Root {
 set innerHTML(value) { this.html = value; this.elements = new Map(); for (const m of value.matchAll(/<(button|input|textarea)\b([^>]*)>/g)) { const attrs=m[2], action=/data-action="([^"]+)"/.exec(attrs)?.[1], option=/data-option="([^"]+)"/.exec(attrs)?.[1], filter=/data-filter="([^"]+)"/.exec(attrs)?.[1]; const key=action ? `[data-action="${action}"]` : option !== undefined ? `[data-option="${option}"]` : filter ? `[data-filter="${filter}"]` : attrs.includes('id="quiz-response"') ? '#quiz-response' : null; if(key) this.elements.set(key, {dataset:{option,filter}, addEventListener(type,fn){this[type]=fn}, click(){this.click?.call(this)}}); } }
 get innerHTML(){return this.html}
 querySelector(s){return this.elements.get(s) || null}
 querySelectorAll(s){return [...this.elements.entries()].filter(([k]) => s==='[data-option]' ? k.startsWith('[data-option=') : s==='[data-filter]' && k.startsWith('[data-filter=')).map(([,v])=>v)}
}
const action=(root,name)=>root.querySelector(`[data-action="${name}"]`).click();
const fill={type:'fill',question:'題目',answer:'c-MPL',acceptableAnswers:['MPL'],rationale:'解析',unverified:true};
let root=new Root(); renderQuiz(root,{id:'10'},{questions:[fill]});
root.querySelector('#quiz-response').input({target:{value:'  Ｃ－ｍｐｌ  '}}); action(root,'submit'); assert.match(root.html,/答對了/); assert.match(root.html,/正確答案：c-MPL/); action(root,'next'); assert.match(root.html,/1\/1/); action(root,'review'); assert.match(root.html,/待核對/); assert.match(root.html,/正確答案/);
root=new Root(); renderQuiz(root,{id:'10'},{questions:[{...fill, answer:'no',acceptableAnswers:[]}]}); root.querySelector('#quiz-response').input({target:{value:'wrong'}}); action(root,'submit'); assert.match(root.html,/答錯了/); assert.ok(JSON.parse(store.get('hematology-final:wrong'))['10:0']);
const short={type:'short',question:'問',modelAnswer:'參考',keyPoints:['重點一'],rationale:'解析'};
root=new Root(); renderQuiz(root,{id:'11'},{questions:[short]}); action(root,'submit'); assert.match(root.html,/參考答案/); assert.match(root.html,/重點一/); action(root,'wrong'); assert.ok(JSON.parse(store.get('hematology-final:wrong'))['11:0']); action(root,'next'); assert.match(root.html,/答錯 \(1\)/); action(root,'menu'); action(root,'retry-wrong'); assert.match(root.html,/看參考答案/);
root=new Root(); renderQuiz(root,{id:'12'},{questions:[short]}); action(root,'submit'); action(root,'next'); assert.match(root.html,/跳過 \(1\)/);
root=new Root(); renderQuiz(root,{id:'13'},{questions:[{...fill,figure:{image:'https://evil.test/x',alt:'x'}}]}); assert.doesNotMatch(root.html,/<img/);
root=new Root(); renderQuiz(root,{id:'13'},{questions:[{...fill,figure:{image:'data:image/png;base64,abc',alt:'<x>',source:'來源'}}]}); assert.match(root.html,/src="data:image\/png/); assert.match(root.html,/&lt;x&gt;/);
console.log('quiz tests passed');
