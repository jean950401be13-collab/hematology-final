// 將內容中的常見 LaTeX 記法轉成可閱讀的純文字。
export function cleanLatex(value) {
  return String(value ?? '')
    .replace(/\\(?:\(|\)|\[|\])/g, '')
    .replace(/\$/g, '')
    .replace(/\\(?:sim|approx)\b/g, '～')
    .replace(/\\times\b/g, '×').replace(/\\rightarrow\b/g, '→')
    .replace(/\\geq?\b/g, '≥').replace(/\\leq?\b/g, '≤')
    .replace(/\\mu\b/g, 'μ')
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(/[_^]\s*\{([^{}]*)\}/g, '$1').replace(/[_^]\s*([^\s])/g, '$1')
    .replace(/\\(?:text|mathrm|mathbf)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\[a-zA-Z]+/g, '').replace(/[{}]/g, '');
}
export function cleanData(value) {
  if (typeof value === 'string') return cleanLatex(value);
  if (Array.isArray(value)) return value.map(cleanData);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, cleanData(v)]));
  return value;
}
