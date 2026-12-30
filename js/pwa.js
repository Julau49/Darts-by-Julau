/* =====================================================================
   SERVICE WORKER & ANTI-VEILLE (WAKE LOCK API)
===================================================================== */
import { KEYS } from './constants.js';
import { safeLoad, safeSave } from './storage.js';
import { playSound } from './audio.js';
import { showToast } from './ui/feedback.js';

let swReady = false;
let pendingSwReload = false;
let swReloading = false;

function isActiveMatchVisible() {
  return ['view-game', 'view-naval-place', 'view-training'].some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains('hidden');
  });
}

function triggerSafeSwReload() {
  if (swReloading) return;
  try {
    if (sessionStorage.getItem('flechettesV4_sw_reloaded') === '1') {
      sessionStorage.removeItem('flechettesV4_sw_reloaded');
      return;
    }
    sessionStorage.setItem('flechettesV4_sw_reloaded', '1');
  } catch (e) {}
  swReloading = true;
  window.location.reload();
}

export function applyPendingSwUpdate() {
  if (!pendingSwReload || isActiveMatchVisible()) return;
  pendingSwReload = false;
  triggerSafeSwReload();
}

function handleSwUpdateReady() {
  if (isActiveMatchVisible()) {
    pendingSwReload = true;
    showToast('🔄 Mise à jour prête (appliquée au retour à l’accueil)');
    return;
  }
  triggerSafeSwReload();
}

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
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) {
        handleSwUpdateReady();
      }
    });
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
              if (hadController && !swReloading && !pendingSwReload) {
                handleSwUpdateReady();
              }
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
