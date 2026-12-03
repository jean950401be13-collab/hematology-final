export function route() { return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent); }
export function startRouter(render) { window.addEventListener('hashchange', render); render(); }
