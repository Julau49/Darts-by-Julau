/* =====================================================================
   SYNTHÈSE SONORE WEB AUDIO API
===================================================================== */
import { KEYS } from './constants.js';
import { safeLoad, safeSave } from './storage.js';

let soundOn = true;
let audioCtx = null;

export function initSound() {
  try {
    soundOn = safeLoad(KEYS.sound, true) !== false;
  } catch (e) {
    soundOn = true;
  }
  syncSoundUI();
}

export function playTone(freq, dur, type, vol) {
  if (!soundOn) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol || 0.07, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + dur);
  } catch (e) {}
}

export function playSound(kind) {
  if (kind === 'dart') playTone(520, 0.05, 'triangle', 0.06);
  else if (kind === 'multi') {
    playTone(620, 0.06, 'triangle', 0.07);
    setTimeout(() => playTone(760, 0.08, 'sine', 0.07), 50);
  } else if (kind === 'bull') {
    playTone(680, 0.08, 'sine', 0.09);
    setTimeout(() => playTone(920, 0.14, 'sine', 0.09), 70);
  } else if (kind === 'reset') {
    playTone(440, 0.08, 'triangle', 0.08);
    setTimeout(() => playTone(330, 0.12, 'triangle', 0.08), 85);
  } else if (kind === 'ton') {
    playTone(587, 0.07, 'sine', 0.08);
    setTimeout(() => playTone(880, 0.12, 'sine', 0.08), 80);
  } else if (kind === '180') {
    [523, 659, 784, 1046, 1318].forEach((f, i) =>
      setTimeout(() => playTone(f, 0.12, 'triangle', 0.09), i * 65)
    );
  } else if (kind === 'bust') {
    playTone(185, 0.2, 'sawtooth', 0.07);
  } else if (kind === 'win') {
    [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => playTone(f, 0.15, 'sine', 0.08), i * 90)
    );
  } else if (kind === 'hit') {
    playTone(160, 0.09, 'triangle', 0.1);
    setTimeout(() => playTone(115, 0.11, 'sine', 0.09), 45);
  } else if (kind === 'crit') {
    playTone(220, 0.08, 'sawtooth', 0.09);
    setTimeout(() => playTone(145, 0.12, 'sawtooth', 0.1), 60);
    setTimeout(() => playTone(95, 0.18, 'triangle', 0.11), 130);
  } else if (kind === 'ko') {
    [392, 523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => playTone(f, 0.16, 'triangle', 0.1), i * 85)
    );
  } else if (kind === 'splash') {
    playTone(300, 0.06, 'sine', 0.06);
    setTimeout(() => playTone(210, 0.11, 'sine', 0.05), 55);
  } else if (kind === 'radar') {
    playTone(880, 0.08, 'sine', 0.08);
    setTimeout(() => playTone(1175, 0.13, 'sine', 0.08), 85);
  } else if (kind === 'sunk') {
    playTone(190, 0.1, 'sawtooth', 0.08);
    setTimeout(() => playTone(130, 0.14, 'sawtooth', 0.09), 75);
    setTimeout(() => playTone(85, 0.22, 'triangle', 0.1), 160);
  } else if (kind === 'dartImpact') {
    playTone(145, 0.075, 'triangle', 0.13);
    setTimeout(() => playTone(82, 0.11, 'sine', 0.12), 18);
    setTimeout(() => playTone(480, 0.035, 'triangle', 0.06), 10);
  } else if (kind === 'bwStrike') {
    playTone(125, 0.09, 'triangle', 0.11);
    setTimeout(() => playTone(620, 0.06, 'square', 0.05), 35);
    setTimeout(() => playTone(784, 0.09, 'triangle', 0.08), 80);
    setTimeout(() => playTone(1046, 0.14, 'sine', 0.09), 150);
    setTimeout(() => playTone(1318, 0.18, 'sine', 0.08), 220);
  } else if (kind === 'bwSpare') {
    playTone(210, 0.06, 'triangle', 0.08);
    setTimeout(() => playTone(587, 0.08, 'sine', 0.08), 55);
    setTimeout(() => playTone(880, 0.14, 'sine', 0.08), 125);
  } else if (kind === 'bwPins') {
    playTone(195, 0.07, 'triangle', 0.09);
    setTimeout(() => playTone(430, 0.05, 'triangle', 0.05), 35);
  } else if (kind === 'bwGutter') {
    playTone(140, 0.14, 'sine', 0.07);
    setTimeout(() => playTone(98, 0.18, 'sine', 0.06), 70);
  } else if (kind === 'undo') {
    playTone(340, 0.06, 'sine', 0.05);
  }
}

export function syncSoundUI() {
  document.querySelectorAll('.sound-btn').forEach((b) => {
    b.textContent = soundOn ? '🔊' : '🔇';
  });
}

export function toggleSound() {
  soundOn = !soundOn;
  safeSave(KEYS.sound, soundOn);
  syncSoundUI();
  if (soundOn) playSound('dart');
}
