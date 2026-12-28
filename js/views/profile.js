import { routeName, href } from '../nav.js';
import { S, save, wordStats, today, addDays, dayNum, LEVELS, resetAll, backupInfo } from '../store.js';
import { exportBackup, importBackup } from '../backup.js';
import { loadGrammar } from '../data.js';
import { Audio } from '../audio.js';
import { icon, esc, sfx, toast, modal, logo, replaceRoute } from '../ui.js';
import { enableNotifications, downloadIcs, syncReminderState, initReminders } from '../notify.js';
import { applyTheme } from '../app.js';
import { canInstall, install, isIOS, isStandalone } from '../install.js';

const DAYS = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
function notifHint() {
  if (!('Notification' in window)) return isIOS() && !isStandalone() ? 'iPhone\'da önce Akıcı\'yı ana ekrana eklemelisin' : 'Bu tarayıcıda desteklenmiyor — takvimi kullan';
  if (Notification.permission === 'denied') return 'Tarayıcı ayarlarından izin vermelisin';
  return isStandalone() ? 'Her gün seçtiğin saatte' : 'En güvenilir hâli: uygulama ana ekrandayken';
}
const ago = (d) => { const n = dayNum(today()) - dayNum(d); return n <= 0 ? 'bugün' : n === 1 ? 'dün' : `${n} gün önce`; };
function backupLine() {
  const b = backupInfo();
  return `${b.last ? `Son yedek dosyan: ${ago(b.last)}.` : 'Henüz yedek dosyası almadın.'} ${b.auto ? `Otomatik cihaz içi kopya: ${ago(b.auto)}.` : ''} Telefon değiştirirsen veya tarayıcı verilerini silersen ilerlemeni yedek dosyasıyla geri yükleyebilirsin.`;
}

export async function render(root, { go }) {
  const st = S(), p = st.profile, s = st.settings, ws = wordStats();
  const units = await loadGrammar().catch(() => []);
  const gDone = units.filter((u) => st.grammar[u.id]?.done).length;
  const t = today();
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const maxXp = Math.max(p.goalXp, ...week.map((d) => st.days[d]?.xp || 0));
  const totalMin = Object.values(st.days).reduce((a, d) => a + (d.ms || 0), 0);
  const ach = [
    ['flame', 'pom', '3 günlük seri', st.streak.best >= 3], ['bolt', 'pom', '7 günlük seri', st.streak.best >= 7], ['medal', 'pom', '30 günlük seri', st.streak.best >= 30],
    ['sprout', 'turq', 'İlk 10 kelime', ws.total >= 10], ['cards', 'turq', '100 kelime', ws.mastered >= 100], ['brain', 'turq', '500 kelime', ws.mastered >= 500],
    ['book', 'cobalt', 'İlk ünite', gDone >= 1], ['grad', 'cobalt', '25 ünite', gDone >= 25], ['trophy', 'gold', 'Gramer kitabı bitti', units.length && gDone === units.length],
  ];
  const si = (ic, c) => `<span class="si c-${c}">${icon(ic)}</span>`;
  const initial = ((p.name || '').trim() || 'Öğrenci')[0].toLocaleUpperCase('tr');

  root.innerHTML = `
    <header class="top"><h1>Profil</h1></header>
    <div class="card profile-card">
      <div class="avatar brand-surface motif">${esc(initial)}</div>
      <div class="grow"><h2>${esc(p.name || 'Öğrenci')}</h2><div class="meta"><span class="badge ${p.level}">${p.level}</span><span class="num">${st.xp} XP</span>${p.created ? '<span>Başlangıç: ' + new Date(p.created + 'T12:00').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }) + '</span>' : ''}</div></div>
    </div>
    <div class="stats-grid mt">
      <div class="stat"><b>${st.streak.n}</b><span>Günlük seri · en iyi ${st.streak.best}</span></div>
      <a class="stat link" href="${href(ws.mastered ? 'words?st=mastered' : 'words?st=learning')}"><b>${ws.mastered}</b><span>Öğrenilen · ${ws.learning} öğreniliyor</span></a>
      <div class="stat"><b>${gDone}<small style="font-size:16px;color:var(--ink-3)">/${units.length || 115}</small></b><span>Gramer ünitesi</span></div>
    </div>
    <div class="card mt">
      <div class="between"><h2>Bu hafta</h2><span class="small muted num">${totalMin} dk çalışma</span></div>
      <div class="chart"><div class="goal-line" style="bottom:calc(23px + (100% - 23px) * ${(p.goalXp / maxXp).toFixed(3)})"></div>${week.map((d) => { const x = st.days[d]?.xp || 0; const dt = new Date(d + 'T12:00'); return `<div class="bar ${d === t ? 'today' : ''} ${x >= p.goalXp ? 'met' : ''}" title="${x} XP"><span class="col"><i style="height:${Math.max(3, (x / maxXp) * 100)}%"></i></span><span>${DAYS[dt.getDay()]}</span></div>`; }).join('')}</div>
      <p class="chart-legend"><i aria-hidden="true"></i>Günlük hedefin: ${p.goalXp} XP</p>
    </div>
    <h3 class="section-title">Başarılar <span class="aside num">${ach.filter((a) => a[3]).length}/${ach.length}</span></h3>
    <div class="achv">${ach.map(([ic, c, n, ok]) => `<div class="${ok ? '' : 'locked'}"><span class="e a-${c}">${icon(ok ? ic : 'lock')}</span><b>${n}</b></div>`).join('')}</div>

    <h3 class="section-title" id="settings">Öğrenme</h3>
    <div class="card settings-group">
      <div class="setting"><span class="lead">${si('user', 'ink')}<label class="lbl" for="pname">Adın</label></span><input type="text" id="pname" class="text-in" maxlength="24" autocomplete="given-name" autocapitalize="words" enterkeyhint="done" placeholder="İsteğe bağlı" value="${esc(p.name || '')}" data-k="profile.name"></div>
      <div class="setting"><span class="lead">${si('chart', 'cobalt')}<span><span class="lbl">Seviye</span><span class="hint" style="display:block">Yeni kelimeler bu seviyeden başlar</span></span></span>
        <select data-k="profile.level" aria-label="Seviye">${LEVELS.map((l) => `<option ${p.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="setting"><span class="lead">${si('target', 'pom')}<span class="lbl">Günlük XP hedefi</span></span>
        <select data-k="profile.goalXp" data-num aria-label="Günlük XP hedefi">${[30, 50, 100, 200].map((x) => `<option value="${x}" ${p.goalXp === x ? 'selected' : ''}>${x} XP</option>`).join('')}</select></div>
      <div class="setting"><span class="lead">${si('sprout', 'turq')}<span class="lbl">Günlük yeni kelime</span></span>
        <select data-k="profile.newPerDay" data-num aria-label="Günlük yeni kelime sayısı">${[5, 10, 15, 20, 30].map((x) => `<option value="${x}" ${p.newPerDay === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    </div>

    <h3 class="section-title">Ses</h3>
    <div class="card settings-group">
      ${Audio.supported ? '' : '<p class="group-warn">Bu tarayıcı sesli okumayı desteklemiyor. Chrome, Safari veya Edge kullanmanı öneririz.</p>'}
      <div class="setting"><span class="lead">${si('globe', 'cobalt')}<span class="lbl">Aksan</span></span>
        <select data-k="settings.accent" aria-label="Aksan"><option value="en-GB" ${s.accent === 'en-GB' ? 'selected' : ''}>İngiliz</option><option value="en-US" ${s.accent === 'en-US' ? 'selected' : ''}>Amerikan</option></select></div>
      <div id="voiceRow" hidden></div>
      <div class="setting"><span class="lead">${si('clock', 'ink')}<span><span class="lbl">Konuşma hızı</span><span class="hint num" id="rateLbl" style="display:block">%${Math.round(s.rate * 100)}</span></span></span><input type="range" min="0.6" max="1.2" step="0.05" value="${s.rate}" data-k="settings.rate" data-num aria-label="Konuşma hızı"></div>
      <div class="setting"><span class="lead">${si('speaker', 'turq')}<span class="lbl">Kelimeyi otomatik seslendir</span></span><label class="switch"><input type="checkbox" aria-label="Kelimeyi otomatik seslendir" data-k="settings.autoplay" ${s.autoplay ? 'checked' : ''}><span></span></label></div>
      <div class="setting"><span class="lead">${si('sparkle', 'gold')}<span class="lbl">Ses efektleri</span></span><label class="switch"><input type="checkbox" aria-label="Ses efektleri" data-k="settings.sfx" ${s.sfx ? 'checked' : ''}><span></span></label></div>
      <button class="setting link" data-test><span class="lead">${si('headphones', 'cobalt')}<span>Sesi dene</span></span>${icon('chev', 'chev')}</button>
    </div>

    <h3 class="section-title">Hatırlatıcı</h3>
    <div class="card settings-group">
      <div class="setting"><span class="lead">${si('clock', 'pom')}<span class="lbl">Hatırlatma saati</span></span><input type="time" value="${esc(p.reminder)}" data-k="profile.reminder" aria-label="Hatırlatma saati"></div>
      <div class="setting"><span class="lead">${si('bell', 'pom')}<span><span class="lbl">Bildirimler</span><span class="hint" style="display:block">${notifHint()}</span></span></span><label class="switch"><input type="checkbox" aria-label="Bildirimler" data-notify ${s.notify ? 'checked' : ''} ${'Notification' in window ? '' : 'disabled'}><span></span></label></div>
      ${canInstall() ? `<button class="setting link" data-install><span class="lead">${si('phone', 'cobalt')}<span><span class="lbl">Ana ekrana ekle</span><span class="hint" style="display:block">Bildirimler ve kalıcı kayıt için önerilir</span></span></span>${icon('chev', 'chev')}</button>` : ''}
      <button class="setting link" data-ics><span class="lead">${si('calendar', 'ice')}<span>Takvime günlük hatırlatma ekle</span></span>${icon('chev', 'chev')}</button>
    </div>
    <p class="group-note">iPhone'da en güvenilir yöntem: takvime ekle veya Akıcı'yı Ana Ekrana ekleyip bildirimlere izin ver.</p>

    <h3 class="section-title">Görünüm</h3>
    <div class="card settings-group"><div class="setting"><span class="lead">${si('moon', 'ink')}<span class="lbl">Tema</span></span><select data-k="settings.theme" aria-label="Tema"><option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>Sistem</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Açık</option><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Koyu</option></select></div></div>

    <h3 class="section-title">Veriler</h3>
    <p class="small muted data-note" id="bkInfo">${backupLine()}</p>
    <div class="card settings-group">
      <button class="setting link" data-export><span class="lead">${si('download', 'turq')}<span>İlerlememi yedekle</span></span>${icon('chev', 'chev')}</button>
      <button class="setting link" data-import><span class="lead">${si('upload', 'cobalt')}<span>Yedekten geri yükle</span></span>${icon('chev', 'chev')}</button>
      <button class="setting link danger" data-reset><span class="lead">${si('trash', 'bad')}<span>Tüm ilerlemeyi sıfırla</span></span></button>
    </div>
    <div class="footer-note">${logo()}<p>Akıcı · Kelime listesi Oxford 3000 (CEFR A1–B2) temel alınarak hazırlanmıştır.<br>Tüm ilerlemen yalnızca bu cihazda saklanır.</p></div>`;

  // The voice list can be long: build it after first paint so opening Profile stays snappy.
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 60));
  idle(() => {
    const row = root.querySelector('#voiceRow'); if (!row || !row.isConnected) return;
    const voices = Audio.voices();
    if (voices.length <= 1) { row.remove(); return; }
    row.outerHTML = `<div class="setting"><span class="lead">${si('user', 'turq')}<span class="lbl">Ses</span></span><select data-k="settings.voice" aria-label="Ses"><option value="">Otomatik (en iyisi)</option>${voices.map((v) => `<option value="${esc(v.name)}" ${s.voice === v.name ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>`;
  });

  const set = (path, val) => { const [a, b] = path.split('.'); st[a][b] = val; save(); };
  root.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.dataset.notify !== undefined) {
      if (el.checked) { const r = await enableNotifications(); if (r !== 'granted') { el.checked = false; toast(r === 'unsupported' ? 'Bu cihaz bildirimleri desteklemiyor' : 'Bildirim izni verilmedi'); } else toast('Hatırlatıcı açıldı'); }
      else { st.settings.notify = false; save(); syncReminderState(); }
      return;
    }
    const k = el.dataset.k; if (!k) return;
    const v = el.type === 'checkbox' ? el.checked : el.dataset.num !== undefined ? +el.value : el.value;
    set(k, v);
    if (k === 'settings.theme') applyTheme();
    if (k === 'settings.sfx') sfx.enabled = v;
    if (k === 'settings.accent') { Audio.setAccent(v); Audio.speak('Hello! Nice to meet you.'); }
    if (k === 'settings.voice') { Audio.setVoice(v); Audio.speak('Hello! Nice to meet you.'); }
    if (k === 'settings.rate') Audio.setRate(v);
    if (k === 'profile.name') { const v2 = String(v).trim().slice(0, 24); st.profile.name = v2; save(); root.querySelector('.profile-card h2, .avatar + .grow h2')?.replaceChildren(v2 || 'Öğrenci'); }
    if (k === 'profile.reminder') { syncReminderState(); initReminders(); toast('Hatırlatma saati kaydedildi'); }
  });
  root.addEventListener('input', (e) => { if (e.target.dataset.k === 'settings.rate') root.querySelector('#rateLbl').textContent = '%' + Math.round(e.target.value * 100); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('test' in b.dataset) Audio.speak('Practice makes perfect. Keep going!', { el: b });
    if ('install' in b.dataset) install();
    if ('ics' in b.dataset) { downloadIcs(); toast('Takvim dosyası indirildi — açıp takvimine ekle'); }
    if ('export' in b.dataset) {
      exportBackup().then((r) => {
        if (r === 'cancel') return;
        toast(r === 'shared' ? 'Yedek hazır — Dosyalar\'a veya Drive\'a kaydet' : 'Yedek dosyası indirildi');
        const el = root.querySelector('#bkInfo'); if (el) el.textContent = backupLine();
      });
    }
    if ('import' in b.dataset) {
      importBackup().then((r) => {
        if (r === 'ok') { toast('Yedek geri yüklendi'); replaceRoute('home'); }
        else if (r === 'bad') toast('Bu dosya geçerli bir Akıcı yedeği değil');
      });
    }
    if ('reset' in b.dataset) {
      const m = modal(`<h2>Her şey silinsin mi?</h2><p class="muted mt">Serin, XP'n ve tüm kelime ilerlemen kalıcı olarak silinecek. Bu işlem geri alınamaz.</p><div class="stack mt"><button class="btn bad" data-yes>Evet, sıfırla</button><button class="btn ghost" data-close>Vazgeç</button></div>`);
      m.el.querySelector('[data-yes]').onclick = () => { m.close(); resetAll(); replaceRoute('onboarding'); };
    }
  });
  if (routeName() === 'settings') setTimeout(() => root.querySelector('#settings')?.scrollIntoView({ behavior: 'smooth' }), 50);
}
