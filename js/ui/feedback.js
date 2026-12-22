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

export function openModal(title, bodyHtml, buttons, stack = false) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  const act = document.getElementById('modal-actions');
  act.className = 'modal-actions' + (stack ? ' stack' : '');
  act.innerHTML = '';
  buttons.forEach((b) => {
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
  document.getElementById('modal').classList.add('hidden');
}
