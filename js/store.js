// Persistent state: profile, settings, word SRS, grammar progress, XP, streak.
const KEY = 'akici:v1';
const KEY_BAK = 'akici:v1:bak';     // automatic daily snapshot { at: 'YYYY-MM-DD', data }
const KEY_BAD = 'akici:v1:corrupt'; // unreadable data is parked here instead of being overwritten

export const LEVELS = ['A1', 'A2', 'B1', 'B2'];
// Leitner-style SRS intervals in days for boxes 0..7. Box >= MASTERED counts as "öğrenildi".
export const INTERVALS = [0, 1, 2, 4, 7, 15, 30, 60];
export const MASTERED = 5;

export function today(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function dayNum(s) { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); }
export function addDays(s, n) { const d = new Date(dayNum(s) * 864e5); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

function fresh() {
  return {
    v: 1,
    profile: { name: '', level: 'A1', goalXp: 50, newPerDay: 10, reminder: '20:00', onboarded: false, setupDone: false, created: today() },
    settings: { theme: 'auto', sfx: true, autoplay: true, rate: 0.9, accent: 'en-GB', voice: '', notify: false, showTr: true, hideWhyOrder: false },
    words: {},   // id -> { b: box, due: 'YYYY-MM-DD', s: seen, r: right, w: wrong, l: last 'YYYY-MM-DD', k: known-skip }
    grammar: {}, // unitId -> { best, done, n, l, read }
    days: {},    // 'YYYY-MM-DD' -> { xp, nw, rv, gx, ms }
    xp: 0,
    backup: { last: '', snooze: '', asked: '', isnooze: '' }, // + isnooze: install-nudge snooze // last manual export, backup-nudge snooze, last storage.persist() request
    streak: { n: 0, last: '', best: 0, freeze: 1 },
    seenWotd: '',
  };
}

let state, recovered = null;
let lastJson = null; // what is in storage now, as far as this tab knows: identical writes are skipped
const valid = (d) => !!d && typeof d === 'object' && d.v === 1 && typeof d.profile === 'object' && typeof d.words === 'object';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
function readBackup() { try { const b = JSON.parse(lsGet(KEY_BAK)); return b && valid(b.data) ? b : null; } catch { return null; } }

export function load() {
  recovered = null;
  const raw = lsGet(KEY);
  lastJson = raw;
  let data = null;
  if (raw) { try { data = JSON.parse(raw); } catch { data = undefined; } }
  if (raw && !valid(data)) {
    // Never silently replace unreadable progress with an empty profile: park it, then fall back to the daily backup.
    lsSet(KEY_BAD, raw);
    const bak = readBackup();
    data = bak ? bak.data : null;
    recovered = bak ? { from: 'backup', at: bak.at } : { from: 'none' };
  }
  state = Object.assign(fresh(), data || {});
  const f = fresh();
  // Profiles from before the 2-part onboarding had chosen level/goal/reminder up front: treat setup as done.
  const hadSetup = data?.profile?.onboarded && data.profile.setupDone === undefined;
  state.profile = { ...f.profile, ...state.profile };
  if (hadSetup) state.profile.setupDone = true;
  state.settings = { ...f.settings, ...state.settings };
  state.streak = { ...f.streak, ...state.streak };
  state.backup = { ...f.backup, ...state.backup };
  if (recovered) lsSet(KEY, JSON.stringify(state));
  else if (data && state.profile.onboarded) snapshot();
  checkStreak();
  return state;
}
/** Once a day keep a copy of the state as it was when the app opened (protects against corruption and bad imports). */
function snapshot() {
  const b = readBackup();
  if (b && b.at === today()) return;
  lsSet(KEY_BAK, JSON.stringify({ at: today(), data: state }));
}
/** Set when load() found unreadable data: { from: 'backup', at } or { from: 'none' }. */
export const recoveryInfo = () => recovered;
export const backupInfo = () => { const b = readBackup(); return { auto: b ? b.at : '', last: state.backup.last }; };
/** Ask the browser not to evict our storage (Safari/Chrome may clear site data of rarely used sites). At most weekly. */
export async function requestPersist() {
  try {
    if (!navigator.storage?.persist || await navigator.storage.persisted()) return true;
    if (state.backup.asked && dayNum(today()) - dayNum(state.backup.asked) < 7) return false;
    state.backup.asked = today(); save();
    return await navigator.storage.persist();
  } catch { return false; }
}
let saveTimer;
export function save(now = false) {
  clearTimeout(saveTimer); saveTimer = null;
  const w = () => {
    saveTimer = null;
    const json = JSON.stringify(state);
    if (json === lastJson) return; // nothing changed: don't wake other tabs for nothing
    if (lsSet(KEY, json)) lastJson = json; else console.warn('save failed');
  };
  if (now) w(); else saveTimer = setTimeout(w, 150);
}
addEventListener('pagehide', () => save(true));
// Another tab saved: adopt its state (last writer wins otherwise, and one tab would silently undo the other).
addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue || !state || e.newValue === lastJson) return;
  // A change made here and not yet written is newer than the other tab's: write it now (that tab adopts it).
  if (saveTimer) { save(true); return; }
  load();
  dispatchEvent(new Event('akici:external-change'));
});
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });

export const S = () => state;
export function day(d = today()) { return (state.days[d] ||= { xp: 0, nw: 0, rv: 0, gx: 0, ms: 0 }); }

/** Reset the streak if days were missed — spending one freeze per missed day when enough are available.
 *  Returns {frozen: n} when freezes were used now (UI can tell the learner). */
export function checkStreak() {
  const st = state.streak, t = today();
  if (!st.last) return null;
  const missed = dayNum(t) - dayNum(st.last) - 1;
  if (missed <= 0) return null;
  if (st.n > 0 && missed <= st.freeze) {
    st.freeze -= missed;
    st.frozen = (st.frozen || []).concat(Array.from({ length: missed }, (_, i) => addDays(st.last, i + 1))).slice(-30);
    st.last = addDays(t, -1); st.usedFreeze = t; st.usedFreezeN = missed; save();
    return { frozen: missed };
  }
  if (st.n > 0) { st.lost = st.n; st.lostOn = t; }
  st.n = 0; save();
  return null;
}
// The app may stay open across midnight (installed PWA): re-check when it becomes visible again.
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state) checkStreak(); });

/** Called when a learning session finishes. Returns {extended, n} so UI can celebrate. */
export function touchStreak() {
  const st = state.streak, t = today();
  if (st.last === t) return { extended: false, n: st.n };
  const gap = st.last ? dayNum(t) - dayNum(st.last) : 99;
  st.n = gap === 1 ? st.n + 1 : 1;
  st.last = t;
  st.best = Math.max(st.best, st.n);
  if (st.n % 7 === 0 && st.freeze < 2) st.freeze++;
  save();
  return { extended: true, n: st.n };
}

export function addXp(n, kind = 'xp') {
  state.xp += n; day().xp += n;
  if (kind === 'gx') day().gx += n;
  save();
}
export function goalPct() { return Math.min(100, Math.round((day().xp / state.profile.goalXp) * 100)); }

// ---- words SRS ----
export function card(id) { return state.words[id]; }
export function isDue(c, t = today()) { return c && !c.k && c.b < 8 && c.due <= t; }
export function introduce(id) {
  if (!state.words[id]) { state.words[id] = { b: 0, due: today(), s: 0, r: 0, w: 0, l: today() }; day().nw++; save(); }
}
export function markKnown(id) {
  const c = state.words[id];
  // Shown as "new" today but the learner already knew it: give the daily new-word slot back.
  if (c && c.s === 0 && c.l === today() && state.days[today()]?.nw > 0) state.days[today()].nw--;
  state.words[id] = { b: MASTERED + 1, due: addDays(today(), INTERVALS[MASTERED + 1]), s: 1, r: 1, w: 0, l: today(), k: 0 };
  save();
}
/** The learner said "I know this" and then typed it correctly without hints. Skip the first boxes; the session's
 *  grade(id, true) then moves it to box 3 (next review in 4 days). It still has to survive spaced reviews to count as
 *  learned, so the statistics are always earned, never self-reported. */
export function proveKnown(id) {
  const c = (state.words[id] ||= { b: 0, due: today(), s: 0, r: 0, w: 0, l: today() });
  if (c.s === 0 && c.l === today() && state.days[today()]?.nw > 0) state.days[today()].nw--; // give the new-word slot back
  c.b = Math.max(c.b, 2);
  save();
}
/** Grade a review. ok=true moves up one box, false drops to box 1 and is due today. */
export function grade(id, ok) {
  const c = (state.words[id] ||= { b: 0, due: today(), s: 0, r: 0, w: 0, l: today() });
  c.s++; c.l = today();
  if (ok) { c.r++; c.b = Math.min(7, c.b + 1); c.due = addDays(today(), INTERVALS[c.b]); }
  else { c.w++; c.b = c.b > 2 ? 1 : 0; c.due = today(); }
  save();
}
export function wordStats() {
  let learning = 0, mastered = 0, due = 0;
  const t = today();
  for (const c of Object.values(state.words)) {
    if (c.b >= MASTERED) mastered++; else learning++;
    if (isDue(c, t)) due++;
  }
  return { learning, mastered, due, total: learning + mastered };
}

// ---- grammar ----
export function unitProgress(id) { return state.grammar[id]; }
export function saveUnitResult(id, pct) {
  const g = (state.grammar[id] ||= { best: 0, done: false, n: 0 });
  g.n++; g.best = Math.max(g.best, pct); g.l = today();
  if (pct >= 70) g.done = true;
  save();
  return g;
}
export function markUnitRead(id) { const g = (state.grammar[id] ||= { best: 0, done: false, n: 0 }); g.read = true; save(); }

export function exportData() { state.backup.last = today(); save(true); return JSON.stringify(state); }
export function importData(json) {
  const d = JSON.parse(json);
  if (!d || d.v !== 1 || typeof d.profile !== 'object' || typeof d.words !== 'object') throw new Error('bad');
  clearTimeout(saveTimer); saveTimer = null;
  if (state.profile.onboarded) lsSet(KEY_BAK, JSON.stringify({ at: today(), data: state })); // undo path for a wrong file
  if (!lsSet(KEY, JSON.stringify(d))) throw new Error('storage');
  load();
}
export function resetAll() { clearTimeout(saveTimer); saveTimer = null; try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_BAK); } catch {} load(); save(true); }
