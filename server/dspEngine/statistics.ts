import type { StatisticalFeatures } from '../../shared/types.ts';

/**
 * Computes deterministic time-domain statistical features.
 * Mean is reported from rawSamples; dispersion/impulsiveness metrics are computed on cleanedSamples.
 */
export function computeStatisticalFeatures(
  rawSamples: number[],
  cleanedSamples: number[]
): StatisticalFeatures {
  const n = cleanedSamples.length;
  if (n === 0) {
    return {
      mean: 0,
      stdDev: 0,
      rms: 0,
      peakToPeak: 0,
      crestFactor: 0,
      kurtosis: 0,
      skewness: 0,
      variance: 0,
    };
  }

  const rawMean = rawSamples.reduce((acc, v) => acc + v, 0) / rawSamples.length;
  const cleanMean = cleanedSamples.reduce((acc, v) => acc + v, 0) / n;

  let sumSq = 0;
  let sumCentralSq = 0;
  let sumCentralCube = 0;
  let sumCentralQuad = 0;
  let minVal = Infinity;
  let maxVal = -Infinity;
  let maxAbs = 0;

  for (let i = 0; i < n; i++) {
    const v = cleanedSamples[i];
    const d = v - cleanMean;
    sumSq += v * v;
    sumCentralSq += d * d;
    sumCentralCube += d * d * d;
    sumCentralQuad += d * d * d * d;
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
    const absV = Math.abs(v);
    if (absV > maxAbs) maxAbs = absV;
  }

  const variance = sumCentralSq / n;
  const stdDev = Math.sqrt(variance);
  const rms = Math.sqrt(sumSq / n);
  const peakToPeak = maxVal - minVal;
  const crestFactor = rms > 1e-12 ? maxAbs / rms : 0;
  const skewness = stdDev > 1e-12 ? (sumCentralCube / n) / Math.pow(stdDev, 3) : 0;
  const kurtosis = stdDev > 1e-12 ? (sumCentralQuad / n) / Math.pow(stdDev, 4) : 0;

  return {
    mean: roundSig(rawMean),
    stdDev: roundSig(stdDev),
    rms: roundSig(rms),
    peakToPeak: roundSig(peakToPeak),
    crestFactor: roundSig(crestFactor),
    kurtosis: roundSig(kurtosis),
    skewness: roundSig(skewness),
    variance: roundSig(variance),
  };
}

function roundSig(val: number): number {
  return Number.isFinite(val) ? Number(val.toFixed(6)) : 0;
}
