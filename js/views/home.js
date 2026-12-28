import { href, routeName } from '../nav.js';
import { S, day, goalPct, wordStats, today, addDays, dayNum, save } from '../store.js';
import { exportBackup } from '../backup.js';
import { canInstall, install } from '../install.js';
import { wordOfDay, dueWords, newLeftToday, nextNewWords, posTr, loadGrammar, highlightEx } from '../data.js';
import { icon, esc, pic, ring, toast } from '../ui.js';

const DAYS = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
const DAYS_LONG = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const dateLine = (d = new Date()) => `${DAYS_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;

const since = (d) => (d ? dayNum(today()) - dayNum(d) : Infinity);
/** Remind to export a backup file once there is real progress, at most every 14 days, until one is ≤ 30 days old. */
function needsBackup(st, ws) { return ws.total >= 30 && since(st.backup.last) >= 30 && since(st.backup.snooze) >= 14; }
function needsInstall(st, ws) { return canInstall() && ws.total >= 5 && since(st.backup.isnooze) >= 14; }
/** At most one nudge card. Installing comes first: it also protects the data (iOS) and enables reminders. */
function nudge(st, ws) {
  if (needsInstall(st, ws)) return `<div class="card nudge mt" id="inNudge"><span class="ico c-cobalt">${icon('phone')}</span><div class="grow"><b>Akıcı'yı ana ekrana ekle</b><p>Uygulama gibi tam ekran açılır, günlük hatırlatma alırsın ve ilerlemen tarayıcı temizliğinde silinmez.</p><div class="row nudge-act"><button class="btn small" data-install>Ana ekrana ekle</button><button class="btn ghost small" data-isnooze>Sonra</button></div></div></div>`;
  if (needsBackup(st, ws)) return `<div class="card nudge mt" id="bkNudge"><span class="ico c-turq">${icon('download')}</span><div class="grow"><b>İlerlemeni yedekle</b><p>${ws.total} kelimelik ilerlemen yalnızca bu cihazda duruyor. Bir yedek dosyası al; telefon değişse veya tarayıcı verileri silinse de kaybolmasın.</p><div class="row nudge-act"><button class="btn small" data-backup>Yedek al</button><button class="btn ghost small" data-snooze>Sonra</button></div></div></div>`;
  return '';
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Merhaba' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
}

export async function render(root, ctx) {
  const { go } = ctx;
  const renderedFor = today();
  const st = S(), p = st.profile, d = day(), ws = wordStats(), due = dueWords(200).length, left = newLeftToday();
  const pct = goalPct(), w = wordOfDay();
  const t = today();
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const frozen = new Set(st.streak.frozen || []);
  const streakOn = (ds) => (st.days[ds]?.xp || 0) > 0;
  const doneToday = st.streak.last === t;
  const goalDone = d.xp >= p.goalXp;

  // Keep these numbers in sync with planFor('daily') in session.js.
  const rv = Math.min(due, 20), nw = Math.min(left, rv >= 15 ? 3 : 5, nextNewWords(5).length);
  let cta, ctaSub;
  if (rv > 0 && nw > 0) { cta = goalDone ? 'Hedefin tamam — devam et' : doneToday ? 'Bir ders daha' : 'Günlük dersine başla'; ctaSub = `${rv} tekrar + ${nw} yeni kelime`; }
  else if (rv > 0) { cta = 'Tekrarlarını yap'; ctaSub = `${rv} kelimenin tekrar zamanı geldi`; }
  else if (nw > 0) { cta = ws.total ? (doneToday ? 'Bir ders daha?' : 'Yeni kelimeler öğren') : 'İlk dersine başla'; ctaSub = `${nw} yeni kelime · yaklaşık 3 dakika`; }
  else { cta = goalDone ? 'Bugünkü hedef tamam!' : 'Ekstra pratik yap'; ctaSub = goalDone ? 'İstersen zayıf kelimelerini pekiştir.' : 'Yeni kelime kotan doldu — zayıf kelimelerini pekiştir.'; }
  const sub = doneToday ? (goalDone ? 'Günlük hedefin tamam, harikasın!' : 'Serin bugün için güvende.') : st.streak.n ? `${st.streak.n} günlük serini korumak için bir ders yap.` : 'Bugün serini başlatalım!';
  let notice = '';
  if (st.streak.usedFreeze === t) notice = `<div class="notice ice" role="status">${icon('snow')}<span><b>Seri dondurucu kullanıldı.</b> ${(st.streak.usedFreezeN || 1) > 1 ? `Son ${st.streak.usedFreezeN} gün çalışmadın` : 'Dün çalışmadın'} ama ${st.streak.n} günlük serin korundu.</span></div>`;
  else if (st.streak.lostOn === t && st.streak.lost >= 2 && !doneToday) notice = `<div class="notice lost" role="status">${icon('heartCrack')}<span><b>${st.streak.lost} günlük serin sona erdi.</b> Üzülme — bugün yeni bir seri başlat!</span></div>`;

  const firstName = p.name.trim() ? p.name.trim().split(/\s+/)[0] : '';
  root.innerHTML = `
  <header class="top home-top">
    <div class="between"><p class="date">${esc(dateLine())}</p>
      <div class="row pills">
        <span class="pill flame ${st.streak.n ? '' : 'off'}" title="Günlük seri" aria-label="${st.streak.n} günlük seri">${icon('flame')}${st.streak.n}</span>
        <span class="pill gem" title="Toplam XP" aria-label="Toplam ${st.xp} XP">${icon('gem')}${st.xp}</span>
      </div></div>
    <h1 class="greet">${esc(greeting())}${firstName ? ', <span class="nm">' + esc(firstName) + '</span>' : ''}</h1><div class="sub">${esc(sub)}</div>
  </header>
  ${notice}
  ${p.setupDone ? '' : `<button class="card nudge setup-card" data-go="setup"><span class="ico c-gold">${icon('target')}</span><div class="grow"><b>Akıcı'yı sana göre ayarla</b><p>Seviyeni, günlük hedefini ve hatırlatma saatini seç. 1 dakika sürer.</p></div>${icon('chev', 'chev')}</button>`}

  <section class="hero brand-surface motif fade-l">
    <div class="hero-row">
      <div class="grow">
        <p class="eyebrow">Günlük hedef · <b>${d.xp}/${p.goalXp} XP</b></p>
        <h2>${esc(cta)}</h2>
        <p>${esc(ctaSub)}</p>
      </div>
      <div class="ring-wrap" role="img" aria-label="Günlük hedefin yüzde ${pct}">${ring(pct, goalDone ? icon('check') : `<b><small>%</small>${pct}</b>`, goalDone ? 'full' : '')}</div>
    </div>
    <button class="btn white" data-go="${rv > 0 || nw > 0 ? 'learn/daily' : 'learn/practice'}">${icon('star')} ${rv > 0 || nw > 0 ? 'Başla' : 'Pratik yap'}</button>
  </section>
  <div id="gcard" class="card gram-next skeleton mt" aria-hidden="true"></div>

  <div class="card streak-card mt">
    <div class="head">
      <span class="fl ${st.streak.n ? '' : 'off'}">${icon('flame')}</span>
      <div class="grow"><h2>${st.streak.n ? `${st.streak.n} günlük seri` : 'Serini başlat'}</h2><div class="best">En iyi serin: ${st.streak.best} gün</div></div>
    </div>
    <div class="week-cap" aria-hidden="true"><span>Son 7 gün</span><span>Bugün</span></div>
    <div class="week" role="list" aria-label="Son 7 gün">${week.map((ds) => {
      const dt = new Date(ds + 'T12:00:00'); const on = streakOn(ds), fz = !on && frozen.has(ds);
      return `<div role="listitem" class="d ${on ? 'on' : ''} ${fz ? 'frz' : ''} ${ds === t ? 'today' : ''}" aria-label="${DAYS_LONG[dt.getDay()]}${on ? ': çalışıldı' : fz ? ': donduruldu' : ''}">${DAYS[dt.getDay()]}<i>${on ? icon('flame') : fz ? icon('snow') : ''}</i></div>`;
    }).join('')}</div>
    <p class="foot">${icon('snow')}<span>${st.streak.freeze ? `${st.streak.freeze} seri dondurucun var — bir gün çalışmazsan serin korunur. Her 7 günlük seride bir tane kazanırsın (en fazla 2).` : '7 günlük seri yapınca bir seri dondurucu kazanırsın.'}</span></p>
  </div>

  <h3 class="section-title">Günün kelimesi</h3>
  <div class="tile wotd">
    <button class="wotd-main" data-go="word/${w.id}" aria-label="Günün kelimesi: ${esc(w.w)} — ${esc(w.tr)}">
      ${pic(w.e, w.id, 80)}
      <div class="grow">
        <div class="row" style="gap:8px;flex-wrap:wrap"><h3 lang="en">${esc(w.w)}</h3><span class="badge ${w.lvl}">${w.lvl}</span></div>
        <p class="wotd-tr">${esc(w.tr)}</p>
        <p class="wotd-meta">${esc(posTr(w.pos))}${w.ipa ? ' · <span class="ipa-i">' + esc(w.ipa) + '</span>' : ''}</p>
      </div>
    </button>
    <button class="icon-btn brand speak" data-speak="${esc(w.w.split(',')[0].trim())}" aria-label="${esc(w.w)} kelimesini dinle">${icon('speaker')}</button>
    ${w.ex ? `<p class="wotd-ex" lang="en">${highlightEx(w, esc)}</p>` : ''}
  </div>

  <h3 class="section-title">Pratik</h3>
  <div class="practice-grid">
    <button class="tile" data-go="review/all"><span class="ico c-cobalt">${icon('repeat')}</span>${due ? `<span class="count" aria-hidden="true">${due > 99 ? '99+' : due}</span>` : ''}<div class="grow"><h3>Tekrar</h3><p>${due ? `${due} kelimenin tekrar zamanı geldi` : 'Şu an tekrar edilecek kelime yok'}</p></div>${icon('chev', 'chev')}</button>
    <button class="tile" data-go="learn/new"><span class="ico c-turq">${icon('sprout')}</span><div class="grow"><h3>Yeni kelimeler</h3><p>Seviyene uygun 5 yeni kelime</p></div>${icon('chev', 'chev')}</button>
    <button class="tile" data-go="learn/listen"><span class="ico c-gold">${icon('headphones')}</span><div class="grow"><h3>Dinleme</h3><p>Duyduğun kelimeyi bul ve yaz</p></div>${icon('chev', 'chev')}</button>
  </div>

  <div id="nudgeSlot">${nudge(st, ws)}</div>
  <h3 class="section-title">İlerlemen</h3>
  <div class="stats-grid">
    <a class="stat link" href="${href('words?st=mastered')}"><b>${ws.mastered}</b><span>Öğrenilen</span></a>
    <a class="stat link" href="${href('words?st=learning')}"><b>${ws.learning}</b><span>Öğreniliyor</span></a>
    <div class="stat"><b>${d.nw}</b><span>Bugün yeni</span></div>
  </div>`;

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-speak]')) return;
    if (e.target.closest('[data-backup]')) {
      exportBackup().then((r) => { if (r === 'cancel') return; toast(r === 'shared' ? 'Yedek hazır — Dosyalar\'a veya Drive\'a kaydet' : 'Yedek dosyası indirildi'); root.querySelector('#bkNudge')?.remove(); });
      return;
    }
    if (e.target.closest('[data-snooze]')) { st.backup.snooze = today(); save(); root.querySelector('#bkNudge')?.remove(); return; }
    if (e.target.closest('[data-isnooze]')) { st.backup.isnooze = today(); save(); root.querySelector('#inNudge')?.remove(); return; }
    if (e.target.closest('[data-install]')) { install().then((r) => { if (r === 'accepted' || r === 'help') { st.backup.isnooze = today(); save(); root.querySelector('#inNudge')?.remove(); } }); return; }
    const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go);
  });

  if (st.seenWotd !== t) { st.seenWotd = t; save(); }

  // Installed PWAs can stay open across midnight: refresh "today" when the app comes back.
  const onVis = () => { if (document.visibilityState === 'visible' && today() !== renderedFor && routeName() === 'home') go('home'); };
  document.addEventListener('visibilitychange', onVis);
  // The install prompt can become available after the first paint (Chrome decides asynchronously).
  const onInstallable = () => { const slot = root.querySelector('#nudgeSlot'); if (slot && !slot.children.length) slot.innerHTML = nudge(st, ws); };
  addEventListener('akici:installable', onInstallable);

  // Grammar "continue" card (loads grammar lazily without blocking home).
  loadGrammar().then((units) => {
    const el = root.querySelector('#gcard'); if (!el) return;
    if (!units.length) { el.remove(); return; }
    const next = units.find((u) => !st.grammar[u.id]?.done) || units[0];
    const done = units.filter((u) => st.grammar[u.id]?.done).length;
    const g = st.grammar[next.id];
    el.outerHTML = `<button class="card gram-next mt" data-go="unit/${next.id}" aria-label="Sıradaki gramer ünitesi: Ünite ${next.id}, ${esc(next.trTitle)}"><span class="ico c-pom">${icon('book')}</span>
      <div class="grow"><span class="eyebrow">Sıradaki gramer ünitesi · ${done}/${units.length}</span><h3>Ünite ${next.id} · ${esc(next.trTitle)}</h3><p>${g?.n ? `En iyi skorun %${g.best} — %70 ile tamamla` : `${next.exercises.length} soru · yaklaşık 5 dakika`}</p></div>${icon('chev', 'chev')}</button>`;
  }).catch(() => root.querySelector('#gcard')?.remove());
  return () => { document.removeEventListener('visibilitychange', onVis); removeEventListener('akici:installable', onInstallable); };
}
