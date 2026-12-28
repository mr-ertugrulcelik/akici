import { S, save, LEVELS } from '../store.js';
import { allWords, distractors, loadWords } from '../data.js';
import { icon, esc, shuffle, sfx, confetti, toast, logo, replaceRoute } from '../ui.js';
import { enableNotifications } from '../notify.js';
import { optionKeys } from '../check.js';

const LEVEL_INFO = {
  A1: [1, 'Yeni başlıyorum', 'Temel kelimeler ve basit cümleler'],
  A2: [2, 'Biraz biliyorum', 'Günlük konuşmalar, kısa metinler'],
  B1: [3, 'Orta seviyedeyim', 'Fikirlerimi anlatabiliyorum'],
  B2: [4, 'İleri gitmek istiyorum', 'Akıcılık ve zengin kelime dağarcığı'],
};
const lvBars = (n) => `<span class="lv-bars" aria-hidden="true">${[1, 2, 3, 4].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
const GOALS = [[30, 'cup', 'Rahat', 'Günde ~5 dakika'], [50, 'bolt', 'Düzenli', 'Günde ~10 dakika'], [100, 'flame', 'Ciddi', 'Günde ~20 dakika'], [200, 'rocket', 'Yoğun', 'Günde 30+ dakika']];

export function render(root, { go }) {
  const st = S();
  const draft = { name: st.profile.name || '', level: st.profile.level, goalXp: st.profile.goalXp, reminder: st.profile.reminder };
  let step = 0, placed = null, detach = null;
  const head = (n) => `<div class="onb-head"><button class="icon-btn plain" data-back aria-label="Geri">${icon('back')}</button>
    <div class="dots-step" role="progressbar" aria-valuemin="1" aria-valuemax="4" aria-valuenow="${n}" aria-label="Adım ${n} / 4">${[1, 2, 3, 4].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div><span class="tiny muted num" style="width:36px;text-align:right;font-weight:700">${n}/4</span></div>`;

  const steps = [
    () => `<div class="onb"><div>
        <div class="welcome-art brand-surface motif fade-b" aria-hidden="true"><i class="orb o1"></i><i class="orb o2"></i><i class="orb o3"></i><div class="medallion">${logo()}</div></div>
        <h1 class="wordmark">Akıcı</h1>
        <p class="lead">İngilizceyi her gün birkaç dakikayla, kalıcı olarak öğren.</p>
        <div class="features">
          <div><span class="e ico c-cobalt">${icon('cards')}</span><span><b>Oxford 3000</b> — en önemli 3000 İngilizce kelime</span></div>
          <div><span class="e ico c-gold">${icon('speaker')}</span><span>Her kelime için <b>sesli telaffuz</b> ve örnek cümle</span></div>
          <div><span class="e ico c-turq">${icon('brain')}</span><span>Unutmadan önce hatırlatan <b>akıllı tekrar</b></span></div>
          <div><span class="e ico c-pom">${icon('book')}</span><span>Türklerin en çok zorlandığı konulara odaklanan <b>gramer</b></span></div>
        </div></div>
        <div class="stack"><button class="btn" data-next>Başlayalım</button><p class="fine">${icon('lock')} Hesap gerekmez · İlerlemen bu cihazda kalır</p></div></div>`,
    () => `<div class="onb"><div>${head(1)}
        <h1>Sana nasıl hitap edelim?</h1>
        <p class="lead">İsmin sadece bu cihazda saklanır. İstersen boş bırakabilirsin.</p>
        <input class="answer-input" id="nm" maxlength="24" placeholder="Adın" aria-label="Adın" value="${esc(draft.name)}" autocomplete="given-name" autocapitalize="words" enterkeyhint="next">
        </div><div class="stack"><button class="btn" data-next>Devam</button></div></div>`,
    () => `<div class="onb"><div>${head(2)}
        <h1>İngilizce seviyen nedir?</h1>
        <p class="lead">Emin değilsen 1 dakikalık kısa testi çöz.</p>
        ${placed ? `<div class="notice ok" role="status">${icon('target')}<span>Test sonucuna göre seviyen: <b>${placed} · ${LEVEL_INFO[placed][1]}</b>. İstersen aşağıdan değiştirebilirsin.</span></div>` : ''}
        <div class="stack mt" role="radiogroup" aria-label="Seviye">${LEVELS.map((l) => `<button class="choice ${draft.level === l ? 'on' : ''}" role="radio" aria-checked="${draft.level === l}" data-level="${l}"><span class="e">${lvBars(LEVEL_INFO[l][0])}</span><div class="grow"><b>${LEVEL_INFO[l][1]} <span class="badge ${l}">${l}</span></b><span>${LEVEL_INFO[l][2]}</span></div><i class="radio" aria-hidden="true"></i></button>`).join('')}
        <button class="btn secondary" data-test>${icon('target')} ${placed ? 'Testi tekrar çöz' : 'Seviyemi test et'}</button></div>
        </div><div class="stack"><button class="btn" data-next>Devam</button></div></div>`,
    () => `<div class="onb"><div>${head(3)}
        <h1>Günlük hedefini seç</h1>
        <p class="lead">Az ama her gün çalışmak en etkili yöntemdir. Sonradan değiştirebilirsin.</p>
        <div class="stack mt" role="radiogroup" aria-label="Günlük hedef">${GOALS.map(([xp, ic, t, d]) => `<button class="choice ${draft.goalXp === xp ? 'on' : ''}" role="radio" aria-checked="${draft.goalXp === xp}" data-goal="${xp}"><span class="e">${icon(ic)}</span><div class="grow"><b>${t}</b><span>${d}</span></div><b class="xp">${xp} XP</b></button>`).join('')}</div>
        </div><div class="stack"><button class="btn" data-next>Devam</button></div></div>`,
    () => `<div class="onb"><div>${head(4)}
        <h1>Hatırlatma saati</h1>
        <p class="lead">Her gün bu saatte serini korumanı hatırlatalım.</p>
        <div class="notif-preview" aria-hidden="true">${logo()}<div class="grow"><div class="np-top"><span>Akıcı</span><span class="np-time num">${esc(draft.reminder)}</span></div><b>Serini koru!</b><p>Bugünkü 5 dakikalık İngilizce pratiğin hazır.</p></div></div>
        <div class="card settings-group time-card"><div class="setting"><span class="lead"><span class="si c-pom">${icon('bell')}</span><label class="lbl" for="rt">Hatırlatma saati</label></span><input type="time" id="rt" value="${esc(draft.reminder)}"></div></div>
        <p class="small muted mt">Bildirimlere izin verirsen her gün bu saatte sana hatırlatma gönderelim. İstersen Profil sayfasından takvimine de ekleyebilirsin.</p>
        </div><div class="stack"><button class="btn" data-notify>${icon('bell')} Bildirimlere izin ver ve bitir</button><button class="btn ghost" data-finish>Şimdilik geç</button></div></div>`,
  ];

  function draw() {
    detach && detach(); detach = null;
    root.innerHTML = steps[step]();
    const nm = root.querySelector('#nm'); if (nm) setTimeout(() => nm.focus({ preventScroll: true }), 100);
    root.querySelector('h1')?.setAttribute('tabindex', '-1');
  }
  function finish() {
    const p = st.profile;
    Object.assign(p, { name: draft.name.trim(), level: draft.level, goalXp: draft.goalXp, reminder: draft.reminder, onboarded: true });
    p.newPerDay = { 30: 5, 50: 10, 100: 15, 200: 20 }[draft.goalXp] || 10;
    save(true); sfx.done(); confetti(60);
    replaceRoute('home'); // onboarding must not stay in history (back button)
  }
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t || t.closest('.session-top, .options')) return;
    if ('back' in t.dataset) { const nm = root.querySelector('#nm'); if (nm) draft.name = nm.value; step = Math.max(0, step - 1); draw(); return; }
    if (t.dataset.level) { draft.level = t.dataset.level; sfx.tap(); draw(); }
    else if (t.dataset.goal) { draft.goalXp = +t.dataset.goal; sfx.tap(); draw(); }
    else if ('test' in t.dataset) { await loadWords(); placement(root, (lvl) => { if (lvl) { draft.level = lvl; placed = lvl; sfx.done(); } step = 2; draw(); }, (d) => { detach && detach(); detach = d; }); }
    else if ('next' in t.dataset) {
      const nm = root.querySelector('#nm'); if (nm) draft.name = nm.value;
      step++; draw();
    } else if ('notify' in t.dataset) {
      if (t.disabled) return; t.disabled = true;
      draft.reminder = root.querySelector('#rt').value || '20:00'; st.profile.reminder = draft.reminder;
      // Some browsers never settle the permission prompt: don't let onboarding hang on it.
      const r = await Promise.race([enableNotifications().catch(() => 'error'), new Promise((res) => setTimeout(() => res('timeout'), 15000))]);
      if (r !== 'granted') toast(r === 'unsupported' ? 'Bu cihaz bildirimleri desteklemiyor — Profil\'den takvime ekleyebilirsin.' : 'Bildirim izni verilmedi. İstediğin zaman Profil\'den açabilirsin.', 3600);
      finish();
    }
    else if ('finish' in t.dataset) { draft.reminder = root.querySelector('#rt').value || '20:00'; finish(); }
  });
  root.addEventListener('input', (e) => { if (e.target.id === 'rt') { const np = root.querySelector('.np-time'); if (np) np.textContent = e.target.value || '20:00'; } });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'nm' && !e.isComposing) { e.preventDefault(); draft.name = e.target.value; step++; draw(); } });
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
