// app.js — controller. Wires the four screens, keeps the field watch running in
// the background while you move between tabs, and owns settings + chrome.

import * as store from './store.js';
import * as audio from './audio.js';
import { FieldMonitor } from './field.js';
import { IntentionSession } from './intention.js';
import { Journal } from './journal.js';
import { probeQuantum } from './rng.js';
import { methodHTML } from './method.js';

const settings = store.getSettings();
audio.setMuted(settings.muted);
audio.setTick(!!settings.tick);

const els = {
  field: document.getElementById('screen-field'),
  intent: document.getElementById('screen-intent'),
  journal: document.getElementById('screen-journal'),
  method: document.getElementById('screen-method'),
  tabs: document.querySelectorAll('.tab'),
  screens: document.querySelectorAll('.screen'),
  mute: document.getElementById('muteBtn'),
  gear: document.getElementById('gearBtn'),
  sheetBack: document.getElementById('sheetBack'),
  sheet: document.getElementById('sheet'),
  toast: document.getElementById('toast'),
};

// ---- toast -----------------------------------------------------------------
let toastTimer = null;
function toast(msg, ms = 4200) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

// ---- screens ---------------------------------------------------------------
const journal = new Journal({ root: els.journal });

const field = new FieldMonitor({
  root: els.field,
  settings,
  onAnomaly: (a) => {
    journal.recordAnomaly(a);
    audio.buzz([20, 40, 20]);
    if (current !== 'field') {
      toast(`◈ Field anomaly: ${(a.z >= 0 ? '+' : '') + a.z.toFixed(1)}σ — logged. What's happening right now?`);
    } else {
      toast(`◈ Anomaly logged — note what's happening in the Journal.`);
    }
  },
});

const intention = new IntentionSession({
  root: els.intent,
  settings,
  onLogged: () => { if (current === 'journal') journal.render(); },
});

els.method.innerHTML = methodHTML(settings);
els.method.classList.add('method');

// ---- tabs ------------------------------------------------------------------
let current = 'field';
function show(name) {
  current = name;
  els.tabs.forEach((t) => t.classList.toggle('active', t.dataset.screen === name));
  els.screens.forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  if (name === 'field') field._sizeCanvas(), field._render();
  if (name === 'journal') journal.render();
  if (name === 'method') els.method.innerHTML = methodHTML(store.getSettings()), els.method.classList.add('method');
}
els.tabs.forEach((t) => t.addEventListener('click', () => { audio.arm(); show(t.dataset.screen); }));

// ---- mute ------------------------------------------------------------------
function syncMute() {
  els.mute.classList.toggle('on', audio.isMuted());
  els.mute.textContent = audio.isMuted() ? '♪̸' : '♪';
}
els.mute.addEventListener('click', () => {
  const m = !audio.isMuted();
  audio.setMuted(m); store.setSettings({ muted: m }); syncMute();
  if (!m) audio.arm();
});
syncMute();

// ---- settings sheet --------------------------------------------------------
function openSheet() {
  const s = store.getSettings();
  els.sheet.innerHTML = `
    <h3>Settings</h3>
    <div class="set-row">
      <div><div class="lab">Entropy source</div>
        <div class="sub">Local is a CSPRNG (deterministic given its seed). Quantum draws true physical randomness over the network — the source purists consider necessary for any "mind affects matter" claim.</div></div>
      <div class="seg" id="segSource">
        <button data-v="local" class="${s.source === 'local' ? 'on' : ''}">Local</button>
        <button data-v="quantum" class="${s.source === 'quantum' ? 'on' : ''}">Quantum</button>
      </div>
    </div>
    <div class="probe-note" id="probeNote"></div>
    <div class="set-row">
      <div><div class="lab">Show control twin</div>
        <div class="sub">A second, unattended random walk drawn beside the live one — your honest baseline.</div></div>
      <div class="toggle ${s.showControl ? 'on' : ''}" id="tgControl"></div>
    </div>
    <div class="set-row">
      <div><div class="lab">Per-trial tick</div>
        <div class="sub">A faint pulse each trial — the geiger-counter feel.</div></div>
      <div class="toggle ${s.tick ? 'on' : ''}" id="tgTick"></div>
    </div>
    <div class="set-row">
      <div><div class="lab">Sample rate</div>
        <div class="sub">Trials per second. GCP samples at 1 Hz.</div></div>
      <div class="seg" id="segRate">
        ${[1, 2, 5].map((r) => `<button data-v="${r}" class="${s.rateHz === r ? 'on' : ''}">${r}/s</button>`).join('')}
      </div>
    </div>
    <div class="set-row" style="border:none">
      <div><div class="lab">Reset field watch</div>
        <div class="sub">Clears the current cumulative walk. Journal is kept.</div></div>
      <button class="btn small" id="resetField">Reset</button>
    </div>
    <button class="btn big" id="closeSheet" style="margin-top:14px">Done</button>`;

  els.sheetBack.classList.add('open');

  els.sheet.querySelector('#segSource').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const v = b.dataset.v;
    store.setSettings({ source: v }); settings.source = v;
    els.sheet.querySelectorAll('#segSource button').forEach((x) => x.classList.toggle('on', x === b));
    // live streams pick up the new source on their next (re)build
    field.rngLive = null;
    if (v === 'quantum') {
      const note = els.sheet.querySelector('#probeNote');
      note.textContent = 'Probing quantum source…';
      const r = await probeQuantum();
      note.textContent = r.healthy
        ? `Quantum source online — ${r.buffered} bytes buffered.`
        : `Quantum source unreachable (${r.error || 'offline'}). Will fall back to local and say so.`;
    } else {
      els.sheet.querySelector('#probeNote').textContent = '';
    }
  });
  els.sheet.querySelector('#segRate').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const v = +b.dataset.v; store.setSettings({ rateHz: v }); settings.rateHz = v;
    els.sheet.querySelectorAll('#segRate button').forEach((x) => x.classList.toggle('on', x === b));
    if (field.running) { field.pause(); field.start(); }
  });
  const tgControl = els.sheet.querySelector('#tgControl');
  tgControl.addEventListener('click', () => {
    const on = !tgControl.classList.contains('on');
    tgControl.classList.toggle('on', on); store.setSettings({ showControl: on }); settings.showControl = on; field._render();
  });
  const tgTick = els.sheet.querySelector('#tgTick');
  tgTick.addEventListener('click', () => {
    const on = !tgTick.classList.contains('on');
    tgTick.classList.toggle('on', on); store.setSettings({ tick: on }); audio.setTick(on);
  });
  els.sheet.querySelector('#resetField').addEventListener('click', () => { field.reset(); toast('Field watch reset.'); });
  els.sheet.querySelector('#closeSheet').addEventListener('click', closeSheet);
}
function closeSheet() { els.sheetBack.classList.remove('open'); }
els.gear.addEventListener('click', () => { audio.arm(); openSheet(); });
els.sheetBack.addEventListener('click', (e) => { if (e.target === els.sheetBack) closeSheet(); });

// keep field canvas crisp on rotation / resize
window.addEventListener('resize', () => { if (current === 'field') { field._sizeCanvas(); field._render(); } });

// persist the field on background/exit
document.addEventListener('visibilitychange', () => { if (document.hidden) field._persist(); });
window.addEventListener('pagehide', () => field._persist());

// ---- service worker --------------------------------------------------------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
