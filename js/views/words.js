import { S, LEVELS, MASTERED, markKnown, today, dayNum } from '../store.js';
import { allWords, W, CATS, posTr, levelCounts } from '../data.js';
import { icon, esc, pic, toast, goBack, replaceRoute } from '../ui.js';

const PAGE = 60;
let memo = { f: 'all', q: '', cat: '' }; // remember filters between visits

function status(w) {
  const c = S().words[w.id];
  if (!c) return { b: -1, label: 'Yeni' };
  if (c.b >= MASTERED) return { b: c.b, label: 'Öğrenildi' };
  return { b: c.b, label: 'Öğreniliyor' };
}
const dots = (b) => `<span class="dots" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${b >= i ? 'on' : ''}"></i>`).join('')}</span>`;
const fold = (s) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');

export function render(root, ctx) {
  return ctx.name === 'word' ? detail(root, ctx) : browse(root, ctx);
}

function browse(root, { go, query }) {
  if (query.get('cat')) memo = { f: 'cat', q: '', cat: query.get('cat') };
  const words = allWords(), lc = levelCounts();
  const total = words.length, learned = Object.values(lc).reduce((a, b) => a + b.learned, 0);
  root.innerHTML = `
    <header class="top"><div><h1>Kelimeler</h1><div class="sub">Oxford 3000 kelime listesi</div></div></header>
    <div class="card lvl-card">
      <div class="between"><div class="total"><b>${learned}</b><span>/ ${total} öğrenildi</span></div><span class="tiny muted num" style="font-weight:700">%${Math.round((learned / total) * 100)}</span></div>
      <div class="progress good mt" style="margin-top:12px"><i style="width:${(learned / total) * 100}%"></i></div>
      <div class="lvl-grid">
        ${LEVELS.map((l) => `<button data-lvl="${l}" aria-label="${l}: ${lc[l].learned} / ${lc[l].total} öğrenildi"><span class="badge ${l}">${l}</span><b>${lc[l].learned}<span class="muted">/${lc[l].total}</span></b><span class="progress"><i style="width:${lc[l].total ? (lc[l].learned / lc[l].total) * 100 : 0}%"></i></span></button>`).join('')}
      </div>
    </div>
    <div class="search mt">${icon('search')}<input id="q" type="search" placeholder="İngilizce veya Türkçe ara…" value="${esc(memo.q)}" aria-label="Kelime ara" autocomplete="off"></div>
    <div class="seg mt" role="tablist" aria-label="Filtre">
      ${[['all', 'Tümü'], ['cat', 'Konular'], ...LEVELS.map((l) => [l, l]), ['learning', 'Öğreniliyor'], ['mastered', 'Öğrenilen'], ['new', 'Yeni']]
        .map(([k, t]) => `<button data-f="${k}" class="${memo.f === k ? 'on' : ''}" role="tab" aria-selected="${memo.f === k}">${t}</button>`).join('')}
    </div>
    <div id="res" class="mt"></div>`;

  const res = root.querySelector('#res'), q = root.querySelector('#q');
  let list = [], shown = 0, io;

  function filtered() {
    const st = S(), qq = fold(memo.q.trim());
    const list = words.filter((w) => {
      const c = st.words[w.id];
      if (memo.f === 'cat' && memo.cat && w.cat !== memo.cat) return false;
      if (LEVELS.includes(memo.f) && w.lvl !== memo.f) return false;
      if (memo.f === 'learning' && !(c && c.b < MASTERED)) return false;
      if (memo.f === 'mastered' && !(c && c.b >= MASTERED)) return false;
      if (memo.f === 'new' && c) return false;
      if (qq) return fold(w.w).includes(qq) || fold(w.tr).includes(qq);
      return true;
    });
    if (!qq) return list;
    // Relevance: exact headword/meaning first, then prefix matches, then the rest.
    const score = (w) => {
      const en = fold(w.w).split(/,\s*/), tr = fold(w.tr).split(/[,;]\s*/);
      if (en.includes(qq) || tr.includes(qq)) return 0;
      if (en.some((x) => x.startsWith(qq)) || tr.some((x) => x.startsWith(qq))) return 1;
      if (tr.some((x) => x.split(/\s+/).includes(qq)) || en.some((x) => x.split(/\s+/).includes(qq))) return 2;
      return 3;
    };
    return list.map((w) => [score(w), w]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }
  function row(w) {
    const s = status(w);
    return `<button class="wrow" data-id="${w.id}" aria-label="${esc(w.w)} — ${esc(w.tr)} (${s.label})">${pic(w.e, w.id, 46)}<div class="grow"><div class="row"><b lang="en">${esc(w.w)}</b><span class="badge ${w.lvl}">${w.lvl}</span></div><div class="tr">${esc(w.tr)}</div></div>${s.b >= 0 ? dots(s.b) : '<span class="state">Yeni</span>'}</button>`;
  }
  function more() {
    const next = list.slice(shown, shown + PAGE);
    shown += next.length;
    res.querySelector('.rows').insertAdjacentHTML('beforeend', next.map(row).join(''));
    if (shown >= list.length && io) io.disconnect();
  }
  function draw() {
    io && io.disconnect();
    if (memo.f === 'cat' && !memo.cat && !memo.q.trim()) {
      const counts = {}; for (const w of words) counts[w.cat] = (counts[w.cat] || 0) + 1;
      res.innerHTML = `<div class="cats">${Object.entries(CATS).filter(([k]) => counts[k]).map(([k, [name, e]], i) => `<button class="cat" data-cat="${k}">${pic(e, i, 44)}<span class="grow"><b>${name}</b><span class="n">${counts[k]} kelime</span></span></button>`).join('')}</div>`;
      return;
    }
    list = filtered(); shown = 0;
    const head = memo.f === 'cat' && memo.cat
      ? `<div class="between" style="margin-bottom:6px"><button class="btn ghost small" data-uncat style="padding-left:6px">${icon('back')} Konular</button><button class="btn small" data-learncat>${icon('plus')} Bu konudan öğren</button></div><div class="cat-head">${pic(CATS[memo.cat][1], Object.keys(CATS).indexOf(memo.cat), 56)}<div><h2>${CATS[memo.cat][0]}</h2><p>${list.length} kelime</p></div></div>`
      : '';
    res.innerHTML = head + (list.length ? `${head ? '' : `<p class="res-head"><span>${list.length} kelime</span></p>`}<div class="rows"></div><div class="sentinel" style="height:1px"></div>`
      : `<div class="empty"><div class="e">${icon('search')}</div><h3>Sonuç bulunamadı</h3><p>Farklı bir kelime veya filtre dene.</p></div>`);
    if (!list.length) return;
    more();
    io = new IntersectionObserver((en) => { if (en[0].isIntersecting) more(); }, { rootMargin: '600px' });
    io.observe(res.querySelector('.sentinel'));
  }

  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { memo.q = q.value; draw(); }, 120); });
  root.addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]');
    if (f) { memo.f = f.dataset.f; memo.cat = ''; root.querySelectorAll('[data-f]').forEach((b) => { b.classList.toggle('on', b === f); b.setAttribute('aria-selected', b === f); }); draw(); return; }
    const lv = e.target.closest('[data-lvl]');
    if (lv) { memo.f = lv.dataset.lvl; memo.cat = ''; root.querySelectorAll('[data-f]').forEach((b) => { b.classList.toggle('on', b.dataset.f === memo.f); b.setAttribute('aria-selected', b.dataset.f === memo.f); }); draw(); return; }
    const c = e.target.closest('[data-cat]'); if (c) { memo.cat = c.dataset.cat; draw(); return; }
    if (e.target.closest('[data-uncat]')) { memo.cat = ''; draw(); return; }
    if (e.target.closest('[data-learncat]')) { go('learn/cat/' + memo.cat); return; }
    const r = e.target.closest('.wrow'); if (r) go('word/' + r.dataset.id);
  });
  draw();
  return () => io && io.disconnect();
}

function detail(root, { params, go }) {
  const w = W(params[0]);
  if (!w) { root.innerHTML = `<div class="empty"><div class="e">${icon('search')}</div><h3>Kelime bulunamadı</h3></div>`; return; }
  const c = S().words[w.id], s = status(w);
  const words = allWords(), idx = words.indexOf(w);
  const prev = words[idx - 1], next = words[idx + 1];
  const hw = w.w.split(',')[0].trim();
  let when = '';
  if (c) { const dd = dayNum(c.due) - dayNum(today()); when = dd <= 0 ? 'Tekrar zamanı geldi' : dd === 1 ? 'Sonraki tekrar: yarın' : `Sonraki tekrar: ${dd} gün sonra`; }
  const stIco = !c ? ['c-ink', 'sprout'] : c.b >= MASTERED ? ['c-turq', 'check'] : ['c-cobalt', 'repeat'];
  root.innerHTML = `
    <div class="navbar">
      <button class="icon-btn plain" data-back aria-label="Geri">${icon('back')}</button>
      <span class="title" aria-hidden="true">${CATS[w.cat] ? esc(CATS[w.cat][0]) : 'Kelime'}</span>
      <div class="row">
        <button class="icon-btn plain" data-nav="${prev ? prev.id : ''}" aria-label="Önceki kelime" ${prev ? '' : 'disabled'}>${icon('back')}</button>
        <button class="icon-btn plain" data-nav="${next ? next.id : ''}" aria-label="Sonraki kelime" ${next ? '' : 'disabled'}>${icon('chev')}</button>
      </div>
    </div>
    <article class="card flash">
      ${pic(w.e, w.id, 148)}
      <div class="row head-row"><h1 class="word" lang="en">${esc(w.w)}</h1></div>
      <div class="row" style="justify-content:center;gap:8px;margin-top:6px">
        ${w.ipa ? `<span class="ipa" style="margin:0">${esc(w.ipa)}</span>` : ''}
        <button class="icon-btn brand speak" data-speak="${esc(hw)}" aria-label="Dinle">${icon('speaker')}</button><button class="icon-btn plain speak" data-speak="${esc(hw)}" data-slow="1" aria-label="Yavaş dinle">${icon('turtle')}</button>
      </div>
      <div class="meta"><span class="badge ${w.lvl}">${w.lvl}</span><span class="badge soft">${esc(posTr(w.pos))}</span>${CATS[w.cat] ? `<span class="badge soft">${CATS[w.cat][0]}</span>` : ''}</div>
      <div class="tr">${esc(w.tr)}</div>
      <div class="example"><div class="grow"><div class="en" lang="en">${esc(w.ex)}</div><div class="extr">${esc(w.exTr)}</div></div><button class="icon-btn brand speak" data-speak="${esc(w.ex)}" aria-label="Cümleyi dinle">${icon('speaker')}</button></div>
      ${w.note ? `<div class="note">${icon('bulb')}<span>${esc(w.note)}</span></div>` : ''}
    </article>
    <div class="card mt">
      <div class="entry-status"><span class="st-ico ico ${stIco[0]}">${icon(stIco[1])}</span><div class="grow"><b>${s.label}</b><div class="small muted">${when || 'Bu kelimeyi henüz çalışmadın'}</div></div>${c ? dots(c.b) : ''}</div>
      <div class="stack mt">
        <button class="btn" data-learn>${c ? icon('repeat') + ' Şimdi pratik yap' : icon('plus') + ' Bu kelimeyi öğren'}</button>
        ${!c || c.b < MASTERED ? '<button class="btn ghost" data-known>Bu kelimeyi zaten biliyorum</button>' : ''}
      </div>
    </div>`;
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { goBack('words'); return; }
    const n = e.target.closest('[data-nav]'); if (n) { if (n.dataset.nav) replaceRoute('word/' + n.dataset.nav); return; }
    if (e.target.closest('[data-learn]')) go('learn/word/' + w.id);
    if (e.target.closest('[data-known]')) { markKnown(w.id); toast('Öğrenilen kelimelere eklendi'); replaceRoute('word/' + w.id + '?k=' + Date.now()); }
  });
}
