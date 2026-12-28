// Content loading + selection logic (new words, reviews, distractors).
import { S, LEVELS, today, isDue, dayNum } from './store.js';
import { seeded, shuffle } from './ui.js';

export const CATS = {
  people: ['İnsanlar', '🧑‍🤝‍🧑'], family: ['Aile', '👨‍👩‍👧'], body: ['Vücut', '💪'], health: ['Sağlık', '🩺'], food: ['Yiyecek & İçecek', '🍎'],
  home: ['Ev', '🏠'], clothes: ['Giyim', '👕'], nature: ['Doğa', '🌳'], animals: ['Hayvanlar', '🐾'], weather: ['Hava Durumu', '⛅'],
  places: ['Yerler', '📍'], city: ['Şehir', '🏙️'], travel: ['Seyahat', '✈️'], transport: ['Ulaşım', '🚌'], work: ['İş Hayatı', '💼'],
  school: ['Okul & Eğitim', '🎓'], technology: ['Teknoloji', '💻'], media: ['Medya', '📰'], sport: ['Spor', '⚽'], hobbies: ['Hobiler', '🎨'],
  art: ['Sanat', '🖼️'], music: ['Müzik', '🎵'], time: ['Zaman', '⏰'], numbers: ['Sayılar', '🔢'], colours: ['Renkler', '🌈'],
  feelings: ['Duygular', '😊'], character: ['Kişilik', '🦸'], communication: ['İletişim', '💬'], money: ['Para', '💰'], shopping: ['Alışveriş', '🛍️'],
  society: ['Toplum', '🏛️'], law: ['Hukuk', '⚖️'], science: ['Bilim', '🔬'], business: ['Ekonomi & Ticaret', '📈'], actions: ['Eylemler', '🏃'],
  describing: ['Tanımlama', '✨'], function: ['Bağlaç & Edat', '🔗'], abstract: ['Soyut Kavramlar', '💭'],
};
export const POS_TR = {
  'n.': 'isim', 'v.': 'fiil', 'adj.': 'sıfat', 'adv.': 'zarf', 'prep.': 'edat', 'conj.': 'bağlaç', 'pron.': 'zamir', 'det.': 'belirteç',
  'number': 'sayı', 'exclam.': 'ünlem', 'modal v.': 'modal fiil', 'auxiliary v.': 'yardımcı fiil', 'indefinite article': 'belirsiz tanımlık',
  'definite article': 'belirli tanımlık', 'infinitive marker': 'mastar eki',
};
const posOne = (x) => POS_TR[x] || POS_TR[x + '.'] || x;
export function posTr(pos) { return pos.map((p) => POS_TR[p] || p.split('/').map((x) => posOne(x.trim())).join('/')).join(', '); }

let words = null, byId = null, grammar = null, wordsP = null, grammarP = null;
// 'no-cache' = revalidate (cheap 304) when not served by the service worker; matches the <link rel=preload> in index.html.
const fetchJson = (u) => fetch(u, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });

/** Loads data/words.json once (concurrent callers share one request). Resolves to the words array. */
export function loadWords() {
  if (words) return Promise.resolve(words);
  return wordsP || (wordsP = fetchJson('data/words.json').then((ws) => {
    words = ws; byId = new Map(ws.map((w) => [w.id, w]));
    return ws;
  }, (e) => { wordsP = null; throw e; }));
}
export const W = (id) => byId && byId.get(+id);
export const allWords = () => words || [];

/** Loads data/grammar.json once (concurrent callers share one request). Resolves to the full units array. */
export function loadGrammar() {
  if (grammar) return Promise.resolve(grammar);
  return grammarP || (grammarP = fetchJson('data/grammar.json').then((gs) => (grammar = gs), (e) => { grammarP = null; throw e; }));
}
export const allUnits = () => grammar || [];

/** Stable per-user order for new words: by level, shuffled within level with a fixed seed. */
let orderCache = null;
function learnOrder() {
  if (orderCache) return orderCache;
  const rnd = seeded(20240607);
  orderCache = LEVELS.flatMap((lv) => shuffle(words.filter((w) => w.lvl === lv), rnd));
  return orderCache;
}
export function nextNewWords(n, { cat = null, level = null } = {}) {
  const st = S(), lvIdx = LEVELS.indexOf(level || st.profile.level);
  const pool = learnOrder().filter((w) => !st.words[w.id] && (cat ? w.cat === cat : LEVELS.indexOf(w.lvl) >= lvIdx));
  return pool.slice(0, n);
}
export function dueWords(limit = 50) {
  const st = S(), t = today();
  return Object.entries(st.words)
    .filter(([, c]) => isDue(c, t))
    .sort((a, b) => (a[1].b - b[1].b) || (dayNum(a[1].due) - dayNum(b[1].due)))
    .slice(0, limit)
    .map(([id]) => W(id)).filter(Boolean);
}
export function newLeftToday() {
  const st = S(), d = st.days[today()];
  return Math.max(0, st.profile.newPerDay - (d ? d.nw : 0));
}

/** Word of the day: deterministic by date, from the learner's level, preferring words not yet studied.
 *  Cached per day in state so it doesn't change mid-day once the learner starts studying it. */
export function wordOfDay() {
  const st = S(), t = today();
  // Same level as the learner (re-picked when the level changes); earlier picks of the day stay stable.
  if (st.wotd && st.wotd.d === t && W(st.wotd.id) && (st.wotd.lvl ?? W(st.wotd.id).lvl) === st.profile.level) return W(st.wotd.id);
  const pool = words.filter((w) => w.lvl === st.profile.level);
  const n = dayNum(t);
  let pick = null;
  for (let k = 0; k < 40 && pool.length; k++) {
    const w = pool[((n + k * 31) * 7919) % pool.length];
    if (!st.words[w.id]) { pick = w; break; }
  }
  pick ||= pool[(n * 7919) % pool.length] || words[0];
  st.wotd = { d: t, id: pick.id, lvl: st.profile.level };
  return pick;
}

// ---- headword / example-sentence helpers (used by gap exercises & highlighting) ----
export const headword = (w) => w.w.split(',')[0].trim();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const IRREG = {
  be: 'am|is|are|was|were|been|being', have: 'has|had|having', do: 'does|did|done|doing', go: 'goes|went|gone|going',
  buy: 'bought', bring: 'brought', think: 'thought', catch: 'caught', teach: 'taught', fight: 'fought', seek: 'sought',
  spend: 'spent', send: 'sent', lend: 'lent', build: 'built', bend: 'bent', shoot: 'shot', leaf: 'leaves', deny: 'denied|denies',
  bury: 'buried|buries', copy: 'copied|copies', make: 'made', say: 'said|says', pay: 'paid', lay: 'laid', leave: 'left',
  feel: 'felt', keep: 'kept', sleep: 'slept', sweep: 'swept', meet: 'met', lead: 'led', feed: 'fed', hold: 'held', tell: 'told',
  sell: 'sold', find: 'found', stand: 'stood', understand: 'understood', lose: 'lost', mean: 'meant', hear: 'heard', win: 'won',
  sit: 'sat', get: 'got|gotten', forget: 'forgot|forgotten', run: 'ran', come: 'came', become: 'became', give: 'gave|given',
  take: 'took|taken', see: 'saw|seen', eat: 'ate|eaten', write: 'wrote|written', drive: 'drove|driven', ride: 'rode|ridden',
  rise: 'rose|risen', speak: 'spoke|spoken', break: 'broke|broken', choose: 'chose|chosen', steal: 'stole|stolen',
  wake: 'woke|woken', freeze: 'froze|frozen', know: 'knew|known', grow: 'grew|grown', throw: 'threw|thrown', fly: 'flew|flown|flies',
  draw: 'drew|drawn', show: 'shown', begin: 'began|begun', drink: 'drank|drunk', sing: 'sang|sung', swim: 'swam|swum',
  ring: 'rang|rung', sink: 'sank|sunk', wear: 'wore|worn', tear: 'tore|torn', bear: 'bore|born', fall: 'fell|fallen',
  hide: 'hid|hidden', bite: 'bit|bitten', shake: 'shook|shaken', light: 'lit', fit: 'fitted', strike: 'struck', stick: 'stuck',
  hang: 'hung', dig: 'dug', swing: 'swung', blow: 'blew|blown', child: 'children', man: 'men', woman: 'women', person: 'people',
  foot: 'feet', tooth: 'teeth', mouse: 'mice', knife: 'knives', wife: 'wives', life: 'lives', half: 'halves', shelf: 'shelves',
  wolf: 'wolves', thief: 'thieves', good: 'better|best', bad: 'worse|worst', far: 'further|farther', die: 'died|dying', lie: 'lying|lied',
  tie: 'tied|tying', move: 'moved|moves|moving', save: 'saved|saves|saving',
};
/** Find the token in the example sentence that realises the headword (inflections allowed). */
/** Example sentence with the target word (inflected forms included) wrapped in <mark>. Returns safe HTML. */
export function highlightEx(w, escape) {
  const ex = w.ex || '', tok = findToken(w);
  if (!tok) return escape(ex);
  const i = ex.indexOf(tok);
  return escape(ex.slice(0, i)) + '<mark>' + escape(tok) + '</mark>' + escape(ex.slice(i + tok.length));
}
export function findToken(w) {
  const hw = headword(w).toLowerCase(), ex = w.ex || '';
  if (hw.includes(' ')) { const i = ex.toLowerCase().indexOf(hw); return i >= 0 ? ex.substr(i, hw.length) : null; }
  const stems = new Set([escRe(hw)]);
  if (hw.length >= 4 && /[ey]$/.test(hw)) stems.add(escRe(hw.slice(0, -1)) + (hw.endsWith('y') ? '(?:i|y)' : ''));
  const alts = [`(?:${[...stems].join('|')})[a-z]{0,4}`];
  if (IRREG[hw]) alts.unshift(IRREG[hw]);
  const m = ex.match(new RegExp(`\\b(${alts.join('|')})\\b`, 'i'));
  if (!m) return null;
  const tok = m[1], tl = tok.toLowerCase();
  // Reject accidental matches like "car" -> "career": the remainder must look like an inflection.
  if (IRREG[hw] && new RegExp(`^(${IRREG[hw]})$`, 'i').test(tl)) return tok;
  const base = tl.startsWith(hw) ? hw : hw.slice(0, -1);
  const rest = tl.slice(base.length);
  const ok = /^(|s|es|d|ed|ing|er|est|r|st|ly|ily|ies|ied|ier|iest|n|en|'s)$/.test(rest) || (rest.length >= 2 && rest[0] === hw[hw.length - 1] && /^(ed|ing|er|est)$/.test(rest.slice(1)));
  return ok ? tok : null;
}

export const isIrregular = (w) => !!IRREG[headword(w).toLowerCase()];
/** Which inflection does the token in the sentence carry? 'base' | 's' | 'ed' | 'ing' | 'other' */
export function formOf(w, tok) {
  const t = tok.toLowerCase(), h = headword(w).toLowerCase();
  if (t === h) return 'base';
  const verb = w.pos.some((p) => /v\./.test(p));
  if (/ing$/.test(t) && !/ing$/.test(h)) return 'ing';
  if (/ed$/.test(t) && !/ed$/.test(h)) return 'ed';
  if (/s$/.test(t) && !/s$/.test(h) && t.length - h.length <= 3) return 's';
  if (IRREG[h]) return verb ? 'ed' : w.pos[0] === 'n.' ? 's' : 'other';
  return 'other';
}
const cvc = (b) => /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(b);
/** Inflect a regular base word. */
export function inflect(base, form) {
  if (/\s/.test(base)) return base;
  if (form === 'ing') return /ie$/.test(base) ? base.slice(0, -2) + 'ying' : /[^aeiou]e$/.test(base) ? base.slice(0, -1) + 'ing' : cvc(base) ? base + base.slice(-1) + 'ing' : base + 'ing';
  if (form === 'ed') return /e$/.test(base) ? base + 'd' : /[^aeiou]y$/.test(base) ? base.slice(0, -1) + 'ied' : cvc(base) ? base + base.slice(-1) + 'ed' : base + 'ed';
  if (form === 's') return /(s|sh|ch|x|z)$/.test(base) ? base + 'es' : /[^aeiou]y$/.test(base) ? base.slice(0, -1) + 'ies' : base + 's';
  return base;
}
export const matchCase = (word, like) => (like[0] && like[0] !== like[0].toLowerCase() ? word[0].toUpperCase() + word.slice(1) : word);

const senses = (w) => w.tr.split(/[,;\/]/).map((x) => x.replace(/\(.*?\)/g, '').trim().toLocaleLowerCase('tr')).filter(Boolean);
const ipaKey = (w) => (w.ipa || '').replace(/[\/ˈˌ.\s]/g, '').split(',')[0];
function goodFor(target, field = 'w') {
  const ts = new Set(senses(target)), tIpa = ipaKey(target), thw = headword(target).toLowerCase();
  return (w) => w.id !== target.id && w[field] && headword(w).toLowerCase() !== thw
    && !senses(w).some((x) => ts.has(x)) && !(tIpa && ipaKey(w) === tIpa);
}
/** Pick k distractor words for target (same level/POS, different meaning, not a homophone, no shared sense). */
export function distractors(target, k = 3, field = 'tr') {
  const p0 = target.pos[0];
  const ts = new Set(senses(target)), thw = headword(target).toLowerCase();
  const multi = /\s/.test(thw);
  const good = goodFor(target, field);
  const shape = (w) => /\s/.test(headword(w)) === multi; // multi-word targets get multi-word distractors when possible
  let pool = words.filter((w) => good(w) && shape(w) && w.lvl === target.lvl && w.pos[0] === p0);
  if (pool.length < k * 3) pool = pool.concat(words.filter((w) => good(w) && shape(w) && w.pos[0] === p0));
  if (pool.length < k * 3) pool = pool.concat(words.filter((w) => good(w) && w.pos[0] === p0));
  if (pool.length < k * 3) pool = pool.concat(words.filter(good));
  const seen = new Set(), seenSense = new Set(ts), out = [];
  for (const w of shuffle(pool)) {
    const key = field === 'tr' ? senses(w)[0] : headword(w).toLowerCase();
    if (seen.has(key) || senses(w).some((x) => seenSense.has(x))) continue;
    seen.add(key); senses(w).forEach((x) => seenSense.add(x)); out.push(w);
    if (out.length === k) break;
  }
  return out;
}

/** Options for a gap-fill: real word forms taken from other example sentences with the same inflection
 *  (so "landed" competes with "arrived", "opened" … and never with invented forms like "futured"). */
let tokCache = null;
export function gapOptions(target, tok, k = 3) {
  if (!tokCache) tokCache = new Map(words.map((w) => { const t = findToken(w); return [w.id, t ? { t, f: formOf(w, t) } : null]; }));
  const form = formOf(target, tok), good = goodFor(target);
  const tl = tok.toLowerCase(), suffix = tl.slice(-2);
  const fits = (w) => {
    const c = tokCache.get(w.id); if (!c || /\s/.test(c.t) || c.t.toLowerCase() === tl) return false;
    if (form === 'base') return c.f === 'base' && w.pos[0] === target.pos[0];
    if (form === 'other') return c.f === 'other' && c.t.toLowerCase().endsWith(suffix);
    return c.f === form;
  };
  const verb = (w) => w.pos.some((p) => /v\./.test(p));
  const samePos = (w) => form === 's' ? verb(w) === verb(target) && (w.pos[0] === 'n.') === (target.pos[0] === 'n.') : true;
  const byLevel = (lv, pos) => words.filter((w) => good(w) && fits(w) && (!lv || w.lvl === lv) && (!pos || samePos(w)));
  let pool = byLevel(target.lvl, true);
  if (pool.length < k * 2) pool = byLevel(null, true);
  if (pool.length < k * 2) pool = byLevel(null, false);
  const out = [], seen = new Set([tl]);
  for (const w of shuffle(pool)) {
    const t = tokCache.get(w.id).t.toLowerCase();
    if (seen.has(t)) continue;
    seen.add(t); out.push({ id: w.id, t: matchCase(t, tok) });
    if (out.length === k) break;
  }
  // Fallback: plain headwords of same-POS words.
  for (const d of distractors(target, k * 2, 'w')) {
    if (out.length >= k) break;
    const t = headword(d).toLowerCase(); if (seen.has(t)) continue;
    seen.add(t); out.push({ id: d.id, t: matchCase(t, tok) });
  }
  return out;
}

/** Other words that sound exactly like w (same IPA) — accepted in "type what you hear". */
export function homophones(w) {
  const k = ipaKey(w); if (!k) return [];
  return words.filter((x) => x.id !== w.id && ipaKey(x) === k);
}

export function levelCounts() {
  const st = S(), res = {};
  for (const lv of LEVELS) res[lv] = { total: 0, learned: 0, learning: 0 };
  for (const w of words) { res[w.lvl].total++; const c = st.words[w.id]; if (c) res[w.lvl][c.b >= 5 ? 'learned' : 'learning']++; }
  return res;
}
