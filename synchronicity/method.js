// method.js — the honest explainer. The whole credibility of this app rests on
// not overclaiming, so this screen explains exactly what is measured, what the
// numbers mean, and why a skeptic is (mostly) right. Returns an HTML string.

export function methodHTML(settings = {}) {
  const alpha = settings.alpha ?? 0.001;
  const rate = settings.rateHz ?? 1;
  const faMin = Math.round((60 / alpha / rate) / 60);
  return `
  <h2>What this is</h2>
  <p>A pocket version of the random-event detectors used in parapsychology — most famously Roger Nelson's <b>Global Consciousness Project</b> (the worldwide network of hardware random number generators, the "eggs") and the earlier <b>PEAR</b> lab at Princeton. The premise those projects explored: that focused attention or strong shared emotion might, very slightly, bias an otherwise random physical process.</p>
  <p>This app lets you watch such a stream in your hand. It takes the idea seriously enough to measure it properly — which means keeping the <b>null hypothesis (pure chance)</b> in view at all times, so you can tell a real surprise from the ordinary churn of randomness.</p>

  <h2>The trial</h2>
  <p>Every sample is one <b>trial</b>: the app draws 200 random bits and counts the 1s. Under pure chance that count follows a binomial distribution:</p>
  <div class="formula">mean  μ = 200 × 0.5 = 100
  sd    σ = √(200) / 2 ≈ 7.071
  z     = (count − μ) / σ</div>
  <p>A fair stream produces z-scores that hover around zero, like a coin that knows it's a coin.</p>

  <h2>The walk</h2>
  <p>The Field screen plots the <b>cumulative deviation</b> — the running total of (count − 100). Pure chance makes this wander like a drunkard's walk. The curved guide-lines are the significance envelopes:</p>
  <div class="formula">envelope(k) = z* · σ · √k
  z* = 1.96 (p .05) · 2.58 (p .01) · 3.29 (p .001)</div>
  <p>Chance keeps the walk inside the p&nbsp;.05 band ~95% of the time. Poking past a line is the visual "anomaly" — but remember a 1-in-20 event happens, on average, 1 time in 20.</p>

  <h2>Combining it all</h2>
  <p>The headline <b>Stouffer Z</b> folds every trial into a single score, and its two-tailed p-value is shown as "odds vs chance":</p>
  <div class="formula">Stouffer Z = Σz / √n = cumDev / (σ·√n)
  odds = 1 / p(|Z|)</div>

  <h2 class="caution">Why a single ping means little</h2>
  <p class="caution">The alarm watches a 60-trial window and fires at p &lt; ${alpha}. Even with a perfectly fair stream, a window that size crosses that line by chance roughly <b>once every ${faMin.toLocaleString()} minutes</b> of watching at the current rate. So one beep proves nothing. What would be interesting is a <i>persistent</i> drift, or pings that reliably coincide with real events in your life — which is what the Journal is for.</p>

  <h2 class="caution">The control twin</h2>
  <p class="caution">A faint second walk runs beside the live one, drawn from independent randomness that nothing is attending to. If attention truly moved the live stream, it should diverge from the control more than two random walks naturally do. Almost always, it won't — and seeing that for yourself is the point.</p>

  <h2 class="caution">Local vs. quantum randomness</h2>
  <p class="caution">By default the bits come from your device's cryptographic RNG (<code>crypto.getRandomValues</code>). It is statistically excellent but <b>deterministic given its seed</b> — there is no physical indeterminacy for a "mind" to act on, which is exactly why GCP/PEAR insisted on <b>physical</b> generators (quantum tunnelling, thermal noise). Switch to the Quantum source in Settings to feed the detector true physical randomness. The app always tells you which source actually produced each trial.</p>

  <h2>The honest verdict from science</h2>
  <p>Mainstream assessment is skeptical. The strongest GCP and PEAR results are tiny, and critics (e.g. May &amp; Spottiswoode's reanalyses; the Bösch, Steinkamp &amp; Boller 2006 meta-analysis) attribute much of the signal to analysis choices, event selection, and small-study bias rather than a real effect. No accepted physical mechanism exists. Treat this app as an instrument for <b>curiosity and self-honesty</b>, not proof of anything. Its real trick is showing you, vividly, how much "meaning" pure randomness can seem to offer — and letting you test whether there's anything more.</p>

  <h2>Sources</h2>
  <ul class="ref">
    <li>Global Consciousness Project — <a href="https://global-mind.org" target="_blank" rel="noopener">global-mind.org</a> / noosphere.princeton.edu</li>
    <li>R. D. Nelson &amp; collaborators, network-variance methodology &amp; the formal event registry</li>
    <li>Jahn &amp; Dunne, PEAR — REG / micro-PK experiments and the tripolar protocol</li>
    <li>Bösch, Steinkamp &amp; Boller (2006), "Examining Psychokinesis," <i>Psychological Bulletin</i></li>
    <li>May &amp; Spottiswoode — critical reanalyses of GCP event data</li>
  </ul>
  <p class="ref">Built in the same spirit as a Geiger counter for coincidence: it clicks, you decide what it means.</p>
  `;
}
