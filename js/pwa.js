/* =====================================================================
   SERVICE WORKER & ANTI-VEILLE (WAKE LOCK API)
===================================================================== */
import { KEYS } from './constants.js';
import { safeLoad, safeSave } from './storage.js';
import { playSound } from './audio.js';
import { showToast } from './ui/feedback.js';

let swReady = false;

export function updateSwPill() {
  const el = document.getElementById('sw-pill');
  if (!el) return;
  if (!navigator.onLine) {
    el.textContent = '📴 Hors-ligne';
    el.className = 'status-pill is-on';
  } else if (swReady) {
    el.textContent = '⚡ Hors-ligne prêt';
    el.className = 'status-pill is-on';
  } else {
    el.textContent = '🌐 En ligne';
    el.className = 'status-pill';
  }
}

export function initSW() {
  updateSwPill();
  window.addEventListener('online', updateSwPill);
  window.addEventListener('offline', updateSwPill);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      reg.update().catch(() => {});
      if (reg.active || navigator.serviceWorker.controller) {
        swReady = true;
        updateSwPill();
      }
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (nw) {
          nw.addEventListener('statechange', () => {
            if (nw.state === 'activated') {
              swReady = true;
              updateSwPill();
            }
          });
        }
      });
    }).catch(() => {});
  }
}

const wakeSupported =
  typeof navigator !== 'undefined' &&
  'wakeLock' in navigator &&
  typeof navigator.wakeLock.request === 'function';

let wakeEnabled = true;
let wakeSentinel = null;

export function updateWakePill() {
  const el = document.getElementById('wakelock-pill');
  if (!el) return;
  if (!wakeSupported) {
    el.textContent = '🌙 Veille normale';
    el.className = 'status-pill';
    return;
  }
  el.textContent = wakeEnabled ? '☀️ Écran maintenu' : '🌙 Veille normale';
  el.className = 'status-pill' + (wakeEnabled ? ' is-on' : '');
}

async function acquireWakeLock() {
  if (!wakeSupported || !wakeEnabled || document.visibilityState !== 'visible') return;
  if (wakeSentinel && !wakeSentinel.released) return;
  try {
    const s = await navigator.wakeLock.request('screen');
    wakeSentinel = s;
    s.addEventListener('release', () => {
      if (wakeSentinel === s) wakeSentinel = null;
    });
  } catch (e) {}
}

async function releaseWakeLock() {
  if (!wakeSentinel) return;
  try {
    const s = wakeSentinel;
    wakeSentinel = null;
    await s.release();
  } catch (e) {}
}

export function toggleWakeLock() {
  if (!wakeSupported) {
    showToast('Non supporté sur ce navigateur');
    return;
  }
  wakeEnabled = !wakeEnabled;
  safeSave(KEYS.wakeLock, wakeEnabled);
  if (wakeEnabled) {
    acquireWakeLock();
    showToast('☀️ Écran maintenu allumé');
  } else {
    releaseWakeLock();
    showToast('🌙 Veille normale');
  }
  updateWakePill();
  playSound('dart');
}

export function initWakeLock() {
  const saved = safeLoad(KEYS.wakeLock, true);
  wakeEnabled = saved !== false && saved !== 'false';
  updateWakePill();
  if (!wakeSupported) return;
  if (wakeEnabled) acquireWakeLock();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeEnabled) acquireWakeLock();
  });
  document.addEventListener('pointerdown', () => {
    if (wakeEnabled && (!wakeSentinel || wakeSentinel.released)) acquireWakeLock();
  }, { passive: true });
}
