// 將內容中的常見 LaTeX 記法轉成可閱讀的純文字。
export function cleanLatex(value) {
  return String(value ?? '')
    .replace(/\\(?:\(|\)|\[|\])/g, '')
    .replace(/\$/g, '')
    .replace(/\\(?:sim|approx)\b/g, '～')
    .replace(/\\times\b/g, '×').replace(/\\rightarrow\b/g, '→')
    .replace(/\\geq?\b/g, '≥').replace(/\\leq?\b/g, '≤')
    .replace(/\\(varepsilon|alpha|beta|gamma|delta|epsilon|zeta|eta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|theta|phi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega)\b/g, (_, name) => ({varepsilon:'ε', alpha:'α', beta:'β', gamma:'γ', delta:'δ', epsilon:'ε', zeta:'ζ', eta:'η', iota:'ι', kappa:'κ', lambda:'λ', mu:'μ', nu:'ν', xi:'ξ', pi:'π', rho:'ρ', sigma:'σ', tau:'τ', theta:'θ', phi:'φ', chi:'χ', psi:'ψ', omega:'ω', Gamma:'Γ', Delta:'Δ', Theta:'Θ', Lambda:'Λ', Xi:'Ξ', Pi:'Π', Sigma:'Σ', Phi:'Φ', Psi:'Ψ', Omega:'Ω'}[name]))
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
