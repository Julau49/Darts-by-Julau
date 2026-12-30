/* =====================================================================
   UTILITAIRES D'ÉCHAPPEMENT, TOAST & MODALE GÉNÉRIQUE
===================================================================== */
let toastTimer = null;

export function esc(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

export function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  const activeHdr = document.querySelector('.view:not(.hidden) .header');
  if (activeHdr) {
    const rect = activeHdr.getBoundingClientRect();
    el.style.top = rect.height > 0 ? `${Math.round(rect.bottom) + 8}px` : '';
  } else {
    el.style.top = '';
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

let modalDismissible = false;

export function isModalDismissible() {
  const el = document.getElementById('modal');
  return !!(el && !el.classList.contains('hidden') && modalDismissible);
}

export function dismissModalIfAllowed() {
  if (!isModalDismissible()) return false;
  closeModal();
  return true;
}

export function openModal(title, bodyHtml, buttons, stack = false, opts = {}) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  const act = document.getElementById('modal-actions');
  act.className = 'modal-actions' + (stack ? ' stack' : '');
  act.innerHTML = '';
  const safeButtons = Array.isArray(buttons) ? buttons : [];
  modalDismissible = opts.dismissible === true
    || (opts.dismissible === undefined && safeButtons.length === 1 && !safeButtons[0].onClick);
  safeButtons.forEach((b) => {
    const btn = document.createElement('button');
    btn.textContent = b.label;
    btn.className = b.cls || 'btn-secondary';
    btn.onclick = () => {
      closeModal();
      if (b.onClick) b.onClick();
    };
    act.appendChild(btn);
  });
  document.getElementById('modal').classList.remove('hidden');
}

export function closeModal() {
  modalDismissible = false;
  document.getElementById('modal').classList.add('hidden');
}

let fxTimer = null;

export function triggerHighlightFx(kind, label) {
  if (typeof document === 'undefined' || !document.body) return;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
  } catch (e) {}

  const prev = document.getElementById('highlight-fx-layer');
  if (prev) prev.remove();
  if (fxTimer) {
    clearTimeout(fxTimer);
    fxTimer = null;
  }

  const layer = document.createElement('div');
  layer.id = 'highlight-fx-layer';
  layer.className = `hl-fx-layer is-${esc(kind || '180')}`;
  layer.setAttribute('aria-hidden', 'true');

  const colors = kind === 'ko'
    ? ['#ef4444', '#fca5a5', '#fbbf24', '#ffffff']
    : (kind === 'hio'
      ? ['#10b981', '#6ee7b7', '#fde047', '#38bdf8']
      : ['#facc15', '#fbbf24', '#10b981', '#ffffff']);

  let sparks = '';
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * 360;
    const dist = 70 + (i % 3) * 28;
    const rad = (angle * Math.PI) / 180;
    const dx = Math.round(Math.cos(rad) * dist);
    const dy = Math.round(Math.sin(rad) * dist);
    const col = colors[i % colors.length];
    sparks += `<span class="hl-spark" style="--dx:${dx}px;--dy:${dy}px;background:${col};animation-delay:${(i % 4) * 25}ms;"></span>`;
  }

  layer.innerHTML = `
    <div class="hl-fx-ring"></div>
    <div class="hl-fx-badge">${esc(label || '')}</div>
    <div class="hl-sparks">${sparks}</div>
  `;
  document.body.appendChild(layer);

  fxTimer = setTimeout(() => {
    layer.remove();
    fxTimer = null;
  }, 1220);
}
