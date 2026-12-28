// Word learning & review session engine.
import { S, introduce, proveKnown, grade, addXp, touchStreak, day, save, MASTERED, requestPersist } from '../store.js';
import { nextNewWords, dueWords, distractors, W, allWords, newLeftToday, posTr, CATS, headword, findToken, highlightEx, gapOptions, homophones } from '../data.js';
import { Audio } from '../audio.js';
import { icon, esc, pic, shuffle, confetti, sfx, toast, modal, buzz, countUp, replaceRoute } from '../ui.js';
import { compare, feedback, actionBar, optionKeys, wordBank, tokenize, modalOpen } from '../check.js';

const XP_RIGHT = 10, XP_DONE = 15, XP_PERFECT = 10;
const shortTr = (w) => w.tr.split(',').slice(0, 2).map((s) => s.trim()).join(', ');
let vocabSet = null; // every headword: a real word typed by mistake is never "just a typo"
const vocab = () => (vocabSet ||= new Set(allWords().flatMap((w) => w.w.toLowerCase().split(',').map((x) => x.trim()))));
const highlight = (w) => highlightEx(w, esc);
const speakBtn = (text, label = 'Dinle', cls = 'brand') => `<button class="icon-btn ${cls} speak" data-speak="${esc(text)}" aria-label="${esc(label)}">${icon('speaker')}</button>`;
const slowBtn = (text) => `<button class="icon-btn speak slow" data-speak="${esc(text)}" data-slow="1" aria-label="Yavaş dinle">${icon('turtle')}</button>`;
const autoplay = (text, delay = 250) => { if (S().settings.autoplay) setTimeout(() => Audio.speak(text), delay); };

// ---------------- plan building ----------------
function planFor(mode, arg) {
  const st = S();
  let newW = [], rev = [], title = 'Ders';
  if (mode === 'daily') { rev = dueWords(20); newW = nextNewWords(Math.min(newLeftToday(), rev.length >= 15 ? 3 : 5)); title = 'Günlük ders'; }
  else if (mode === 'new') { newW = nextNewWords(5); title = 'Yeni kelimeler'; }
  else if (mode === 'cat') { newW = nextNewWords(5, { cat: arg }); title = CATS[arg]?.[0] || 'Konu'; if (!newW.length) rev = weakest(10, (w) => w.cat === arg); }
  else if (mode === 'level') { newW = nextNewWords(5, { level: arg }); title = `${arg} kelimeleri`; }
  else if (mode === 'word') { const w = W(arg); if (w) { if (st.words[w.id]) rev = [w]; else newW = [w]; } title = 'Kelime'; }
  else if (mode === 'all') { rev = dueWords(20); if (!rev.length) rev = weakest(12); title = 'Tekrar'; }
  else if (mode === 'listen') { rev = weakest(10); if (rev.length < 4) newW = nextNewWords(5); title = 'Dinleme pratiği'; }
  else { rev = weakest(12); if (rev.length < 4) newW = nextNewWords(5); title = 'Pratik'; }

  const steps = [];
  const listenMode = mode === 'listen';
  // Reviews first (warm-up), then new words in groups of up to 5.
  for (const w of shuffle(rev)) steps.push({ kind: 'ex', w, type: listenMode ? pickListen(w) : reviewType(w) });
  for (let g = 0; g < newW.length; g += 5) {
    const grp = newW.slice(g, g + 5);
    grp.forEach((w) => steps.push({ kind: 'intro', w }));
    const ex1 = grp.map((w) => ({ kind: 'ex', w, type: listenMode ? 'listen' : (Math.random() < .5 ? 'en2tr' : 'listen') }));
    const ex2 = grp.map((w) => ({ kind: 'ex', w, type: listenMode ? 'listenType' : pick(['tr2en', 'gap', 'spell'], w) }));
    steps.push(...shuffle(ex1), ...shuffle(ex2));
  }
  // One sentence-building exercise per session when possible.
  const cand = [...newW, ...rev].filter((w) => tokenize(w.ex).length >= 4 && tokenize(w.ex).length <= 11);
  if (cand.length && !listenMode) steps.push({ kind: 'ex', w: cand[Math.floor(Math.random() * cand.length)], type: 'build' });
  return { steps, newW, rev, title };
}
function weakest(n, filter = () => true) {
  const st = S();
  return Object.entries(st.words).filter(([, c]) => !c.k).map(([id, c]) => [W(id), c]).filter(([w]) => w && filter(w))
    .sort((a, b) => (a[1].b - b[1].b) || ((b[1].w - b[1].r) - (a[1].w - a[1].r)) || (Math.random() - .5)).slice(0, n).map(([w]) => w);
}
function pick(types, w) {
  const ok = types.filter((t) => t !== 'gap' || (headword(w).length >= 3 && findToken(w)));
  return ok[Math.floor(Math.random() * ok.length)];
}
function pickListen(w) { return pick(['listen', 'listenType'], w); }
function reviewType(w) {
  const b = S().words[w.id]?.b || 0;
  if (b <= 1) return pick(['en2tr', 'listen', 'tr2en'], w);
  if (b <= 3) return pick(['tr2en', 'gap', 'listen', 'spell'], w);
  return pick(['spell', 'gap', 'listenType', 'tr2en'], w);
}
const EASIER = { spell: 'tr2en', listenType: 'listen', gap: 'en2tr', tr2en: 'en2tr', build: 'build', listen: 'en2tr', en2tr: 'tr2en' };

// ---------------- render ----------------
export async function render(root, { params, go }) {
  const mode = params[0] || 'daily', arg = params[1];
  const bad = (mode === 'cat' && !CATS[arg]) || (mode === 'level' && !['A1', 'A2', 'B1', 'B2'].includes(arg)) || (mode === 'word' && !W(arg));
  if (bad) {
    root.innerHTML = `<div class="empty" style="padding-top:80px"><div class="e">${icon('search')}</div><h3>${mode === 'word' ? 'Kelime bulunamadı' : mode === 'cat' ? 'Konu bulunamadı' : 'Seviye bulunamadı'}</h3><p>Bağlantı eski veya hatalı olabilir.</p>
      <div class="stack mt"><button class="btn" data-a="words">Kelimelere git</button><button class="btn ghost" data-a="home">Ana sayfa</button></div></div>`;
    root.onclick = (e) => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) replaceRoute(a); };
    return;
  }
  const plan = planFor(mode, arg);
  if (!plan.steps.length) {
    const anyNew = nextNewWords(1).length > 0, anyCards = Object.keys(S().words).length > 0;
    const [msg, act, label] = mode === 'cat' && !anyCards ? ['Bu konudaki tüm kelimeleri gördün.', 'words', 'Kelimelere dön']
      : anyNew ? [mode === 'all' || mode === 'listen' ? 'Henüz tekrar edilecek kelimen yok. Önce birkaç yeni kelime öğrenelim!' : 'Şu an çalışılacak kelime yok. Yeni kelimeler öğrenmeye ne dersin?', 'learn/new', 'Yeni kelimeler öğren']
      : ['Tüm kelimeleri öğrendin — inanılmaz! Pekiştirmek için pratik yapabilirsin.', 'learn/practice', 'Pratik yap'];
    root.innerHTML = `<div class="empty" style="padding-top:80px"><div class="e">${icon('sparkle')}</div><h3>Her şey tamam!</h3><p>${msg}</p>
      <div class="stack mt"><button class="btn" data-a="${act}">${label}</button><button class="btn ghost" data-a="home">Ana sayfa</button></div></div>`;
    root.onclick = (e) => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) go(a); };
    return;
  }
  const queue = plan.steps.slice();
  const result = new Map(); // id -> ok(first try for all its exercises)
  const requeued = new Map();
  const known = new Set(); // "Zaten biliyorum" during this session
  let done = 0, rightFirst = 0, answered = 0, firstTries = 0, combo = 0, bestCombo = 0, xp = 0, quit = false, detach = null, persisted = false;
  const startedAt = Date.now();

  root.innerHTML = `<div class="session-top">
      <button class="icon-btn plain" data-quit aria-label="Dersi bitir">${icon('x')}</button>
      <div class="progress"><i style="width:0%"></i></div>
      <span class="combo" aria-live="polite"></span></div>
    <div class="stage"></div><div class="spacer-footer"></div>`;
  const stage = root.querySelector('.stage'), bar = root.querySelector('.progress > i'), comboEl = root.querySelector('.combo');
  root.querySelector('[data-quit]').onclick = () => {
    if (modalOpen()) return;
    const m = modal(`<h2>Dersi bitirmek istiyor musun?</h2><p class="muted mt">Şu ana kadarki ilerlemen kaydedilecek.</p>
      <div class="stack mt"><button class="btn" data-close>Devam et</button><button class="btn ghost" data-end>Bitir</button></div>`);
    m.el.querySelector('[data-end]').onclick = () => { m.close(); quit = true; finish(true); };
  };
  const setProgress = () => { bar.style.width = `${(done / (done + queue.length)) * 100}%`; };

  async function loop() {
    while (queue.length && !quit) {
      setProgress();
      const step = queue.shift();
      detach && detach(); detach = null;
      if (step.kind === 'intro') {
        const claims = await intro(step.w);
        if (quit) return;
        if (claims) {
          // "Biliyorum": the app checks it instead of taking the learner's word for it.
          const ok = await exercise({ kind: 'ex', w: step.w, type: 'spell', proof: true });
          if (quit) return;
          answered++; firstTries++;
          if (ok) {
            proveKnown(step.w.id); result.set(step.w.id, true); known.add(step.w.id); dropWord(step.w.id);
            rightFirst++; combo++; bestCombo = Math.max(bestCombo, combo); xp += XP_RIGHT;
            toast(`Biliyormuşsun! "${headword(step.w)}" birkaç gün sonra tekrar sorulacak.`, 2600);
          } else {
            combo = 0; result.set(step.w.id, false); // counts as a miss: the word starts from the first box
            toast('Sorun değil, bu kelimeyi birlikte öğrenelim.', 2200);
          }
        }
        done++; continue;
      }
      if (known.has(step.w.id)) { done++; continue; }
      const ok = await exercise(step);
      if (quit) return;
      answered++;
      if (!step.retry) firstTries++;
      if (ok) {
        combo++; bestCombo = Math.max(bestCombo, combo);
        if (!step.retry) { rightFirst++; xp += XP_RIGHT + (combo % 5 === 0 ? 5 : 0); }
      } else {
        combo = 0;
        result.set(step.w.id, false);
        const key = step.w.id + ':' + (step.orig || step.type);
        const n = (requeued.get(key) || 0) + 1; requeued.set(key, n);
        // Re-ask a little later in an easier format (max twice per exercise).
        if (n <= 2) queue.splice(Math.min(queue.length, 2 + Math.floor(Math.random() * 3)), 0, { ...step, type: EASIER[step.type] || step.type, retry: true, orig: step.orig || step.type });
      }
      if (!result.has(step.w.id)) result.set(step.w.id, true);
      comboEl.innerHTML = combo >= 3 ? `${icon('flame', 'inline')} ${combo}` : '';
      done++;
    }
    if (!quit) finish(false);
  }
  function dropWord(id) { for (let i = queue.length - 1; i >= 0; i--) if (queue[i].w.id === id) queue.splice(i, 1); }

  // ---- intro card ----
  function intro(w) {
    introduce(w.id);
    stage.innerHTML = `<p class="q-title center">Yeni kelime</p>
      <div class="card flash mt">
        ${pic(w.e, w.id, 168)}
        <div class="row head-row"><div class="word" lang="en">${esc(w.w)}</div>${speakBtn(headword(w))}${slowBtn(headword(w))}</div>
        <div class="ipa">${esc(w.ipa || '')}</div>
        <div class="meta"><span class="badge ${w.lvl}">${w.lvl}</span><span class="badge soft">${esc(posTr(w.pos))}</span>${w.gloss ? `<span class="badge soft">${esc(w.gloss)}</span>` : ''}</div>
        <div class="tr">${esc(w.tr)}</div>
        <div class="example"><div class="grow"><div class="en" lang="en">${highlight(w)}</div><div class="extr">${esc(w.exTr)}</div></div>${speakBtn(w.ex, 'Cümleyi dinle')}</div>
        ${w.note ? `<div class="note">${icon('bulb')}<span>${esc(w.note)}</span></div>` : ''}
      </div>`;
    autoplay(headword(w));
    return new Promise((res) => {
      const bar2 = document.createElement('div'); bar2.className = 'footer-bar';
      bar2.innerHTML = `<div class="in two"><button class="btn secondary" data-k>Biliyorum, test et</button><button class="btn" data-c>Devam ${icon('chev')}</button></div>`;
      root.querySelector('.footer-bar')?.remove(); root.appendChild(bar2);
      const onKey = (e) => { if (e.key === 'Enter' && !modalOpen() && !e.target.closest?.('button')) { e.preventDefault(); end(false); } };
      let ended = false;
      const end = (claims) => {
        if (ended) return; ended = true;
        document.removeEventListener('keydown', onKey); bar2.remove();
        res(claims);
      };
      bar2.querySelector('[data-c]').onclick = () => end(false);
      bar2.querySelector('[data-k]').onclick = () => end(true);
      setTimeout(() => document.addEventListener('keydown', onKey), 150);
    });
  }

  // ---- exercises ----
  function answerBody(w) {
    return `<b lang="en">${esc(w.w)}</b> — ${esc(w.tr)}<div class="row fb-ex"><span class="grow"><span lang="en">${highlight(w)}</span>${w.exTr ? `<small class="fb-tr">${esc(w.exTr)}</small>` : ''}</span>${speakBtn(w.ex, 'Cümleyi dinle', 'plain')}</div>`;
  }
  function choose(step, { title, main, options, correctIdx, speakOnPick, reveal }) {
    stage.innerHTML = `<p class="q-title">${title}</p>${main}
      <div class="options">${options.map((o, i) => `<button class="opt" data-i="${i}"><span class="k">${i + 1}</span><span class="grow">${esc(o)}</span></button>`).join('')}</div>`;
    root.querySelector('.footer-bar')?.remove();
    detach = optionKeys(stage);
    return new Promise((res) => {
      stage.querySelector('.options').addEventListener('click', async (e) => {
        const b = e.target.closest('.opt'); if (!b || b.disabled) return;
        const i = +b.dataset.i, ok = i === correctIdx;
        stage.querySelectorAll('.opt').forEach((x) => { x.disabled = true; });
        b.classList.add(ok ? 'right' : 'wrong');
        stage.querySelector(`.opt[data-i="${correctIdx}"]`).classList.add('right');
        if (ok) buzz(12);
        if (speakOnPick) Audio.speak(speakOnPick);
        if (reveal) stage.querySelector('.q-card')?.insertAdjacentHTML('afterbegin', `<span class="reveal-pic">${reveal}</span>`);
        detach && detach(); detach = null;
        await feedback(root, { ok, title: ok ? null : 'Doğru cevap:', body: answerBody(step.w) });
        res(ok);
      }, { once: false });
    });
  }
  function typeIt(step, { title, main, accepted, hint }) {
    stage.innerHTML = `<p class="q-title">${title}</p>${main}
      <input class="answer-input" id="ans" lang="en" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="İngilizcesini yaz…" aria-label="Cevabın (İngilizce)">
      <div class="between mt">${step.proof ? '<span></span>' : `<button class="btn ghost small" data-hint>${icon('bulb')} İpucu</button>`}<button class="btn ghost small" data-skip>Bilmiyorum</button></div>`;
    const inp = stage.querySelector('#ans');
    setTimeout(() => inp.focus({ preventScroll: true }), 60);
    const btn = actionBar(root, 'Kontrol et', { disabled: true });
    let hints = 0, submitted = false;
    const maxHints = Math.max(1, hint.length - 1); // never type the whole word for the learner
    inp.addEventListener('input', () => { btn.disabled = !inp.value.trim(); });
    const hintBtn = stage.querySelector('[data-hint]');
    if (hintBtn) hintBtn.onclick = () => {
      if (submitted) return;
      hints = Math.min(maxHints, hints + 1); inp.value = hint.slice(0, hints); inp.focus(); btn.disabled = false;
      if (hints >= maxHints) hintBtn.disabled = true;
    };
    return new Promise((res) => {
      const submit = async (skip) => {
        if (submitted) return; submitted = true;
        const val = inp.value;
        let r = skip ? 'wrong' : compare(val, accepted, { vocab: vocab() });
        let title = null;
        if (r === 'wrong' && !skip && step.type === 'listenType' && homophones(step.w).some((h) => compare(val, h.w.split(',').map((x) => x.trim()), { typo: false }) === 'right')) {
          r = 'right'; title = `Doğru duydun! Aynı okunan kelime: ${accepted[0]}`;
        }
        const ok = r !== 'wrong';
        if (r === 'typo') title = 'Neredeyse! Küçük bir yazım hatası';
        if (r === 'apos') title = 'Doğru! Kesme işaretini (\u2019) unutma';
        inp.disabled = true; inp.classList.add(ok ? 'right' : 'wrong'); if (ok) buzz(12);
        stage.querySelectorAll('[data-hint],[data-skip]').forEach((b) => { b.disabled = true; });
        btn.disabled = true;
        Audio.speak(accepted[0]);
        await feedback(root, { ok, title: title || (ok ? null : skip ? 'Doğru cevap:' : 'Doğru cevap:'), body: (ok && r !== 'right' ? `<span class="you">Senin cevabın: ${esc(val.trim())}</span><br>` : '') + answerBody(step.w) });
        res(ok);
      };
      btn.onclick = () => submit(false);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim() && !inp.disabled) { e.preventDefault(); submit(false); } });
      stage.querySelector('[data-skip]').onclick = () => submit(true);
    });
  }

  function exercise(step) {
    const w = step.w, hw = headword(w);
    switch (step.type) {
      case 'en2tr': {
        const opts = shuffle([w, ...distractors(w, 3, 'tr')]);
        autoplay(hw);
        return choose(step, {
          title: 'Bu kelimenin anlamı nedir?',
          reveal: pic(w.e, w.id, 88),
          main: `<div class="q-card no-pic"><div class="grow"><div class="q-main" lang="en">${esc(w.w)}</div><div class="sub ipa-i">${esc(w.ipa || '')}</div></div>${speakBtn(hw)}</div>`,
          options: opts.map(shortTr), correctIdx: opts.indexOf(w),
        });
      }
      case 'tr2en': {
        const opts = shuffle([w, ...distractors(w, 3, 'w')]);
        return choose(step, {
          title: 'İngilizcesi hangisi?',
          main: `<div class="q-card">${pic(w.e, w.id, 88)}<div class="grow"><div class="q-main tr">${esc(shortTr(w))}</div><div class="sub">${esc(posTr(w.pos))}</div></div></div>`,
          options: opts.map((o) => o.w), correctIdx: opts.indexOf(w), speakOnPick: hw,
        });
      }
      case 'listen': {
        const opts = shuffle([w, ...distractors(w, 3, 'w')]);
        setTimeout(() => Audio.speak(hw), 300);
        Audio.prefetch(hw);
        return choose(step, {
          title: 'Duyduğun kelime hangisi?',
          main: `<button class="big-speaker speak" data-speak="${esc(hw)}" aria-label="Tekrar dinle">${icon('speaker')}</button>
                 <div class="center"><button class="btn ghost small speak" data-speak="${esc(hw)}" data-slow="1">${icon('turtle')} Yavaş dinle</button></div>`,
          options: opts.map((o) => o.w), correctIdx: opts.indexOf(w),
        });
      }
      case 'listenType': {
        setTimeout(() => Audio.speak(hw), 300);
        Audio.prefetch(hw);
        return typeIt(step, {
          title: 'Duyduğunu yaz',
          main: `<button class="big-speaker speak" data-speak="${esc(hw)}" aria-label="Tekrar dinle">${icon('speaker')}</button>
                 <div class="center"><button class="btn ghost small speak" data-speak="${esc(hw)}" data-slow="1">${icon('turtle')} Yavaş dinle</button></div>`,
          accepted: w.w.split(',').map((s) => s.trim()), hint: hw,
        });
      }
      case 'spell':
        return typeIt(step, {
          title: step.proof ? 'Bildiğini göster: İngilizcesini ipucusuz yaz' : 'İngilizcesini yaz',
          main: `<div class="q-card">${pic(w.e, w.id, 88)}<div class="grow"><div class="q-main tr">${esc(shortTr(w))}</div><div class="sub">${esc(posTr(w.pos))} · ${hw.length} harf</div></div></div>`,
          accepted: w.w.split(',').map((s) => s.trim()), hint: hw,
        });
      case 'gap': {
        const tok = findToken(w);
        if (!tok) return exercise({ ...step, type: 'tr2en' });
        // Distractors carry the same inflection as the hidden word, so the ending doesn't give the answer away.
        const opts = shuffle([{ id: w.id, t: tok }, ...gapOptions(w, tok, 3)]);
        const i = w.ex.indexOf(tok);
        const sent = esc(w.ex.slice(0, i)) + '<span class="blank">?</span>' + esc(w.ex.slice(i + tok.length));
        return choose(step, {
          title: 'Boşluğa hangi kelime gelir?',
          main: `<div class="q-sent" lang="en">${sent}</div><p class="hint-line">${esc(w.exTr)}</p>`,
          options: opts.map((o) => o.t), correctIdx: opts.findIndex((o) => o.id === w.id), speakOnPick: w.ex,
        });
      }
      case 'build': {
        const toks = tokenize(w.ex);
        stage.innerHTML = `<p class="q-title">Cümleyi kur</p>
          <div class="q-card">${pic(w.e, w.id, 60)}<div class="q-sent tr grow" style="margin:0">${esc(w.exTr)}</div></div>
          <div id="wb"></div>`;
        const bank = wordBank(stage.querySelector('#wb'), shuffle(toks));
        const btn = actionBar(root, 'Kontrol et', { disabled: true });
        bank.onChange(() => { btn.disabled = bank.count() !== toks.length; });
        return new Promise((res) => {
          btn.onclick = async () => {
            if (btn.disabled) return;
            btn.disabled = true; bank.lock();
            const ok = compare(bank.value(), w.ex, { typo: false, strict: true }) === 'right';
            if (ok) buzz(12);
            Audio.speak(w.ex);
            await feedback(root, { ok, title: ok ? null : 'Doğru cümle:', body: `<b>${esc(w.ex)}</b><br>${esc(w.exTr)}` });
            res(ok);
          };
        });
      }
    }
    return Promise.resolve(true);
  }

  /** Save grades/XP/streak exactly once (also when the learner leaves via back button or tab bar). */
  function persist(early) {
    if (persisted) return null;
    persisted = true;
    for (const [id, ok] of result) grade(id, ok);
    const reviewed = [...result.keys()].filter((id) => !plan.newW.some((w) => w.id === id)).length;
    day().rv += reviewed;
    const acc = firstTries ? Math.round((rightFirst / firstTries) * 100) : 0;
    if (!early && answered) { xp += XP_DONE; if (acc === 100 && firstTries >= 5) xp += XP_PERFECT; }
    if (xp) addXp(xp);
    day().ms += Math.max(answered ? 1 : 0, Math.round((Date.now() - startedAt) / 60000));
    save();
    const streak = answered ? touchStreak() : { extended: false, n: S().streak.n };
    if (answered) requestPersist();
    return { reviewed, acc, streak };
  }
  function finish(early) {
    detach && detach();
    root.querySelector('.footer-bar')?.remove();
    const p = persist(early);
    if (!p) return;
    const { reviewed, acc, streak } = p;
    if (!answered) { replaceRoute('home'); return; }
    const learned = plan.newW.filter((w) => !known.has(w.id) && result.has(w.id)).length;
    const proven = known.size;
    const mastered = [...result.keys()].filter((id) => (S().words[id]?.b || 0) >= MASTERED).length;
    sfx.done(); if (!early) confetti(acc >= 80 ? 110 : 50);
    const medal = acc === 100 ? ['gold', 'trophy'] : acc >= 80 ? ['turq', 'star'] : acc >= 50 ? ['', 'check'] : ['', 'sprout'];
    stage.innerHTML = `<div class="result">
      <div class="medal brand-surface motif ${medal[0]}" aria-hidden="true"><div class="core">${icon(medal[1])}</div></div>
      <h1>${early ? 'Ders kaydedildi' : acc === 100 ? 'Kusursuz!' : acc >= 80 ? 'Harika iş!' : 'Ders tamamlandı!'}</h1>
      <p class="muted mt">${learned ? `${learned} yeni kelimeye başladın. ` : ''}${proven ? `${proven} kelimeyi zaten bildiğini gösterdin. ` : ''}${reviewed ? `${reviewed} kelime tekrar ettin.` : ''}${mastered ? ` ${mastered} kelime kalıcı hafızaya geçti.` : ''}</p>
      <div class="kpis"><div class="kpi xp"><small>${icon('gem')}XP</small><b data-count="${xp}" data-pre="+">+${xp}</b></div><div class="kpi acc"><small>${icon('target')}Doğruluk</small><b data-count="${acc}" data-pre="%">%${acc}</b></div><div class="kpi str"><small>${icon('flame')}Seri</small><b>${streak.n}</b></div></div>
      ${streak.extended ? `<div class="extended"><span class="fl">${icon('flame')}</span><div><b>Serin ${streak.n} güne çıktı!</b><p>Yarın tekrar gel, serini büyütmeye devam et.</p></div></div>` : ''}
      ${!S().profile.setupDone ? '<p class="small muted mt">Şimdi günlük hedefini ve hatırlatma saatini seçelim — 1 dakika sürer.</p>' : ''}
      ${bestCombo >= 5 ? `<p class="small muted mt">En uzun doğru serin: ${bestCombo}</p>` : ''}
    </div>`;
    countUp(stage);
    root.querySelector('.session-top').style.visibility = 'hidden';
    const b = document.createElement('div'); b.className = 'footer-bar';
    b.innerHTML = `<div class="in two"><button class="btn secondary" data-more>Bir ders daha</button><button class="btn" data-home>Devam</button></div>`;
    root.appendChild(b);
    // Leaving a finished lesson replaces its history entry, so the back button doesn't start it again.
    const needSetup = !S().profile.setupDone; // first lesson of a new learner: personalise right after it
    if (needSetup) { b.querySelector('[data-home]').textContent = 'Planını oluştur'; b.querySelector('[data-more]').remove(); b.querySelector('.in').classList.remove('two'); }
    b.querySelector('[data-home]').onclick = () => replaceRoute(needSetup ? 'setup' : 'home');
    b.querySelector('[data-more]') && (b.querySelector('[data-more]').onclick = () => replaceRoute(dueWords(1).length ? 'review/all?' + Date.now() : 'learn/new?' + Date.now()));
  }

  // Closing or reloading the page mid-lesson: keep what was answered so far. (A page kept in the back-forward cache
  // may come back and continue, so only save when it is really going away.)
  const onPageHide = (e) => { if (!e.persisted && !quit && answered) persist(true); };
  addEventListener('pagehide', onPageHide);
  loop();
  return () => {
    removeEventListener('pagehide', onPageHide);
    if (!quit) { quit = true; if (answered) persist(true); }
    detach && detach(); Audio.stop();
    document.querySelectorAll('.modal-back').forEach((m) => m.remove());
  };
}
