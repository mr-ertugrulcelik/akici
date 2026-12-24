// Answer checking + shared exercise UI pieces (feedback footer).
import { esc, icon, sfx, buzz } from './ui.js';

const CONTR = [
  [/\bwon't\b/g, 'will not'], [/\bcan't\b/g, 'cannot'], [/\bshan't\b/g, 'shall not'], [/\bain't\b/g, 'is not'],
  [/n't\b/g, ' not'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'ll\b/g, ' will'], [/\bi'm\b/g, 'i am'],
  [/\bcan not\b/g, 'cannot'], [/\blet's\b/g, 'let us'],
];
// Ambiguous contractions: 'd = had/would, 's (after pronouns) = is/has. All readings are generated.
const AMBIG = [
  [/\b(i|you|he|she|it|we|they|there|that|who)'d\b/, ['$1 would', '$1 had']],
  [/\b(he|she|it|that|there|what|who|where|here|how|when|why|everyone|everybody|nobody|someone|somebody|something|nothing|everything)'s\b/, ['$1 is', '$1 has']],
];
// Words that are valid English on their own once the apostrophe is dropped (its/it's, were/we're …).
const APOS_WORDS = new Set(['its', 'were', 'well', 'wed', 'hell', 'shed', 'id', 'ill', 'shell', 'lets', 'whose']);

export function norm(s) {
  return String(s || '').normalize('NFC').toLowerCase()
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u') // Turkish circumflex is optional (dâhil = dahil)
    .replace(/[’‘`´ʼ′]/g, "'").replace(/[“”„«»]/g, '"')
    .replace(/[\u00a0\u2000-\u200b]/g, ' ')
    .replace(/[.,!?;:"()…¿¡]/g, ' ')
    .replace(/(^|\s)'+|'+(?=\s|$)/g, '$1') // quotes used as quote marks, not apostrophes
    .replace(/\s+/g, ' ').trim();
}
/** All "expanded" readings of a sentence (contractions resolved). */
export function expansions(s) {
  let r = norm(s);
  for (const [a, b] of CONTR) r = r.replace(a, b);
  let out = [r.replace(/\s+/g, ' ').trim()];
  for (const [re, alts] of AMBIG) {
    for (let guard = 0; guard < 3 && out.some((x) => re.test(x)); guard++) {
      out = out.flatMap((x) => (re.test(x) ? alts.map((alt) => x.replace(re, alt)) : [x]));
      if (out.length > 16) out = out.slice(0, 16);
    }
  }
  return out;
}
// A sentence may not END with an affirmative contraction ("Yes, I'm." / "…but I'm.").
const FINAL_CONTR = /\b(i'm|(?:you|we|they)'re|(?:he|she|it|that|there|who|what)'s|(?:i|you|we|they)'ve|(?:i|you|he|she|it|we|they)'ll|(?:i|you|he|she|we|they)'d)$/;
export const endsWithContraction = (s) => FINAL_CONTR.test(norm(s));

export function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/**
 * Compare a typed answer with accepted answers.
 * Returns 'right' | 'apos' (right except a missing apostrophe) | 'typo' (one-letter slip) | 'wrong'.
 * opts.typo: allow small spelling slips · opts.vocab: Set of real words that must not count as typos
 * opts.strict: contractions are the point of the exercise — compare literally (no expansion).
 */
export function compare(input, accepted, { typo = true, vocab = null, strict = false } = {}) {
  const list = (Array.isArray(accepted) ? accepted : [accepted]).filter((x) => x != null && String(x).trim());
  const a = norm(input);
  if (!a) return 'wrong';
  const literal = list.some((acc) => norm(acc) === a);
  if (literal) return 'right';
  if (!strict) {
    const ax = new Set(expansions(input));
    // An affirmative contraction cannot end a sentence, even if it expands to an accepted answer.
    if (!endsWithContraction(a) && list.some((acc) => expansions(acc).some((x) => ax.has(x)))) return 'right';
  }
  // Missing apostrophe (very common on phone keyboards): "dont" for "don't".
  const strip = (x) => x.replace(/'/g, '');
  const sa = strip(a);
  if (!/'/.test(a) && list.some((acc) => /'/.test(norm(acc)) && strip(norm(acc)) === sa)) {
    if (!sa.split(' ').some((t) => APOS_WORDS.has(t))) return 'apos';
  }
  if (typo && !(vocab && vocab.has(a))) for (const acc of list) {
    const t = norm(acc);
    if (t.length >= 5 && lev(a, t) <= (t.length >= 12 ? 2 : 1)) return 'typo';
  }
  return 'wrong';
}

/**
 * Show the bottom feedback bar. Returns a promise that resolves when user taps "Devam".
 * opts: {ok, title, body (html), onSpeak}
 */
export function feedback(root, { ok, title, body = '', label = 'Devam' }) {
  root.querySelector('.footer-bar')?.remove();
  ok ? sfx.good() : sfx.bad();
  if (!ok) buzz(30);
  const bar = document.createElement('div');
  bar.className = `footer-bar slide-up ${ok ? 'good' : 'bad'}`;
  bar.innerHTML = `<div class="in" role="status" aria-live="assertive">
    <div class="fb-title">${icon(ok ? 'check' : 'x')} <span>${esc(title || (ok ? pickPraise() : 'Doğru cevap:'))}</span></div>
    ${body ? `<div class="fb-body">${body}</div>` : ''}
    <button class="btn ${ok ? 'good' : 'bad'}" data-next autofocus>${esc(label)}</button></div>`;
  root.appendChild(bar);
  const btn = bar.querySelector('[data-next]');
  setTimeout(() => btn.focus({ preventScroll: true }), 50);
  return new Promise((res) => {
    let closed = false;
    const done = () => { if (closed) return; closed = true; document.removeEventListener('keydown', onKey); bar.remove(); res(); };
    const onKey = (e) => { if (e.key === 'Enter' && !modalOpen()) { e.preventDefault(); done(); } };
    btn.addEventListener('click', done);
    setTimeout(() => document.addEventListener('keydown', onKey), 120);
  });
}
/** True while a modal dialog is open — global key shortcuts must not act behind it. */
export const modalOpen = () => !!document.querySelector('.modal-back');
const PRAISE = ['Harika!', 'Mükemmel!', 'Süper!', 'Aynen böyle!', 'Çok iyi!', 'Bravo!', 'Doğru!'];
export const pickPraise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];

/** Footer with a single primary action (e.g. "Kontrol et"). Returns the button. */
export function actionBar(root, label, { disabled = false } = {}) {
  root.querySelector('.footer-bar')?.remove();
  const bar = document.createElement('div');
  bar.className = 'footer-bar';
  bar.innerHTML = `<div class="in"><button class="btn" data-act ${disabled ? 'disabled' : ''}>${esc(label)}</button></div>`;
  root.appendChild(bar);
  return bar.querySelector('[data-act]');
}

/** Wire number-key shortcuts (1-9) to option buttons inside el. Returns detach fn. */
export function optionKeys(el) {
  const onKey = (e) => {
    if (e.target.matches('input, textarea, select') || modalOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= 9) { const b = el.querySelectorAll('.opt:not(:disabled)')[n - 1]; if (b) { e.preventDefault(); b.click(); } }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}

/** Word-bank sentence builder. Returns {value(), count(), onChange(fn), lock()} */
export function wordBank(container, tokens) {
  container.innerHTML = '<div class="built" role="group" aria-label="Kurduğun cümle"></div><div class="bank" role="group" aria-label="Kelimeler"></div>';
  const built = container.querySelector('.built'), bank = container.querySelector('.bank');
  tokens.forEach((t, i) => {
    const b = document.createElement('button'); b.className = 'chip'; b.textContent = t; b.dataset.i = i; b.type = 'button';
    bank.appendChild(b);
  });
  const chosen = [];
  const listeners = [];
  let locked = false;
  bank.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (locked || !b || b.classList.contains('used')) return;
    sfx.tap(); b.classList.add('used');
    const c = document.createElement('button'); c.className = 'chip'; c.type = 'button'; c.textContent = b.textContent; c.dataset.i = b.dataset.i;
    b.tabIndex = -1;
    built.appendChild(c); chosen.push(+b.dataset.i); listeners.forEach((f) => f());
  });
  built.addEventListener('click', (e) => {
    const c = e.target.closest('.chip'); if (locked || !c) return;
    sfx.tap();
    const i = +c.dataset.i; c.remove(); chosen.splice(chosen.indexOf(i), 1);
    const src = bank.querySelector(`.chip[data-i="${i}"]`); src.classList.remove('used'); src.tabIndex = 0;
    listeners.forEach((f) => f());
  });
  return {
    value: () => chosen.map((i) => tokens[i]).join(' '),
    count: () => chosen.length,
    onChange: (f) => listeners.push(f),
    lock: () => { locked = true; container.querySelectorAll('.chip').forEach((c) => { c.disabled = true; }); container.classList.add('locked'); },
  };
}

/** Split a sentence into chip tokens (keeps punctuation attached). */
export function tokenize(s) { return String(s).trim().split(/\s+/).filter(Boolean); }
