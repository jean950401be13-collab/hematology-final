import assert from 'node:assert/strict';
import { cleanLatex, cleanData } from '../js/latex.js';
assert.equal(cleanLatex('$1.080 \\sim 1.110$'), '1.080 ～ 1.110');
assert.equal(cleanLatex('$2 \\times 3 \\rightarrow 6$'), '2 × 3 → 6');
assert.equal(cleanLatex('$x \\geq 1, y \\leq 2, \\mu$'), 'x ≥ 1, y ≤ 2, μ');
assert.equal(cleanLatex('$x_{12} + y^2$'), 'x12 + y2');
assert.deepEqual(cleanData({questions:[{question:'$1 \\sim 2$', isCorrect:true}]}), {questions:[{question:'1 ～ 2', isCorrect:true}]});
console.log('LaTeX 轉換測試通過');
