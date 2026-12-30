/* =====================================================================
   ANIMATION CINÉMA DU LOGO FLÉCHETTES V4 (CALQUES TRANSPARENTS AUTHENTIQUES)
===================================================================== */
import { playSound } from '../audio.js';

const BASE_SRC = 'assets/logo-base.png';
const DART_SRC = 'assets/logo-dart.png';
const IMPACT_DELAY_MS = 1120;
const DECODE_TIMEOUT_MS = 350;

let impactTimer = null;
let preloadedImages = null;
let readyPromise = null;
let animSeq = 0;

function waitForImage(img) {
  if (img.complete && img.naturalWidth > 0) {
    return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
  }
  return new Promise((resolve) => {
    const done = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(resolve);
      } else {
        resolve();
      }
    };
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', () => resolve(), { once: true });
  });
}

export function preloadLogoLayers() {
  if (preloadedImages && readyPromise) return readyPromise;
  preloadedImages = [BASE_SRC, DART_SRC].map((src) => {
    const img = new Image();
    img.decoding = 'sync';
    img.src = src;
    return img;
  });
  readyPromise = Promise.race([
    Promise.all(preloadedImages.map(waitForImage)),
    new Promise((resolve) => setTimeout(resolve, DECODE_TIMEOUT_MS))
  ]);
  return readyPromise;
}

function buildLogoMarkup() {
  return `
    <div class="logo-cinema-shell">
      <img class="logo-layer-img logo-base-layer" src="${BASE_SRC}" alt="Logo Fléchettes V4" draggable="false" />
      <svg class="logo-impact-fx" viewBox="0 0 1000 1000" aria-hidden="true">
        <circle class="logo-impact-ring" cx="718.3" cy="481.9" r="22" fill="none" stroke="#fef08a" stroke-width="5"/>
        <circle class="logo-impact-ring2" cx="718.3" cy="481.9" r="14" fill="none" stroke="#ffffff" stroke-width="3.5"/>
      </svg>
      <div class="logo-dart-flight">
        <div class="logo-dart-wobble">
          <img class="logo-layer-img logo-dart-layer" src="${DART_SRC}" alt="" draggable="false" />
        </div>
      </div>
    </div>
  `;
}

function scheduleImpactSound(seq) {
  if (impactTimer) {
    clearTimeout(impactTimer);
    impactTimer = null;
  }
  impactTimer = setTimeout(() => {
    impactTimer = null;
    if (seq !== animSeq) return;
    const modal = document.getElementById('logo-modal');
    if (modal && !modal.classList.contains('hidden')) {
      playSound('dartImpact');
    }
  }, IMPACT_DELAY_MS);
}

export async function replayLogoZoom() {
  const stage = document.getElementById('logo-anim-stage');
  if (!stage) return;
  const seq = ++animSeq;
  if (impactTimer) {
    clearTimeout(impactTimer);
    impactTimer = null;
  }
  await preloadLogoLayers();
  if (seq !== animSeq) return;
  const lm = document.getElementById('logo-modal');
  if (!lm || lm.classList.contains('hidden')) return;
  stage.innerHTML = '';
  let injected = false;
  let fallbackTimer = null;
  const injectNow = () => {
    if (injected || seq !== animSeq) return;
    injected = true;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    const modalNow = document.getElementById('logo-modal');
    if (!modalNow || modalNow.classList.contains('hidden')) return;
    stage.innerHTML = buildLogoMarkup();
    scheduleImpactSound(seq);
  };
  fallbackTimer = setTimeout(injectNow, 60);
  requestAnimationFrame(() => {
    if (seq !== animSeq || injected) return;
    requestAnimationFrame(injectNow);
  });
}

export function openLogoZoom() {
  const lm = document.getElementById('logo-modal');
  if (!lm) return;
  preloadLogoLayers();
  lm.classList.remove('hidden');
  replayLogoZoom();
}

export function closeLogoZoom() {
  animSeq += 1;
  if (impactTimer) {
    clearTimeout(impactTimer);
    impactTimer = null;
  }
  const lm = document.getElementById('logo-modal');
  if (!lm || lm.classList.contains('hidden')) return;
  lm.classList.add('hidden');
  playSound('undo');
}
