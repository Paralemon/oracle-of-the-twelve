// store.js — tiny namespaced localStorage layer. All persistence (settings,
// journal entries, the running session) flows through here so a single key
// prefix keeps the Synchronicity Detector from colliding with anything else.

const PREFIX = 'sync.';

export function get(key, fallback = null) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

export function set(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; }
  catch { return false; } // private mode / quota — fail soft
}

export function remove(key) {
  try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
}

// Settings convenience with defaults in one place.
const SETTINGS_DEFAULTS = {
  muted: false,
  source: 'local',     // 'local' (CSPRNG) | 'quantum' (physical, via proxy)
  rateHz: 1,           // trials per second (GCP samples at 1 Hz)
  bits: 200,           // bits per trial (GCP convention)
  alpha: 0.001,        // alarm threshold for the window detector
  showControl: true,   // draw the control-twin walk (honesty feature)
  onboarded: false,
};

export function getSettings() {
  return { ...SETTINGS_DEFAULTS, ...(get('settings', {}) || {}) };
}
export function setSettings(patch) {
  const next = { ...getSettings(), ...patch };
  set('settings', next);
  return next;
}

// Journal — an append-only list of synchronicity / anomaly entries.
export function getJournal() { return get('journal', []) || []; }
export function addJournalEntry(entry) {
  const list = getJournal();
  list.unshift(entry); // newest first
  set('journal', list.slice(0, 500)); // cap
  return entry;
}
export function updateJournalEntry(id, patch) {
  const list = getJournal();
  const i = list.findIndex((e) => e.id === id);
  if (i >= 0) { list[i] = { ...list[i], ...patch }; set('journal', list); }
  return list[i];
}
export function deleteJournalEntry(id) {
  set('journal', getJournal().filter((e) => e.id !== id));
}

// Monotonic-ish id without Math.random collisions in a tight loop.
let _seq = 0;
export function newId() {
  _seq = (_seq + 1) % 100000;
  return `${Date.now().toString(36)}-${_seq.toString(36)}`;
}
