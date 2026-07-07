// field.js — the ambient "field monitor": a continuous RNG stream rendered as a
// cumulative-deviation random walk against GCP-style significance envelopes.
//
// FIDELITY: this is one "egg" (one RNG) in your pocket. Each second it draws a
// 200-bit trial and adds (sum - 100) to a running total — the random walk. Pure
// chance keeps that walk inside the ± envelope ~95% / ~99% / ~99.9% of the time
// (p = .05 / .01 / .001). Crossing a line is the visual "anomaly".
//
// HONESTY: a faint CONTROL twin walk runs from independent entropy that nothing
// is attending to. If attention/emotion truly moved the live stream, it should
// diverge from control more than two random walks do. Usually it won't — and
// the app shows you that plainly rather than hiding it.

import { Accumulator, WindowDetector, pTwoTailed, normalInv } from './stats.js';
import { RNG, quantumPool } from './rng.js';
import * as audio from './audio.js';

export class FieldMonitor {
  constructor({ root, settings, onAnomaly }) {
    this.root = root;
    this.settings = settings;
    this.onAnomaly = onAnomaly || (() => {});
    this.running = false;
    this.timer = null;
    this.startedAt = null;

    this.live = new Accumulator(settings.bits);
    this.control = new Accumulator(settings.bits);
    this.detector = new WindowDetector({ window: 60, alpha: settings.alpha, bits: settings.bits });
    this.liveHist = [0];     // cumulative MEAN-drift history (live)
    this.ctrlHist = [0];     // cumulative MEAN-drift history (control)
    this.liveVarHist = [0];  // cumulative VARIANCE-walk V_T (live)
    this.ctrlVarHist = [0];  // cumulative VARIANCE-walk V_T (control)
    this.mode = 'mean';      // which track is drawn: 'mean' | 'var'
    this.cooldown = 0;       // trials remaining before the alarm can refire
    this.lastWinZ = 0;
    this.hotUntil = 0;       // performance.now() until which the line glows

    this._buildDOM();
    this._sizeCanvas();
    this._ro = new ResizeObserver(() => { this._sizeCanvas(); this._render(); });
    this._ro.observe(this.canvas);
    this._restore();
    this._render();
    this._updateReadout();
  }

  _buildDOM() {
    this.root.innerHTML = `
      <div class="field-wrap">
        <div class="field-source" id="fSource"></div>
        <div class="track-toggle" id="fTrack">
          <button data-m="mean" class="on">Mean drift</button>
          <button data-m="var">Variance</button>
          <span class="track-hint" id="fTrackHint"></span>
        </div>
        <div class="field-canvas-box"><canvas id="fCanvas"></canvas>
          <div class="field-legend">
            <span class="lg lg-live">live</span>
            <span class="lg lg-ctrl">control</span>
            <span class="lg lg-env">p .05 / .01 / .001</span>
          </div>
        </div>
        <div class="meter"><div class="meter-fill" id="fMeter"></div>
          <span class="meter-label" id="fMeterLabel">field strength</span></div>
        <div class="tiles">
          <div class="tile"><div class="tval" id="fTrials">0</div><div class="tlab">trials</div></div>
          <div class="tile"><div class="tval" id="fZ">+0.00</div><div class="tlab">mean Z</div></div>
          <div class="tile"><div class="tval" id="fVarZ">+0.00</div><div class="tlab">variance Z</div></div>
          <div class="tile"><div class="tval" id="fWin">+0.0σ</div><div class="tlab">60-trial window</div></div>
        </div>
        <p class="odds-line" id="fOdds"></p>
        <div class="field-controls">
          <button class="btn primary" id="fToggle">Begin watch</button>
          <button class="btn" id="fReset">Reset</button>
        </div>
        <p class="field-note" id="fNote"></p>
      </div>`;

    this.canvas = this.root.querySelector('#fCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.elSource = this.root.querySelector('#fSource');
    this.elMeter = this.root.querySelector('#fMeter');
    this.elTrials = this.root.querySelector('#fTrials');
    this.elZ = this.root.querySelector('#fZ');
    this.elVarZ = this.root.querySelector('#fVarZ');
    this.elOdds = this.root.querySelector('#fOdds');
    this.elWin = this.root.querySelector('#fWin');
    this.elNote = this.root.querySelector('#fNote');
    this.elTrackHint = this.root.querySelector('#fTrackHint');
    this.btnToggle = this.root.querySelector('#fToggle');
    this.btnReset = this.root.querySelector('#fReset');

    this.btnToggle.addEventListener('click', () => this.toggle());
    this.btnReset.addEventListener('click', () => this.reset());
    this.root.querySelector('#fTrack').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-m]'); if (!b) return;
      this.mode = b.dataset.m;
      this.root.querySelectorAll('#fTrack button').forEach((x) => x.classList.toggle('on', x === b));
      this._setTrackHint();
      this._render();
    });
    this._setTrackHint();

    const fa = this.detector.expectedFalseAlarmInterval();
    const mins = Math.round((fa / this.settings.rateHz) / 60);
    this.elNote.textContent = `Alarm threshold p < ${this.settings.alpha}. At pure chance, expect a false alarm about once every ${mins.toLocaleString()} min of watching — so a single ping means little. Patterns over time, and divergence from the control line, are what matter.`;
  }

  _makeRNG(source) {
    return new RNG({ source, bits: this.settings.bits, quantumPool: quantumPool() });
  }

  _setTrackHint() {
    this.elTrackHint.textContent = this.mode === 'mean'
      ? 'is the stream leaning to 1s or 0s?'
      : 'is it too volatile or too orderly? (GCP’s own statistic)';
  }

  _sizeCanvas() {
    const box = this.canvas.parentElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = box.clientWidth, h = box.clientHeight;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cssW = w; this.cssH = h;
  }

  toggle() {
    audio.arm();
    this.running ? this.pause() : this.start();
  }

  start() {
    if (this.running) return;
    if (!this.rngLive) this.rngLive = this._makeRNG(this.settings.source);
    if (!this.rngCtrl) this.rngCtrl = this._makeRNG('local'); // control is always unattended local
    this.running = true;
    this.startedAt = this.startedAt || Date.now();
    this.btnToggle.textContent = 'Pause';
    this.btnToggle.classList.remove('primary');
    const period = 1000 / Math.max(0.25, this.settings.rateHz);
    this.timer = setInterval(() => this._step(), period);
    this._step(); // immediate first tick
  }

  pause() {
    this.running = false;
    clearInterval(this.timer);
    this.timer = null;
    this.btnToggle.textContent = 'Resume watch';
    this.btnToggle.classList.add('primary');
    this._persist();
  }

  reset() {
    this.pause();
    this.live.reset(); this.control.reset(); this.detector.reset();
    this.liveHist = [0]; this.ctrlHist = [0];
    this.liveVarHist = [0]; this.ctrlVarHist = [0];
    this.cooldown = 0; this.startedAt = null; this.lastWinZ = 0;
    this.btnToggle.textContent = 'Begin watch';
    this.btnToggle.classList.add('primary');
    this._persist();
    this._render(); this._updateReadout();
  }

  _step() {
    const ls = this.rngLive.trial();
    const cs = this.rngCtrl.trial();
    this.live.push(ls);
    this.control.push(cs);
    this.liveHist.push(this.live.cumDev);
    this.ctrlHist.push(this.control.cumDev);
    this.liveVarHist.push(this.live.varDev());
    this.ctrlVarHist.push(this.control.varDev());
    // keep history bounded; we down-sample for very long sessions on render
    const r = this.detector.push(ls);
    this.lastWinZ = r.z;
    audio.tick();

    if (this.cooldown > 0) this.cooldown -= 1;
    if (r.fired && this.cooldown === 0) {
      this.cooldown = this.detector.W; // one window's silence before refiring
      this.hotUntil = performance.now() + 2500;
      const intensity = Math.min(1, (Math.abs(r.z) - this.detector.zStar) / 2 + 0.4);
      audio.chime(intensity);
      audio.buzz([20, 40, 20]);
      this.onAnomaly({
        z: r.z,
        p: r.p,
        windowTrials: r.window,
        sessionZ: this.live.stoufferZ(),
        sessionP: this.live.sessionP(),
        n: this.live.n,
        peakZ: this.live.peakAbsZ,
        source: this.rngLive.lastActual,
        at: Date.now(),
      });
    }
    this._render();
    this._updateReadout();
    if (this.live.n % 30 === 0) this._persist();
  }

  // Honest "1 in N" odds, capped so we never quote a meaningless 6-sigma tail.
  _odds(p) {
    if (!(p < 1) || !isFinite(p) || p <= 0) return 'off the scale';
    const n = 1 / p;
    if (n < 1.5) return '~even';
    if (n > 1e9) return '> 1 in a billion';
    return '1 in ' + Math.round(n).toLocaleString();
  }

  _updateReadout() {
    const mz = this.live.stoufferZ();
    const vz = this.live.varZ();
    this.elTrials.textContent = this.live.n.toLocaleString();
    this.elZ.textContent = (mz >= 0 ? '+' : '') + mz.toFixed(2);
    this.elZ.style.color = Math.abs(mz) > 1.96 ? 'var(--hot)' : 'var(--gold)';
    this.elVarZ.textContent = (vz >= 0 ? '+' : '') + vz.toFixed(2);
    this.elVarZ.style.color = Math.abs(vz) > 1.96 ? 'var(--hot)' : 'var(--gold)';
    this.elWin.textContent = (this.lastWinZ >= 0 ? '+' : '') + this.lastWinZ.toFixed(1) + 'σ';
    this.elOdds.textContent = this.live.n > 0
      ? `drift ${this._odds(this.live.sessionP())} · variance ${this._odds(this.live.varSessionP())} vs chance`
      : 'watching for deviations…';

    const frac = Math.min(1, Math.abs(this.lastWinZ) / this.detector.zStar);
    this.elMeter.style.width = (frac * 100).toFixed(0) + '%';
    this.elMeter.style.background = frac > 0.85
      ? 'linear-gradient(90deg,#d9b15a,#ff7a59)'
      : 'linear-gradient(90deg,#5a6a8a,#d9b15a)';

    // Honest source label.
    const src = this.rngLive ? this.rngLive.lastActual : this.settings.source;
    const fell = this.rngLive && this.rngLive.fellBack;
    const label = src === 'quantum' ? 'quantum entropy (physical)' : 'local CSPRNG (crypto.getRandomValues)';
    this.elSource.innerHTML = `<span class="dot ${src}"></span>${label}${fell ? ' · quantum offline, using local' : ''}`;
  }

  // Down-sample a history array to at most `max` points (keeps render cheap and
  // compresses the walk horizontally exactly like the GCP plots as n grows).
  _sample(hist, max) {
    if (hist.length <= max) return hist;
    const out = [], step = (hist.length - 1) / (max - 1);
    for (let i = 0; i < max; i++) out.push(hist[Math.round(i * step)]);
    return out;
  }

  _render() {
    const ctx = this.ctx, W = this.cssW, H = this.cssH;
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    const padX = 8, padTop = 8, padBot = 8;
    const n = this.live.n;
    const plotW = W - padX * 2, plotH = H - padTop - padBot;
    const midY = padTop + plotH / 2;

    // Active track: 'mean' draws the directional walk vs ±z*·σ·√k; 'var' draws
    // the GCP netvar walk V_T vs ±z*·√(2k).
    const isVar = this.mode === 'var';
    const liveSeries = isVar ? this.liveVarHist : this.liveHist;
    const ctrlSeries = isVar ? this.ctrlVarHist : this.ctrlHist;
    const sd = this.live.sd;
    const envAt = (k, zStar) => isVar ? zStar * Math.sqrt(2 * k) : zStar * sd * Math.sqrt(k);
    const headVal = isVar ? this.live.varDev() : this.live.cumDev;

    // y-scale: fit the 0.001 envelope plus both walks, with headroom.
    const env001 = n > 0 ? envAt(n, normalInv(1 - 0.001 / 2)) : 10;
    const peak = Math.max(env001, Math.abs(Math.min(...liveSeries)), Math.max(...liveSeries),
      Math.abs(Math.min(...ctrlSeries)), Math.max(...ctrlSeries), 10);
    const yScale = (plotH / 2) / (peak * 1.12);

    // zero line
    ctx.strokeStyle = 'rgba(233,227,210,.18)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padX, midY); ctx.lineTo(W - padX, midY); ctx.stroke();

    // significance envelopes (parabolas)
    const envSpecs = [
      { a: 0.05, color: 'rgba(120,140,180,.30)' },
      { a: 0.01, color: 'rgba(180,160,110,.40)' },
      { a: 0.001, color: 'rgba(255,122,89,.45)' },
    ];
    for (const { a, color } of envSpecs) {
      const zStar = normalInv(1 - a / 2);
      ctx.strokeStyle = color; ctx.lineWidth = 1;
      for (const sign of [1, -1]) {
        ctx.beginPath();
        for (let i = 0; i <= 60; i++) {
          const k = n * (i / 60);
          const x = padX + (n ? (k / n) * plotW : 0);
          const y = midY - sign * envAt(k, zStar) * yScale;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    const drawWalk = (hist, color, width, glow) => {
      const pts = this._sample(hist, 600);
      const m = pts.length;
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
      if (glow) { ctx.shadowColor = color; ctx.shadowBlur = 12; } else ctx.shadowBlur = 0;
      ctx.beginPath();
      for (let i = 0; i < m; i++) {
        const x = padX + (m > 1 ? (i / (m - 1)) * plotW : 0);
        const y = midY - pts[i] * yScale;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    if (this.settings.showControl) drawWalk(ctrlSeries, 'rgba(150,160,180,.45)', 1.5, false);
    const hot = performance.now() < this.hotUntil;
    drawWalk(liveSeries, hot ? '#ff9d6e' : 'var(--gold)', 2.2, hot);

    // head marker
    const lastY = midY - headVal * yScale;
    ctx.fillStyle = hot ? '#ff9d6e' : 'var(--gold)';
    ctx.beginPath(); ctx.arc(W - padX, lastY, hot ? 4.5 : 3, 0, Math.PI * 2); ctx.fill();
  }

  // --- persistence so a watch survives a reload ---------------------------
  _persist() {
    try {
      localStorage.setItem('sync.field', JSON.stringify({
        live: { n: this.live.n, cumDev: this.live.cumDev, sumZ: this.live.sumZ, sumZ2: this.live.sumZ2, peakAbsZ: this.live.peakAbsZ },
        control: { n: this.control.n, cumDev: this.control.cumDev, sumZ: this.control.sumZ, sumZ2: this.control.sumZ2 },
        liveHist: this._sample(this.liveHist, 600),
        ctrlHist: this._sample(this.ctrlHist, 600),
        liveVarHist: this._sample(this.liveVarHist, 600),
        ctrlVarHist: this._sample(this.ctrlVarHist, 600),
        startedAt: this.startedAt,
      }));
    } catch { /* quota — ignore */ }
  }
  _restore() {
    try {
      const s = JSON.parse(localStorage.getItem('sync.field') || 'null');
      if (!s) return;
      Object.assign(this.live, s.live);
      Object.assign(this.control, s.control);
      this.liveHist = s.liveHist && s.liveHist.length ? s.liveHist : [0];
      this.ctrlHist = s.ctrlHist && s.ctrlHist.length ? s.ctrlHist : [0];
      this.liveVarHist = s.liveVarHist && s.liveVarHist.length ? s.liveVarHist : [0];
      this.ctrlVarHist = s.ctrlVarHist && s.ctrlVarHist.length ? s.ctrlVarHist : [0];
      this.startedAt = s.startedAt || null;
      if (this.live.n > 0) this.btnToggle.textContent = 'Resume watch';
    } catch { /* ignore */ }
  }

  destroy() { this.pause(); this._ro && this._ro.disconnect(); }
}
