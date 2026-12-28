// "Add to home screen": the native prompt on Chromium (Android, desktop), step-by-step help on iOS.
// Installing matters for more than convenience: iOS only delivers notifications to installed web apps and never
// evicts their storage, and Android runs background reminders only for installed apps.
import { icon, modal } from './ui.js';

let deferred = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; dispatchEvent(new Event('akici:installable')); });
addEventListener('appinstalled', () => { deferred = null; });

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Can we offer installation right now (native prompt available, or iOS where the user does it via Share)? */
export const canInstall = () => !isStandalone() && (!!deferred || isIOS());

/** Show the native prompt or the iOS instructions. Resolves 'accepted' | 'dismissed' | 'help'. */
export async function install() {
  if (deferred) {
    const e = deferred; deferred = null;
    e.prompt();
    try { return (await e.userChoice).outcome; } catch { return 'dismissed'; }
  }
  const safari = !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  modal(`<h2>Akıcı'yı ana ekrana ekle</h2>
    <p class="muted mt">Uygulama gibi tam ekran açılır, ilerlemen güvende kalır ve günlük hatırlatma alabilirsin.</p>
    <ol class="install-steps">
      <li><span class="n">1</span><span>${safari ? 'Safari\'nin alt çubuğundaki' : 'Adres çubuğundaki'} <b>Paylaş</b> düğmesine dokun ${icon('share', 'inline')}</span></li>
      <li><span class="n">2</span><span>Listede aşağı kaydırıp <b>Ana Ekrana Ekle</b>'yi seç</span></li>
      <li><span class="n">3</span><span>Sağ üstteki <b>Ekle</b>'ye dokun. Akıcı simgesi ana ekranında görünecek.</span></li>
    </ol>
    <div class="stack mt"><button class="btn" data-close>Anladım</button></div>`);
  return 'help';
}
