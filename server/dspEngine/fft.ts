import type { FftResults, FrequencyPeak, PreprocessingConfig } from '../../shared/types.ts';
import { applyWindow } from './preprocess.ts';

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT.
 * Length n MUST be a power of 2.
 */
export function radix2Fft(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const halfSize = size >> 1;
    const theta = (-2 * Math.PI) / size;
    const wStepR = Math.cos(theta);
    const wStepI = Math.sin(theta);

    for (let i = 0; i < n; i += size) {
      let wR = 1;
      let wI = 0;
      for (let k = 0; k < halfSize; k++) {
        const idx1 = i + k;
        const idx2 = idx1 + halfSize;
        const tR = wR * real[idx2] - wI * imag[idx2];
        const tI = wR * imag[idx2] + wI * real[idx2];

        real[idx2] = real[idx1] - tR;
        imag[idx2] = imag[idx1] - tI;
        real[idx1] += tR;
        imag[idx1] += tI;

        const nextWR = wR * wStepR - wI * wStepI;
        wI = wR * wStepI + wI * wStepR;
        wR = nextWR;
      }
    }
  }
}

export function computeFftAnalysis(
  cleanedSamples: number[],
  fs: number,
  windowType: PreprocessingConfig['window']
): FftResults {
  const n = cleanedSamples.length;
  if (n < 16) {
    return {
      frequencyResolutionHz: 0,
      spectralEnergy: 0,
      dominantFrequencyHz: 0,
      peaks: [],
      downsampledSpectrum: [],
    };
  }

  // Choose Welch averaged segments for long signals (>= 4096) or single power-of-2 FFT
  const useWelch = n >= 4096;
  const segLen = useWelch ? 2048 : nextPowerOfTwo(Math.min(n, 4096));
  const halfBins = segLen >> 1;
  const df = fs / segLen;

  const avgAmp = new Float64Array(halfBins);
  let segmentCount = 0;

  if (useWelch) {
    const hop = segLen >> 1; // 50% overlap
    for (let start = 0; start + segLen <= n; start += hop) {
      const seg = cleanedSamples.slice(start, start + segLen);
      const { windowed, coherentGain } = applyWindow(seg, windowType);
      const re = new Float64Array(segLen);
      const im = new Float64Array(segLen);
      for (let i = 0; i < segLen; i++) re[i] = windowed[i];
      radix2Fft(re, im);

      for (let k = 1; k < halfBins; k++) {
        const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
        avgAmp[k] += (2 * mag) / (segLen * coherentGain);
      }
      segmentCount++;
    }
  } else {
    const sliceLen = Math.min(n, segLen);
    const { windowed, coherentGain } = applyWindow(cleanedSamples.slice(0, sliceLen), windowType);
    const re = new Float64Array(segLen);
    const im = new Float64Array(segLen);
    for (let i = 0; i < sliceLen; i++) re[i] = windowed[i];
    radix2Fft(re, im);

    // Compensate amplitude for any zero-padding ratio (sliceLen / segLen)
    const padScale = segLen / sliceLen;
    for (let k = 1; k < halfBins; k++) {
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      avgAmp[k] = ((2 * mag) / (segLen * coherentGain)) * padScale;
    }
    segmentCount = 1;
  }

  if (segmentCount > 1) {
    for (let k = 1; k < halfBins; k++) {
      avgAmp[k] /= segmentCount;
    }
  }

  // Parseval single-sided spectral energy estimate
  let spectralEnergy = 0;
  for (let k = 1; k < halfBins; k++) {
    spectralEnergy += (avgAmp[k] * avgAmp[k]) / 2;
  }

  // Robust noise floor via median + 4 * MAD
  const ampsCopy = Array.from(avgAmp.slice(1));
  const med = median(ampsCopy);
  const mad = median(ampsCopy.map((a) => Math.abs(a - med)));
  const threshold = med + 4 * 1.4826 * mad;

  // Local maxima peak detection
  const rawPeaks: Array<{ bin: number; f: number; amp: number }> = [];
  for (let k = 2; k < halfBins - 2; k++) {
    const a = avgAmp[k];
    if (a > threshold && a >= avgAmp[k - 1] && a >= avgAmp[k + 1] && a > avgAmp[k - 2] && a > avgAmp[k + 2]) {
      rawPeaks.push({
        bin: k,
        f: Number((k * df).toFixed(3)),
        amp: Number(a.toFixed(6)),
      });
    }
  }

  rawPeaks.sort((a, b) => b.amp - a.amp);
  // Filter adjacent duplicate peaks within 2 bins
  const separatedPeaks: typeof rawPeaks = [];
  for (const p of rawPeaks) {
    if (!separatedPeaks.some((s) => Math.abs(s.bin - p.bin) <= 2)) {
      separatedPeaks.push(p);
    }
    if (separatedPeaks.length >= 12) break;
  }

  const dominantFreq = separatedPeaks.length > 0 ? separatedPeaks[0].f : 0;

  // Harmonic tagging relative to dominant frequency f0
  const peaks: FrequencyPeak[] = separatedPeaks.map((p, idx) => {
    if (idx === 0 || dominantFreq <= 0) {
      return {
        frequencyHz: p.f,
        amplitude: p.amp,
        isHarmonic: false,
        harmonicOrder: idx === 0 ? 1 : null,
      };
    }
    let matchedOrder: number | null = null;
    for (let m = 2; m <= 6; m++) {
      const target = dominantFreq * m;
      const tol = Math.max(1.5 * df, 0.025 * target);
      if (Math.abs(p.f - target) <= tol) {
        matchedOrder = m;
        break;
      }
    }
    return {
      frequencyHz: p.f,
      amplitude: p.amp,
      isHarmonic: matchedOrder !== null,
      harmonicOrder: matchedOrder,
    };
  });

  // Peak-preserving spectral decimation (<= 512 points)
  const downsampledSpectrum = decimateSpectrumPreservingPeaks(avgAmp, df, 512);

  return {
    frequencyResolutionHz: Number(df.toFixed(4)),
    spectralEnergy: Number(spectralEnergy.toFixed(6)),
    dominantFrequencyHz: dominantFreq,
    peaks: peaks.slice(0, 8),
    downsampledSpectrum,
  };
}

function decimateSpectrumPreservingPeaks(
  amps: Float64Array,
  df: number,
  maxPoints: number
): Array<{ f: number; amp: number }> {
  const n = amps.length;
  if (n <= maxPoints) {
    const res: Array<{ f: number; amp: number }> = [];
    for (let k = 1; k < n; k++) {
      res.push({ f: Number((k * df).toFixed(2)), amp: Number(amps[k].toFixed(6)) });
    }
    return res;
  }

  const bucketSize = Math.ceil((n - 1) / maxPoints);
  const out: Array<{ f: number; amp: number }> = [];
  for (let start = 1; start < n; start += bucketSize) {
    let bestK = start;
    let bestAmp = amps[start];
    const end = Math.min(n, start + bucketSize);
    for (let k = start + 1; k < end; k++) {
      if (amps[k] > bestAmp) {
        bestAmp = amps[k];
        bestK = k;
      }
    }
    out.push({ f: Number((bestK * df).toFixed(2)), amp: Number(bestAmp.toFixed(6)) });
  }
  return out;
}

function nextPowerOfTwo(v: number): number {
  let p = 1;
  while (p < v) p <<= 1;
  return p;
}

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}
