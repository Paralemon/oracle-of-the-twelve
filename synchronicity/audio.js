// audio.js — procedural WebAudio, no audio files (same approach as the Oracle).
// The detector is mostly silent; sound marks meaningful moments:
//   tick()   — a faint, optional pulse per trial (the "geiger" feel)
//   chime()  — a soft rising bell when an anomaly crosses threshold
//   reveal() — a low breath-swell when an intention session resolves
// Context is created/resumed on a user gesture (browser requirement).

let ctx = null;
let muted = false;
let tickEnabled = false;

export function setMuted(m) { muted = m; if (!m) arm(); }
export function isMuted() { return muted; }
export function setTick(on) { tickEnabled = on; }

export function arm() {
  if (muted) return;
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { return; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function ready() { return !muted && ctx && ctx.state === 'running'; }

let lastTick = 0;
// A faint click per trial — the "instrument is alive" cue. Throttled and quiet.
export function tick() {
  if (!tickEnabled || !ready()) return;
  const now = performance.now();
  if (now - lastTick < 60) return;
  lastTick = now;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = 1400;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.018, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + 0.06);
}

// Anomaly bell — a soft two-note rising chime, intensity scales with how far
// past threshold (0..1).
export function chime(intensity = 0.5) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const i = Math.max(0.2, Math.min(1, intensity));
  const base = 528; // a calm, mid bell
  [0, 0.12].forEach((delay, k) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = base * (k === 0 ? 1 : 1.5); // a fifth up
    const peak = 0.05 + 0.09 * i;
    g.gain.setValueAtTime(0.0001, t + delay);
    g.gain.exponentialRampToValueAtTime(peak, t + delay + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.1);
    o.connect(g).connect(ctx.destination);
    o.start(t + delay); o.stop(t + delay + 1.2);
  });
}

// Resolution swell — low, breath-like, for the end of an intention session.
// `hit` true = the stream moved your way (warmer), false = it didn't.
export function reveal(hit = true) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(hit ? 174 : 138, t);
  o.frequency.exponentialRampToValueAtTime(hit ? 261 : 130, t + 1.4);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.08, t + 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + 2.3);
}

// Haptics (Android/Chrome; iOS Safari ignores navigator.vibrate).
export function buzz(pattern = 30) {
  try { navigator.vibrate && navigator.vibrate(pattern); } catch { /* ignore */ }
}
