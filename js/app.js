// Akıcı — app bootstrap & router
import * as store from './store.js';
import { loadWords } from './data.js';
import { Audio } from './audio.js';
import { icon, sfx, toast } from './ui.js';
import { initReminders } from './notify.js';
import './install.js'; // must listen for beforeinstallprompt from the start

const routes = {
  onboarding: () => import('./views/onboarding.js'),
  setup: () => import('./views/onboarding.js'),
  home: () => import('./views/home.js'),
  learn: () => import('./views/session.js'),
  review: () => import('./views/session.js'),
  words: () => import('./views/words.js'),
  word: () => import('./views/words.js'),
  grammar: () => import('./views/grammar.js'),
  unit: () => import('./views/grammar.js'),
  practice: () => import('./views/grammar.js'),
  profile: () => import('./views/profile.js'),
  settings: () => import('./views/profile.js'),
};
const TABBED = new Set(['home', 'words', 'word', 'grammar', 'unit', 'profile', 'settings']);
const app = document.getElementById('app');
const tabbar = document.getElementById('tabbar');
let cleanup = null, navSeq = 0;
// Views that can paint before data/words.json has arrived (first visit on a slow network). Until the words are
// loaded, clicks inside them are held and replayed once the data is there (see holdClicksUntil).
const EARLY = new Set(['onboarding']);
let wordsReady = null;

export function go(path) { if (location.hash !== '#/' + path) location.hash = '#/' + path; else route(); }

function parse() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const [name, ...rest] = path.split('/');
  return { name: name || 'home', params: rest, query: new URLSearchParams(qs || '') };
}

async function route() {
  const seq = ++navSeq;
  let { name, params, query } = parse();
  const st = store.S();
  if (!st.profile.onboarded && name !== 'onboarding') { name = 'onboarding'; history.replaceState(history.state, '', '#/onboarding'); }
  // Finished onboarding (e.g. back button after it): never show the welcome flow again over real progress.
  else if (st.profile.onboarded && name === 'onboarding') { name = 'home'; history.replaceState(history.state, '', '#/home'); }
  if (!routes[name]) { name = 'home'; history.replaceState(history.state, '', '#/home'); }
  Audio.stop();
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const tabbed = TABBED.has(name);
  tabbar.hidden = !tabbed;
  document.body.classList.toggle('no-tab', !tabbed);
  const tabName = { word: 'words', unit: 'grammar', settings: 'profile' }[name] || name;
  tabbar.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tabName));
  try {
    const modP = routes[name]();
    if (!EARLY.has(name)) await wordsReady;
    const mod = await modP;
    if (seq !== navSeq) return;
    app.innerHTML = '';
    const view = document.createElement('div'); view.className = 'screen';
    app.appendChild(view);
    cleanup = (await mod.render(view, { name, params, query, go })) || null;
    if (seq === navSeq) window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    if (seq !== navSeq) return;
    app.innerHTML = `<div class="empty"><div class="e">😕</div><h3>Bir şeyler ters gitti</h3><p>${navigator.onLine ? 'Sayfayı yenilemeyi dene.' : 'İnternet bağlantın yok gibi görünüyor. İlk açılışta içerik indirilmelidir.'}</p><button class="btn mt" onclick="location.reload()">Yenile</button></div>`;
  }
}

// State changed in another tab: re-render the current screen, except mid-lesson/practice (that tab's answers are
// saved on top of the fresh state when the lesson ends).
const NO_RERENDER = new Set(['learn', 'review', 'practice', 'onboarding', 'setup']);
addEventListener('akici:external-change', () => { applyTheme(); if (!NO_RERENDER.has(parse().name)) route(); });

export function applyTheme() {
  const t = store.S().settings.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

// The tab bar is not in the static HTML (crawlers and link previews would read it as page text).
const TABS = [['home', 'home', 'Bugün'], ['words', 'cards', 'Kelimeler'], ['grammar', 'book', 'Gramer'], ['profile', 'user', 'Profil']];
function setupTabbar() {
  tabbar.innerHTML = TABS.map(([tab, ic, label]) => `<a href="#/${tab}" data-tab="${tab}">${icon(ic)}<span>${label}</span></a>`).join('');
}

// Global delegated handlers: speak buttons + light click sound
document.addEventListener('click', (e) => {
  const sp = e.target.closest('[data-speak]');
  if (sp) { e.preventDefault(); Audio.speak(sp.dataset.speak, { el: sp, rate: sp.dataset.slow ? 0.6 : undefined }); }
});

const idle = (fn, timeout = 2000) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, 600));

// ---- Service worker: install after the first screen is up; apply updates only at a safe moment.
// An update is never activated under a running page by itself (no mixing of old and new modules). When a new
// version is waiting, it is activated as soon as the app goes to the background on a non-lesson screen, and the
// page reloads silently, so the next time the user looks at it they are on the new version.
const UNSAFE_FOR_UPDATE = new Set(['onboarding', 'learn', 'review', 'practice']);
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let sw;
  try { sw = navigator.serviceWorker; } catch (e) { return; } // sandboxed frames throw on access
  let waiting = null, requested = false, lastCheck = Date.now();
  const applyUpdate = () => {
    if (waiting && !requested && document.visibilityState === 'hidden' && !UNSAFE_FOR_UPDATE.has(parse().name)) {
      requested = true; waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  };
  sw.addEventListener('controllerchange', () => { if (requested) location.reload(); });
  sw.register('sw.js').then((reg) => {
    if (!reg) return;
    const track = (w) => {
      if (!w) return;
      const check = () => {
        if (w.state === 'installed' && sw.controller && waiting !== w) {
          waiting = w;
          toast('Yeni sürüm hazır — uygulamayı yeniden açınca yüklenecek.', 4000);
        }
      };
      check(); w.addEventListener('statechange', check);
    };
    track(reg.waiting); track(reg.installing);
    reg.addEventListener('updatefound', () => track(reg.installing));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') applyUpdate();
      else if (Date.now() - lastCheck > 3600e3) { lastCheck = Date.now(); reg.update().catch(() => {}); }
    });
  }).catch((e) => console.warn('SW', e));
}

const wordsFailed = (e) => {
  console.error(e);
  app.innerHTML = '<div class="empty"><div class="e">📡</div><h3>İçerik yüklenemedi</h3><p>İnternet bağlantını kontrol edip tekrar dene.</p><button class="btn mt" onclick="location.reload()">Tekrar dene</button></div>';
};

/** Hold clicks inside #app until promise settles, then replay them (in order) on their original targets. */
function holdClicksUntil(promise) {
  const held = [];
  const guard = (e) => {
    if (!e.isTrusted) return;
    const t = e.target.closest('button, a, label, [role=button], input[type=checkbox], input[type=radio]');
    if (!t) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!held.length) toast('Kelimeler yükleniyor, bir saniye…', 1500);
    held.push(t);
  };
  app.addEventListener('click', guard, true);
  promise.finally(() => {
    app.removeEventListener('click', guard, true);
    if (held.length) document.getElementById('toast').hidden = true;
    for (const t of held) if (t.isConnected) t.click();
  }).catch(() => {});
}

async function boot() {
  // Start the words download first (index.html already preloads it; this picks up that response).
  wordsReady = loadWords();
  wordsReady.catch(() => {});
  store.load();
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  setupTabbar();
  const s = store.S().settings;
  sfx.enabled = s.sfx;
  Audio.init(s);
  // Fetch + compile the first screen's module in parallel with the words download.
  const first = store.S().profile.onboarded ? (routes[parse().name] ? parse().name : 'home') : 'onboarding';
  routes[first]().catch(() => {});
  if (EARLY.has(first)) {
    // Paint right away; if the words are not there yet, interactions wait for them.
    let loaded = false;
    wordsReady.then(() => { loaded = true; }, wordsFailed);
    await Promise.resolve();
    if (!loaded) holdClicksUntil(wordsReady);
  } else {
    try { await wordsReady; } catch (e) { wordsFailed(e); return; }
  }
  addEventListener('hashchange', route);
  await route();
  const rec = store.recoveryInfo();
  if (rec) toast(rec.from === 'backup' ? `Kayıt okunamadı; ${rec.at} tarihli otomatik yedekten geri yüklendi.` : 'Kayıt okunamadı ve yedek bulunamadı. Yedek dosyan varsa Profil → Yedekten geri yükle.', 6000);
  try { initReminders(); } catch (e) { /* notifications unavailable */ }
  // Non-critical work after the first screen is painted.
  idle(() => {
    try { registerSW(); } catch (e) { /* no service worker here */ }
    // Warm the other screens' modules so the first visit to each tab doesn't wait for fetch + compile.
    idle(() => new Set(Object.values(routes)).forEach((load) => load().catch(() => {})), 4000);
  });
}
boot();
