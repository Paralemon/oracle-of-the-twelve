// stats.js — the honest math behind the Synchronicity Detector.
//
// This replicates the core statistics of the Global Consciousness Project
// (Nelson et al.) and the PEAR REG experiments, scaled to a single pocket
// device. Everything here is plain, checkable arithmetic — no magic. The whole
// point of the app is that the *null hypothesis* (pure chance) is modelled
// exactly, so any "anomaly" is measured against what randomness alone predicts.
//
// THE TRIAL MODEL (GCP convention)
//   A trial = the sum of N independent random bits (GCP uses N = 200).
//   Under the null, that sum is Binomial(N, 0.5):
//       mean   mu    = N * 0.5            (= 100 for N = 200)
//       var    sigma^2 = N * 0.25         (=  50 for N = 200)
//       sd     sigma = sqrt(N)/2          (~  7.0710678 for N = 200)
//   The per-trial z-score normalises that:  z = (sum - mu) / sigma
//   so a stream of "fair" trials yields z ~ Normal(0, 1).
//
// Strong-emotion / "psi" hypotheses (which this app neither proves nor
// assumes) predict tiny departures from that Normal(0,1) baseline. We make the
// baseline visible and let the user judge.

export const DEFAULT_BITS = 200;

export function trialMean(bits = DEFAULT_BITS) { return bits * 0.5; }
export function trialVar(bits = DEFAULT_BITS) { return bits * 0.25; }
export function trialSd(bits = DEFAULT_BITS) { return Math.sqrt(bits) / 2; }

// z-score of one trial (sum of `bits` ones).
export function trialZ(sum, bits = DEFAULT_BITS) {
  return (sum - trialMean(bits)) / trialSd(bits);
}

// ---------------------------------------------------------------------------
// Normal distribution — needed to turn a z-score into a p-value.
// erf via Abramowitz & Stegun 7.1.26 (max abs error ~1.5e-7). Plenty for us.
// ---------------------------------------------------------------------------
export function erf(x) {
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return sign * y;
}

// P(Z <= z) for standard normal.
export function normalCdf(z) {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

// Two-tailed p-value: probability of a |Z| at least this large by chance.
// This is the honest "how surprising is it?" number.
export function pTwoTailed(z) {
  return 2 * (1 - normalCdf(Math.abs(z)));
}

// One-tailed p-value in the direction of z's sign (used for intention sessions
// where the user pre-commits to HI or LO).
export function pOneTailed(z) {
  return 1 - normalCdf(z); // small when z is large & positive
}

// Inverse normal CDF (Acklam's algorithm) — turns a target p into a z*
// threshold for drawing significance envelopes. Good to ~1.1e-9.
export function normalInv(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const pl = 0.02425, ph = 1 - pl;
  let q, r;
  if (p < pl) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= ph) {
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

// ---------------------------------------------------------------------------
// Chi-square upper-tail (the "device variance" test, GCP-style) — measures
// whether the *spread* of trials is anomalous, not just the mean drift.
// Implemented via the regularised incomplete gamma Q (Numerical Recipes).
// ---------------------------------------------------------------------------
function gammln(xx) {
  const cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = xx, y = xx, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) { y += 1; ser += cof[j] / y; }
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}
function gserP(a, x) { // lower regularised gamma via series
  if (x <= 0) return 0;
  let ap = a, sum = 1 / a, del = sum;
  for (let n = 0; n < 200; n++) {
    ap += 1; del *= x / ap; sum += del;
    if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
  }
  return sum * Math.exp(-x + a * Math.log(x) - gammln(a));
}
function gcfQ(a, x) { // upper regularised gamma via continued fraction
  const FPMIN = 1e-300;
  let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2; d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return Math.exp(-x + a * Math.log(x) - gammln(a)) * h;
}
// Upper-tail probability of a chi-square statistic with `df` degrees of freedom.
export function chiSquareP(stat, df) {
  if (stat <= 0) return 1;
  const a = df / 2, x = stat / 2;
  return x < a + 1 ? 1 - gserP(a, x) : gcfQ(a, x);
}

// ---------------------------------------------------------------------------
// Accumulator — the running state of a stream of trials. This is the GCP "egg"
// in your pocket: it tracks the cumulative deviation random walk and the
// combined-significance statistics.
// ---------------------------------------------------------------------------
export class Accumulator {
  constructor(bits = DEFAULT_BITS) {
    this.bits = bits;
    this.sd = trialSd(bits);
    this.reset();
  }
  reset() {
    this.n = 0;          // trials seen
    this.cumDev = 0;     // running sum of (sum - mu)  -> the random walk
    this.sumZ = 0;       // sum of z       -> Stouffer combination
    this.sumZ2 = 0;      // sum of z^2     -> chi-square / device variance
    this.peakAbsZ = 0;   // most extreme single-trial z (for the journal)
  }
  // Feed one trial (the raw count of 1-bits).
  push(sum) {
    const z = (sum - trialMean(this.bits)) / this.sd;
    this.n += 1;
    this.cumDev += sum - trialMean(this.bits);
    this.sumZ += z;
    this.sumZ2 += z * z;
    if (Math.abs(z) > Math.abs(this.peakAbsZ)) this.peakAbsZ = z;
    return z;
  }
  // Stouffer Z: combines all trials into one z. = cumDev / (sigma * sqrt(n)).
  // This is the headline "is the whole session drifting?" statistic.
  stoufferZ() { return this.n ? this.sumZ / Math.sqrt(this.n) : 0; }
  // Two-tailed p for the whole session.
  sessionP() { return pTwoTailed(this.stoufferZ()); }
  // Device variance: sum of z^2 ~ chi-square(n). Upper tail = "too spread out",
  // a separate kind of anomaly from mean drift.
  chiSquare() { return this.sumZ2; }
  varianceP() { return this.n ? chiSquareP(this.sumZ2, this.n) : 1; }

  // --- Variance / netvar walk (GCP's actual headline statistic) -----------
  // V_T = Σ(z² − 1) is a random walk that drifts up when the stream is OVER-
  // dispersed (too volatile) and down when UNDER-dispersed (too orderly). Each
  // step has mean 0 and variance 2, so its envelope grows as √(2·n). This is a
  // different axis of "anomaly" from the mean drift above — GCP found its events
  // mainly in this measure (excess inter-egg correlation), not in mean shift.
  varDev() { return this.sumZ2 - this.n; }                  // the walk value V_T
  varZ() { return this.n ? (this.sumZ2 - this.n) / Math.sqrt(2 * this.n) : 0; }
  varSessionP() { return pTwoTailed(this.varZ()); }
  varEnvelope(alpha = 0.05) { return normalInv(1 - alpha / 2) * Math.sqrt(2 * this.n); }
  // The significance envelope value (in cumulative-deviation units) at the
  // current trial count, for a given two-tailed alpha. The walk staying inside
  // ±envelope is "as expected"; poking outside is the visual "anomaly".
  envelope(alpha = 0.05) {
    const zStar = normalInv(1 - alpha / 2);
    return zStar * this.sd * Math.sqrt(this.n);
  }
}

// ---------------------------------------------------------------------------
// Sliding-window detector — the "spook alarm". Watches the most recent W trials
// and fires when their combined z crosses a threshold. Honest about its own
// false-alarm rate (see expectedFalseAlarmInterval).
// ---------------------------------------------------------------------------
export class WindowDetector {
  constructor({ window = 60, alpha = 0.001, bits = DEFAULT_BITS } = {}) {
    this.W = window;
    this.alpha = alpha;
    this.bits = bits;
    this.sd = trialSd(bits);
    this.zStar = normalInv(1 - alpha / 2); // two-tailed threshold
    this.buf = [];      // recent (sum - mu) deviations
    this.fills = 0;     // trials seen total (for non-overlapping test gating)
  }
  // Returns { z, p, fired, full } for the current window after pushing a trial.
  push(sum) {
    this.buf.push(sum - trialMean(this.bits));
    if (this.buf.length > this.W) this.buf.shift();
    this.fills += 1;
    const full = this.buf.length >= this.W;
    let dev = 0;
    for (const d of this.buf) dev += d;
    // windowed Stouffer Z = cumDev_window / (sigma * sqrt(W_effective))
    const k = this.buf.length;
    const z = dev / (this.sd * Math.sqrt(k));
    const p = pTwoTailed(z);
    const fired = full && Math.abs(z) >= this.zStar;
    return { z, p, fired, full, window: k };
  }
  reset() { this.buf = []; this.fills = 0; }
  // HONESTY: how often a *full* non-overlapping window would cross the
  // threshold by pure chance, expressed as trials-between-false-alarms.
  // At alpha and window W, a fresh window appears every W trials, and each has
  // probability alpha of firing -> expected interval ~ W / alpha trials.
  expectedFalseAlarmInterval() { return this.W / this.alpha; }
}

// Format a p-value as "1 in N" odds, the way GCP reports headline results.
export function oddsAgainst(p) {
  if (p <= 0) return Infinity;
  return 1 / p;
}
