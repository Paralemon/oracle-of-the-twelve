# Research notes — the RNG-anomaly / "consciousness field" field

Background distilled from a multi-source sweep (with adversarial fact-checking)
of the parapsychological RNG literature, to make the app methodologically
faithful **and** honest. Confidence and primary sources noted throughout.

## 1. The Global Consciousness Project (GCP / "the EGGs")

Roger D. Nelson's project (Princeton/PEAR lineage), running ~Aug 1998 – Dec 2015.

- **Network:** ~65–70 hardware RNG nodes ("eggs," from *electrogaiagram*) on all
  inhabited continents. Three device families (PEAR REG, Mindsong MicroREG, Orion
  RNG) using electronic/Zener-diode **quantum/thermal noise**, XOR-debiased.
- **Trial:** each egg reports, once per second (1 Hz), **the sum of 200 bits**.
  Null = Binomial(200, 0.5): mean 100, variance 50, SD ≈ 7.071 → z-score.
- **Primary statistic — network variance ("netvar"):** per second, combine eggs'
  z's into Stouffer Z = Σz/√N, **square it** (χ², 1 df), sum over the event
  window. This captures **between-egg correlation** — independent eggs moving
  *together* — not one device's spread. (Recipe #1.)
- **Formal Hypothesis Registry:** each "global event" got a locked spec
  (description, begin/end UTC, resolution, recipe, statistic) entered **before**
  touching the archive; windows may not overlap.
- **Headline result:** ~500 pre-registered events → cumulative Stouffer Z ≈
  **7.31** (~1-in-a-trillion), but a *tiny* per-event effect (~⅓ SD); the
  significance is purely from accumulation.
- **Signature visual:** cumulative-deviation random walk vs a **parabolic
  p = 0.05 envelope** (width ∝ √time). The public **"GCP Dot"** (gcpdot.com) maps
  per-second squared Stouffer Z to a dot's colour/size — red = high variance,
  blue = expected — but is explicitly *"not suitable for scientific
  interpretation"* in real time.

Sources: global-mind.org (recipe.html, science2.html, event-based.html,
results.html), noosphere.princeton.edu, psi-encyclopedia.spr.ac.uk, gcpdot.com,
en.wikipedia.org/wiki/Global_Consciousness_Project, gcp2.net / rng.observer.

## 2. PEAR (Princeton Engineering Anomalies Research)

Jahn & Dunne, micro-PK / mind–machine interaction with random event generators.

- **Tripolar protocol:** operator pre-commits to **HIGH / LOW / BASELINE** intention;
  trials in runs/series; same 200-bits-per-trial benchmark (mean 100, SD ≈ 7).
- **Effect sizes are tiny** (benchmark Z ≈ 3.99, p ≈ 7e-5 over the whole corpus;
  a per-trial shift on the order of 1e-4). A single session has essentially no
  power to detect it — the claim only ever lived in the pooled long run.
- **Replication:** PEAR's own three-lab consortium replication **failed** to
  reproduce the original effect.

Sources: psi-encyclopedia.spr.ac.uk/articles/princeton-engineering-anomalies-research-pear.

## 3. Existing pocket / consumer implementations

- **GCP Dot app / gcpdot.com** — the colored dot driven by live network variance
  (community Python mirror: `xraymemory/global_consciousness_dot`, exposing
  `gcp_index` 0–1, color, timestamp; scrapes the Dot — no official JSON API).
- **Randonautica** — intention + quantum-RNG (ANU) "attractor / void" location
  generator; the closest mass-market "intention + randomness" product (and a
  cautionary tale in framing).
- **Psyleron** — REG-1 hardware, Mind Lamp, FieldREG software (PEAR successor hw).
- **True/quantum RNG APIs:** `random.org` (keyed JSON-RPC), ANU QRNG
  (`api.quantumnumbers.anu.edu.au`, keyed), NIST/CURBy randomness beacon (free
  but one shared value per minute — unsuitable as a per-user stream).

## 4. Entropy: CSPRNG vs physical RNG

- `crypto.getRandomValues` is a **CSPRNG** seeded from OS hardware entropy —
  unbiased and unpredictable in practice, but deterministic given its seed. Use
  it (NOT `Math.random`, which is a predictable xorshift128+). Popcount of raw
  bits is unbiased; avoid modulo.
- Parapsychology purists insist on **physical** generators (quantum tunnelling /
  thermal noise / radioactive decay), arguing a deterministic stream has no
  physical indeterminacy for a "mind" to act on. The app honours this with an
  optional quantum source and is explicit about which source produced each trial.

## 5. The skeptical consensus (why the app must stay honest)

The mainstream assessment is **skeptical**, and the app's framing reflects it:

- **Selection / windowing sensitivity.** May & Spottiswoode's reanalysis found
  the GCP 9/11 result depended on the chosen window; ~50% of intervals will cross
  p = 0.05 *somewhere* by chance (law of iterated logarithm).
- **Meta-analysis.** Bösch, Steinkamp & Boller (2006, *Psychological Bulletin*)
  found the RNG-PK pattern consistent with **small-study / publication bias**, not
  a real effect.
- **Insider critique.** Peter Bancel (a GCP analyst) concluded the robust 7σ is
  best explained as a **goal-oriented experimenter effect** tied to whoever sets
  the test parameters — not a global-consciousness field.
- **No mechanism**, extraordinary-claims prior, and the look-elsewhere effect: a
  naïve "flag unlikely runs" detector **will** surface chance fluctuations as if
  meaningful. The honest fixes: pre-registration, fixed N, always show the
  control/null and the denominator, correct for multiple looks, and reserve any
  "anomaly" for genuinely rare crossings.

## 6. How these map into the app

| Research finding | App feature |
|---|---|
| 200-bit 1 Hz trial, z-score | `stats.js` trial model + field monitor cadence |
| Cumulative deviation + parabolic envelope | Field "Mean drift" walk |
| Netvar = GCP's real statistic | Field "Variance" track `Σ(z²−1)/√(2T)` |
| GCP Dot real-time caveat | "single ping means little" + false-alarm note |
| PEAR tripolar, pooled long run | Focus mode + lifetime record |
| Formal Hypothesis Registry | pre-committed intention; future cluster events |
| Control / show-the-null | the control-twin walk; control beside every result |
| Skeptical consensus | the Method page, stated plainly |
| Physical-RNG argument | optional Quantum source + honest source labelling |

*Two research sub-agents (PEAR-detail, existing-apps) hit a tooling retry cap;
their content is covered above from the GCP sweep, the audited-math agent, the
skeptic agent, and the synthesis. The full machine output is archived in the
session's task transcript.*
