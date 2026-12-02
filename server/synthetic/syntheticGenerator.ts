import type { MeasurementUnit, SyntheticScenarioId } from '../../shared/types.ts';

export interface SyntheticDatasetSpec {
  id: SyntheticScenarioId;
  title: string;
  subtitle: string;
  description: string;
  machineCategory: 'Motors' | 'Pumps' | 'Fans' | 'Compressors';
  samplingFrequency: number;
  unit: MeasurementUnit;
  sampleCount: number;
  expectedFeaturesNote: string;
}

export const SYNTHETIC_SCENARIOS: SyntheticDatasetSpec[] = [
  {
    id: 'normal_motor',
    title: 'Normal Motor Operation (Synthetic)',
    subtitle: '1480 RPM · 24.7 Hz 1X · Low noise',
    description:
      'Synthetic healthy 4-pole induction motor recording at 1000 Hz with a steady 24.67 Hz shaft fundamental, gentle 2X harmonic, and low sensor floor noise.',
    machineCategory: 'Motors',
    samplingFrequency: 1000,
    unit: 'm/s2',
    sampleCount: 4096,
    expectedFeaturesNote: 'Nominal RMS (~0.88 m/s2), Gaussian kurtosis (~1.6-2.2), clean 24.7 Hz FFT peak.',
  },
  {
    id: 'periodic_impacts',
    title: 'Periodic Impulse Train (Synthetic)',
    subtitle: 'q=40 period (25 Hz) · Non-sinusoidal impacts',
    description:
      'Synthetic shaft rotation superimposed with sharp repetitive mechanical impacts every 40 samples (25 Hz) to demonstrate harmonic-rich FFT vs. Ramanujan periodicity detection.',
    machineCategory: 'Motors',
    samplingFrequency: 1000,
    unit: 'm/s2',
    sampleCount: 4096,
    expectedFeaturesNote: 'Elevated crest factor & kurtosis (> 4.0); strong Ramanujan q=40 periodicity alongside 25 Hz harmonic comb.',
  },
  {
    id: 'elevated_amplitude',
    title: 'Increased Vibration Amplitude (Synthetic)',
    subtitle: '+90% 1X & 2X amplitude · Deviation demo',
    description:
      'Synthetic motor run where 1X (24.67 Hz) and 2X (49.33 Hz) vibration amplitudes are substantially elevated relative to the normal baseline.',
    machineCategory: 'Pumps',
    samplingFrequency: 1000,
    unit: 'm/s2',
    sampleCount: 4096,
    expectedFeaturesNote: 'RMS & peak-to-peak substantially above normal_motor baseline; triggers Unusual deviation.',
  },
  {
    id: 'frequency_shift',
    title: 'Frequency-Component Change (Synthetic)',
    subtitle: 'New 137 Hz spectral component emerged',
    description:
      'Synthetic fan/pump recording introducing a pronounced 137 Hz narrowband vibration component absent during baseline commissioning.',
    machineCategory: 'Fans',
    samplingFrequency: 1000,
    unit: 'm/s2',
    sampleCount: 4096,
    expectedFeaturesNote: 'Prominent 137 Hz FFT peak alongside 24.7 Hz shaft rate.',
  },
  {
    id: 'noisy_clipped',
    title: 'Noisy & Clipped Sensor Signal (Synthetic)',
    subtitle: 'High broadband noise + ADC saturation plateaus',
    description:
      'Synthetic degraded recording demonstrating Stage 1 validation catching flat extremal clipping at +/- 3.2 m/s2 and elevated broadband noise.',
    machineCategory: 'Compressors',
    samplingFrequency: 1000,
    unit: 'm/s2',
    sampleCount: 4096,
    expectedFeaturesNote: 'Stage 1 flags clippingDetected=true; Anomaly engine classifies Poor-quality measurement.',
  },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rand: () => number, std: number): number {
  const u1 = Math.max(1e-9, rand());
  const u2 = rand();
  return std * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function generateSyntheticCsv(scenarioId: SyntheticScenarioId, seedOffset = 0): string {
  const spec = SYNTHETIC_SCENARIOS.find((s) => s.id === scenarioId) ?? SYNTHETIC_SCENARIOS[0];
  const fs = spec.samplingFrequency;
  const n = spec.sampleCount;
  const seedMap: Record<SyntheticScenarioId, number> = {
    normal_motor: 101 + seedOffset,
    periodic_impacts: 202 + seedOffset,
    elevated_amplitude: 303 + seedOffset,
    frequency_shift: 404 + seedOffset,
    noisy_clipped: 505 + seedOffset,
  };
  const rand = mulberry32(seedMap[scenarioId]);

  const lines: string[] = ['timestamp_s,acc_x,acc_y,acc_z'];
  const f1 = 24.67;

  for (let i = 0; i < n; i++) {
    const t = i / fs;
    let x = 0;
    let y = 0;
    let z = 0;

    if (scenarioId === 'normal_motor') {
      z = 1.15 * Math.sin(2 * Math.PI * f1 * t) + 0.22 * Math.sin(2 * Math.PI * (2 * f1) * t + 0.4) + gaussianNoise(rand, 0.14);
      x = 0.85 * Math.cos(2 * Math.PI * f1 * t) + gaussianNoise(rand, 0.12);
      y = 0.72 * Math.sin(2 * Math.PI * f1 * t + 1.1) + gaussianNoise(rand, 0.12);
    } else if (scenarioId === 'periodic_impacts') {
      // Base rotation + damped impact pulse every 40 samples (q = 40 -> 25 Hz)
      const phase = i % 40;
      const impact = phase < 14 ? 4.2 * Math.exp(-phase * 0.45) * Math.sin(2 * Math.PI * 180 * (phase / fs)) : 0;
      z = 0.75 * Math.sin(2 * Math.PI * f1 * t) + impact + gaussianNoise(rand, 0.16);
      x = 0.55 * Math.cos(2 * Math.PI * f1 * t) + 0.6 * impact + gaussianNoise(rand, 0.14);
      y = 0.5 * Math.sin(2 * Math.PI * f1 * t) + 0.4 * impact + gaussianNoise(rand, 0.14);
    } else if (scenarioId === 'elevated_amplitude') {
      z = 2.25 * Math.sin(2 * Math.PI * f1 * t) + 0.95 * Math.sin(2 * Math.PI * (2 * f1) * t + 0.3) + gaussianNoise(rand, 0.18);
      x = 1.65 * Math.cos(2 * Math.PI * f1 * t) + 0.55 * Math.sin(2 * Math.PI * (2 * f1) * t) + gaussianNoise(rand, 0.16);
      y = 1.45 * Math.sin(2 * Math.PI * f1 * t + 0.9) + gaussianNoise(rand, 0.16);
    } else if (scenarioId === 'frequency_shift') {
      z =
        1.1 * Math.sin(2 * Math.PI * f1 * t) +
        1.35 * Math.sin(2 * Math.PI * 137.0 * t + 0.2) +
        0.3 * Math.sin(2 * Math.PI * (2 * f1) * t) +
        gaussianNoise(rand, 0.15);
      x = 0.8 * Math.cos(2 * Math.PI * f1 * t) + 0.8 * Math.sin(2 * Math.PI * 137.0 * t) + gaussianNoise(rand, 0.14);
      y = 0.7 * Math.sin(2 * Math.PI * f1 * t) + 0.5 * Math.cos(2 * Math.PI * 137.0 * t) + gaussianNoise(rand, 0.14);
    } else if (scenarioId === 'noisy_clipped') {
      const rawZ = 3.9 * Math.sin(2 * Math.PI * f1 * t) + gaussianNoise(rand, 1.35);
      const rawX = 3.4 * Math.cos(2 * Math.PI * f1 * t) + gaussianNoise(rand, 1.2);
      const rawY = 3.1 * Math.sin(2 * Math.PI * f1 * t + 1.0) + gaussianNoise(rand, 1.1);
      z = Math.max(-3.2, Math.min(3.2, rawZ));
      x = Math.max(-3.2, Math.min(3.2, rawX));
      y = Math.max(-3.2, Math.min(3.2, rawY));
    }

    lines.push(`${t.toFixed(6)},${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`);
  }

  return lines.join('\n');
}
