import { S, save, LEVELS } from '../store.js';
import { allWords, distractors, loadWords } from '../data.js';
import { icon, esc, shuffle, sfx, confetti, toast, logo, pic, replaceRoute, goBack } from '../ui.js';
import { enableNotifications, downloadIcs } from '../notify.js';
import { optionKeys } from '../check.js';
import { importBackup } from '../backup.js';
import { isIOS, isStandalone, canInstall, install } from '../install.js';

const LEVEL_INFO = {
  A1: [1, 'Yeni başlıyorum', 'Temel kelimeler ve basit cümleler'],
  A2: [2, 'Biraz biliyorum', 'Günlük konuşmalar, kısa metinler'],
  B1: [3, 'Orta seviyedeyim', 'Fikirlerimi anlatabiliyorum'],
  B2: [4, 'İleri gitmek istiyorum', 'Akıcılık ve zengin kelime dağarcığı'],
};
const lvBars = (n) => `<span class="lv-bars" aria-hidden="true">${[1, 2, 3, 4].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
const GOALS = [[30, 'cup', 'Rahat', 'Günde ~5 dakika'], [50, 'bolt', 'Düzenli', 'Günde ~10 dakika'], [100, 'flame', 'Ciddi', 'Günde ~20 dakika'], [200, 'rocket', 'Yoğun', 'Günde 30+ dakika']];
const NEW_PER_DAY = { 30: 5, 50: 10, 100: 15, 200: 20 };

// Flow: welcome -> level (with optional placement test) -> first lesson at that level -> goal + reminder.
// Each sub-screen renders into its own box so switching between them never stacks click listeners.
export function render(root, ctx) {
  let cleanup = null;
  const show = (fn, opts = {}) => {
    cleanup && cleanup();
    const box = document.createElement('div'); root.replaceChildren(box);
    cleanup = fn(box, { ...opts, show }) || null;
  };
  show(ctx.name === 'setup' ? setup : welcome);
  return () => cleanup && cleanup();
}

// ---- 1. Welcome: show the product (a real word card), then the level, then the first lesson ----
function welcome(root, { show }) {
  root.innerHTML = `<div class="onb welcome"><div>
      <div class="brand-row">${logo()}<span class="wordmark">Akıcı</span></div>
      <h1>İngilizceyi her gün 5 dakikada, kalıcı öğren</h1>
      <p class="lead">Türkçe konuşanlar için kelime ve gramer: akıllı tekrar, sesli telaffuz, günlük seri.</p>
      <div class="card demo-card" aria-label="Örnek kelime kartı">
        ${pic('🏰', 3, 64)}
        <div class="grow"><div class="row demo-head"><b lang="en">palace</b><span class="badge A2">A2</span></div>
          <div class="demo-ipa">/ˈpæləs/ · <span class="demo-tr">saray</span></div></div>
        <button class="icon-btn brand speak" data-speak="palace" aria-label="palace kelimesini dinle">${icon('speaker')}</button>
        <p class="demo-ex" lang="en">We visited the old <mark>palace</mark> in Istanbul.<small>İstanbul'daki eski sarayı ziyaret ettik.</small></p>
      </div>
      <ul class="facts"><li>${icon('cards')}Oxford 3000 kelime</li><li>${icon('book')}115 gramer ünitesi</li><li>${icon('shield')}Ücretsiz, hesap yok</li></ul>
    </div>
    <div class="stack">
      <button class="btn" data-start>Hemen başla</button>
      <p class="fine">Önce seviyeni seç, sonra 2 dakikalık ilk dersin · İlerlemen bu cihazda kalır</p>
      <button class="btn ghost" data-restore>${icon('upload')} Yedeğim var, geri yükle</button>
    </div></div>`;
  root.querySelector('h1').setAttribute('tabindex', '-1');
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if ('start' in t.dataset) { sfx.tap(); show(setup, { pre: true }); }
    else if ('restore' in t.dataset) {
      const r = await importBackup();
      if (r === 'ok') {
        const p = S().profile; p.onboarded = true; if (p.setupDone === undefined || p.setupDone === false) p.setupDone = true; save(true);
        toast('Yedek geri yüklendi — kaldığın yerden devam!'); replaceRoute('home');
      } else if (r === 'bad') toast('Bu dosya geçerli bir Akıcı yedeği değil');
    }
  });
}

// ---- 2. Setup: level, daily goal, reminder.
// pre: true  -> only the level, before the very first lesson (so that lesson already fits the learner).
// otherwise  -> after the first lesson (or from the home card): starts at the goal if the level was already chosen.
function setup(root, { pre = false, show } = {}) {
  const st = S();
  const draft = { level: st.profile.level || 'A1', goalXp: st.profile.goalXp, reminder: st.profile.reminder || '20:00' };
  let step = !pre && st.profile.levelSet ? 1 : 0, placed = null, detach = null;
  const N = 3;
  // The reminder step has its own "finish without reminder" button, so no "Atla" there.
  const head = (n) => `<div class="onb-head"><button class="icon-btn plain nav-back" data-back aria-label="Geri">${icon('arrowL')}</button>
    <div class="dots-step" role="progressbar" aria-valuemin="1" aria-valuemax="${N}" aria-valuenow="${n}" aria-label="Adım ${n} / ${N}">${Array.from({ length: N }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>
    ${n < N ? '<button class="btn ghost small skip" data-skip>Atla</button>' : '<span class="skip" aria-hidden="true"></span>'}</div>`;
  /** Level chosen before the first lesson: sensible defaults for the rest, asked right after that lesson. */
  function startFirstLesson() {
    const p = st.profile;
    Object.assign(p, { onboarded: true, setupDone: false, levelSet: true, level: draft.level, goalXp: 50, newPerDay: 10, reminder: p.reminder || '20:00' });
    st.wotd = null; // word of the day follows the chosen level
    save(true);
    replaceRoute('learn/new');
  }

  const reminderStep = () => {
    const ios = isIOS(), standalone = isStandalone(), notif = 'Notification' in window;
    let note, actions;
    if (ios && !standalone) {
      note = `${icon('phone')}<span>iPhone'da bildirimler yalnızca <b>ana ekrana eklenmiş</b> uygulamalara gelir. Akıcı'yı ana ekrana ekle, sonra Profil'den bildirimleri aç. Şimdilik takvimine günlük hatırlatma ekleyebilirsin.</span>`;
      actions = `<button class="btn" data-ics data-then="finish">${icon('calendar')} Takvime ekle ve bitir</button><button class="btn secondary" data-install>${icon('share')} Ana ekrana nasıl eklenir?</button><button class="btn ghost" data-finish>Hatırlatmasız bitir</button>`;
    } else if (!notif) {
      note = `${icon('calendar')}<span>Bu tarayıcı bildirimleri desteklemiyor. Takvimine her gün bu saatte çalan bir hatırlatma ekleyebilirsin.</span>`;
      actions = `<button class="btn" data-ics data-then="finish">${icon('calendar')} Takvime ekle ve bitir</button><button class="btn ghost" data-finish>Hatırlatmasız bitir</button>`;
    } else {
      // No push server behind a static site: a notification can only come while the app is open, or (installed
      // Chromium/Android) when the browser grants background sync. The calendar alarm always works.
      note = `${icon('info')}<span>Akıcı'nın bir sunucusu yok. Bu yüzden bildirim yalnızca uygulama açıkken${standalone ? ' ya da telefon izin verdiğinde arka planda' : canInstall() ? ' ya da ana ekrana yüklüyse' : ''} gelir. <b>Her gün kesin hatırlatma için takvimine ekle.</b></span>`;
      actions = `<button class="btn" data-ics data-then="finish">${icon('calendar')} Takvime ekle ve bitir</button><button class="btn secondary" data-notify>${icon('bell')} Bildirimleri de aç</button>${!standalone && canInstall() ? `<button class="btn ghost" data-install>${icon('download')} Uygulamayı yükle</button>` : ''}<button class="btn ghost" data-finish>Hatırlatmasız bitir</button>`;
    }
    return `<div class="onb"><div>${head(3)}
        <h1>Ne zaman hatırlatalım?</h1>
        <p class="lead">Her gün aynı saatte çalışmak alışkanlık kazanmanın en kolay yolu.</p>
        <div class="card settings-group time-card"><div class="setting"><span class="lead"><span class="si c-pom">${icon('bell')}</span><label class="lbl" for="rt">Hatırlatma saati</label></span><input type="time" id="rt" value="${esc(draft.reminder)}"></div></div>
        ${note ? `<div class="notice info mt">${note}</div>` : ''}
        </div><div class="stack">${actions}</div></div>`;
  };
  const steps = [
    () => `<div class="onb"><div>${head(1)}
        <h1>İngilizce seviyen nedir?</h1>
        <p class="lead">${pre ? 'İlk dersin bu seviyeden başlar.' : 'Yeni kelimeler bu seviyeden gelir.'} Emin değilsen 1 dakikalık testi çöz.</p>
        ${placed ? `<div class="notice ok" role="status">${icon('target')}<span>Test sonucuna göre seviyen: <b>${placed} · ${LEVEL_INFO[placed][1]}</b>. İstersen aşağıdan değiştirebilirsin.</span></div>` : ''}
        <div class="stack mt" role="radiogroup" aria-label="Seviye">${LEVELS.map((l) => `<button class="choice ${draft.level === l ? 'on' : ''}" role="radio" aria-checked="${draft.level === l}" data-level="${l}"><span class="e">${lvBars(LEVEL_INFO[l][0])}</span><div class="grow"><b>${LEVEL_INFO[l][1]} <span class="badge ${l}">${l}</span></b><span>${LEVEL_INFO[l][2]}</span></div><i class="radio" aria-hidden="true"></i></button>`).join('')}
        <button class="btn secondary" data-test>${icon('target')} ${placed ? 'Testi tekrar çöz' : 'Seviyemi test et'}</button></div>
        </div><div class="stack"><button class="btn" data-next>${pre ? 'İlk derse başla' : 'Devam'}</button></div></div>`,
    () => `<div class="onb"><div>${head(2)}
        <h1>Günlük hedefini seç</h1>
        <p class="lead">Az ama her gün çalışmak en etkili yöntemdir. Sonradan Profil'den değiştirebilirsin.</p>
        <div class="stack mt" role="radiogroup" aria-label="Günlük hedef">${GOALS.map(([xp, ic, t, d]) => `<button class="choice ${draft.goalXp === xp ? 'on' : ''}" role="radio" aria-checked="${draft.goalXp === xp}" data-goal="${xp}"><span class="e">${icon(ic)}</span><div class="grow"><b>${t}</b><span>${d}</span></div><b class="xp">${xp} XP</b></button>`).join('')}</div>
        </div><div class="stack"><button class="btn" data-next>Devam</button></div></div>`,
    reminderStep,
  ];

  function draw() {
    detach && detach(); detach = null;
    root.innerHTML = steps[step]();
    root.querySelector('h1')?.setAttribute('tabindex', '-1');
    window.scrollTo(0, 0);
  }
  function finish(skipped = false) {
    const p = st.profile;
    const rt = root.querySelector('#rt'); if (rt && rt.value) draft.reminder = rt.value;
    if (p.level !== draft.level) st.wotd = null;
    Object.assign(p, { level: draft.level, goalXp: draft.goalXp, reminder: draft.reminder, setupDone: true, levelSet: true });
    p.newPerDay = NEW_PER_DAY[draft.goalXp] || p.newPerDay || 10;
    save(true);
    if (!skipped) { sfx.done(); confetti(60); toast(`Planın hazır: günde ${draft.goalXp} XP, ${draft.level} seviyesi`); }
    replaceRoute('home'); // setup must not stay in history (back button)
  }
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t || t.closest('.session-top, .options')) return;
    if ('back' in t.dataset) { if (step > 0) { step--; draw(); } else if (pre) show(welcome); else goBack('home'); return; }
    if ('skip' in t.dataset) { if (pre) startFirstLesson(); else finish(true); return; }
    if (t.dataset.level) { draft.level = t.dataset.level; sfx.tap(); draw(); }
    else if (t.dataset.goal) { draft.goalXp = +t.dataset.goal; sfx.tap(); draw(); }
    else if ('test' in t.dataset) { await loadWords(); placement(root, (lvl) => { if (lvl) { draft.level = lvl; placed = lvl; sfx.done(); } step = 0; draw(); }, (d) => { detach && detach(); detach = d; }); }
    else if ('next' in t.dataset) { if (pre) startFirstLesson(); else { step++; draw(); } }
    else if ('install' in t.dataset) { const r = await install(); if (r === 'accepted') { toast('Akıcı ana ekranına ekleniyor'); draw(); } }
    else if ('ics' in t.dataset) { const rt = root.querySelector('#rt'); if (rt?.value) { draft.reminder = rt.value; st.profile.reminder = rt.value; save(); } downloadIcs(); toast('Takvim dosyası indirildi — açıp takvimine ekle', 3200); if (t.dataset.then === 'finish') finish(); }
    else if ('notify' in t.dataset) {
      if (t.disabled) return; t.disabled = true;
      draft.reminder = root.querySelector('#rt').value || '20:00'; st.profile.reminder = draft.reminder;
      // Some browsers never settle the permission prompt: don't let setup hang on it.
      const r = await Promise.race([enableNotifications().catch(() => 'error'), new Promise((res) => setTimeout(() => res('timeout'), 15000))]);
      if (r !== 'granted') toast(r === 'unsupported' ? 'Bu cihaz bildirimleri desteklemiyor — Profil\'den takvime ekleyebilirsin.' : 'Bildirim izni verilmedi. İstediğin zaman Profil\'den açabilirsin.', 3600);
      finish();
    }
    else if ('finish' in t.dataset) finish();
  });
  draw();
  return () => detach && detach();
}

/** Quick placement: 5 questions per level, stop when < 4/5 correct. done(level|null) — null = cancelled. */
function placement(root, done, setDetach) {
  const words = allWords();
  const qs = LEVELS.map((l) => shuffle(words.filter((w) => w.lvl === l && w.pos[0] !== 'number' && w.cat !== 'function' && !/\s/.test(w.w))).slice(0, 5));
  let li = 0, qi = 0, right = 0;
  const firstTr = (w) => w.tr.split(',')[0].trim();
  function q() {
    const w = qs[li][qi];
    const opts = shuffle([w, ...distractors(w, 3, 'tr')]);
    root.innerHTML = `<div class="session-top"><button class="icon-btn plain" data-quit aria-label="Testi kapat">${icon('x')}</button><div class="progress" role="progressbar" aria-label="Seviye testi"><i style="width:${((li * 5 + qi) / 20) * 100}%"></i></div><span class="badge ${w.lvl}">${w.lvl}</span></div>
      <div class="stage"><p class="q-title">Bu kelimenin anlamı nedir?</p><div class="q-main" lang="en" style="margin-top:10px">${esc(w.w)}</div>
      <div class="options">${opts.map((o, i) => `<button class="opt" data-id="${o.id}"><span class="k">${i + 1}</span><span class="grow">${esc(firstTr(o))}</span></button>`).join('')}
      <button class="opt idk" data-id="0"><span class="k">5</span><span class="grow">Bilmiyorum</span></button></div></div>`;
    setDetach(optionKeys(root));
    root.querySelector('.options').onclick = (e) => {
      const b = e.target.closest('.opt'); if (!b || b.disabled) return;
      root.querySelectorAll('.opt').forEach((x) => { x.disabled = true; });
      sfx.tap();
      if (+b.dataset.id === w.id) right++;
      qi++;
      if (qi === 5) {
        if (right < 4 || li === 3) { done(LEVELS[right >= 4 ? li : Math.max(0, li - (right <= 1 ? 1 : 0))]); return; }
        li++; qi = 0; right = 0;
      }
      q();
    };
    root.querySelector('[data-quit]').onclick = () => done(null);
  }
  q();
}
