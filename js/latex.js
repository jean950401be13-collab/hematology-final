// 將內容中的常見 LaTeX 記法轉成可閱讀的純文字。
export function cleanLatex(value) {
  return String(value ?? '')
    .replace(/\\(?:\(|\)|\[|\])/g, '')
    .replace(/\$/g, '')
    .replace(/\\(?:sim|approx)\b/g, '～')
    .replace(/\\times\b/g, '×').replace(/\\rightarrow\b/g, '→')
    .replace(/\\geq?\b/g, '≥').replace(/\\leq?\b/g, '≤')
    .replace(/\\(alpha|beta|gamma|delta|epsilon|varepsilon|kappa|lambda|sigma|theta|mu)\b/g, (_, name) => ({alpha:'α', beta:'β', gamma:'γ', delta:'δ', epsilon:'ε', varepsilon:'ε', kappa:'κ', lambda:'λ', sigma:'σ', theta:'θ', mu:'μ'}[name]))
    .replace(/\\%/g, '%')
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(/_{2,}|[_^]\s*(?:\{([^{}]*)\}|(?!_{2})([^\s]))/g, (match, braced, single) => braced ?? single ?? match)
    .replace(/\\(?:text|mathrm|mathbf)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\[a-zA-Z]+/g, '').replace(/[{}]/g, '');
}
export function cleanData(value) {
  if (typeof value === 'string') return value.startsWith('data:') ? value : cleanLatex(value);
  if (Array.isArray(value)) return value.map(cleanData);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, k === 'image' ? v : cleanData(v)]));
  return value;
}
