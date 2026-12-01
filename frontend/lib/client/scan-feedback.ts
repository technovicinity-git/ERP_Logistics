"use client";

/**
 * UI-003 eyes-free scan confirmation:
 *  - valid scan: one crisp high tone + short haptic pulse
 *  - mismatch: distinct double low buzz + long haptic + full-screen red flash
 */

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, duration: number, type: OscillatorType, gain = 0.18) {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + duration);
  osc.connect(g).connect(a.destination);
  osc.start(a.currentTime + start);
  osc.stop(a.currentTime + start + duration + 0.02);
}

export function scanOk() {
  tone(1760, 0, 0.09, "sine");
  navigator.vibrate?.(40);
}

export function scanError() {
  tone(180, 0, 0.16, "square", 0.22);
  tone(180, 0.22, 0.16, "square", 0.22);
  navigator.vibrate?.([120, 80, 120]);
  flash();
}

function flash() {
  if (typeof document === "undefined") return;
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.className = "scan-flash-error";
  Object.assign(el.style, { position: "fixed", inset: "0", background: "#dc3c3d", zIndex: "9999", pointerEvents: "none" });
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 650);
}
