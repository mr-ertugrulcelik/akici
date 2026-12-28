// Pronunciation: a hardened wrapper around the Web Speech API, with recorded-audio fallback for single words.
//
// Public API (stable):
//   Audio.init(settings)                         settings: {accent, rate, voice}
//   Audio.speak(text, {rate, slow, onend, el})   slow: clearly slower playback that doesn't rely on the engine
//                                                honouring rate (see speakSlow). el gets class "playing" while speaking; onend ALWAYS fires exactly
//                                                once (finished, interrupted, failed or timed out). Returns a Promise
//                                                that resolves with the end reason (never rejects).
//   Audio.stop()
//   Audio.supported                              true if speechSynthesis exists
//   Audio.voices() -> [{name, lang}]             usable English voices, best first (current accent first)
//   Audio.setVoice(name) · Audio.setAccent('en-GB'|'en-US') · Audio.setRate(n)
// Additions:
//   Audio.voice() -> {name, lang} | null         the voice that will be used right now
//   Audio.prefetch(text)                         warm the recorded-audio cache for a word (used by slow mode)
//   Audio.onVoices(cb) -> unsubscribe            cb() whenever the voice list changes (voices load asynchronously)
//   Audio.ready() -> Promise                     resolves once voice loading has settled (loaded or given up)
//
// Problems handled (see comments inline):
//   - voices load asynchronously; Safari often never fires "voiceschanged" -> event + short polling
//   - iOS/Chrome need the first speak() inside a user gesture -> unlock on first click/touch/key
//   - Chrome drops speak() right after cancel() -> tiny defer when something had to be cancelled
//   - Chrome stops remote voices after ~15 s -> pause/resume keepalive
//   - Chrome sometimes sticks in "speaking" and never starts -> start watchdog, cancel + retry once
//   - onend/onerror sometimes never fire; utterances get garbage-collected -> keep a reference + length-based timeout
//   - remote voices fail offline -> mark voice bad and retry with the next best voice
//   - page hidden / app backgrounded -> don't start, stop on hide, clean a stuck queue on return
//   - no TTS or no English voice -> recorded audio from dictionaryapi.dev for single words, quiet failure otherwise

const synth = typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
const ttsSupported = !!(synth && window.SpeechSynthesisUtterance);
const UA = navigator.userAgent || '';
const IS_ANDROID = /Android/i.test(UA);

let accent = 'en-GB', rate = 0.9, wantName = '';
let voiceList = [];          // ranked English voices: [{v: SpeechSynthesisVoice, name, lang, score}]
let rawVoiceCount = 0;       // how many voices (any language) the engine reports
let chosen = null;           // entry from voiceList
let voicesSettled = false;   // true once voices loaded or polling gave up
let listSig = '';
const badVoices = new Set(); // voice names that errored this session (e.g. remote voices while offline)
const listeners = new Set();
let settleResolve; const settledP = new Promise((r) => { settleResolve = r; });

let unlocked = false;        // a user gesture has happened (speech allowed on iOS/Chrome)
let job = null;              // the one active speak request
let jobSeq = 0;

// ---------------------------------------------------------------------------------------------------------------
// Voice ranking

const norm = (lang) => String(lang || '').replace('_', '-').toLowerCase();
const isEnglish = (lang) => /^en(-|$)/.test(norm(lang));
const baseName = (name) => String(name || '').replace(/\s*\(.*$/, '').trim().toLowerCase();

// Novelty/effect voices from macOS/iOS (English names + the Turkish localizations macOS shows to this audience).
const NOVELTY = new Set(['albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged', 'good news',
  'hysterical', 'jester', 'organ', 'pipe organ', 'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox',
  'iyi haber', 'i̇yi haber', 'kötü haber', 'org', 'borular', 'çanlar', 'fısıltı']);
const NOVELTY_URI = /\.(Albert|BadNews|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|GoodNews|Hysterical|Organ|Princess|Superstar|Trinoids|Whisper|Wobble|Zarvox)$/i;
// Old robotic / character voices: usable but ranked last.
const ROBOTIC = new Set(['fred', 'junior', 'kathy', 'ralph', 'princess', 'agnes', 'vicki', 'victoria', 'bruce',
  'grandma', 'grandpa', 'rocko', 'eddy', 'flo', 'reed', 'sandy', 'shelley']);
// Natural-sounding named voices (Apple Siri-era, Microsoft neural, Android) that deserve a boost.
const GOOD = new Set(['daniel', 'serena', 'kate', 'oliver', 'arthur', 'martha', 'stephanie', 'jamie', 'samantha', 'ava',
  'allison', 'susan', 'tom', 'alex', 'evan', 'nathan', 'zoe', 'joelle', 'noelle', 'nicky', 'aaron', 'karen', 'moira',
  'tessa', 'lee', 'sonia', 'libby', 'ryan', 'maisie', 'thomas', 'aria', 'jenny', 'guy', 'michelle', 'christopher',
  'eric', 'roger', 'steffan', 'emma', 'brian', 'andrew', 'ana']);

const isNovelty = (v) => NOVELTY.has(baseName(v.name)) || NOVELTY_URI.test(v.voiceURI || '');

function accentScore(lang) {
  const l = norm(lang), want = accent.toLowerCase();
  if (l === want) return 200;
  if (l === 'en-gb' || l === 'en-us') return 60;                // the other main teaching accent
  if (/^en-(au|ie|nz|ca)$/.test(l)) return 45;
  if (l === 'en') return 40;
  if (l === 'en-za') return 30;
  return 15;                                                     // en-IN, en-NG, ...
}

function qualityScore(v) {
  const n = v.name || '', uri = v.voiceURI || '', b = baseName(n);
  let s = 0;
  if (/online \(natural\)|natural|neural/i.test(n)) s += 60;      // Edge/Windows neural voices (Sonia, Libby, Aria...)
  if (/premium/i.test(n) || /\.premium\./i.test(uri)) s += 60;   // Apple premium
  else if (/enhanced/i.test(n) || /\.enhanced\./i.test(uri)) s += 50; // Apple enhanced
  if (/siri/i.test(n)) s += 45;
  if (/^google/i.test(n)) s += 25;                                // Chrome desktop network voices
  if (GOOD.has(b)) s += 30;
  if (/microsoft/i.test(n) && !/natural/i.test(n)) s += 5;        // Hazel/George/Zira/David desktop voices
  if (/network/i.test(n) || /network/i.test(uri)) s += 8;         // Android Google TTS network variants
  // Big enough that a natural voice of a neighbouring accent beats a robotic one of the exact accent.
  if (ROBOTIC.has(b) || /\.eloquence\./i.test(uri)) s -= 160;
  if (/espeak|mbrola|festival/i.test(n + ' ' + uri)) s -= 40;     // Linux robotic engines
  if (v.localService) s += 6;                                     // lower latency, works offline, no 15 s cut-off
  else if (!navigator.onLine) s -= 300;                           // remote voices can't work offline
  if (v.default) s += 3;
  return s;
}

function refreshVoices() {
  let all = [];
  try { all = synth ? synth.getVoices() || [] : []; } catch { all = []; }
  rawVoiceCount = all.length;
  const seen = new Set();
  let en = all.filter((v) => {
    if (!isEnglish(v.lang)) return false;
    const k = v.name + '|' + norm(v.lang);                        // iOS sometimes lists duplicates
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  const serious = en.filter((v) => !isNovelty(v));
  if (serious.length) en = serious;                               // novelty voices only as an absolute last resort
  voiceList = en
    .map((v, i) => ({ v, name: v.name, lang: v.lang.replace('_', '-'), score: accentScore(v.lang) + qualityScore(v) - (badVoices.has(v.name) ? 1000 : 0), i }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
}

function pick() {
  refreshVoices();
  const usable = voiceList.filter((e) => !badVoices.has(e.name));
  chosen = (wantName && usable.find((e) => e.name === wantName)) || usable[0] || null;
  const sig = voiceList.map((e) => e.name + e.lang).join(',');
  if (sig !== listSig) {
    listSig = sig;
    listeners.forEach((cb) => { try { cb(); } catch (e) { setTimeout(() => { throw e; }); } });
  }
}

// Voices arrive asynchronously: listen for the event AND poll, because Safari often never fires it.
let polling = false;
function loadVoices() {
  if (!ttsSupported) { settle(); return; }
  pick();
  if (rawVoiceCount) settle();                                   // loaded (even if none of them is English)
  if (polling || rawVoiceCount) return;
  polling = true;
  let tries = 0;
  const t = setInterval(() => {
    pick();
    if (rawVoiceCount || ++tries >= 24) { clearInterval(t); polling = false; settle(); } // ~6 s max
  }, 250);
}
function settle() { if (!voicesSettled) { voicesSettled = true; settleResolve(); } }

// ---------------------------------------------------------------------------------------------------------------
// User-gesture unlock (iOS Safari/PWA and Chrome refuse speech before the first interaction)

function unlock(e) {
  if (unlocked) return;
  unlocked = true;
  ['click', 'touchend', 'keydown'].forEach((t) => document.removeEventListener(t, unlock, true));
  // A [data-speak] tap speaks for real inside this same gesture; no need for the silent primer.
  const speakTarget = e && e.target && e.target.closest && e.target.closest('[data-speak]');
  if (ttsSupported && !speakTarget && !job) {
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0; u.rate = 2; if (chosen) u.voice = chosen.v; u.lang = chosen ? chosen.lang : accent;
      unlock.u = u;                                               // keep a reference (GC bug)
      synth.speak(u);
    } catch { /* ignore */ }
  }
  // Prime the <audio> element too, so recorded-audio fallback can play later outside a gesture on iOS.
  if (needsRecorded()) primeMedia();
}

// ---------------------------------------------------------------------------------------------------------------
// Recorded-audio fallback (free Dictionary API), single words only

const dictCache = new Map();  // word -> Promise<url|null>
let media = null;

function mediaEl() {
  if (!media) { media = document.createElement('audio'); media.preload = 'auto'; media.setAttribute('playsinline', ''); }
  return media;
}

// A 50 ms silent WAV, generated once, to unlock the media element inside a gesture.
let silentUrl = '';
function primeMedia() {
  try {
    if (!silentUrl) {
      const n = 400, buf = new ArrayBuffer(44 + n), d = new DataView(buf);
      const w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); d.setUint32(16, 16, true);
      d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true);
      d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true);
      for (let i = 0; i < n; i++) d.setUint8(44 + i, 128);
      silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    }
    const m = mediaEl(); m.src = silentUrl; m.volume = 0;
    const p = m.play(); if (p && p.catch) p.catch(() => {});
  } catch { /* ignore */ }
}

const wordKey = (text) => {
  const t = String(text).trim().replace(/[.!?,;:]+$/, '').replace(/[’]/g, "'");
  return /^[A-Za-z][A-Za-z' -]{0,29}$/.test(t) && t.split(/\s+/).length <= 2 ? t.toLowerCase() : '';
};

function lookupRecording(word) {
  if (dictCache.has(word)) return dictCache.get(word);
  const p = (async () => {
    if (!window.fetch || navigator.onLine === false) return null;
    const ctl = window.AbortController ? new AbortController() : null;
    const t = setTimeout(() => ctl && ctl.abort(), 5000);
    try {
      const res = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word), ctl ? { signal: ctl.signal } : {});
      if (!res.ok) return null;
      const data = await res.json();
      const urls = (Array.isArray(data) ? data : []).flatMap((e) => (e.phonetics || []).map((ph) => ph && ph.audio))
        .filter((u) => typeof u === 'string' && u).map((u) => (u.startsWith('//') ? 'https:' + u : u));
      return urls.length ? urls : null;                          // "not found" / no audio: cached as null
    } catch {
      dictCache.delete(word);                                     // network hiccup: allow a later retry
      return null;
    } finally { clearTimeout(t); }
  })();
  dictCache.set(word, p);
  return p;
}

function bestRecording(urls) {
  if (!urls || !urls.length) return null;
  const pref = accent === 'en-US' ? ['-us.', '-uk.', '-au.'] : ['-uk.', '-us.', '-au.'];
  for (const tag of pref) { const u = urls.find((x) => x.toLowerCase().includes(tag)); if (u) return u; }
  return urls[0];
}

// Recorded audio is needed when TTS is missing, or voices settled and none of them is English.
const needsRecorded = () => !ttsSupported || (voicesSettled && !voiceList.length);

async function playRecorded(j, maxWait = 0) {
  const word = wordKey(j.text);
  if (!word) return false;
  let found = lookupRecording(word);
  // Slow mode can't keep the learner waiting on a slow network: give up early and fall back to TTS.
  if (maxWait) found = Promise.race([found, new Promise((r) => setTimeout(() => r(null), maxWait))]);
  const url = bestRecording(await found);
  if (!url || j.done) return false;
  return new Promise((resolve) => {
    const m = mediaEl();
    let settled = false;
    const end = (ok) => {
      if (settled) return; settled = true;
      m.onended = m.onerror = m.onplaying = null; clearTimeout(j.mediaTimer);
      resolve(ok);
    };
    j.stopMedia = () => { try { m.pause(); } catch { /* ignore */ } end(true); };
    m.onended = () => end(true);
    m.onerror = () => end(false);
    // Safety net: a word recording is never longer than a few seconds (longer when slowed down).
    j.mediaTimer = setTimeout(() => { try { m.pause(); } catch { /* ignore */ } end(true); }, j.slow ? 14000 : 9000);
    try {
      m.src = url; m.volume = 1;
      // Set after src (loading resets playbackRate to defaultPlaybackRate) and keep pitch natural.
      const pr = j.slow ? SLOW_MEDIA_RATE : j.rate < 0.8 ? 0.75 : 1;
      m.defaultPlaybackRate = pr; m.playbackRate = pr;
      if ('preservesPitch' in m) m.preservesPitch = true; else if ('webkitPreservesPitch' in m) m.webkitPreservesPitch = true;
      m.onplaying = () => { if (m.playbackRate !== pr) m.playbackRate = pr; };
      const p = m.play();
      if (p && p.catch) p.catch(() => end(false));               // autoplay blocked etc. -> fail quietly
    } catch { end(false); }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Speaking

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Slow mode: TTS at roughly half the learner's normal speed, recordings at 65 %, words a clear pause apart.
const SLOW_FACTOR = 0.55, SLOW_MIN = 0.3, SLOW_MAX = 0.6, SLOW_MEDIA_RATE = 0.65, SLOW_GAP_MS = 280;
const slowRate = () => clamp(rate * SLOW_FACTOR, SLOW_MIN, SLOW_MAX);

// Generous upper bound for how long an utterance can take, from text length and rate.
const estimateMs = (text, r) => (String(text).length / (13 * r)) * 1000 * 1.8 + 2500;

function finish(j, reason) {
  if (!j || j.done) return;
  j.done = true;
  clearTimeout(j.startTimer); clearTimeout(j.endTimer); clearTimeout(j.deferTimer); clearTimeout(j.mediaTimer);
  clearInterval(j.keepAlive);
  if (j.u) j.u.onstart = j.u.onend = j.u.onerror = null;
  if (j.stopMedia) { const s = j.stopMedia; j.stopMedia = null; s(); }
  if (j.el && j.el.classList) j.el.classList.remove('playing');
  if (job === j) job = null;
  if (j.onend) { try { j.onend(reason); } catch (e) { setTimeout(() => { throw e; }); } }
  j.resolve(reason);
}

function cancelSynth() {
  if (!ttsSupported) return;
  try { synth.cancel(); } catch { /* ignore */ }
}

// One TTS attempt. Resolves to 'end' | 'error:<code>' | 'stuck' | 'timeout' | 'aborted'.
function ttsAttempt(j, entry, text = j.text) {
  return new Promise((resolve) => {
    if (j.done) { resolve('aborted'); return; }
    let u;
    try { u = new SpeechSynthesisUtterance(text); } catch { resolve('error:construct'); return; }
    j.u = u;                                                       // strong reference: avoids GC'd utterances losing onend
    if (entry) u.voice = entry.v;
    u.lang = entry ? entry.lang : accent;
    u.rate = j.rate; u.pitch = 1; u.volume = 1;
    let started = false, over = false;
    const done = (r) => {
      if (over) return; over = true;
      clearTimeout(j.startTimer); clearTimeout(j.endTimer); clearInterval(j.keepAlive);
      u.onstart = u.onend = u.onerror = null;
      resolve(r);
    };
    u.onstart = () => {
      started = true;
      clearTimeout(j.startTimer);
      // Re-arm the end timeout from the real start.
      clearTimeout(j.endTimer);
      j.endTimer = setTimeout(() => { if (job === j) cancelSynth(); done('timeout'); }, estimateMs(text, j.rate));
      // Chrome desktop silently stops remote (Google) voices after ~15 s; pause/resume keeps them alive.
      // Not on Android, where pause() ends speech for good.
      if (entry && !entry.v.localService && !IS_ANDROID) {
        j.keepAlive = setInterval(() => {
          if (!synth.speaking) return;
          try { synth.pause(); synth.resume(); } catch { /* ignore */ }
        }, 10000);
      }
    };
    u.onend = () => done('end');
    u.onerror = (ev) => done('error:' + ((ev && ev.error) || 'unknown'));
    // Watchdog: if speech hasn't started in time, the engine is stuck (or blocked without telling us).
    const startWait = entry && !entry.v.localService ? 5000 : 3000;
    j.startTimer = setTimeout(() => { if (!started) done('stuck'); }, startWait);
    // Overall safety net in case onstart never fires but speech still plays and onend is lost.
    j.endTimer = setTimeout(() => done(started ? 'timeout' : 'stuck'), startWait + estimateMs(text, j.rate));
    try {
      if (synth.paused) synth.resume();                           // iOS can be left paused after an interruption
      synth.speak(u);
    } catch { done('error:speak'); }
  });
}

// Speak one piece of text with retries and voice fallback. Resolves to 'end' | 'timeout' | a stop code
// ('interrupted', 'canceled', 'not-allowed', 'aborted', 'blocked') | 'failed'. Never calls finish().
async function speakTts(j, text) {
  if (!chosen || !voiceList.length) pick();
  let entry = chosen;
  for (let attempt = 0; attempt < 3 && !j.done; attempt++) {
    const r = await ttsAttempt(j, entry, text);
    if (j.done) return 'aborted';
    if (r === 'end' || r === 'timeout') return r;
    const code = r.replace('error:', '');
    if (code === 'interrupted' || code === 'canceled' || code === 'not-allowed' || code === 'aborted') return code; // stopped, or no gesture yet
    if (code === 'audio-busy' || code === 'audio-hardware') return 'failed';   // not the voice's fault
    if (r === 'stuck') {
      cancelSynth();                                               // un-stick Chrome's queue, then retry once
      if (!unlocked) return 'blocked';                             // Safari ignores pre-gesture speech silently
      if (attempt >= 1) break;
      await wait(80, j);
      continue;
    }
    // Voice-specific failure (offline remote voice, missing voice data...): drop it and try the next best one.
    if (entry) { badVoices.add(entry.name); pick(); }
    const next = chosen && (!entry || chosen.name !== entry.name) ? chosen : null;
    if (!next && !entry) break;
    entry = next;                                                  // null => let the engine choose by lang
    await wait(60, j);
  }
  return 'failed';
}

const STOPPED = new Set(['interrupted', 'canceled', 'not-allowed', 'aborted', 'blocked']);

// Slow mode. Lowering utterance.rate alone is not enough: some engines barely stretch a short word, and on recent
// iOS versions the rate is sometimes ignored altogether. So, in order:
//   1. a single word with a human recording -> the recording, time-stretched by the media element (pitch kept);
//   2. several words -> one utterance per word at the slow rate, with a pause in between;
//   3. otherwise -> one utterance at the slow rate.
// Words spoken on their own, except small function words, which stay glued to their neighbour: "a" alone would be
// read as the letter /eɪ/ ("a lot" -> one chunk; "in front of" -> one chunk; "look after" -> two).
const GLUE = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'for', 'by', 'with', 'from', 'up', 'as', 'and', 'or']);
function slowChunks(text) {
  const out = [];
  let pending = '';
  for (const w of text.split(' ')) {
    const bare = w.toLowerCase().replace(/[^a-z']/g, '');
    if (GLUE.has(bare)) { pending = pending ? pending + ' ' + w : w; continue; }
    out.push(pending ? pending + ' ' + w : w); pending = '';
  }
  if (pending) { if (out.length) out[out.length - 1] += ' ' + pending; else out.push(pending); }
  return out;
}

async function speakSlow(j) {
  const word = wordKey(j.text);
  if (word && navigator.onLine !== false && await playRecorded(j, 1500)) return 'end';
  if (j.done) return 'aborted';
  if (!ttsSupported) return 'unsupported';
  const parts = slowChunks(j.text);
  if (parts.length < 2 || parts.length > 8) return speakTts(j, j.text);
  let r = 'end';
  for (let i = 0; i < parts.length && !j.done; i++) {
    if (i) await wait(SLOW_GAP_MS, j);
    if (j.done) break;
    r = await speakTts(j, parts[i]);
    if (r !== 'end' && r !== 'timeout') return r;
  }
  return j.done ? 'aborted' : r;
}

async function run(j) {
  const word = wordKey(j.text);
  // No TTS or no English voice: recorded audio first for single words.
  if (needsRecorded() && word) {
    if (await playRecorded(j)) { finish(j, 'end'); return; }
    if (j.done) return;
  }
  if (!ttsSupported) { finish(j, 'unsupported'); return; }

  const r = j.slow ? await speakSlow(j) : await speakTts(j, j.text);
  if (j.done) return;
  if (r === 'end' || r === 'timeout') { finish(j, r); return; }
  if (STOPPED.has(r) || r === 'unsupported') { finish(j, r); return; }
  // TTS failed: last resort for single words is the recorded pronunciation.
  if (word && unlocked && !needsRecorded() && await playRecorded(j)) { finish(j, 'end'); return; }
  cancelSynth();
  finish(j, 'failed');
}

const wait = (ms, j) => new Promise((r) => { j.deferTimer = setTimeout(r, ms); });

// Stop whatever is playing without touching unrelated .playing classes.
function halt(reason) {
  const j = job;
  job = null;
  if (ttsSupported && (synth.speaking || synth.pending || j)) cancelSynth();
  if (media && !media.paused) { try { media.pause(); } catch { /* ignore */ } }
  if (j) finish(j, reason);
}

// ---------------------------------------------------------------------------------------------------------------
// Page lifecycle: never talk from a hidden page; clear stale state when coming back.

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) halt('hidden');
    else if (ttsSupported) {
      if (!job && (synth.speaking || synth.pending || synth.paused)) cancelSynth();
      if (!rawVoiceCount) loadVoices();
    }
  });
  window.addEventListener('pagehide', () => halt('hidden'));      // Chrome keeps talking across reloads otherwise
  window.addEventListener('online', () => { if (ttsSupported) { badVoices.clear(); pick(); } });
  window.addEventListener('offline', () => { if (ttsSupported) pick(); });
  ['click', 'touchend', 'keydown'].forEach((t) => document.addEventListener(t, unlock, true));
}

let inited = false;

export const Audio = {
  supported: ttsSupported,

  init(settings = {}) {
    accent = settings.accent === 'en-US' ? 'en-US' : settings.accent === 'en-GB' ? 'en-GB' : accent;
    if (settings.rate) rate = clamp(Number(settings.rate) || rate, 0.5, 1.5);
    wantName = settings.voice || '';
    if (!ttsSupported) { settle(); return; }
    if (!inited) {
      inited = true;
      const onChange = () => { pick(); if (rawVoiceCount) settle(); };
      if (synth.addEventListener) synth.addEventListener('voiceschanged', onChange);
      else synth.onvoiceschanged = onChange;
      cancelSynth();                                               // clear speech left over from a previous page
    }
    loadVoices();
  },

  voices() { return voiceList.map((e) => ({ name: e.name, lang: e.lang })); },
  voice() { if (!chosen && ttsSupported) pick(); return chosen ? { name: chosen.name, lang: chosen.lang } : null; },
  onVoices(cb) { listeners.add(cb); return () => listeners.delete(cb); },
  ready() { return settledP; },
  prefetch(text) {
    const w = wordKey(text);
    if (w && navigator.onLine !== false) lookupRecording(w).catch(() => {});
  },

  setVoice(name) { wantName = name || ''; if (ttsSupported) pick(); },
  setAccent(a) {
    accent = a === 'en-US' ? 'en-US' : 'en-GB';
    // An explicit voice of the other accent would make the switch inaudible; fall back to automatic choice.
    const w = wantName && voiceList.find((e) => e.name === wantName);
    if (w && norm(w.lang) !== accent.toLowerCase()) wantName = '';
    if (ttsSupported) pick();
  },
  setRate(r) { rate = clamp(Number(r) || rate, 0.5, 1.5); },

  stop() {
    halt('stopped');
    document.querySelectorAll('.speak.playing').forEach((b) => b.classList.remove('playing'));
  },

  speak(text, { rate: r, slow = false, onend, el } = {}) {
    let resolve; const p = new Promise((res) => { resolve = res; });
    const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    const jr = slow ? slowRate() : clamp(Number(r) || rate, SLOW_MIN, 1.5);
    const j = { id: ++jobSeq, text: t, rate: jr, slow: !!slow, onend, el, resolve, done: false };
    const hadSomething = !!job || (ttsSupported && (synth.speaking || synth.pending));
    halt('interrupted');
    if (!t) { finish(j, 'empty'); return p; }
    if (typeof document !== 'undefined' && document.hidden) { finish(j, 'hidden'); return p; }
    if (!ttsSupported && !wordKey(t)) { finish(j, 'unsupported'); return p; }
    job = j;
    if (el && el.classList) el.classList.add('playing');
    // The slowed recording plays after an await; unlock the media element now, inside the tap (iOS).
    if (slow && wordKey(t) && navigator.onLine !== false) primeMedia();
    // Chrome may drop a speak() issued in the same tick as cancel(). Defer a little — but only once a gesture has
    // unlocked speech, because the very first speak on iOS must run synchronously inside the gesture.
    const go = () => { if (!j.done) run(j).catch(() => finish(j, 'failed')); };
    if (hadSomething && unlocked) j.deferTimer = setTimeout(go, 60);
    else go();
    return p;
  },
};
