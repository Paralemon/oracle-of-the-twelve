// intention.js — a PEAR-style micro-PK session. You pre-commit to an intention
// (HIGH / LOW / BASELINE), the choice is LOCKED before any bits are seen, then a
// fixed run of trials streams while you hold that intention. At the end the app
// tells you honestly whether the stream drifted your way — and, crucially, keeps
// your LIFETIME record, because PEAR's own claim only ever lived in the pooled
// long run, never in a single session.
//
// Guardrails baked in:
//   * intention is committed before data (no post-hoc direction picking)
//   * run length is fixed up front (no optional stopping)
//   * a matched, unattended CONTROL run streams in parallel for comparison
//   * one-tailed p is reported only in the PRE-COMMITTED direction

import { Accumulator, pOneTailed, pTwoTailed, trialSd } from './stats.js';
import { RNG, quantumPool } from './rng.js';
import * as audio from './audio.js';
import * as store from './store.js';

const RUN_LENGTHS = [100, 200, 300];

export class IntentionSession {
  constructor({ root, settings, onLogged }) {
    this.root = root;
    this.settings = settings;
    this.onLogged = onLogged || (() => {});
    this.state = 'setup';
    this.aim = 'high';
    this.runLen = 200;
    this.renderSetup();
  }

  _lifetime() {
    const sessions = store.get('intention.sessions', []) || [];
    let dirDev = 0, dirTrials = 0, runs = 0, hits = 0;
    for (const s of sessions) {
      if (s.aim === 'baseline') continue;
      const signed = s.aim === 'high' ? s.cumDev : -s.cumDev;
      dirDev += signed; dirTrials += s.n; runs += 1;
      if (signed > 0) hits += 1;
    }
    const z = dirTrials ? dirDev / (trialSd(this.settings.bits) * Math.sqrt(dirTrials)) : 0;
    return { sessions, dirDev, dirTrials, runs, hits, z, p: pOneTailed(z) };
  }

  // ---- SETUP ------------------------------------------------------------
  renderSetup() {
    this.state = 'setup';
    const lt = this._lifetime();
    this.root.innerHTML = `
      <div class="intent-wrap">
        <p class="intent-lede">Choose an intention, then hold it while the random stream runs. Your aim is locked before any number is drawn.</p>
        <div class="aim-row" id="aimRow">
          <button class="aim ${this.aim === 'high' ? 'sel' : ''}" data-aim="high"><span class="aim-ico">▲</span>Aim high<small>nudge it up</small></button>
          <button class="aim ${this.aim === 'low' ? 'sel' : ''}" data-aim="low"><span class="aim-ico">▼</span>Aim low<small>nudge it down</small></button>
          <button class="aim ${this.aim === 'baseline' ? 'sel' : ''}" data-aim="baseline"><span class="aim-ico">●</span>Baseline<small>intend nothing</small></button>
        </div>
        <div class="len-row" id="lenRow">
          ${RUN_LENGTHS.map((l) => `<button class="len ${l === this.runLen ? 'sel' : ''}" data-len="${l}">${l} trials</button>`).join('')}
        </div>
        <button class="btn primary big" id="startIntent">Lock intention &amp; begin</button>
        <div class="lifetime">
          <div class="lt-title">Your lifetime record</div>
          <div class="lt-grid">
            <div><b>${lt.runs}</b><span>aimed runs</span></div>
            <div><b>${lt.dirTrials.toLocaleString()}</b><span>aimed trials</span></div>
            <div><b>${(lt.z >= 0 ? '+' : '') + lt.z.toFixed(2)}</b><span>combined Z</span></div>
            <div><b>${lt.runs ? Math.round(100 * lt.hits / lt.runs) + '%' : '—'}</b><span>runs your way</span></div>
          </div>
          <p class="lt-note">${this._lifetimeVerdict(lt)}</p>
        </div>
      </div>`;

    this.root.querySelector('#aimRow').addEventListener('click', (e) => {
      const b = e.target.closest('.aim'); if (!b) return;
      this.aim = b.dataset.aim;
      this.root.querySelectorAll('.aim').forEach((x) => x.classList.toggle('sel', x === b));
    });
    this.root.querySelector('#lenRow').addEventListener('click', (e) => {
      const b = e.target.closest('.len'); if (!b) return;
      this.runLen = +b.dataset.len;
      this.root.querySelectorAll('.len').forEach((x) => x.classList.toggle('sel', x === b));
    });
    this.root.querySelector('#startIntent').addEventListener('click', () => { audio.arm(); this.begin(); });
  }

  _lifetimeVerdict(lt) {
    if (lt.runs < 5) return 'Run at least a few dozen sessions before reading anything into this. One or two runs are pure noise.';
    if (lt.p < 0.01) return `Across all your aimed trials, the stream has leaned your way with combined odds near 1 in ${Math.round(1 / lt.p).toLocaleString()}. Intriguing — keep going to see if it holds.`;
    if (lt.p < 0.05) return `A mild lean in your aimed direction so far (p ≈ ${lt.p.toFixed(3)}). Could easily be chance; more runs will tell.`;
    return `So far your aimed runs are indistinguishable from chance (p ≈ ${lt.p.toFixed(2)}). That is the honest, and most common, result.`;
  }

  // ---- RUN --------------------------------------------------------------
  begin() {
    this.state = 'running';
    this.acc = new Accumulator(this.settings.bits);
    this.ctrl = new Accumulator(this.settings.bits);
    this.rng = new RNG({ source: this.settings.source, bits: this.settings.bits, quantumPool: quantumPool() });
    this.rngCtrl = new RNG({ source: 'local', bits: this.settings.bits });
    this.committedAt = Date.now();

    const aimText = this.aim === 'high' ? 'Will it higher' : this.aim === 'low' ? 'Will it lower' : 'Hold steady, intend nothing';
    this.root.innerHTML = `
      <div class="run-wrap">
        <div class="run-aim">${aimText}</div>
        <div class="needle-box">
          <canvas id="needle"></canvas>
        </div>
        <div class="run-stats">
          <span id="runTrials">0 / ${this.runLen}</span>
          <span id="runDev">0.00σ</span>
        </div>
        <div class="run-progress"><div id="runBar"></div></div>
        <button class="btn" id="abortIntent">Abort</button>
        <p class="run-hint">Breathe slowly. Picture the line rising${this.aim === 'low' ? '… or for you, falling' : ''}. Let it be effortless.</p>
      </div>`;
    this.needle = this.root.querySelector('#needle');
    this.nctx = this.needle.getContext('2d');
    this._sizeNeedle();
    this.elRunTrials = this.root.querySelector('#runTrials');
    this.elRunDev = this.root.querySelector('#runDev');
    this.elRunBar = this.root.querySelector('#runBar');
    this.root.querySelector('#abortIntent').addEventListener('click', () => this.renderSetup());

    const period = 1000 / 5; // 5 trials/sec — a 200-run takes ~40s
    this.timer = setInterval(() => this._tick(), period);
  }

  _sizeNeedle() {
    const box = this.needle.parentElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = box.clientWidth, h = box.clientHeight;
    this.needle.width = w * dpr; this.needle.height = h * dpr;
    this.needle.style.width = w + 'px'; this.needle.style.height = h + 'px';
    this.nctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.nW = w; this.nH = h;
  }

  _tick() {
    this.acc.push(this.rng.trial());
    this.ctrl.push(this.rngCtrl.trial());
    audio.tick();
    const z = this.acc.stoufferZ();
    this.elRunTrials.textContent = `${this.acc.n} / ${this.runLen}`;
    this.elRunDev.textContent = (z >= 0 ? '+' : '') + z.toFixed(2) + 'σ';
    this.elRunBar.style.width = (100 * this.acc.n / this.runLen) + '%';
    this._drawNeedle(z);
    if (this.acc.n >= this.runLen) { clearInterval(this.timer); this.finish(); }
  }

  _drawNeedle(z) {
    const ctx = this.nctx, W = this.nW, H = this.nH;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, top = 14, bot = H - 14, mid = (top + bot) / 2;
    const zMax = 4;
    // track
    ctx.strokeStyle = 'rgba(233,227,210,.15)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx, bot); ctx.stroke();
    // target glow toward aim
    if (this.aim !== 'baseline') {
      const up = this.aim === 'high';
      const grad = ctx.createLinearGradient(0, up ? top : bot, 0, mid);
      grad.addColorStop(0, 'rgba(217,177,90,.35)'); grad.addColorStop(1, 'rgba(217,177,90,0)');
      ctx.strokeStyle = grad; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(cx, up ? top : bot); ctx.lineTo(cx, mid); ctx.stroke();
    }
    // center mark
    ctx.strokeStyle = 'rgba(233,227,210,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - 22, mid); ctx.lineTo(cx + 22, mid); ctx.stroke();
    // needle position (cumDev z), clamped
    const frac = Math.max(-1, Math.min(1, z / zMax));
    const y = mid - frac * (mid - top);
    const aligned = this.aim === 'high' ? z > 0 : this.aim === 'low' ? z < 0 : Math.abs(z) < 1;
    ctx.fillStyle = aligned ? 'var(--gold)' : '#9aa6bc';
    ctx.shadowColor = aligned ? 'var(--gold)' : 'transparent'; ctx.shadowBlur = aligned ? 14 : 0;
    ctx.beginPath(); ctx.arc(cx, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  // ---- RESULT -----------------------------------------------------------
  finish() {
    this.state = 'result';
    const z = this.acc.stoufferZ();
    const cz = this.ctrl.stoufferZ();
    const directional = this.aim === 'baseline' ? z : (this.aim === 'high' ? z : -z);
    const p = this.aim === 'baseline' ? pTwoTailed(z) : pOneTailed(directional);
    const hit = this.aim === 'baseline' ? Math.abs(z) < 1 : directional > 0;

    const session = {
      id: store.newId(), at: this.committedAt, aim: this.aim,
      n: this.acc.n, cumDev: this.acc.cumDev, z, p, directional,
      controlZ: cz, source: this.rng.lastActual, bits: this.settings.bits,
    };
    const sessions = store.get('intention.sessions', []) || [];
    sessions.unshift(session); store.set('intention.sessions', sessions.slice(0, 1000));

    // Also drop a journal marker so strong sessions surface in the timeline.
    if (this.aim !== 'baseline' && p < 0.05) {
      store.addJournalEntry({
        id: store.newId(), at: this.committedAt, kind: 'intention',
        title: `Intention run — aimed ${this.aim}`,
        z, p, n: this.acc.n, source: this.rng.lastActual, note: '',
      });
      this.onLogged();
    }

    audio.reveal(hit);
    audio.buzz(hit ? [30, 60, 30] : 20);

    const verdict = this._sessionVerdict(p, hit, directional);
    this.root.innerHTML = `
      <div class="result-wrap">
        <div class="result-badge ${hit ? 'hit' : 'miss'}">${this.aim === 'baseline' ? (hit ? 'Held steady' : 'Drifted') : (hit ? 'Moved your way' : 'Moved against you')}</div>
        <div class="result-z">${(z >= 0 ? '+' : '') + z.toFixed(2)}<small>σ over ${this.acc.n} trials</small></div>
        <div class="result-rows">
          <div><span>Aim</span><b>${this.aim}</b></div>
          <div><span>One-tailed p (your aim)</span><b>${this.aim === 'baseline' ? '—' : p.toFixed(3)}</b></div>
          <div><span>Odds this run vs chance</span><b>${p < 0.5 ? '1 in ' + Math.round(1 / p) : '~even'}</b></div>
          <div><span>Unattended control</span><b>${(cz >= 0 ? '+' : '') + cz.toFixed(2)}σ</b></div>
        </div>
        <p class="result-verdict">${verdict}</p>
        <div class="result-controls">
          <button class="btn primary" id="againIntent">Run again</button>
          <button class="btn" id="doneIntent">See record</button>
        </div>
      </div>`;
    this.root.querySelector('#againIntent').addEventListener('click', () => this.renderSetup());
    this.root.querySelector('#doneIntent').addEventListener('click', () => this.renderSetup());
  }

  _sessionVerdict(p, hit, directional) {
    if (this.aim === 'baseline') {
      return hit
        ? 'You aimed at nothing and the stream stayed near the center — exactly what fair randomness does.'
        : 'Even with no intention the stream wandered a little. That wandering is the baseline you are comparing your aimed runs against.';
    }
    if (!hit) return 'The stream went the other way. Single runs scatter widely; what counts is the pooled trend across many sessions, shown on the setup screen.';
    if (p < 0.01) return `A strong run in your aimed direction (about 1 in ${Math.round(1 / p)}). Exciting — but a result this strong happens by chance roughly that often too. Your lifetime pool is the real test.`;
    if (p < 0.05) return `A modest lean your way (p ≈ ${p.toFixed(3)}). Encouraging, yet well within chance for a single run. Keep adding sessions.`;
    return 'It nudged your way, but not beyond ordinary chance. That is the honest, expected result for almost every single run.';
  }

  destroy() { clearInterval(this.timer); }
}
