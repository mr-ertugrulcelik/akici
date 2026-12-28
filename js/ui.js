// Shared UI helpers: icons, escaping, pictures, toasts, confetti, sound effects, modals.

const P = {
  home: '<path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.8H9.2v5.8H5A1.5 1.5 0 0 1 3.5 19z"/>',
  cards: '<rect x="3.5" y="6.5" width="12.5" height="14" rx="2.5"/><path d="M8 3.5h10a2.5 2.5 0 0 1 2.5 2.5v11"/>',
  book: '<path d="M12 6.5c-1.8-1.6-4.6-2.3-8.5-2v14c3.9-.3 6.7.4 8.5 2 1.8-1.6 4.6-2.3 8.5-2v-14c-3.9-.3-6.7.4-8.5 2z"/><path d="M12 6.5v14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1.4-3.7 4.3-5.5 7.5-5.5s6.1 1.8 7.5 5.5"/>',
  flame: '<path d="M12 2.2c.8 3.6 5.8 5.6 5.8 11.6A5.8 5.8 0 0 1 6.2 13.8c0-2.9 1.6-4.7 2.8-5.8-.1 2 .9 3.3 2 3.4-.1-3.1-.7-5.8 1-9.2z" fill="currentColor" stroke="none"/><path d="M12 21.2a3 3 0 0 1-3-3c0-1.8 1.5-2.8 2.2-3.9.4 1.4 1.4 1.7 1.9 1.2.9 1 1.9 1.6 1.9 2.7a3 3 0 0 1-3 3z" fill="#fff" fill-opacity=".45" stroke="none"/>',
  gem: '<path d="M7 3.5h10l4.5 5.5L12 20.5 2.5 9z" fill="currentColor" stroke="none"/><path d="M2.5 9h19M9.5 3.5 8 9l4 11.5L16 9l-1.5-5.5" stroke="#fff" stroke-opacity=".5" stroke-width="1.2"/>',
  speaker: '<path d="M4 9.2v5.6h3.6L12.5 19V5L7.6 9.2z" fill="currentColor"/><path d="M15.8 8.8a4.6 4.6 0 0 1 0 6.4M18.4 6.2a8.3 8.3 0 0 1 0 11.6"/>',
  turtle: '<path d="M4.5 15.5c0-4 3.4-7 7.5-7s7.5 3 7.5 7z"/><path d="M19.5 13.5h1.2a1.6 1.6 0 0 0 0-3.2M7 15.5l-1 2.8M17 15.5l1 2.8M9.5 9.5l2.5 3 2.5-3M12 12.5v3"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chev: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  back: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  bulb: '<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.4 1.3 2.4h5c0-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3z"/>',
  alert: '<path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 10v3.5M12 17h.01"/>',
  bell: '<path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 21h4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  repeat: '<path d="M4.5 11.5A7.5 7.5 0 0 1 17.6 6.6L19.5 8.5M19.5 4v4.5H15M19.5 12.5a7.5 7.5 0 0 1-13.1 4.9L4.5 15.5M4.5 20v-4.5H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  star: '<path d="m12 3.2 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.6l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z" fill="currentColor" stroke="none"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  wave: '<path d="M3 14c3 0 3-4 6-4s3 4 6 4 3-4 6-4"/><path d="M3 19c3 0 3-4 6-4s3 4 6 4 3-4 6-4" opacity=".55"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  trophy: '<path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0zM7.5 6H4.5a3 3 0 0 0 3 4M16.5 6h3a3 3 0 0 1-3 4M12 13.5V17M8.5 20.5h7M9.5 17h5v3.5h-5z"/>',
  shuffle: '<path d="M3.5 7.5h3.2c1.4 0 2.6.7 3.4 1.8l3.8 5.4c.8 1.1 2 1.8 3.4 1.8h3.2M17.5 13.5l3 3-3 3M3.5 16.5h3.2c1 0 1.9-.4 2.6-1M14.7 8.5c.7-.6 1.6-1 2.6-1h3.2M17.5 4.5l3 3-3 3"/>',
  ear: '<path d="M7 9a5 5 0 1 1 10 0c0 3-3 4-3 7a3 3 0 0 1-6 0"/><path d="M10 9a2 2 0 1 1 4 0"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3.5" y="14" width="4.5" height="6.5" rx="1.8"/><rect x="16" y="14" width="4.5" height="6.5" rx="1.8"/>',
  pen: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5"/>',
  download: '<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 20.5h15"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 20.5h15"/>',
  share: '<path d="M12 14.5V3.5M8 7.5l4-4 4 4M8.5 10.5H6.5a1.5 1.5 0 0 0-1.5 1.5v7a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-2"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  snow: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.5 4l2.5 2 2.5-2M9.5 20l2.5-2 2.5 2M4.5 10.5l3.1-.6-1.1-3M19.5 13.5l-3.1.6 1.1 3M4.5 13.5l3.1.6-1.1 3M19.5 10.5l-3.1-.6 1.1-3"/>',
  heartCrack: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/><path d="m12 7-1.5 4 3 2-1.5 4"/>',
  brain: '<path d="M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 .5V6.5a2.5 2.5 0 0 0-3-2zM15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 .5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5z"/>',
  cup: '<path d="M4.5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM16.5 10.5h1.5a2.5 2.5 0 0 1 0 5h-1.8M8 3.5c-.6 1 .6 1.6 0 2.6M12 3.5c-.6 1 .6 1.6 0 2.6"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"/>',
  rocket: '<path d="M14.5 4.5c2.5-1 4.5-1 5-1 0 .5 0 2.5-1 5L13 14l-3-3zM10 11l-4 .5L3.5 14l4 1M13 14l-.5 4L10 20.5l-1-4M7.5 16.5 5 19"/><circle cx="15.5" cy="8.5" r="1.3"/>',
  medal: '<circle cx="12" cy="15" r="5.5"/><path d="M8.5 10.5 6 3.5h4l2 4.5 2-4.5h4l-2.5 7M12 12.8l.8 1.6 1.7.2-1.2 1.2.3 1.7-1.6-.8-1.6.8.3-1.7-1.2-1.2 1.7-.2z"/>',
  grad: '<path d="m2.5 9 9.5-4.5L21.5 9 12 13.5z"/><path d="M6.5 11v4.5c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2V11M21.5 9v5"/>',
  sprout: '<path d="M12 20.5V11M12 11c0-3.5-2.5-6-7-6 0 3.8 2.6 6 7 6zM12 13.5c0-3 2.2-5.5 6.5-5.5 0 3.5-2.4 5.5-6.5 5.5z"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.8 0-1 .8-1.7 1.8-1.7h2a3.9 3.9 0 0 0 3.9-3.9c0-3.8-3.8-6.9-8.5-6.9z"/><circle cx="7.8" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1.1" fill="currentColor"/><circle cx="15" cy="7.8" r="1.1" fill="currentColor"/>',
  zap: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8h.01"/>',
  chart: '<path d="M4 20.5h16M7 16.5v-5M12 16.5v-9M17 16.5v-7"/>',
  sparkle: '<path d="M12 3.5c.6 4.2 2.3 6 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.5 5.9-2.3 6.5-6.5zM18.5 15.5c.3 1.8 1 2.6 2.5 3-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.4 2.2-1.2 2.5-3z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  quote: '<path d="M10 7.5c-3 .7-4.8 2.9-4.8 6.3v2.7h4.3v-4.3H7.4M18.6 7.5c-3 .7-4.8 2.9-4.8 6.3v2.7h4.3v-4.3H16"/>',
};
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

/** Brand mark: an eight-pointed İznik star on a cobalt tile. */
export function logo(cls = '') {
  return `<svg class="logo ${cls}" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="18" fill="var(--logo-bg, #1f3fd1)"/>` +
    '<polygon points="32.0 14.5 35.9 22.6 44.4 19.6 41.4 28.1 49.5 32.0 41.4 35.9 44.4 44.4 35.9 41.4 32.0 49.5 28.1 41.4 19.6 44.4 22.6 35.9 14.5 32.0 22.6 28.1 19.6 19.6 28.1 22.6" fill="var(--logo-fg, #fff)" stroke="var(--logo-fg, #fff)" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<circle cx="32" cy="32" r="4.6" fill="#0fb5a3"/></svg>';
}

/** Animated progress ring (SVG). pct 0..100, inner html centred on top. */
export function ring(pct, inner = '', cls = '') {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div class="ring ${cls}" style="--p:${p}"><svg viewBox="0 0 80 80" aria-hidden="true"><circle class="trk" cx="40" cy="40" r="34" pathLength="100"/>` +
    `<circle class="val" cx="40" cy="40" r="34" pathLength="100"/></svg><span class="ring-in">${inner}</span></div>`;
}

/** Count numbers up in elements marked data-count="N" (keeps any prefix/suffix given in data-pre / data-suf). */
export function countUp(root, ms = 900) {
  const els = root.querySelectorAll('[data-count]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  els.forEach((el) => {
    const to = +el.dataset.count || 0, pre = el.dataset.pre || '', suf = el.dataset.suf || '';
    if (reduce || !to) { el.textContent = pre + to + suf; return; }
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = pre + Math.round(to * e) + suf;
      if (k < 1 && el.isConnected) requestAnimationFrame(tick);
    };
    el.textContent = pre + '0' + suf;
    requestAnimationFrame(tick);
  });
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Inline formatting: escape + **bold** (no paragraphs). */
export const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

/** Minimal inline formatting for trusted-but-escaped content: **bold**, newlines -> paragraphs. */
export function rich(s) {
  return esc(s).split(/\n{1,}/).map((p) => `<p>${p.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`).join('');
}

// ---- pictures (Twemoji SVG with native emoji fallback) ----
const TW = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/';
function emojiCode(e) {
  const cps = [...e].map((c) => c.codePointAt(0));
  const hasZwj = cps.includes(0x200d);
  return cps.filter((c) => hasZwj || c !== 0xfe0f).map((c) => c.toString(16)).join('-');
}
/** Soft tile background for a picture — a CSS variable, so it follows light/dark theme changes live. */
export function picBg(seed) { return `var(--tint-${Math.abs(seed | 0) % 8})`; }
export function pic(emoji, seed = 0, size = 76, cls = '') {
  const e = emoji || '📘';
  return `<div class="pic ${cls}" style="--pic-bg:${picBg(seed)};--s:${size}px" aria-hidden="true">` +
    `<img src="${TW}${emojiCode(e)}.svg" alt="" loading="lazy" decoding="async" width="${Math.round(size * .62)}" height="${Math.round(size * .62)}" data-emo="${esc(e)}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'emo',textContent:this.dataset.emo}))"></div>`;
}

// ---- on-screen keyboard: keep fixed bottom bars ("Kontrol et") above it ----
// Android Chrome resizes the layout (viewport meta interactive-widget=resizes-content), so nothing to do there.
// iOS Safari only shrinks the visual viewport: expose the covered height as --kb and lift the bar by it.
if (window.visualViewport) {
  const vv = window.visualViewport, root = document.documentElement;
  const upd = () => {
    const kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    const open = kb > 80;
    root.style.setProperty('--kb', (open ? kb : 0) + 'px');
    root.classList.toggle('kb-open', open);
  };
  vv.addEventListener('resize', upd); vv.addEventListener('scroll', upd);
}

// ---- in-app history (so "back" buttons never leave the app after a deep link) ----
let navIdx = history.state?.akiciNav ?? 0, replacing = false;
if (history.state?.akiciNav == null) history.replaceState({ ...(history.state || {}), akiciNav: navIdx }, '');
addEventListener('hashchange', () => {
  if (history.state?.akiciNav != null) navIdx = history.state.akiciNav;
  else { navIdx = replacing ? navIdx : navIdx + 1; history.replaceState({ akiciNav: navIdx }, ''); }
  replacing = false;
});
/** Go back inside the app if there is an in-app page behind us, otherwise open `fallback` route. */
export function goBack(fallback = 'home') {
  if (navIdx > 0) history.back(); else location.replace('#/' + fallback);
}
/** Navigate without adding a history entry. */
export function replaceRoute(path) { replacing = true; location.replace('#/' + path); }

// ---- toast ----
let toastTimer;
export function toast(msg, ms = 2400) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// ---- confetti (brand colours, mixed shapes, gentle sway) ----
export function confetti(n = 80) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'confetti';
  const colors = ['#1f3fd1', '#0fb5a3', '#ff4b3a', '#f5b301', '#5b7cff', '#7fe0d4'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const shape = i % 5;
    p.className = shape === 0 ? 'c' : shape === 1 ? 's' : '';
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', (Math.random() * 160 - 80).toFixed(0) + 'px');
    p.style.setProperty('--r', (Math.random() * 900 - 450).toFixed(0) + 'deg');
    p.style.animationDuration = 2 + Math.random() * 1.6 + 's';
    p.style.animationDelay = Math.random() * .35 + 's';
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4200);
  addEventListener('hashchange', () => box.remove(), { once: true });
}

// ---- sound effects (WebAudio, no files) ----
let ac;
function ctx() {
  if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); }
  if (ac && ac.state === 'suspended') ac.resume();
  return ac;
}
// Create/resume the audio context on the first touch, so the first feedback sound plays without a delay.
addEventListener('pointerdown', () => { try { if (sfx.enabled) ctx(); } catch { /* ignore */ } }, { once: true, capture: true, passive: true });
function tone(freqs, dur = .12, type = 'sine', gain = .08) {
  const c = ctx(); if (!c) return;
  let t = c.currentTime;
  for (const f of freqs) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .02);
    t += dur * .8;
  }
}
export const sfx = {
  enabled: true,
  good() { if (this.enabled) tone([660, 880], .11, 'sine', .07); },
  bad() { if (this.enabled) tone([220, 180], .16, 'triangle', .07); },
  done() { if (this.enabled) tone([523, 659, 784, 1046], .13, 'sine', .07); },
  tap() { if (this.enabled) tone([440], .04, 'sine', .03); },
};

// ---- haptics ----
export function buzz(ms = 15) { try { navigator.vibrate && navigator.vibrate(ms); } catch { /* ignore */ } }

// ---- modal ----
export function modal(html, { onClose } = {}) {
  const back = document.createElement('div'); back.className = 'modal-back';
  back.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><span class="grabber" aria-hidden="true"></span>${html}</div>`;
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(back);
  setTimeout(() => back.querySelector('button')?.focus({ preventScroll: true }), 30);
  return { el: back.querySelector('.modal'), close };
}

export function shuffle(a, rnd = Math.random) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; };
}
