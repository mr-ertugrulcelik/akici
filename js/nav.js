// Router URLs in one place, so the app can move from hash URLs to clean URLs by flipping one switch.
//
//   hash mode    (default, any static host incl. GitHub Pages):  /akici/#/words?st=learning
//   history mode (host rewrites unknown paths to index.html):    /words?st=learning
//
// The mode comes from <meta name="akici:router" content="hash|history"> and the app root from <base href>; both are
// written by tools/set_router.py. Views never build "#/…" strings themselves: they use href() for links and
// navigate()/back() to move. A "path" is always the part after the app root, e.g. "words?st=learning" or "word/12".

export const MODE = document.querySelector('meta[name="akici:router"]')?.content === 'history' ? 'history' : 'hash';
/** App root path, e.g. "/akici/" or "/". */
export const ROOT = new URL('.', document.baseURI).pathname;

const EVT = 'akici:route';

/** URL for an in-app link to `path`. */
export const href = (path = 'home') => (MODE === 'hash' ? '#/' : ROOT) + path;

/** Current path ("" on the start page). */
export function currentPath() {
  if (MODE === 'hash') return location.hash.replace(/^#\/?/, '');
  let p = location.pathname.startsWith(ROOT) ? location.pathname.slice(ROOT.length) : location.pathname.replace(/^\//, '');
  p = p.replace(/^index\.html$/, '').replace(/\/+$/, '');
  return p + location.search;
}
/** First segment of the current path ("home" for the start page). */
export const routeName = () => currentPath().split(/[/?]/)[0] || 'home';

// ---- in-app history index, so back buttons never leave the app after a deep link ----
let navIdx = history.state?.akiciNav ?? 0, replacing = false;
if (history.state?.akiciNav == null) history.replaceState({ ...(history.state || {}), akiciNav: navIdx }, '');
function emit() { dispatchEvent(new Event(EVT)); }
function onBrowserNav() {
  if (history.state?.akiciNav != null) navIdx = history.state.akiciNav;
  else { navIdx = replacing ? navIdx : navIdx + 1; history.replaceState({ akiciNav: navIdx }, ''); }
  replacing = false;
  emit();
}

/** Move to `path`. replace: true swaps the current history entry instead of adding one. */
export function navigate(path, { replace = false } = {}) {
  if (MODE === 'hash') {
    replacing = replace;
    if (location.hash === '#/' + path) { replacing = false; emit(); } // same URL: no hashchange, just re-render
    else if (replace) location.replace('#/' + path);
    else location.hash = '#/' + path;
    return;
  }
  if (!replace) navIdx += 1;
  history[replace ? 'replaceState' : 'pushState']({ akiciNav: navIdx }, '', ROOT + path);
  emit();
}

/** Fix the address bar (route guards, bad links) without rendering again. */
export function redirect(path) { history.replaceState(history.state, '', href(path)); }

/** Back inside the app if there is an in-app page behind us, otherwise open `fallback`. */
export function back(fallback = 'home') {
  if (navIdx > 0) history.back(); else navigate(fallback, { replace: true });
}

/** Call fn on every route change (links, back/forward, navigate). Returns an unsubscribe function. */
export function onRoute(fn, opts) {
  addEventListener(EVT, fn, opts);
  return () => removeEventListener(EVT, fn, opts);
}

if (MODE === 'hash') {
  addEventListener('hashchange', onBrowserNav);
} else {
  addEventListener('popstate', onBrowserNav);
  // Old "#/…" links (bookmarks, notifications, installed-app shortcuts from the hash era) become clean URLs.
  if (location.hash.startsWith('#/')) history.replaceState(history.state, '', ROOT + location.hash.slice(2));
  // Same-app links navigate without a page load.
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || !u.pathname.startsWith(ROOT) || /\.[a-z0-9]+$/i.test(u.pathname)) return;
    e.preventDefault();
    navigate(u.pathname.slice(ROOT.length) + u.search);
  });
}
