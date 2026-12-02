import type { RamanujanPeriod, RamanujanResults, RamanujanWindowRow } from '../../shared/types.ts';

/**
 * Computes greatest common divisor of two positive integers.
 */
export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

/**
 * Computes Euler's totient function phi(q): count of integers 1 <= k <= q coprime to q.
 */
export function eulerTotient(q: number): number {
  if (q <= 0) return 0;
  let result = q;
  let n = q;
  for (let p = 2; p * p <= n; p++) {
    if (n % p === 0) {
      while (n % p === 0) n = Math.floor(n / p);
      result -= Math.floor(result / p);
    }
  }
  if (n > 1) {
    result -= Math.floor(result / n);
  }
  return result;
}

/**
 * Exact Ramanujan sum c_q(n) = sum_{1 <= k <= q, gcd(k,q)=1} cos(2 * pi * k * n / q).
 * Always an integer mathematically; rounded to nearest integer to eliminate IEEE-754 trig drift.
 */
export function ramanujanSum(q: number, n: number): number {
  if (q === 1) return 1;
  let sum = 0;
  for (let k = 1; k <= q; k++) {
    if (gcd(k, q) === 1) {
      sum += Math.cos((2 * Math.PI * k * n) / q);
    }
  }
  return Math.round(sum);
}

// Cache orthonormal Ramanujan bases by `${length}:${q}` to accelerate repeat runs
const basisCache = new Map<string, Float64Array[]>();

/**
 * Builds an orthonormal basis Q_q for the phi(q)-dimensional Ramanujan subspace S_q
 * over window length L using Modified Gram-Schmidt on circular shifts of c_q(n).
 */
function getOrthonormalRamanujanBasis(q: number, L: number): Float64Array[] {
  const key = `${L}:${q}`;
  const cached = basisCache.get(key);
  if (cached) return cached;

  const phiQ = eulerTotient(q);
  const cSeq = new Float64Array(q);
  for (let n = 0; n < q; n++) {
    cSeq[n] = ramanujanSum(q, n);
  }

  const basis: Float64Array[] = [];
  for (let shift = 0; shift < phiQ; shift++) {
    const v = new Float64Array(L);
    for (let n = 0; n < L; n++) {
      // Circular shift over period q, tiled periodically across L samples
      const idx = (n - shift + q * Math.ceil((shift + 1) / q)) % q;
      v[n] = cSeq[idx];
    }

    // Modified Gram-Schmidt orthogonalization against prior basis vectors
    for (const u of basis) {
      let dot = 0;
      for (let i = 0; i < L; i++) {
        dot += v[i] * u[i];
      }
      for (let i = 0; i < L; i++) {
        v[i] -= dot * u[i];
      }
    }

    let normSq = 0;
    for (let i = 0; i < L; i++) {
      normSq += v[i] * v[i];
    }
    const norm = Math.sqrt(normSq);
    if (norm > 1e-9) {
      for (let i = 0; i < L; i++) {
        v[i] /= norm;
      }
      basis.push(v);
    }
  }

  if (basisCache.size > 600) {
    basisCache.clear();
  }
  basisCache.set(key, basis);
  return basis;
}

/**
 * Projects signal window x (length L) onto Ramanujan subspace S_q.
 * Returns { energy, normalizedScore }.
 */
export function projectOntoRamanujanSubspace(
  x: Float64Array | number[],
  q: number
): { energy: number; normalizedScore: number } {
  const L = x.length;
  if (L === 0 || q < 2) return { energy: 0, normalizedScore: 0 };

  let sigEnergy = 0;
  for (let i = 0; i < L; i++) {
    sigEnergy += x[i] * x[i];
  }
  if (sigEnergy < 1e-12) return { energy: 0, normalizedScore: 0 };

  const basis = getOrthonormalRamanujanBasis(q, L);
  let projEnergy = 0;
  for (const u of basis) {
    let dot = 0;
    for (let i = 0; i < L; i++) {
      dot += x[i] * u[i];
    }
    projEnergy += dot * dot;
  }

  const dof = Math.max(1, basis.length);
  // Normalized score compares per-degree-of-freedom subspace energy against average per-sample energy
  const avgPerDimEnergy = sigEnergy / L;
  const normalizedScore = projEnergy / (dof * avgPerDimEnergy);

  return {
    energy: projEnergy,
    normalizedScore,
  };
}

/**
 * Stage 5: Complete Ramanujan Periodicity Analysis
 * Evaluates candidate periods q in [qMin, qMax], computes windowed stability across signal segments,
 * and compares detected periods against conventional FFT dominant frequencies.
 */
export function computeRamanujanPeriodicity(
  cleanedSamples: number[],
  fs: number,
  fftDominantHz: number
): RamanujanResults {
  const n = cleanedSamples.length;
  const qMin = 2;
  const qMax = Math.max(qMin + 2, Math.min(120, Math.floor(n / 4)));
  const evalLen = Math.min(n, 512);
  const evalSlice = cleanedSamples.slice(0, evalLen);

  const periodProfile: Array<{
    q: number;
    equivalentHz: number;
    energy: number;
    normalizedScore: number;
  }> = [];

  for (let q = qMin; q <= qMax; q++) {
    const { energy, normalizedScore } = projectOntoRamanujanSubspace(evalSlice, q);
    periodProfile.push({
      q,
      equivalentHz: Number((fs / q).toFixed(2)),
      energy: Number(energy.toFixed(4)),
      normalizedScore: Number(normalizedScore.toFixed(4)),
    });
  }

  // Sort by total projection energy E(q) or normalizedScore balanced for period peaks
  const sortedByScore = periodProfile
    .slice()
    .sort((a, b) => b.normalizedScore - a.normalizedScore);

  const topPeriods: RamanujanPeriod[] = sortedByScore.slice(0, 6).map((p) => ({
    q: p.q,
    equivalentHz: p.equivalentHz,
    energy: p.energy,
    normalizedScore: p.normalizedScore,
  }));

  // Sliding-window comparison across up to 5 windows to evaluate periodicity persistence
  const windowLen = Math.min(256, Math.max(64, Math.floor(n / 4)));
  const numWindows = n >= windowLen * 2 ? Math.min(5, Math.floor((n - windowLen) / Math.floor(windowLen / 2)) + 1) : 1;
  const hop = numWindows > 1 ? Math.floor((n - windowLen) / (numWindows - 1)) : 0;
  const trackedQs = topPeriods.slice(0, 5).map((p) => p.q);

  const windowMatrix: RamanujanWindowRow[] = [];
  for (let w = 0; w < numWindows; w++) {
    const start = w * hop;
    const seg = cleanedSamples.slice(start, start + windowLen);
    const scores = trackedQs.map((q) => ({
      q,
      score: Number(projectOntoRamanujanSubspace(seg, q).normalizedScore.toFixed(3)),
    }));
    windowMatrix.push({
      windowIndex: w + 1,
      startTimeSec: Number((start / fs).toFixed(3)),
      scores,
    });
  }

  let windowComparisonSummary = 'Single window evaluated (signal too short for multi-window tracking).';
  if (windowMatrix.length >= 2 && trackedQs.length > 0) {
    const leadQ = trackedQs[0];
    const leadScores = windowMatrix.map((r) => r.scores[0]?.score ?? 0);
    const meanLead = leadScores.reduce((a, b) => a + b, 0) / leadScores.length;
    const maxLead = Math.max(...leadScores);
    const minLead = Math.min(...leadScores);
    const spreadRatio = meanLead > 1e-6 ? (maxLead - minLead) / meanLead : 0;
    windowComparisonSummary =
      spreadRatio < 0.35
        ? `Primary period q=${leadQ} (${(fs / leadQ).toFixed(1)} Hz) remained steady across ${windowMatrix.length} signal windows (variation ${(spreadRatio * 100).toFixed(0)}%).`
        : `Primary period q=${leadQ} (${(fs / leadQ).toFixed(1)} Hz) varied across ${windowMatrix.length} windows (variation ${(spreadRatio * 100).toFixed(0)}%), indicating non-stationary or intermittent periodicity.`;
  }

  // Compare top Ramanujan period against FFT dominant frequency
  let fftComparisonNote = 'No dominant FFT peak available for comparison.';
  if (topPeriods.length > 0 && fftDominantHz > 0) {
    const topR = topPeriods[0];
    const matched = topPeriods.find(
      (p) => Math.abs(p.equivalentHz - fftDominantHz) / fftDominantHz <= 0.08
    );
    if (matched) {
      fftComparisonNote = `Ramanujan period q=${matched.q} (${matched.equivalentHz} Hz) aligns closely with the FFT dominant peak (${fftDominantHz} Hz).`;
    } else {
      fftComparisonNote = `Top Ramanujan subspace period q=${topR.q} (${topR.equivalentHz} Hz) differs from FFT peak (${fftDominantHz} Hz); this can occur when non-sinusoidal harmonics or integer period quantization (f_s/q) split energy across divisors of the true period.`;
    }
  }

  return {
    qMin,
    qMax,
    topPeriods,
    periodProfile,
    windowMatrix,
    windowComparisonSummary,
    fftComparisonNote,
  };
}
