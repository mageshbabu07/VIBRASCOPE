import type { PreprocessingConfig } from '../../shared/types.ts';

export interface PreprocessedSignal {
  cleaned: number[];
  windowed: number[];
  coherentGain: number;
}

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export function preprocessSignal(
  rawSamples: number[],
  fs: number,
  config: PreprocessingConfig
): PreprocessedSignal {
  const n = rawSamples.length;
  let working = rawSamples.slice();

  // 1. Mean removal (DC offset)
  if (config.removeMean) {
    const mean = working.reduce((acc, v) => acc + v, 0) / n;
    working = working.map((v) => v - mean);
  }

  // 2. Linear detrending (OLS subtraction)
  if (config.detrend && n > 2) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += working[i];
      sumXY += i * working[i];
      sumXX += i * i;
    }
    const denom = n * sumXX - sumX * sumX;
    if (Math.abs(denom) > 1e-12) {
      const slope = (n * sumXY - sumX * sumY) / denom;
      const intercept = (sumY - slope * sumX) / n;
      for (let i = 0; i < n; i++) {
        working[i] -= slope * i + intercept;
      }
    }
  }

  // 3. Optional zero-phase Butterworth filtering
  const nyquist = fs / 2;
  if (config.filterType === 'highpass' && config.cutoffLowHz && config.cutoffLowHz > 0) {
    const fc = clamp(config.cutoffLowHz, nyquist * 0.002, nyquist * 0.95);
    working = applyZeroPhaseBiquadCascade(working, highpassBiquads4thOrder(fc, fs));
  } else if (config.filterType === 'lowpass' && config.cutoffHighHz && config.cutoffHighHz > 0) {
    const fc = clamp(config.cutoffHighHz, nyquist * 0.002, nyquist * 0.95);
    working = applyZeroPhaseBiquadCascade(working, lowpassBiquads4thOrder(fc, fs));
  } else if (
    config.filterType === 'bandpass' &&
    config.cutoffLowHz &&
    config.cutoffHighHz &&
    config.cutoffHighHz > config.cutoffLowHz
  ) {
    const fcLow = clamp(config.cutoffLowHz, nyquist * 0.002, nyquist * 0.9);
    const fcHigh = clamp(config.cutoffHighHz, fcLow + nyquist * 0.005, nyquist * 0.95);
    working = applyZeroPhaseBiquadCascade(working, highpassBiquads4thOrder(fcLow, fs));
    working = applyZeroPhaseBiquadCascade(working, lowpassBiquads4thOrder(fcHigh, fs));
  }

  // 4. Windowing
  const { windowed, coherentGain } = applyWindow(working, config.window);

  return {
    cleaned: working,
    windowed,
    coherentGain,
  };
}

export function applyWindow(
  samples: number[],
  windowType: PreprocessingConfig['window']
): { windowed: number[]; coherentGain: number } {
  const n = samples.length;
  if (n === 0 || windowType === 'rectangular') {
    return { windowed: samples.slice(), coherentGain: 1 };
  }

  const windowed = new Array<number>(n);
  let gainSum = 0;
  for (let i = 0; i < n; i++) {
    let w = 1;
    if (windowType === 'hann') {
      w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    } else if (windowType === 'hamming') {
      w = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));
    }
    windowed[i] = samples[i] * w;
    gainSum += w;
  }

  return {
    windowed,
    coherentGain: gainSum / n,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lowpassBiquads4thOrder(fc: number, fs: number): BiquadCoeffs[] {
  // 2 cascaded 2nd-order Butterworth sections (Q values: 0.54119610, 1.30656296)
  const qs = [0.5411961, 1.30656296];
  const w0 = (2 * Math.PI * fc) / fs;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);

  return qs.map((Q) => {
    const alpha = sinW0 / (2 * Q);
    const a0 = 1 + alpha;
    return {
      b0: ((1 - cosW0) / 2) / a0,
      b1: (1 - cosW0) / a0,
      b2: ((1 - cosW0) / 2) / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  });
}

function highpassBiquads4thOrder(fc: number, fs: number): BiquadCoeffs[] {
  const qs = [0.5411961, 1.30656296];
  const w0 = (2 * Math.PI * fc) / fs;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);

  return qs.map((Q) => {
    const alpha = sinW0 / (2 * Q);
    const a0 = 1 + alpha;
    return {
      b0: ((1 + cosW0) / 2) / a0,
      b1: -(1 + cosW0) / a0,
      b2: ((1 + cosW0) / 2) / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  });
}

function runBiquad(x: number[], c: BiquadCoeffs): number[] {
  const y = new Array<number>(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const yi = c.b0 * xi + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    y[i] = yi;
    x2 = x1;
    x1 = xi;
    y2 = y1;
    y1 = yi;
  }
  return y;
}

function applyZeroPhaseBiquadCascade(samples: number[], stages: BiquadCoeffs[]): number[] {
  let sig = samples.slice();
  for (const stage of stages) {
    sig = runBiquad(sig, stage);
  }
  sig.reverse();
  for (const stage of stages) {
    sig = runBiquad(sig, stage);
  }
  sig.reverse();
  return sig;
}
