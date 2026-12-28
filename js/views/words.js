import { S, LEVELS, MASTERED, today, dayNum, isDue } from '../store.js';
import { allWords, W, CATS, posTr, levelCounts, highlightEx } from '../data.js';
import { icon, esc, pic, goBack, replaceRoute } from '../ui.js';

const PAGE = 60;
// Filters are remembered between visits: st = learning status, lv = level, cats = topic view, cat = chosen topic.
let memo = { st: 'all', lv: '', cats: false, cat: '', q: '' };
const STATUS = [['all', 'Tümü'], ['learning', 'Öğreniliyor'], ['mastered', 'Öğrenilen'], ['new', 'Yeni']];
const whenLabel = (c) => {
  const dd = dayNum(c.due) - dayNum(today());
  return dd <= 0 ? 'Bugün' : dd === 1 ? 'Yarın' : `${dd} gün sonra`;
};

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
  if (query.get('cat')) memo = { ...memo, cats: true, cat: query.get('cat'), q: '' };
  if (query.get('st')) memo = { ...memo, st: STATUS.some(([k]) => k === query.get('st')) ? query.get('st') : 'all', cats: false, cat: '' };
  const words = allWords(), lc = levelCounts();
  const total = words.length, sum = (k) => Object.values(lc).reduce((a, b) => a + b[k], 0);
  const learned = sum('learned'), learning = sum('learning');
  // Two-tone bar: dark = learned, light = being learned (so the first lesson already shows progress).
  const duo = (a, b, n) => `<span class="progress duo"><i class="lrn" style="width:${n ? ((a + b) / n) * 100 : 0}%"></i><i style="width:${n ? (a / n) * 100 : 0}%"></i></span>`;
  root.innerHTML = `
    <header class="top"><div><h1>Kelimeler</h1><div class="sub">Oxford 3000 listesinden ${total} kelime</div></div></header>
    <div class="card lvl-card compact">
      <div class="between"><div class="total"><b>${learned}</b><span>öğrenildi</span>${learning ? `<span class="lrn-n">· ${learning} öğreniliyor</span>` : ''}</div><span class="tiny muted num" style="font-weight:700">%${Math.round((learned / total) * 100)}</span></div>
      ${duo(learned, learning, total)}
      <div class="lvl-grid">
        ${LEVELS.map((l) => `<button data-lvl="${l}" aria-label="${l}: ${lc[l].learned} / ${lc[l].total} öğrenildi, ${lc[l].learning} öğreniliyor"><span class="row"><span class="badge ${l}">${l}</span><b>${lc[l].learned}<span class="muted">/${lc[l].total}</span></b></span>${duo(lc[l].learned, lc[l].learning, lc[l].total)}</button>`).join('')}
      </div>
    </div>
    <div class="search mt">${icon('search')}<input id="q" type="search" placeholder="İngilizce veya Türkçe ara…" value="${esc(memo.q)}" aria-label="Kelime ara" autocomplete="off"></div>
    <div class="status-seg mt" role="tablist" aria-label="Öğrenme durumu"></div>
    <div class="seg chips" aria-label="Seviye ve konu">
      <button data-f="cat" class="${memo.cats ? 'on' : ''}">${icon('layers')} Konular</button>
      ${LEVELS.map((l) => `<button data-lv="${l}" class="${memo.lv === l ? 'on' : ''}" aria-pressed="${memo.lv === l}">${l}</button>`).join('')}
    </div>
    <div id="res" class="mt"></div>`;

  const res = root.querySelector('#res'), q = root.querySelector('#q');
  let list = [], shown = 0, io;

  function filtered() {
    const st = S(), qq = fold(memo.q.trim());
    const list = words.filter((w) => {
      const c = st.words[w.id];
      if (memo.cats && memo.cat && w.cat !== memo.cat) return false;
      if (memo.lv && w.lvl !== memo.lv) return false;
      if (memo.st === 'learning' && !(c && c.b < MASTERED)) return false;
      if (memo.st === 'mastered' && !(c && c.b >= MASTERED)) return false;
      if (memo.st === 'new' && c) return false;
      if (qq) return fold(w.w).includes(qq) || fold(w.tr).includes(qq);
      return true;
    });
    if (!qq) {
      // Learning / learned words: the ones that need attention first (due date, then weakest box).
      if (memo.st === 'learning' || memo.st === 'mastered') list.sort((a, b) => { const ca = st.words[a.id], cb = st.words[b.id]; return ca.due.localeCompare(cb.due) || ca.b - cb.b; });
      return list;
    }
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
    const c = S().words[w.id];
    let side = '<span class="state">Yeni</span>', extra = '';
    if (c && c.b >= MASTERED) { side = `<span class="side">${dots(5)}<span class="when ok">Öğrenildi</span></span>`; extra = `, sonraki tekrar ${whenLabel(c)}`; }
    else if (c) { const due = isDue(c); side = `<span class="side">${dots(c.b)}<span class="when ${due ? 'due' : ''}">${whenLabel(c)}</span></span>`; extra = `, ${c.b}/5, tekrar ${whenLabel(c)}`; }
    return `<button class="wrow" data-id="${w.id}" aria-label="${esc(w.w)} — ${esc(w.tr)} (${s.label}${extra})">${pic(w.e, w.id, 46)}<div class="grow"><div class="row"><b lang="en">${esc(w.w)}</b><span class="badge ${w.lvl}">${w.lvl}</span></div><div class="tr">${esc(w.tr)}</div></div>${side}</button>`;
  }
  function more() {
    const next = list.slice(shown, shown + PAGE);
    shown += next.length;
    res.querySelector('.rows').insertAdjacentHTML('beforeend', next.map(row).join(''));
    if (shown >= list.length && io) io.disconnect();
  }
  function drawStatus() {
    const st = S(), cnt = { all: words.length, learning: 0, mastered: 0, new: 0 };
    for (const w of words) { if (memo.lv && w.lvl !== memo.lv) continue; const c = st.words[w.id]; cnt[!c ? 'new' : c.b >= MASTERED ? 'mastered' : 'learning']++; }
    if (memo.lv) cnt.all = cnt.learning + cnt.mastered + cnt.new;
    root.querySelector('.status-seg').innerHTML = STATUS.map(([k, t]) =>
      `<button data-st="${k}" class="${memo.st === k ? 'on' : ''}" role="tab" aria-selected="${memo.st === k}"><span>${t}</span><b class="num">${cnt[k]}</b></button>`).join('');
    root.querySelectorAll('[data-lv]').forEach((b) => { b.classList.toggle('on', b.dataset.lv === memo.lv); b.setAttribute('aria-pressed', b.dataset.lv === memo.lv); });
    root.querySelector('[data-f="cat"]').classList.toggle('on', memo.cats);
  }
  function draw() {
    io && io.disconnect();
    drawStatus();
    if (memo.cats && !memo.cat && !memo.q.trim()) {
      const counts = {}; for (const w of words) counts[w.cat] = (counts[w.cat] || 0) + 1;
      res.innerHTML = `<div class="cats">${Object.entries(CATS).filter(([k]) => counts[k]).map(([k, [name, e]], i) => `<button class="cat" data-cat="${k}">${pic(e, i, 44)}<span class="grow"><b>${name}</b><span class="n">${counts[k]} kelime</span></span></button>`).join('')}</div>`;
      return;
    }
    list = filtered(); shown = 0;
    let summary = '';
    if (memo.st === 'learning' && !memo.q.trim() && !memo.cat) {
      const st = S(), dueN = list.filter((w) => isDue(st.words[w.id])).length;
      summary = list.length ? `<div class="card learn-sum"><div class="grow"><b>${list.length} kelime öğreniliyor</b><p>${dueN ? `${dueN} tanesinin tekrar zamanı geldi.` : 'Bugün tekrar bekleyen kelime yok.'} Bir kelime 5 aralıklı tekrarı doğru bilince “öğrenildi” sayılır.</p></div>${dueN ? `<button class="btn small" data-review>${icon('repeat')} Tekrar et</button>` : ''}</div>` : '';
    }
    if (memo.st === 'mastered' && !memo.q.trim() && !memo.cat && list.length) summary = `<div class="card learn-sum"><div class="grow"><b>${list.length} kelime öğrenildi</b><p>Unutmaman için bu kelimeler de aralıklarla tekrar sorulur.</p></div></div>`;
    const head = memo.cats && memo.cat
      ? `<div class="between" style="margin-bottom:6px"><button class="btn ghost small" data-uncat style="padding-left:6px">${icon('back')} Konular</button><button class="btn small" data-learncat>${icon('plus')} Bu konudan öğren</button></div><div class="cat-head">${pic(CATS[memo.cat][1], Object.keys(CATS).indexOf(memo.cat), 56)}<div><h2>${CATS[memo.cat][0]}</h2><p>${list.length} kelime</p></div></div>`
      : '';
    const emptyMsg = memo.q.trim() ? ['search', 'Sonuç bulunamadı', 'Farklı bir kelime veya filtre dene.']
      : memo.st === 'learning' ? ['sprout', 'Şu an öğrenilen kelime yok', 'Bir derse başladığında kelimeler burada görünür ve ilerlemeleri otomatik takip edilir.']
      : memo.st === 'mastered' ? ['trophy', 'Henüz öğrenilen kelime yok', 'Bir kelime, aralıklı tekrarlarda 5 kez doğru bilinince buraya geçer.']
      : ['search', 'Kelime yok', 'Farklı bir filtre dene.'];
    res.innerHTML = summary + head + (list.length ? `${head || summary ? '' : `<p class="res-head"><span>${list.length} kelime</span></p>`}<div class="rows"></div><div class="sentinel" style="height:1px"></div>`
      : `<div class="empty"><div class="e">${icon(emptyMsg[0])}</div><h3>${emptyMsg[1]}</h3><p>${emptyMsg[2]}</p>${memo.st === 'learning' && !memo.q.trim() ? '<button class="btn mt" data-startnew>Yeni kelimeler öğren</button>' : ''}</div>`);
    if (!list.length) return;
    more();
    io = new IntersectionObserver((en) => { if (en[0].isIntersecting) more(); }, { rootMargin: '600px' });
    io.observe(res.querySelector('.sentinel'));
  }

  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { memo.q = q.value; draw(); }, 120); });
  root.addEventListener('click', (e) => {
    const stb = e.target.closest('[data-st]');
    if (stb) { memo.st = stb.dataset.st; memo.cats = false; memo.cat = ''; draw(); return; }
    if (e.target.closest('[data-f="cat"]')) { memo.cats = !memo.cats; memo.cat = ''; if (memo.cats) memo.st = 'all'; draw(); return; }
    const lv = e.target.closest('[data-lv],[data-lvl]');
    if (lv) { const l = lv.dataset.lv || lv.dataset.lvl; memo.lv = memo.lv === l ? '' : l; memo.cats = false; memo.cat = ''; draw(); return; }
    if (e.target.closest('[data-review]')) { go('review/all'); return; }
    if (e.target.closest('[data-startnew]')) { go('learn/new'); return; }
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
  if (!w) {
    root.innerHTML = `<div class="navbar"><button class="icon-btn plain nav-back" data-back aria-label="Geri">${icon('arrowL')}</button><span class="title">Kelime</span><span style="width:44px"></span></div>
      <div class="empty"><div class="e">${icon('search')}</div><h3>Kelime bulunamadı</h3><p>Bağlantı eski veya hatalı olabilir.</p><button class="btn mt" data-back>Kelimelere dön</button></div>`;
    root.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) goBack('words'); });
    return;
  }
  const c = S().words[w.id], s = status(w);
  const words = allWords(), idx = words.indexOf(w);
  const prev = words[idx - 1], next = words[idx + 1];
  const hw = w.w.split(',')[0].trim();
  let when = '';
  if (c) { const dd = dayNum(c.due) - dayNum(today()); when = dd <= 0 ? 'Tekrar zamanı geldi' : dd === 1 ? 'Sonraki tekrar: yarın' : `Sonraki tekrar: ${dd} gün sonra`; }
  const stIco = !c ? ['c-ink', 'sprout'] : c.b >= MASTERED ? ['c-turq', 'check'] : ['c-cobalt', 'repeat'];
  root.innerHTML = `
    <div class="navbar">
      <button class="icon-btn plain nav-back" data-back aria-label="Listeye dön">${icon('arrowL')}</button>
      <span class="title" aria-hidden="true">${CATS[w.cat] ? esc(CATS[w.cat][0]) : 'Kelime'}</span>
      <div class="pager" role="group" aria-label="Kelimeler arasında gez">
        <button data-nav="${prev ? prev.id : ''}" aria-label="Önceki kelime" ${prev ? '' : 'disabled'}>${icon('back')}</button>
        <button data-nav="${next ? next.id : ''}" aria-label="Sonraki kelime" ${next ? '' : 'disabled'}>${icon('chev')}</button>
      </div>
    </div>
    <article class="card flash">
      ${pic(w.e, w.id, 148)}
      <div class="row head-row"><h1 class="word" lang="en">${esc(w.w)}</h1></div>
      <div class="row" style="justify-content:center;gap:8px;margin-top:6px">
        ${w.ipa ? `<span class="ipa" style="margin:0">${esc(w.ipa)}</span>` : ''}
        <button class="icon-btn brand speak" data-speak="${esc(hw)}" aria-label="Dinle">${icon('speaker')}</button><button class="icon-btn speak slow" data-speak="${esc(hw)}" data-slow="1" aria-label="Yavaş dinle">${icon('turtle')}</button>
      </div>
      <div class="meta"><span class="badge ${w.lvl}">${w.lvl}</span><span class="badge soft">${esc(posTr(w.pos))}</span>${CATS[w.cat] ? `<span class="badge soft">${CATS[w.cat][0]}</span>` : ''}</div>
      <div class="tr">${esc(w.tr)}</div>
      <div class="example"><div class="grow"><div class="en" lang="en">${highlightEx(w, esc)}</div><div class="extr">${esc(w.exTr)}</div></div><button class="icon-btn brand speak" data-speak="${esc(w.ex)}" aria-label="Cümleyi dinle">${icon('speaker')}</button></div>
      ${w.note ? `<div class="note">${icon('bulb')}<span>${esc(w.note)}</span></div>` : ''}
    </article>
    <div class="card mt">
      <div class="entry-status"><span class="st-ico ico ${stIco[0]}">${icon(stIco[1])}</span><div class="grow"><b>${s.label}</b><div class="small muted">${when || 'Bu kelimeyi henüz çalışmadın'}</div></div>${c ? dots(c.b) : ''}</div>
      ${c ? `<div class="entry-stats"><span><b class="num">${c.s}</b> deneme</span><span><b class="num">${c.r}</b> doğru</span><span><b class="num">${c.w}</b> yanlış</span><span><b class="num">${Math.min(c.b, 5)}/5</b> seviye</span></div>` : ''}
      <div class="stack mt">
        <button class="btn" data-learn>${c ? icon('repeat') + ' Şimdi pratik yap' : icon('plus') + ' Bu kelimeyi öğren'}</button>
      </div>
    </div>`;
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { goBack('words'); return; }
    const n = e.target.closest('[data-nav]'); if (n) { if (n.dataset.nav) replaceRoute('word/' + n.dataset.nav); return; }
    if (e.target.closest('[data-learn]')) go('learn/word/' + w.id);
  });
}
