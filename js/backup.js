// Backup file export / import, shared by Profile and onboarding.
import { exportData, importData, today, S } from './store.js';
import { applyTheme } from './app.js';
import { Audio } from './audio.js';
import { sfx } from './ui.js';
import { syncReminderState } from './notify.js';

/** Save a backup file. On phones the share sheet is used (iOS "Save to Files", Drive, WhatsApp…), else a download. */
export async function exportBackup() {
  const json = exportData(), name = `akici-yedek-${today()}.json`;
  let file = null;
  try { file = new File([json], name, { type: 'application/json' }); } catch { /* old browser */ }
  if (file && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Akıcı yedeği' }); return 'shared'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}

/** Let the learner pick a backup file and restore it. Resolves 'ok' | 'bad' | 'cancel'. */
export function importBackup() {
  return new Promise((resolve) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      if (!inp.files?.[0]) return resolve('cancel');
      try {
        importData(await inp.files[0].text());
        const ns = S().settings;
        applyTheme(); sfx.enabled = ns.sfx; Audio.init(ns); syncReminderState();
        resolve('ok');
      } catch { resolve('bad'); }
    };
    inp.addEventListener('cancel', () => resolve('cancel'));
    inp.click();
  });
}
