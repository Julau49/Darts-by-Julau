/* =====================================================================
   CONTRÔLEUR ENTRAÎNEMENT SOLO (SETUP, LIVE SVG, BILAN ANALYTIQUE)
===================================================================== */
import { DOUBLE_SEQ } from '../constants.js';
import { coordsToDart } from '../boardGeometry.js';
import { playSound } from '../audio.js';
import { esc, showToast } from '../ui/feedback.js';
import { showView } from '../ui/navigation.js';
import {
  DRILLS,
  getTrCurrentTarget,
  getActiveRefPoint,
  evalTrHit,
  computeTrMetrics
} from './drills.js';
import { buildBoardSvg, screenToSvg } from './svgBoard.js';

const trSetup = {
  drillId: 'bull',
  dartCount: 15,
  sniperNum: 20,
  sniperRing: 'T',
  sniperTarget: 'T20'
};

let tr = null;
let trPtr = { active: false, id: null, x: 0, y: 0 };
let trBound = false;

export function openTrainingSetup(drillId) {
  if (drillId) trSetup.drillId = drillId;
  renderTrSetup();
  showView('training-setup');
  playSound('dart');
}

export function renderTrSetup() {
  document.getElementById('tr-options-card').innerHTML = `
    <div class="field-group" style="margin-bottom:0;">
      <div class="field-label">Nombre de flèches</div>
      <div class="seg-group grid-3">
        ${[9, 15, 21, 30, 45, 0].map((v) =>
          `<button class="seg-btn ${trSetup.dartCount === v ? 'active' : ''}" data-action="tr-set-count" data-count="${v}">${v === 0 ? 'Illimité' : v}</button>`
        ).join('')}
      </div>
    </div>
  `;

  document.getElementById('tr-drills-list').innerHTML = DRILLS.map((d) => {
    const action = d.id === 'sniper' ? 'tr-open-sniper' : 'tr-start-drill';
    const arrow = d.id === 'sniper' ? '⚙️' : '▶';
    return `
      <button class="mode-card" style="margin-bottom:8px;padding:12px 13px;border-color:rgba(34,211,238,0.22);background:var(--bg);" data-action="${action}" data-drill="${d.id}">
        <div class="mode-card-top">
          <span class="mode-title" style="font-size:14.5px;">${d.title}</span>
          <span style="color:var(--cyan);font-weight:900;font-size:16px;">${arrow}</span>
        </div>
        <div class="mode-desc">${d.desc}</div>
      </button>
    `;
  }).join('');
}

export function openSniperModal() {
  const grid = document.getElementById('sn-num-grid');
  if (grid && grid.children.length === 0) {
    for (let n = 1; n <= 20; n++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.dataset.action = 'sn-num';
      btn.dataset.num = String(n);
      btn.style.background = 'var(--bg)';
      btn.style.border = '1px solid var(--border)';
      btn.textContent = n;
      grid.appendChild(btn);
    }
  }
  syncSniperModalUI();
  document.getElementById('sniper-modal').classList.remove('hidden');
  playSound('dart');
}

export function closeSniperModal() {
  document.getElementById('sniper-modal').classList.add('hidden');
}

export function setSniperRing(ring) {
  trSetup.sniperRing = ring;
  trSetup.sniperTarget = ring + trSetup.sniperNum;
  syncSniperModalUI();
  playSound('dart');
}

export function setSniperNum(num) {
  trSetup.sniperNum = num;
  trSetup.sniperTarget = trSetup.sniperRing + num;
  syncSniperModalUI();
  playSound('dart');
}

function syncSniperModalUI() {
  trSetup.sniperTarget = trSetup.sniperRing + trSetup.sniperNum;
  document.querySelectorAll('#sn-ring-seg .seg-btn').forEach((b) =>
    b.classList.toggle('active', b.dataset.ring === trSetup.sniperRing)
  );
  document.querySelectorAll('#sn-quick-seg .seg-btn').forEach((b) =>
    b.classList.toggle('active', Number(b.dataset.num) === trSetup.sniperNum)
  );
  document.querySelectorAll('#sn-num-grid .seg-btn').forEach((b) => {
    const isSel = Number(b.dataset.num) === trSetup.sniperNum;
    b.classList.toggle('active', isSel);
    b.style.borderColor = isSel ? 'var(--cyan)' : 'var(--border)';
    b.style.color = isSel ? 'var(--cyan)' : 'var(--muted)';
  });
  const ringName = trSetup.sniperRing === 'T'
    ? 'Triple'
    : (trSetup.sniperRing === 'D' ? 'Double' : 'Tout le secteur');
  document.getElementById('sn-preview').textContent =
    `Cible choisie : ${ringName} ${trSetup.sniperNum} (${trSetup.sniperTarget})`;
}

export function launchSniperTraining() {
  closeSniperModal();
  startTraining('sniper');
}

function shuffleCopy(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildRandomDoubleSeq() {
  const seq = [];
  for (let cycle = 0; cycle < 4; cycle++) {
    const batch = shuffleCopy(DOUBLE_SEQ);
    if (seq.length > 0 && batch[0] === seq[seq.length - 1] && batch.length > 1) {
      [batch[0], batch[1]] = [batch[1], batch[0]];
    }
    seq.push(...batch);
  }
  return seq;
}

function buildRandomTargetSeq(count = 80) {
  const seq = [];
  let prev = '';
  for (let i = 0; i < count; i++) {
    let target = '';
    do {
      const roll = Math.random();
      const num = Math.floor(Math.random() * 20) + 1;
      if (roll < 0.14) target = Math.random() < 0.5 ? 'BULL' : 'B50';
      else if (roll < 0.43) target = 'T' + num;
      else if (roll < 0.72) target = 'D' + num;
      else target = 'S' + num;
    } while (target === prev);
    seq.push(target);
    prev = target;
  }
  return seq;
}

export function startTraining(drillId) {
  if (drillId) trSetup.drillId = drillId;
  const drill = DRILLS.find((d) => d.id === trSetup.drillId) || DRILLS[0];
  const randSeq = buildRandomTargetSeq(80);
  const doubleSeq = buildRandomDoubleSeq();

  tr = {
    drillId: drill.id,
    title: drill.title,
    totalDarts: trSetup.dartCount,
    sniperTarget: trSetup.sniperTarget,
    randSeq,
    doubleSeq,
    doublesStep: 0,
    doublesInStep: 0,
    darts: [],
    showAll: true
  };
  bindTrEvents();
  showView('training');
  renderTrLive();
  playSound('dart');
}

function bindTrEvents() {
  if (trBound) return;
  trBound = true;
  const svg = document.getElementById('tr-svg');
  svg.addEventListener('pointerdown', (e) => {
    if (!tr) return;
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    const p = screenToSvg(svg, e.clientX, e.clientY, e.pointerType === 'touch');
    trPtr = { active: true, id: e.pointerId, x: p.x, y: p.y };
    updateTrHud();
    renderTrBoard();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!trPtr.active || e.pointerId !== trPtr.id) return;
    e.preventDefault();
    const p = screenToSvg(svg, e.clientX, e.clientY, e.pointerType === 'touch');
    trPtr.x = p.x;
    trPtr.y = p.y;
    updateTrHud();
    renderTrBoard();
  });
  svg.addEventListener('pointerup', (e) => {
    if (!trPtr.active || e.pointerId !== trPtr.id) return;
    e.preventDefault();
    const fx = trPtr.x;
    const fy = trPtr.y;
    trPtr.active = false;
    document.getElementById('tr-hud').classList.add('hidden');

    const target = getTrCurrentTarget(tr);
    const ref = getActiveRefPoint(tr);
    const d = coordsToDart(fx, fy);
    const dx = fx - ref.x;
    const dy = fy - ref.y;
    const dist = Math.hypot(dx, dy);
    const ev = evalTrHit(d, target, dist, tr.drillId);

    tr.darts.push({
      ...d,
      x: fx,
      y: fy,
      refX: ref.x,
      refY: ref.y,
      dx,
      dy,
      dist,
      target,
      hit: ev.hit,
      close: ev.close,
      prevDoublesStep: tr.doublesStep,
      prevDoublesInStep: tr.doublesInStep
    });

    if (tr.drillId === 'doubles') {
      tr.doublesInStep += 1;
      if (tr.doublesInStep >= 3) {
        tr.doublesStep += 1;
        tr.doublesInStep = 0;
      }
    }

    playSound(ev.hit ? 'bull' : 'dart');
    if (tr.totalDarts > 0 && tr.darts.length >= tr.totalDarts) openTrSummary();
    else renderTrLive();
  });
  svg.addEventListener('pointercancel', () => {
    trPtr.active = false;
    document.getElementById('tr-hud').classList.add('hidden');
    renderTrBoard();
  });
}

function updateTrHud() {
  const hud = document.getElementById('tr-hud');
  if (!trPtr.active || !tr) {
    hud.classList.add('hidden');
    return;
  }
  const d = coordsToDart(trPtr.x, trPtr.y);
  const ref = getActiveRefPoint(tr);
  const distTxt = ref.hasRef ? ` • ${Math.round(Math.hypot(trPtr.x - ref.x, trPtr.y - ref.y))} mm` : '';
  hud.textContent = `${d.label} (${d.pts} pts)${distTxt}`;
  hud.classList.remove('hidden');
}

function renderTrBoard() {
  if (!tr) return;
  const svg = document.getElementById('tr-svg');
  const m = computeTrMetrics(tr);
  let dots = tr.darts;
  if (!tr.showAll) {
    if (tr.drillId === 'doubles') {
      const curStepDarts = tr.darts.filter((d) => (d.prevDoublesStep || 0) === tr.doublesStep);
      dots = curStepDarts.length > 0
        ? curStepDarts
        : (m.doubleSteps.length > 0 ? m.doubleSteps[m.doubleSteps.length - 1].darts : []);
    } else {
      const n = tr.darts.length;
      const vLen = n % 3;
      const vStart = vLen === 0 ? Math.max(0, n - 3) : (n - vLen);
      dots = tr.darts.slice(vStart);
    }
  }

  const showGroup = tr.drillId === 'bull' || tr.drillId === 'sniper';
  const overlay = (tr.showAll && showGroup && m.rMax !== null && m.rMax > 0)
    ? { cx: m.refX, cy: m.refY, rMax: m.rMax, dMoy: m.meanDist || 0 }
    : null;

  let half = 230;
  if (overlay) {
    const maxExtent = Math.max(Math.abs(overlay.cx) + overlay.rMax, Math.abs(overlay.cy) + overlay.rMax) + 12;
    if (maxExtent > 230) half = Math.ceil(maxExtent);
  }
  svg.setAttribute('viewBox', `${-half} ${-half} ${half * 2} ${half * 2}`);
  svg.innerHTML = buildBoardSvg(getTrCurrentTarget(tr), dots, overlay, trPtr, false, tr.drillId === 'free');
}

function renderTrLive() {
  if (!tr) return;
  const m = computeTrMetrics(tr);
  const target = getTrCurrentTarget(tr);
  let targetTxt = target === 'BULL' ? 'Bulle (25/50)' : (target === 'B50' ? 'Bulle 50' : target);
  if (tr.drillId === 'free') targetTxt = 'Échauffement libre';

  const n = tr.darts.length;
  let visit = [];
  if (tr.drillId === 'doubles') {
    const curStepDarts = tr.darts.filter((d) => (d.prevDoublesStep || 0) === tr.doublesStep);
    visit = curStepDarts.length > 0
      ? curStepDarts
      : (m.doubleSteps.length > 0 ? m.doubleSteps[m.doubleSteps.length - 1].darts : []);
  } else {
    const vLen = n % 3;
    const vStart = vLen === 0 ? Math.max(0, n - 3) : (n - vLen);
    visit = n > 0 ? tr.darts.slice(vStart) : [];
  }

  let pills = '';
  for (let i = 0; i < 3; i++) {
    const d = visit[i];
    pills += d
      ? `<span class="dart-pill ${d.hit ? 'bull' : 'filled'}">${esc(d.label)}</span>`
      : '<span class="dart-pill">•</span>';
  }

  document.getElementById('tr-title').textContent = tr.title;
  document.getElementById('tr-sub').textContent =
    `Flèche ${n}${tr.totalDarts > 0 ? '/' + tr.totalDarts : ''} • Hors stats`;

  let statsRowHtml = '';
  if (tr.drillId === 'free') {
    statsRowHtml = `
      <div class="tr-metrics-row">
        <div><div style="font-size:13px;font-weight:900;color:var(--green);">${m.totalPts}</div><div style="font-size:9.5px;color:var(--muted);">Score total</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--cyan);">${m.avg3}</div><div style="font-size:9.5px;color:var(--muted);">Moy. 3 fl.</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--amber);">${m.bestVisit}</div><div style="font-size:9.5px;color:var(--muted);">Record volée</div></div>
        <div><div style="font-size:13px;font-weight:900;">${m.triples}T / ${m.doubles}D</div><div style="font-size:9.5px;color:var(--muted);">Bonus</div></div>
      </div>
    `;
  } else if (tr.drillId === 'doubles') {
    statsRowHtml = `
      <div class="tr-metrics-row">
        <div><div style="font-size:13px;font-weight:900;color:var(--green);">${m.validatedDoubles}/${m.doubleSteps.length}</div><div style="font-size:9.5px;color:var(--muted);">Validés</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--cyan);">${m.hitRate !== null ? m.hitRate + '%' : '—'}</div><div style="font-size:9.5px;color:var(--muted);">Réussite</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--amber);">${tr.doublesInStep + 1}/3</div><div style="font-size:9.5px;color:var(--muted);">Essai</div></div>
        <div><div style="font-size:13px;font-weight:900;">${m.meanDist !== null ? m.meanDist + ' mm' : '—'}</div><div style="font-size:9.5px;color:var(--muted);">Écart moy.</div></div>
      </div>
    `;
  } else if (tr.drillId === 'random') {
    statsRowHtml = `
      <div class="tr-metrics-row cols-3">
        <div><div style="font-size:13px;font-weight:900;color:var(--green);">${m.hitRate !== null ? m.hitRate + '%' : '—'}</div><div style="font-size:9.5px;color:var(--muted);">Réussite</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--amber);">${m.hits}/${m.n}</div><div style="font-size:9.5px;color:var(--muted);">Touchées</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--cyan);">${m.meanDist !== null ? m.meanDist + ' mm' : '—'}</div><div style="font-size:9.5px;color:var(--muted);">Écart moy.</div></div>
      </div>
    `;
  } else {
    statsRowHtml = `
      <div class="tr-metrics-row">
        <div><div style="font-size:13px;font-weight:900;color:var(--green);">${m.hitRate !== null ? m.hitRate + '%' : '—'}</div><div style="font-size:9.5px;color:var(--muted);">Réussite</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--amber);">${m.hits}/${m.n}</div><div style="font-size:9.5px;color:var(--muted);">Touchées</div></div>
        <div><div style="font-size:13px;font-weight:900;color:var(--cyan);">${m.meanDist !== null ? m.meanDist + ' mm' : '—'}</div><div style="font-size:9.5px;color:var(--muted);">Écart moy.</div></div>
        <div><div style="font-size:13px;font-weight:900;">${m.diam !== null ? 'Ø ' + m.diam : '—'}</div><div style="font-size:9.5px;color:var(--muted);">Enveloppe</div></div>
      </div>
    `;
  }

  document.getElementById('tr-status-card').innerHTML = `
    <div class="p-card-top">
      <div class="p-card-id"><span class="p-name">${esc(targetTxt)}</span></div>
      <div class="darts-strip" style="flex:0;justify-content:flex-end;">${pills}</div>
    </div>
    ${statsRowHtml}
  `;
  document.getElementById('tr-dots-btn').textContent = tr.showAll ? '👁️ Toutes' : '👁️ Volée';
  renderTrBoard();
}

export function toggleTrDots() {
  if (!tr) return;
  tr.showAll = !tr.showAll;
  playSound('dart');
  renderTrLive();
}

export function undoTrDart() {
  if (!tr || tr.darts.length === 0) return;
  const last = tr.darts.pop();
  if (tr.drillId === 'doubles' && last) {
    tr.doublesStep = last.prevDoublesStep || 0;
    tr.doublesInStep = last.prevDoublesInStep || 0;
  }
  playSound('undo');
  renderTrLive();
}

function renderTrSummarySvg(m) {
  if (!tr) return;
  const svg = document.getElementById('tr-sum-svg');
  const svgWrap = svg.parentElement;
  const noteEl = document.getElementById('tr-sum-note');
  const scrollArea = svgWrap.closest('.scroll-area');
  if (scrollArea) scrollArea.classList.toggle('no-svg', tr.drillId === 'random');

  if (tr.drillId === 'random') {
    svgWrap.classList.add('hidden');
    noteEl.classList.add('hidden');
    return;
  }

  svgWrap.classList.remove('hidden');
  noteEl.classList.remove('hidden');

  if (tr.drillId === 'free') {
    svg.setAttribute('viewBox', '-230 -230 460 460');
    svg.innerHTML = buildBoardSvg('NONE', tr.darts, null, null, true, true);
    noteEl.textContent = 'Impacts numérotés • Vert : Triple/Bulle • Jaune : Double • Cyan : Simple • Rouge : Raté.';
    return;
  }

  if (tr.drillId === 'doubles') {
    const attempted = m.doubleSteps.map((st) => st.target);
    svg.setAttribute('viewBox', '-230 -230 460 460');
    svg.innerHTML = buildBoardSvg(attempted, tr.darts, null, null, true, false);
    noteEl.textContent = 'Doubles tentés surlignés • Vert : validé • Jaune : intérieur (bon secteur) • Rouge : extérieur / autre secteur.';
    return;
  }

  const fixedT = tr.drillId === 'bull' ? 'BULL' : tr.sniperTarget;
  const overlay = (m.rMax !== null && m.rMax > 0)
    ? { cx: m.refX, cy: m.refY, rMax: m.rMax, dMoy: m.meanDist || 0 }
    : null;
  let half = 230;
  if (overlay) {
    const maxExtent = Math.max(Math.abs(overlay.cx) + overlay.rMax, Math.abs(overlay.cy) + overlay.rMax) + 14;
    if (maxExtent > 230) half = Math.ceil(maxExtent);
  }
  svg.setAttribute('viewBox', `${-half} ${-half} ${half * 2} ${half * 2}`);
  svg.innerHTML = buildBoardSvg(fixedT, tr.darts, overlay, null, true, false);
  noteEl.textContent = `Cercle vert = enveloppe 100 % centrée sur ${m.refLabel} • Pointillé doré = écart moyen (${m.meanDist} mm).`;
}

function renderMiniPills(darts) {
  return darts.map((d) => {
    const cls = d.hit ? 'bull' : 'filled';
    return `<span class="dart-pill ${cls}" style="min-width:30px;height:22px;font-size:10.5px;">${esc(d.label)}</span>`;
  }).join('');
}

export function openTrSummary() {
  if (!tr || tr.darts.length === 0) {
    showToast('Lancez au moins 1 flèche');
    return;
  }
  playSound('win');
  const m = computeTrMetrics(tr);

  document.getElementById('tr-sum-title').textContent = `${tr.title} • ${m.n} flèche${m.n > 1 ? 's' : ''}`;
  renderTrSummarySvg(m);

  const metricsEl = document.getElementById('tr-sum-metrics');

  if (tr.drillId === 'free') {
    const validPct = Math.round(((m.n - m.misses) / m.n) * 100);
    const visitsRows = m.visits.map((v) => `
      <div class="stat-mode-row">
        <span style="color:var(--muted);font-weight:700;">Volée ${v.idx}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <div style="display:flex;gap:4px;">${renderMiniPills(v.darts)}</div>
          <strong style="min-width:44px;text-align:right;color:var(--green);">${v.pts} pts</strong>
        </div>
      </div>
    `).join('');

    metricsEl.innerHTML = `
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">MOYENNE 3 FLÈCHES</div>
        <div style="font-size:20px;font-weight:900;color:var(--green);">${m.avg3} pts</div>
        <div style="font-size:11px;color:var(--muted);">Score total : ${m.totalPts} pts</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">MEILLEURE VOLÉE</div>
        <div style="font-size:20px;font-weight:900;color:var(--amber);">${m.bestVisit} pts</div>
        <div style="font-size:11px;color:var(--muted);">Dans la cible : ${validPct}% (${m.n - m.misses}/${m.n})</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">ZONES BONUS</div>
        <div style="font-size:17px;font-weight:900;color:var(--cyan);">${m.triples} T • ${m.doubles} D</div>
        <div style="font-size:11px;color:var(--muted);">Bulles : ${m.bulls50 + m.bulls25} (50: ${m.bulls50} • 25: ${m.bulls25})</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">SECTEUR FAVORI</div>
        <div style="font-size:20px;font-weight:900;">${esc(m.favSector)}</div>
        <div style="font-size:11px;color:var(--muted);">${m.favCount > 0 ? `Touché ${m.favCount} fois` : 'Aucun secteur'}</div>
      </div>
      <div class="card" style="grid-column:1 / -1;">
        <div class="section-label" style="margin-bottom:6px;">Détail volée par volée</div>
        ${visitsRows}
      </div>
    `;
  } else if (tr.drillId === 'doubles') {
    const stepCount = m.doubleSteps.length;
    const valPct = stepCount > 0 ? Math.round((m.validatedDoubles / stepCount) * 100) : 0;
    const missTotal = m.dblInside + m.dblOutside + m.dblOther;

    const stepsRows = m.doubleSteps.map((st) => {
      const status = st.validated
        ? `<span class="badge badge-green" style="font-size:10px;padding:2px 6px;">✅ ${st.darts.length} fl.</span>`
        : `<span class="badge badge-red" style="font-size:10px;padding:2px 6px;">❌ 0/${st.darts.length}</span>`;
      return `
        <div class="stat-mode-row">
          <strong style="min-width:40px;color:var(--cyan);">${esc(st.target)}</strong>
          <div style="display:flex;align-items:center;gap:6px;">
            <div style="display:flex;gap:4px;">${renderMiniPills(st.darts)}</div>
            ${status}
          </div>
        </div>
      `;
    }).join('');

    metricsEl.innerHTML = `
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">DOUBLES VALIDÉS</div>
        <div style="font-size:20px;font-weight:900;color:var(--green);">${m.validatedDoubles}/${stepCount} (${valPct}%)</div>
        <div style="font-size:11px;color:var(--muted);">Moy. : ${m.avgDartsPerDouble} fl. / double validé</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">TAUX DE RÉUSSITE</div>
        <div style="font-size:20px;font-weight:900;color:var(--cyan);">${m.hitRate}%</div>
        <div style="font-size:11px;color:var(--muted);">${m.hits}/${m.n} flèches dedans</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">DIAGNOSTIC RATÉS</div>
        <div style="font-size:13.5px;font-weight:900;line-height:1.3;">${missTotal > 0 ? `Int. ${m.dblInside} • Ext. ${m.dblOutside}` : 'Aucun raté 🎯'}</div>
        <div style="font-size:11px;color:var(--muted);">${missTotal > 0 ? `Autre secteur : ${m.dblOther}` : '100 % sur le fil'}</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">ÉCART MOYEN</div>
        <div style="font-size:20px;font-weight:900;color:var(--amber);">${m.meanDist} mm</div>
        <div style="font-size:11px;color:var(--muted);">${missTotal > 0 ? `Sur ratés : ${m.missMeanDist} mm` : 'Parfait'}</div>
      </div>
      <div class="card" style="grid-column:1 / -1;">
        <div class="section-label" style="margin-bottom:6px;">Détail par double</div>
        ${stepsRows}
      </div>
    `;
  } else if (tr.drillId === 'random') {
    const visitsPct = m.visits.length > 0 ? Math.round((m.visitsWithHit / m.visits.length) * 100) : 0;

    const zoneRows = ['S', 'D', 'T', 'B']
      .map((k) => m.zoneCats[k])
      .filter((c) => c.total > 0)
      .map((c) => {
        const pct = Math.round((c.hits / c.total) * 100);
        return `
          <div class="stat-mode-row">
            <span>${esc(c.label)}</span>
            <div><strong>${c.hits}/${c.total}</strong><span class="stat-mode-sub">(${pct}%)</span></div>
          </div>
        `;
      }).join('');

    const visitRows = m.visits.map((v) => {
      const tLabel = v.target === 'BULL' ? 'Bulle' : v.target;
      const badgeCls = v.hits > 0 ? 'badge-green' : 'badge-muted';
      return `
        <div class="stat-mode-row">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-size:11px;color:var(--muted);">V${v.idx}</span>
            <strong style="color:var(--cyan);min-width:38px;">${esc(tLabel)}</strong>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <div style="display:flex;gap:4px;">${renderMiniPills(v.darts)}</div>
            <span class="badge ${badgeCls}" style="font-size:10px;padding:2px 6px;">${v.hits}/${v.darts.length}</span>
          </div>
        </div>
      `;
    }).join('');

    metricsEl.innerHTML = `
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">CIBLES TOUCHÉES</div>
        <div style="font-size:20px;font-weight:900;color:var(--green);">${m.hitRate}%</div>
        <div style="font-size:11px;color:var(--muted);">${m.hits}/${m.n} réussites exactes</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">VOLÉES RÉUSSIES</div>
        <div style="font-size:20px;font-weight:900;color:var(--cyan);">${m.visitsWithHit}/${m.visits.length}</div>
        <div style="font-size:11px;color:var(--muted);">${visitsPct}% avec ≥ 1 touche</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">ÉCART MOYEN (RATÉS)</div>
        <div style="font-size:20px;font-weight:900;color:var(--amber);">${m.hits < m.n ? m.missMeanDist + ' mm' : '0 mm'}</div>
        <div style="font-size:11px;color:var(--muted);">Global : ${m.meanDist} mm</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">TENDANCE GLOBALE</div>
        <div style="font-size:13px;font-weight:900;line-height:1.25;">${m.tendency}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">Série max : ${m.bestStreak}</div>
      </div>
      <div class="card" style="grid-column:1 / -1;">
        <div class="section-label" style="margin-bottom:6px;">Réussite par type de zone</div>
        ${zoneRows}
      </div>
      <div class="card" style="grid-column:1 / -1;">
        <div class="section-label" style="margin-bottom:6px;">Détail volée par volée</div>
        ${visitRows}
      </div>
    `;
  } else if (tr.drillId === 'bull') {
    metricsEl.innerHTML = `
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">RÉUSSITE BULLE</div>
        <div style="font-size:20px;font-weight:900;color:var(--green);">${m.hitRate}%</div>
        <div style="font-size:11px;color:var(--muted);">${m.hits}/${m.n} (50 : ${m.bulls50} • 25 : ${m.bulls25})</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">ÉCART MOYEN</div>
        <div style="font-size:20px;font-weight:900;color:var(--amber);">${m.meanDist} mm</div>
        <div style="font-size:11px;color:var(--muted);">Proches (≤ 35 mm) : ${m.closeCount}</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">ENVELOPPE 100 %</div>
        <div style="font-size:18px;font-weight:900;color:var(--cyan);">Ø ${m.diam} mm</div>
        <div style="font-size:11px;color:var(--muted);">Rayon max ${Math.round(m.rMax)} mm • ${m.gQual}</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">TENDANCE &amp; SÉRIE</div>
        <div style="font-size:13px;font-weight:900;line-height:1.25;">${m.tendency}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">Meilleure série : ${m.bestStreak}</div>
      </div>
    `;
  } else {
    const sniperNum = parseInt(tr.sniperTarget.slice(1), 10);
    const targetTriples = tr.darts.filter((d) => d.val === sniperNum && d.mult === 3).length;
    const targetDoubles = tr.darts.filter((d) => d.val === sniperNum && d.mult === 2).length;
    const secPct = Math.round((m.sectorHits / m.n) * 100);
    const sniperSub = tr.sniperTarget[0] === 'S'
      ? `${m.hits}/${m.n} (${targetTriples}T • ${targetDoubles}D)`
      : `${m.hits}/${m.n} • Secteur : ${m.sectorHits}/${m.n} (${secPct}%)`;

    metricsEl.innerHTML = `
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">RÉUSSITE (${esc(tr.sniperTarget)})</div>
        <div style="font-size:20px;font-weight:900;color:var(--green);">${m.hitRate}%</div>
        <div style="font-size:11px;color:var(--muted);">${sniperSub}</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">ÉCART MOYEN</div>
        <div style="font-size:20px;font-weight:900;color:var(--amber);">${m.meanDist} mm</div>
        <div style="font-size:11px;color:var(--muted);">Série max : ${m.bestStreak}</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">ENVELOPPE 100 %</div>
        <div style="font-size:18px;font-weight:900;color:var(--cyan);">Ø ${m.diam} mm</div>
        <div style="font-size:11px;color:var(--muted);">Rayon max ${Math.round(m.rMax)} mm • ${m.gQual}</div>
      </div>
      <div class="card">
        <div style="font-size:11px;color:var(--muted);">TENDANCE &amp; MOY.</div>
        <div style="font-size:13px;font-weight:900;line-height:1.25;">${m.tendency}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">Moy. 3 fl. : ${m.avg3} pts</div>
      </div>
    `;
  }

  showView('training-summary');
}

export function bindTrainingSetupEvents() {
  const optCard = document.getElementById('tr-options-card');
  if (optCard) {
    optCard.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="tr-set-count"]');
      if (!btn) return;
      trSetup.dartCount = Number(btn.dataset.count);
      renderTrSetup();
      playSound('dart');
    });
  }
  const drillsList = document.getElementById('tr-drills-list');
  if (drillsList) {
    drillsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'tr-open-sniper') openSniperModal();
      else if (btn.dataset.action === 'tr-start-drill') startTraining(btn.dataset.drill);
    });
  }
}
