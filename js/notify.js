// Daily reminders.
// Static hosting has no push server, so the PWA uses three layers:
//  1) Periodic Background Sync (installed PWA on Chromium/Android) -> service worker shows a notification.
//  2) While the app is open/backgrounded: a timer at the reminder time.
//  3) Universal fallback: a downloadable .ics calendar event with a daily alarm (works on iOS/Android/desktop).
import { S, today, save } from './store.js';

let timer;
export async function initReminders() {
  const st = S();
  if (!st.settings.notify) return;
  scheduleLocal();
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg && 'periodicSync' in reg) {
      const perm = await navigator.permissions.query({ name: 'periodic-background-sync' }).catch(() => null);
      if (perm && perm.state === 'granted') await reg.periodicSync.register('akici-daily', { minInterval: 12 * 3600e3 });
    }
    // Share minimal state with the SW so it can decide whether to nag (via Cache Storage).
    syncReminderState();
  } catch (e) { console.warn('reminder', e); }
}

export async function syncReminderState() {
  try {
    const st = S();
    const c = await caches.open('akici-meta');
    await c.put('/__reminder.json', new Response(JSON.stringify({
      enabled: st.settings.notify, time: st.profile.reminder, lastActive: st.streak.last, streak: st.streak.n,
    }), { headers: { 'content-type': 'application/json' } }));
  } catch { /* caches unavailable */ }
}

function scheduleLocal() {
  clearTimeout(timer);
  const st = S();
  const [h, m] = (st.profile.reminder || '20:00').split(':').map(Number);
  const now = new Date(), at = new Date(); at.setHours(h, m, 0, 0);
  if (at <= now) at.setDate(at.getDate() + 1);
  timer = setTimeout(async () => {
    if (S().streak.last !== today()) await show();
    scheduleLocal();
  }, Math.min(at - now, 2 ** 31 - 1));
}

export async function show() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const st = S();
  const body = st.streak.n > 0 ? `🔥 ${st.streak.n} günlük serini kaybetme! Bugünkü kelimelerin seni bekliyor.` : 'Bugünkü 5 dakikalık İngilizce pratiğin hazır. Hadi başlayalım!';
  const reg = await navigator.serviceWorker?.getRegistration();
  const opts = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'akici-daily', data: { url: './#/home' } };
  if (reg) reg.showNotification('Akıcı', opts); else new Notification('Akıcı', opts);
}

export async function enableNotifications() {
  if (!('Notification' in window)) return 'unsupported';
  const p = await Notification.requestPermission();
  const st = S(); st.settings.notify = p === 'granted'; save();
  if (p === 'granted') initReminders();
  return p;
}

/** Build an .ics file with a daily recurring event + alarm at the reminder time. */
export function downloadIcs() {
  const st = S();
  const [h, m] = (st.profile.reminder || '20:00').split(':').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const start = new Date(); start.setHours(h, m, 0, 0);
  const end = new Date(start.getTime() + 10 * 60e3);
  const local = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const utc = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const url = location.href.split('#')[0];
  // RFC 5545: escape , ; \ and fold lines longer than 75 octets.
  const txt = (s) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1');
  const fold = (line) => {
    const out = []; let cur = '', len = 0;
    for (const ch of line) {
      const n = new TextEncoder().encode(ch).length;
      if (len + n > 73) { out.push(cur); cur = ' '; len = 1; }
      cur += ch; len += n;
    }
    out.push(cur); return out.join('\r\n');
  };
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Akici//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:akici-daily-${Date.now()}@akici.app`, `DTSTAMP:${utc}`,
    `DTSTART:${local(start)}`, `DTEND:${local(end)}`,
    'RRULE:FREQ=DAILY', `SUMMARY:${txt('🔥 Akıcı — günlük İngilizce pratiği')}`, `DESCRIPTION:${txt('Serini koru! 5 dakikalık pratiğin hazır: ' + url)}`, `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt('Akıcı zamanı! Serini koru 🔥')}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  a.download = 'akici-hatirlatici.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
