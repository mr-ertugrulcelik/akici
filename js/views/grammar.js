import { S, saveUnitResult, markUnitRead, addXp, touchStreak, save, requestPersist } from '../store.js';
import { loadGrammar } from '../data.js';
import { Audio } from '../audio.js';
import { icon, esc, rich, inline, shuffle, confetti, sfx, modal, ring, buzz, countUp, replaceRoute } from '../ui.js';
import { compare, feedback, actionBar, optionKeys, wordBank, endsWithContraction, norm } from '../check.js';

const SECTION_TR = {
  'Present': 'Geniş ve Şimdiki Zaman', 'Past': 'Geçmiş Zaman', 'Present perfect': 'Present Perfect', 'Passive': 'Edilgen Yapı',
  'Verb forms': 'Fiil Biçimleri', 'Future': 'Gelecek Zaman', 'Modals, imperative etc.': 'Modal Fiiller ve Emir Kipi', 'There and it': 'There ve It',
  'Auxiliary verbs': 'Yardımcı Fiiller', 'Questions': 'Soru Cümleleri', 'Reported speech': 'Dolaylı Anlatım', '-ing and to ...': '-ing ve to ...',
  'Go, get, do, make and have': 'Go, Get, Do, Make, Have', 'Pronouns and possessives': 'Zamirler ve İyelik', 'A and the': 'A/An ve The',
  'Determiners and pronouns': 'Belirteçler', 'Adjectives and adverbs': 'Sıfatlar ve Zarflar', 'Word order': 'Kelime Sırası',
  'Conjunctions and clauses': 'Bağlaçlar ve Yan Cümleler', 'Prepositions': 'Edatlar (Prepositions)', 'Phrasal verbs': 'Phrasal Verbs',
};
// Unit headers cycle through four İznik tones by section: cobalt, teal, ink, pomegranate.
const TONES = 4;

export async function render(root, ctx) {
  root.innerHTML = `<div class="empty"><div class="e">${icon('book')}</div><p>Gramer dersleri yükleniyor…</p></div>`;
  const units = await loadGrammar();
  if (ctx.name === 'unit') return lesson(root, ctx, units);
  if (ctx.name === 'practice') return practice(root, ctx, units);
  return list(root, ctx, units);
}

function sections(units) {
  const out = [];
  for (const u of units) { let s = out[out.length - 1]; if (!s || s.name !== u.section) out.push(s = { name: u.section, units: [] }); s.units.push(u); }
  return out;
}

// Grammar list filters, remembered between visits.
let gmemo = { q: '', lv: '' };
const gfold = (s) => String(s).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

function list(root, { go }, units) {
  const st = S();
  const levels = ['A1', 'A2', 'B1', 'B2'].filter((l) => units.some((u) => u.level === l));
  const done = units.filter((u) => st.grammar[u.id]?.done).length;
  const pct = Math.round((done / units.length) * 100);
  const next = units.find((u) => !st.grammar[u.id]?.done);
  root.innerHTML = `
    <header class="top"><div><h1>Gramer</h1><div class="sub">${units.length} ünitede temelden orta seviyeye</div></div></header>
    <div class="card book-card">
      <div class="row" style="gap:16px">
        ${ring(pct, done === units.length ? icon('check') : icon('book'))}
        <div class="grow"><div class="pct"><small>%</small>${pct}</div><div class="lbl">${done} / ${units.length} ünite tamamlandı</div></div>
      </div>
      ${done === units.length ? '<p class="small muted mt">Tebrikler, tüm temel grameri bitirdin!</p>' : ''}
      <div class="actions">
      ${next ? `<button class="btn" data-go="unit/${next.id}">${icon('book')} ${done ? 'Devam et' : 'Başla'}: Ünite ${next.id}</button>` : ''}
      ${done >= 3 ? `<button class="btn secondary" data-go="practice/mix">${icon('shuffle')} Karışık tekrar</button>` : ''}
      </div>
    </div>
    ${st.settings.hideWhyOrder ? '' : `<div class="why mt" id="whyOrder"><button class="icon-btn plain why-x" data-hidewhy aria-label="Bu açıklamayı kapat">${icon('x')}</button><h3>${icon('bulb')} Neden bu sıra?</h3><p>Üniteler Türkçe konuşanların en çok zorlandığı noktaları — "to be" fiili, a/the, present perfect, edatlar, kelime sırası — Türkçeyle karşılaştırarak anlatır. Her üniteyi %70 ve üzeri başarıyla geçince tamamlanmış sayılır.</p></div>`}
    <div class="search mt">${icon('search')}<input id="gq" type="search" placeholder="Konu ara: past, edat, soru…" value="${esc(gmemo.q)}" aria-label="Gramer ünitesi ara" autocomplete="off"></div>
    <div class="seg chips" role="group" aria-label="Seviye">
      <button data-glv="" class="${gmemo.lv ? '' : 'on'}" aria-pressed="${!gmemo.lv}">Tümü</button>
      ${levels.map((l) => `<button data-glv="${l}" class="${gmemo.lv === l ? 'on' : ''}" aria-pressed="${gmemo.lv === l}">${l}</button>`).join('')}
    </div>
    <div id="gnone" class="empty" hidden><div class="e">${icon('search')}</div><h3>Ünite bulunamadı</h3><p>Başka bir kelimeyle ara ya da seviye filtresini kaldır.</p></div>
    <div id="glist">
    ${sections(units).map((s) => {
      const sd = s.units.filter((u) => st.grammar[u.id]?.done).length;
      return `<div class="sec-head"><h2>${esc(SECTION_TR[s.name] || s.name)}</h2><span class="tiny ${sd === s.units.length ? 'full' : ''}">${sd}/${s.units.length}</span></div>
        <div class="list">${s.units.map((u) => {
          const g = st.grammar[u.id];
          return `<button class="tile unit-tile ${g?.done ? 'done' : g ? 'started' : ''}" data-go="unit/${u.id}" data-lv="${u.level}" data-k="${esc(gfold([u.id, u.title, u.trTitle, SECTION_TR[u.section] || '', u.section].join(' ')))}"><span class="ico">${g?.done ? icon('check') : u.id}</span>
            <div class="grow"><h3>${esc(u.trTitle)}</h3><p><span class="en" lang="en">${esc(u.title)}</span> <span class="badge ${u.level}">${u.level}</span></p>
            ${g && g.n ? `<div class="progress thin bar ${g.done ? 'good' : ''}"><i style="width:${g.best}%"></i></div>` : ''}</div>${icon('chev', 'chev')}</button>`;
        }).join('')}
        ${sd === s.units.length && s.units.length > 1 ? `<button class="btn secondary small exam" style="width:100%" data-go="practice/exam/${encodeURIComponent(s.name)}">${icon('trophy')} Bölüm sınavı</button>` : ''}</div>`;
    }).join('')}
    </div>`;
  const glist = root.querySelector('#glist'), gq = root.querySelector('#gq');
  function applyFilter() {
    const q = gfold(gmemo.q.trim()), on = !!(q || gmemo.lv);
    let any = 0;
    glist.querySelectorAll('.sec-head').forEach((h) => {
      const box = h.nextElementSibling; let n = 0;
      box.querySelectorAll('.unit-tile').forEach((t) => {
        const ok = (!gmemo.lv || t.dataset.lv === gmemo.lv) && (!q || t.dataset.k.includes(q));
        t.hidden = !ok; if (ok) n++;
      });
      box.querySelectorAll('.exam').forEach((b) => { b.hidden = on; });
      h.hidden = box.hidden = !n; any += n;
    });
    root.querySelector('#gnone').hidden = any > 0;
  }
  gq.addEventListener('input', () => { gmemo.q = gq.value; applyFilter(); });
  root.addEventListener('click', (e) => {
    const lvB = e.target.closest('[data-glv]');
    if (lvB) {
      gmemo.lv = lvB.dataset.glv;
      root.querySelectorAll('[data-glv]').forEach((b) => { const on = b === lvB; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      applyFilter(); return;
    }
    if (e.target.closest('[data-hidewhy]')) { st.settings.hideWhyOrder = true; save(); root.querySelector('#whyOrder')?.remove(); return; }
    const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go);
  });
  if (gmemo.q || gmemo.lv) applyFilter();
}

const exItem = (e) => `<div class="ex-item"><div class="grow"><div class="en" lang="en">${esc(e.en)}</div><div class="tr">${esc(e.tr)}</div></div><button class="icon-btn brand speak" data-speak="${esc(e.en)}" aria-label="Dinle">${icon('speaker')}</button></div>`;
function table(rows) {
  if (!rows?.length) return '';
  const [h, ...b] = rows;
  return `<div class="table-wrap"><table class="gtable"><thead><tr>${h.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${b.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function lesson(root, { params, go }, units) {
  const u = units.find((x) => x.id === +params[0]);
  if (!u) { replaceRoute('grammar'); return; }
  const g = S().grammar[u.id];
  const idx = units.indexOf(u), next = units[idx + 1], prev = units[idx - 1];
  markUnitRead(u.id);
  const tone = sections(units).findIndex((x) => x.name === u.section) % TONES;
  root.innerHTML = `
    <div class="navbar">
      <button class="icon-btn plain nav-back" data-go="grammar" aria-label="Gramer listesine dön">${icon('arrowL')}</button>
      <span class="title" aria-hidden="true">${esc(SECTION_TR[u.section] || u.section)}</span>
      <div class="pager" role="group" aria-label="Üniteler arasında gez">
        <button data-go="${prev ? 'unit/' + prev.id : ''}" aria-label="Önceki ünite" ${prev ? '' : 'disabled'}>${icon('back')}</button>
        <button data-go="${next ? 'unit/' + next.id : ''}" aria-label="Sonraki ünite" ${next ? '' : 'disabled'}>${icon('chev')}</button>
      </div>
    </div>
    <header class="unit-head brand-surface motif fade-l tone-${tone}">
      <div class="no-row"><span class="big-no" aria-label="Ünite ${u.id}">${u.id}</span><span class="no">Ünite ${u.id} · ${u.level}<br>${esc(u.title)}</span></div>
      <h1>${esc(u.trTitle)}</h1>
      <p>${inline(u.summary)}</p>
      ${g && g.n ? `<span class="status">${g.done ? icon('check') + ' Tamamlandı' : icon('chart') + ' Devam ediyor'} · En iyi skor: %${g.best}</span>` : ''}
    </header>
    <div class="why mt"><h3>${icon('alert')} Türkçe konuşanlar neden zorlanır?</h3><p>${inline(u.whyHard)}</p></div>
    <div class="stack-lg mt">
      ${u.blocks.map((b, i) => `<section class="card gblock"><h3><span class="n">${i + 1}</span><span>${esc(b.h)}</span></h3><div class="txt">${rich(b.text)}</div>${table(b.table)}<div class="ex-list">${(b.examples || []).map(exItem).join('')}</div></section>`).join('')}
      <section class="card mistakes-card"><h3>${icon('x')} Sık yapılan hatalar</h3><div class="stack mt">${u.mistakes.map((m) => `<div class="mistake"><span class="w" lang="en"><i aria-label="Yanlış">${icon('x')}</i><span>${esc(m.wrong)}</span></span><span class="r" lang="en"><i aria-label="Doğru">${icon('check')}</i><span>${esc(m.right)}</span></span><span class="n">${inline(m.note)}</span></div>`).join('')}</div></section>
      ${u.tip ? `<div class="tipbox">${icon('star')}<span>${inline(u.tip)}</span></div>` : ''}
    </div>
    <div class="sticky-cta"><button class="btn" data-go="practice/${u.id}">${icon('pen')} Alıştırmaları çöz · ${u.exercises.length} soru</button></div>`;
  root.addEventListener('click', (e) => { if (e.target.closest('[data-speak]')) return; const t = e.target.closest('[data-go]'); if (t && t.dataset.go) go(t.dataset.go); });
}

function practice(root, { params, go }, units) {
  const st = S();
  let items, unit = null, title;
  if (params[0] === 'mix') {
    const doneU = units.filter((u) => st.grammar[u.id]?.done);
    const pool = (doneU.length ? doneU : units.slice(0, 3)).flatMap((u) => u.exercises.map((e) => ({ ...e, _u: u.id })));
    items = shuffle(pool).slice(0, 15); title = 'Karışık tekrar';
  } else if (params[0] === 'exam') {
    const sec = decodeURIComponent(params[1] || '');
    items = shuffle(units.filter((u) => u.section === sec).flatMap((u) => shuffle(u.exercises).slice(0, 2).map((e) => ({ ...e, _u: u.id })))).slice(0, 20);
    title = (SECTION_TR[sec] || sec) + ' sınavı';
  } else {
    unit = units.find((u) => u.id === +params[0]);
    if (!unit) { replaceRoute('grammar'); return; }
    items = unit.exercises.map((e) => ({ ...e, _u: unit.id })); title = 'Ünite ' + unit.id;
  }
  let i = 0, right = 0, quit = false, detach = null;
  root.innerHTML = `<div class="session-top"><button class="icon-btn plain" data-quit aria-label="Çık">${icon('x')}</button><div class="progress"><i style="width:0%"></i></div><span class="combo tiny">${esc(title)}</span></div><div class="stage"></div><div class="spacer-footer"></div>`;
  const stage = root.querySelector('.stage'), bar = root.querySelector('.progress > i');
  root.querySelector('[data-quit]').onclick = () => {
    if (document.querySelector('.modal-back')) return;
    const m = modal(`<h2>Alıştırmadan çıkılsın mı?</h2><p class="muted mt">Bu denemedeki cevapların kaydedilmeyecek.</p><div class="stack mt"><button class="btn" data-close>Devam et</button><button class="btn ghost" data-end>Çık</button></div>`);
    m.el.querySelector('[data-end]').onclick = () => { m.close(); quit = true; replaceRoute(unit ? 'unit/' + unit.id : 'grammar'); };
  };

  const blankify = (q) => inline(q).replace(/_{3,}/g, '<span class="blank">?</span>');
  const explainBody = (e, correctText) => `${correctText ? `<b>${esc(correctText)}</b><br>` : ''}${inline(e.explain || '')}`;

  function one(e) {
    detach && detach(); detach = null;
    root.querySelector('.footer-bar')?.remove();
    if (e.type === 'mcq') {
      // Shuffle options at display time so the answer position can't be memorised.
      const order = shuffle(e.options.map((_, k) => k));
      e = { ...e, options: order.map((k) => e.options[k]), answer: order.indexOf(e.answer) };
      stage.innerHTML = `<p class="q-title">Doğru seçeneği bul</p><div class="q-sent" lang="en">${blankify(e.q)}</div>
        <div class="options">${e.options.map((o, k) => `<button class="opt" data-k="${k}"><span class="k">${k + 1}</span><span class="grow">${esc(o)}</span></button>`).join('')}</div>`;
      detach = optionKeys(stage);
      return new Promise((res) => {
        stage.querySelector('.options').onclick = async (ev) => {
          const b = ev.target.closest('.opt'); if (!b || b.disabled) return;
          const ok = +b.dataset.k === e.answer;
          stage.querySelectorAll('.opt').forEach((x) => { x.disabled = true; });
          b.classList.add(ok ? 'right' : 'wrong'); if (ok) buzz(12); stage.querySelector(`.opt[data-k="${e.answer}"]`).classList.add('right');
          detach && detach(); detach = null;
          const full = /_{3,}/.test(e.q) ? e.q.replace(/_{3,}/, e.options[e.answer]) : null;
          if (full && /^[\x00-\x7F’'“”—–…]+$/.test(full)) Audio.speak(full);
          await feedback(root, { ok, title: ok ? null : 'Doğru cevap:', body: explainBody(e, ok ? '' : e.options[e.answer]) });
          res(ok);
        };
      });
    }
    if (e.type === 'fill' || e.type === 'fix') {
      const isFix = e.type === 'fix';
      stage.innerHTML = isFix
        ? `<p class="q-title">Hatayı düzelt</p><div class="q-sent fix" lang="en">${esc(e.q)}</div><textarea class="answer-input" id="ans" autocapitalize="sentences" autocorrect="off" spellcheck="false" aria-label="Doğru cümle">${esc(e.q)}</textarea>`
        : `<p class="q-title">Boşluğu doldur</p><div class="q-sent" lang="en">${blankify(e.q)}</div>${e.hint ? `<p class="hint-line">İpucu: <b>${esc(e.hint)}</b></p>` : ''}<input class="answer-input" id="ans" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Cevabını yaz…" aria-label="Cevabın">`;
      const inp = stage.querySelector('#ans');
      setTimeout(() => { inp.focus(); if (isFix) inp.setSelectionRange(inp.value.length, inp.value.length); }, 60);
      const btn = actionBar(root, 'Kontrol et', { disabled: !isFix });
      inp.addEventListener('input', () => { btn.disabled = !inp.value.trim(); });
      return new Promise((res) => {
        const submit = async () => {
          if (inp.disabled || !inp.value.trim()) return;
          const acc = Array.isArray(e.answer) ? e.answer : [e.answer];
          const val = inp.value;
          let r = compare(val, acc, { typo: false });
          // Submitting the faulty sentence unchanged is never right (even if it "expands" to the answer).
          if (isFix && norm(val) === norm(e.q) && !acc.some((a) => norm(a) === norm(val))) r = 'wrong';
          // "Yes, I ___." -> "'m" would make the sentence end in a contraction: not allowed.
          if (r !== 'wrong' && !isFix && !acc.some((a) => norm(a) === norm(val)) && endsWithContraction(e.q.replace(/_{3,}/, val.trim()).replace(/\s+'/g, "'"))) r = 'wrong';
          const ok = r === 'right' || r === 'apos';
          inp.disabled = true; inp.classList.add(ok ? 'right' : 'wrong'); if (ok) buzz(12);
          const full = isFix ? acc[0] : e.q.replace(/_{3,}/, acc[0]).replace(/\s+'/g, "'");
          Audio.speak(full);
          await feedback(root, { ok, title: r === 'apos' ? 'Doğru! Kesme işaretini (\u2019) unutma' : ok ? null : 'Doğru cevap:', body: explainBody(e, ok ? (isFix ? '' : full) : full) });
          res(ok);
        };
        btn.onclick = submit;
        inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); submit(); } });
      });
    }
    if (e.type === 'order') {
      stage.innerHTML = `<p class="q-title">Kelimeleri doğru sıraya koy</p>${e.tr ? `<div class="q-sent tr">${inline(e.tr)}</div>` : ''}<div id="wb"></div>`;
      const bank = wordBank(stage.querySelector('#wb'), shuffle(e.words));
      const btn = actionBar(root, 'Kontrol et', { disabled: true });
      bank.onChange(() => { btn.disabled = bank.count() !== e.words.length; });
      return new Promise((res) => {
        btn.onclick = async () => {
          if (btn.disabled) return;
          btn.disabled = true; bank.lock();
          const ok = compare(bank.value(), e.answer, { typo: false, strict: true }) === 'right';
          if (ok) buzz(12);
          Audio.speak(e.answer);
          await feedback(root, { ok, title: ok ? null : 'Doğru cümle:', body: explainBody(e, ok ? '' : e.answer) });
          res(ok);
        };
      });
    }
    return Promise.resolve(true);
  }

  (async () => {
    for (i = 0; i < items.length && !quit; i++) {
      bar.style.width = `${(i / items.length) * 100}%`;
      const ok = await one(items[i]);
      if (quit) return;
      if (ok) right++;
    }
    if (quit) return;
    bar.style.width = '100%';
    const pct = Math.round((right / items.length) * 100);
    let xp = right * 10;
    let passedNow = false;
    if (unit) {
      const before = st.grammar[unit.id]?.done;
      const g = saveUnitResult(unit.id, pct);
      passedNow = g.done && !before;
      if (passedNow) xp += 20;
    }
    addXp(xp, 'gx');
    const streak = touchStreak(); save(); requestPersist();
    sfx.done(); if (pct >= 70) confetti(pct === 100 ? 120 : 70);
    const nextU = unit ? units[units.indexOf(unit) + 1] : null;
    const medal = pct >= 90 ? ['gold', 'trophy'] : pct >= 70 ? ['turq', 'star'] : ['', 'book'];
    stage.innerHTML = `<div class="result">
      <div class="medal brand-surface motif ${medal[0]}" aria-hidden="true"><div class="core">${icon(medal[1])}</div></div>
      <h1>${pct >= 70 ? (passedNow ? 'Ünite tamamlandı!' : 'Tebrikler!') : 'Biraz daha pratik'}</h1>
      <p class="muted mt">${items.length} sorudan ${right} doğru.${pct < 70 && unit ? ' Üniteyi geçmek için %70 gerekiyor — konu anlatımına bir göz atıp tekrar dene.' : ''}</p>
      <div class="kpis"><div class="kpi xp"><small>${icon('gem')}XP</small><b data-count="${xp}" data-pre="+">+${xp}</b></div><div class="kpi acc"><small>${icon('target')}Başarı</small><b data-count="${pct}" data-pre="%">%${pct}</b></div><div class="kpi str"><small>${icon('flame')}Seri</small><b>${streak.n}</b></div></div>
    </div>`;
    countUp(stage);
    root.querySelector('.session-top').style.visibility = 'hidden';
    const b = document.createElement('div'); b.className = 'footer-bar';
    const primary = pct >= 70 && nextU ? ['unit/' + nextU.id, `Sonraki: Ünite ${nextU.id}`] : unit ? ['unit/' + unit.id, 'Konuya dön'] : ['grammar', 'Gramere dön'];
    const secondary = pct < 70 && unit ? ['practice/' + unit.id + '?r=' + Date.now(), 'Tekrar dene'] : ['grammar', 'Ünite listesi'];
    b.innerHTML = `<div class="in two"><button class="btn secondary" data-go="${secondary[0]}">${secondary[1]}</button><button class="btn" data-go="${primary[0]}">${primary[1]}</button></div>`;
    root.appendChild(b);
    b.onclick = (ev) => { const t = ev.target.closest('[data-go]'); if (t) replaceRoute(t.dataset.go); };
  })();
  return () => { quit = true; detach && detach(); };
}
