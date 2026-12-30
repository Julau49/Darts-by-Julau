/* =====================================================================
   ANIMATION CINÉMA DU LOGO BEX V4 (CALQUES TRANSPARENTS AUTHENTIQUES)
===================================================================== */
import { playSound } from '../audio.js';

const BASE_SRC = 'assets/logo-base.png';
const DART_SRC = 'assets/logo-dart.png';
const IMPACT_DELAY_MS = 1120;

let impactTimer = null;
let preloaded = false;

function preloadLogoLayers() {
  if (preloaded) return;
  preloaded = true;
  [BASE_SRC, DART_SRC].forEach((src) => {
    const img = new Image();
    img.src = src;
  });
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

function scheduleImpactSound() {
  if (impactTimer) {
    clearTimeout(impactTimer);
    impactTimer = null;
  }
  impactTimer = setTimeout(() => {
    impactTimer = null;
    const modal = document.getElementById('logo-modal');
    if (modal && !modal.classList.contains('hidden')) {
      playSound('dartImpact');
    }
  }, IMPACT_DELAY_MS);
}

export function replayLogoZoom() {
  const stage = document.getElementById('logo-anim-stage');
  if (!stage) return;
  preloadLogoLayers();
  stage.innerHTML = buildLogoMarkup();
  scheduleImpactSound();
}

export function openLogoZoom() {
  const lm = document.getElementById('logo-modal');
  if (!lm) return;
  preloadLogoLayers();
  lm.classList.remove('hidden');
  replayLogoZoom();
}

export function closeLogoZoom() {
  if (impactTimer) {
    clearTimeout(impactTimer);
    impactTimer = null;
  }
  const lm = document.getElementById('logo-modal');
  if (!lm || lm.classList.contains('hidden')) return;
  lm.classList.add('hidden');
  playSound('undo');
}
