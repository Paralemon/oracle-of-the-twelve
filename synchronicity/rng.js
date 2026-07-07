// rng.js — the entropy sources. This is the heart of the "real random numbers"
// claim, so the app is scrupulously honest about WHAT each source is.
//
//   LOCAL  — crypto.getRandomValues(). A cryptographically secure PRNG seeded
//            from the OS entropy pool. Statistically excellent and unbiased,
//            but DETERMINISTIC given its seed. GCP/PEAR purists argue a physical
//            (quantum/thermal) process is required for any "mind affects matter"
//            claim, because a deterministic stream has no physical indeterminacy
//            to influence. We surface that caveat in the UI rather than hide it.
//
//   QUANTUM — true physical randomness fetched from a quantum RNG service via
//            our serverless proxy (/api/qrng). Buffered ahead of time; if the
//            network is unavailable we transparently fall back to LOCAL and flag
//            it, so the displayed source is always truthful.
//
// A "trial" is the count of 1-bits among `bits` fresh random bits (GCP uses
// 200). Under pure chance that count is Binomial(bits, 0.5).

// popcount lookup for a byte.
const POP = new Uint8Array(256);
for (let i = 0; i < 256; i++) POP[i] = (i & 1) + POP[i >> 1];

function popcountBits(bytes, bits) {
  let ones = 0;
  const fullBytes = bits >> 3;
  for (let i = 0; i < fullBytes; i++) ones += POP[bytes[i]];
  const rem = bits & 7;
  if (rem) ones += POP[bytes[fullBytes] & ((1 << rem) - 1)];
  return ones;
}

// --- LOCAL source -------------------------------------------------------
function localBytes(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

// --- QUANTUM source -----------------------------------------------------
// Keeps a forward buffer of physical-entropy bytes so the per-trial call can
// stay synchronous. Refills in the background; on failure, marks itself stale.
class QuantumPool {
  constructor({ endpoint = '/api/qrng', chunk = 1024, lowWater = 256 } = {}) {
    this.endpoint = endpoint;
    this.chunk = chunk;
    this.lowWater = lowWater;
    this.buf = [];        // queue of bytes (numbers 0..255)
    this.refilling = false;
    this.healthy = false; // has a real fetch ever succeeded?
    this.lastError = null;
  }
  available() { return this.buf.length; }
  async refill() {
    if (this.refilling) return;
    this.refilling = true;
    try {
      const res = await fetch(`${this.endpoint}?n=${this.chunk}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`qrng ${res.status}`);
      const data = await res.json();
      const arr = data.data || data.bytes || [];
      if (!arr.length) throw new Error('qrng empty');
      for (const v of arr) this.buf.push(v & 255);
      this.healthy = true;
      this.lastError = null;
    } catch (e) {
      this.healthy = false;
      this.lastError = e.message || String(e);
    } finally {
      this.refilling = false;
    }
  }
  // Returns n physical bytes, or null if the buffer can't satisfy it (caller
  // then falls back to local). Kicks a background refill near the low-water mark.
  take(n) {
    if (this.buf.length < this.lowWater && !this.refilling) this.refill();
    if (this.buf.length < n) return null;
    return this.buf.splice(0, n);
  }
}

// --- Public RNG facade --------------------------------------------------
// One instance per logical stream. The Field monitor uses two (live + control)
// so they consume independent entropy.
export class RNG {
  constructor({ source = 'local', bits = 200, quantumPool = null } = {}) {
    this.source = source;       // requested source
    this.bits = bits;
    this.quantumPool = quantumPool;
    this.lastActual = source;   // what the LAST trial actually used
    this.fellBack = false;      // true if quantum was requested but local served
  }

  bytesNeeded() { return Math.ceil(this.bits / 8); }

  // One trial: count of 1-bits among `bits` fresh bits. Always returns a number.
  trial() {
    const need = this.bytesNeeded();
    if (this.source === 'quantum' && this.quantumPool) {
      const q = this.quantumPool.take(need);
      if (q) {
        this.lastActual = 'quantum';
        this.fellBack = false;
        return popcountBits(q, this.bits);
      }
      // buffer not ready -> honest fallback
      this.lastActual = 'local';
      this.fellBack = true;
      return popcountBits(localBytes(need), this.bits);
    }
    this.lastActual = 'local';
    this.fellBack = false;
    return popcountBits(localBytes(need), this.bits);
  }
}

// Shared quantum pool (one network buffer feeds all streams).
let _pool = null;
export function quantumPool() {
  if (!_pool) _pool = new QuantumPool();
  return _pool;
}

// Quick health probe for the settings UI: does the quantum proxy respond?
export async function probeQuantum() {
  const pool = quantumPool();
  await pool.refill();
  return { healthy: pool.healthy, error: pool.lastError, buffered: pool.available() };
}
