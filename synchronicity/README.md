# Synchronicity Detector

A pocket-size **random-event detector** in the tradition of Roger D. Nelson's
**Global Consciousness Project** (the worldwide network of hardware RNGs — the
"eggs") and the earlier **PEAR** lab at Princeton. It watches a true-random
stream for anomalies and lets you test, honestly, whether focused attention or
strong emotion seems to nudge it — while keeping the **null hypothesis (pure
chance) in view at all times**, so you can tell a real surprise from the ordinary
churn of randomness.

It is a contemplative instrument and a statistics-literacy toy — **not** proof of
anything. Its quiet trick is showing you how much "meaning" pure randomness can
seem to offer, and giving you the tools to check.

> ▶ Open `index.html` (served over HTTP). Installable as a PWA; works fully
> offline. Built to slot beside the Oracle of the Twelve — same vanilla-JS,
> offline-first idiom, same dark/gold palette.

## The three modes

- **Field** — the ambient monitor. Each second it draws a 200-bit trial and
  plots the **cumulative-deviation random walk** against GCP-style significance
  envelopes (p .05 / .01 / .001). A faint **control twin** walk runs beside it
  from independent entropy nothing is attending to — your honest baseline. Two
  tracks via the toggle:
  - **Mean drift** — is the stream leaning toward 1s or 0s? (the PEAR statistic)
  - **Variance** — is it too volatile or too orderly? `Z_var = Σ(z²−1)/√(2T)`
    (GCP's *actual* headline statistic, network variance).
  A soft alarm fires only on a rare window crossing (p < .001), and the screen
  tells you the expected false-alarm rate so a single ping is never oversold.

- **Focus** — a PEAR-style **intention session**. You pre-commit to HIGH / LOW /
  BASELINE *before any bit is drawn* (no post-hoc direction-picking), run a fixed
  number of trials (no optional stopping), then get an honest single-session
  verdict with the unattended control shown beside it. Your **lifetime record**
  is the real test — single runs are noise.

- **Journal** — anomalies and notable intention runs are logged automatically;
  you note what was happening. Over time this is the honest test of the premise:
  do the pings line up with anything real, or scatter the way chance predicts?

The **Method** tab explains all the math and states the skeptical scientific
consensus plainly.

## The math (verified)

```
trial   S ~ Binomial(200, 0.5)   μ=100   σ=√200/2 ≈ 7.0710678
z       = (S − 100) / σ
walk    C_T = Σ(S − 100)          envelope = ±z*·σ·√T
Stouffer Z = ΣZ / √n = C_T/(σ√n)   p = 2·(1 − Φ(|Z|))
netvar  V_T = Σ(z² − 1)           Z_var = V_T/√(2T)   envelope = ±z*·√(2T)
```

`stats.js` implements Φ via an Abramowitz–Stegun erf approximation (max abs
error ≈ 1.4e-7), inverse-normal via Acklam, and a chi-square upper tail via the
regularised incomplete gamma. All constants were cross-checked numerically
(critical z's and χ² critical values exact to 4+ digits) and independently
audited.

## Entropy

- **Local (default):** `crypto.getRandomValues` — a CSPRNG seeded from OS
  hardware entropy. Statistically excellent and unbiased, but *deterministic
  given its seed*. The app says so plainly: GCP/PEAR purists argue a **physical**
  generator is required for any "mind affects matter" claim.
- **Quantum (optional):** true physical randomness via `/api/qrng` (see below).
  Buffered ahead; if the network is down it transparently falls back to local
  **and tells you**. The displayed source is always truthful.

## Deploy

Static app — no build step. On Vercel it deploys with the rest of the repo and
is served at `/synchronicity/`. For the **Quantum** source, set ONE of these env
vars on the deployment (the key stays server-side):

```
RANDOM_ORG_KEY = <random.org API key>      # tried first
ANU_QRNG_KEY   = <api.quantumnumbers.anu.edu.au key>
```

Without a key the app is fully functional on local entropy; Quantum mode simply
reports unreachable and falls back.

## Local dev

```sh
python3 -m http.server 8137 --directory synchronicity   # then open :8137
```

(Already wired as the `synchronicity` config in `.claude/launch.json`.) The
`/api/qrng` proxy only runs under Vercel, so Quantum mode falls back to local
during plain static serving — which is the honest, intended behaviour.

## Honesty guardrails (non-negotiable)

- Pre-committed intention; fixed N (no optional stopping); no "best window" or
  re-roll.
- Every result shown beside a control / the null.
- The denominator (trials watched) is always visible.
- A single envelope touch is **expected** by the law of iterated logarithm — the
  app says so and reserves the alarm for rare crossings.
- The Method page states the skeptical consensus (May & Spottiswoode's 9/11
  reanalysis, Bösch et al. 2006, PEAR's failed three-lab replication, Bancel's
  goal-oriented-experimenter-effect conclusion).

## Files

- `index.html` — shell, styles, screens
- `app.js` — controller, tabs, settings, toasts, SW registration
- `stats.js` — the audited statistics engine
- `rng.js` — entropy sources (local CSPRNG + buffered quantum)
- `field.js` — the field monitor (cumulative-deviation walk + netvar track)
- `intention.js` — PEAR tripolar intention session + lifetime record
- `journal.js` — the synchronicity journal
- `method.js` — the honest explainer content
- `audio.js` — procedural WebAudio (tick / chime / reveal)
- `store.js` — localStorage layer
- `sw.js`, `manifest.webmanifest`, `icon-*.png` — PWA plumbing
- `../api/qrng.py` — serverless quantum-RNG proxy

## Roadmap

- **v2 — Cluster / Net mode:** each device is one egg publishing only its
  per-second `Z` to a relay; the server computes Stouffer Z / netvar across all
  reporting devices and warns when several go off together — with a
  pre-registered event window (a Formal-Hypothesis-Registry analog) so group
  flags can't be cherry-picked. Independent eggs *cannot* correlate by chance, so
  any honest group alarm must be locked to an event declared in advance.
- Calibration demo ("watch it flag noise"), lifetime regression-to-chance
  dashboard, optional serverless "ask the science" Q&A.
