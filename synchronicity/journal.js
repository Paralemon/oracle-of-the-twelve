// journal.js — the synchronicity log. Anomalies from the field monitor and
// notable intention runs are recorded here automatically; you write down what
// was happening when the needle jumped. Over time this is the honest test of
// the premise: do the pings actually line up with anything real in your life,
// or are they scattered at random the way pure chance predicts?

import * as store from './store.js';

const KIND_ICON = { anomaly: '◈', intention: '✦', note: '✎' };

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
function stamp(ts) {
  try { return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

export class Journal {
  constructor({ root }) {
    this.root = root;
    this.render();
  }

  // Called by the field monitor when the alarm fires.
  recordAnomaly(a) {
    const entry = {
      id: store.newId(), at: a.at || Date.now(), kind: 'anomaly',
      title: `Field anomaly — ${(a.z >= 0 ? '+' : '') + a.z.toFixed(1)}σ window`,
      z: a.z, p: a.p, n: a.n, source: a.source, note: '',
    };
    store.addJournalEntry(entry);
    if (this.isMounted()) this.render();
    return entry;
  }

  isMounted() { return document.body.contains(this.root); }

  render() {
    const list = store.getJournal();
    this.root.innerHTML = `
      <div class="journal-wrap">
        <div class="journal-head">
          <span>${list.length} entr${list.length === 1 ? 'y' : 'ies'}</span>
          <button class="btn small" id="jAdd">+ Note</button>
        </div>
        <div class="journal-list" id="jList">
          ${list.length ? list.map((e) => this._card(e)).join('') : '<p class="journal-empty">Nothing logged yet. Begin a watch, or add a note when something synchronistic happens — then see whether the random field noticed too.</p>'}
        </div>
      </div>`;

    this.root.querySelector('#jAdd').addEventListener('click', () => this._addNote());
    this.root.querySelector('#jList').addEventListener('click', (e) => {
      const card = e.target.closest('.j-card'); if (!card) return;
      const id = card.dataset.id;
      if (e.target.closest('.j-del')) { store.deleteJournalEntry(id); this.render(); return; }
      if (e.target.closest('.j-edit') || e.target.closest('.j-note')) this._editNote(id);
    });
  }

  _card(e) {
    const odds = e.p != null && e.p < 1 ? `1 in ${Math.round(1 / e.p).toLocaleString()}` : '';
    const meta = [];
    if (e.z != null) meta.push(`${(e.z >= 0 ? '+' : '') + e.z.toFixed(2)}σ`);
    if (odds) meta.push(odds);
    if (e.source) meta.push(e.source);
    return `
      <div class="j-card ${e.kind}" data-id="${e.id}">
        <div class="j-top">
          <span class="j-ico">${KIND_ICON[e.kind] || '•'}</span>
          <span class="j-title">${this._esc(e.title)}</span>
          <button class="j-del" aria-label="delete">✕</button>
        </div>
        <div class="j-meta">${this._esc(stamp(e.at))} · ${timeAgo(e.at)}${meta.length ? ' · ' + meta.join(' · ') : ''}</div>
        <div class="j-note ${e.note ? '' : 'empty'}">${e.note ? this._esc(e.note) : 'Tap to note what was happening…'}</div>
      </div>`;
  }

  _addNote() {
    const title = prompt('A synchronicity, a feeling, an event — what happened?');
    if (title == null || !title.trim()) return;
    store.addJournalEntry({ id: store.newId(), at: Date.now(), kind: 'note', title: title.trim(), note: '' });
    this.render();
  }

  _editNote(id) {
    const list = store.getJournal();
    const e = list.find((x) => x.id === id); if (!e) return;
    const note = prompt('What was happening around this moment?', e.note || '');
    if (note == null) return;
    store.updateJournalEntry(id, { note: note.trim() });
    this.render();
  }

  _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
}
