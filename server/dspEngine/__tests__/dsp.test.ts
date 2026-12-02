import { describe, expect, it } from 'vitest';
import { buildBaselineFromRuns, evaluateAnomaly } from '../anomaly.ts';
import { parseAndValidateCsv } from '../csvValidator.ts';
import { computeFftAnalysis } from '../fft.ts';
import { runDspPipeline } from '../pipeline.ts';
import { preprocessSignal } from '../preprocess.ts';
import { computeRamanujanPeriodicity, eulerTotient, projectOntoRamanujanSubspace, ramanujanSum } from '../ramanujan.ts';
import { computeStatisticalFeatures } from '../statistics.ts';
import { generateSyntheticCsv } from '../../synthetic/syntheticGenerator.ts';
import type { PreprocessingConfig } from '../../../shared/types.ts';

const defaultPreprocess: PreprocessingConfig = {
  removeMean: true,
  detrend: false,
  window: 'hann',
  filterType: 'none',
  cutoffLowHz: null,
  cutoffHighHz: null,
};

describe('VibraScope Deterministic Signal-Processing Engine', () => {
  it('computes exact analytical statistical features for a pure sine wave', () => {
    const fs = 1000;
    const n = 2000;
    const amp = 2.0;
    const f0 = 50;
    const raw = Array.from({ length: n }, (_, i) => 1.5 + amp * Math.sin((2 * Math.PI * f0 * i) / fs));
    const { cleaned } = preprocessSignal(raw, fs, defaultPreprocess);
    const stats = computeStatisticalFeatures(raw, cleaned);

    // Mean from raw should be ~1.5
    expect(stats.mean).toBeCloseTo(1.5, 2);
    // RMS of sine amplitude 2.0 is 2 / sqrt(2) = 1.41421
    expect(stats.rms).toBeCloseTo(amp / Math.SQRT2, 2);
    // Peak-to-peak is 2 * amp = 4.0
    expect(stats.peakToPeak).toBeCloseTo(4.0, 2);
    // Crest factor of pure sine is sqrt(2) = 1.41421
    expect(stats.crestFactor).toBeCloseTo(Math.SQRT2, 2);
    // Pearson kurtosis of pure sine is 1.5
    expect(stats.kurtosis).toBeCloseTo(1.5, 1);
  });

  it('recovers exact known multi-tone frequencies and coherent-gain-corrected amplitudes via FFT', () => {
    const fs = 1024;
    const n = 2048;
    const raw = Array.from({ length: n }, (_, i) => {
      const t = i / fs;
      return 1.2 * Math.sin(2 * Math.PI * 50 * t) + 0.6 * Math.sin(2 * Math.PI * 100 * t);
    });

    const fft = computeFftAnalysis(raw, fs, 'hann');
    expect(fft.dominantFrequencyHz).toBeCloseTo(50, 0);
    expect(fft.peaks[0].frequencyHz).toBeCloseTo(50, 0);
    expect(fft.peaks[0].amplitude).toBeGreaterThan(1.05);
    expect(fft.peaks[0].amplitude).toBeLessThan(1.35);

    const harmonic2 = fft.peaks.find((p) => Math.abs(p.frequencyHz - 100) <= 1.5);
    expect(harmonic2).toBeDefined();
    expect(harmonic2!.isHarmonic).toBe(true);
    expect(harmonic2!.harmonicOrder).toBe(2);
    expect(harmonic2!.amplitude).toBeGreaterThan(0.5);
    expect(harmonic2!.amplitude).toBeLessThan(0.7);
  });

  it('satisfies exact Ramanujan sum identities and detects known integer period q=12 impulse train', () => {
    // Orthogonality & Mobius identities: sum_{n=0}^{q-1} c_q(n) == 0 for q > 1
    for (let q = 2; q <= 16; q++) {
      let sum = 0;
      for (let n = 0; n < q; n++) {
        sum += ramanujanSum(q, n);
      }
      expect(sum).toBe(0);
    }
    // c_q(0) == phi(q)
    for (let q = 1; q <= 20; q++) {
      expect(ramanujanSum(q, 0)).toBe(eulerTotient(q));
    }

    // Periodic signal with exact period q=12 (plus zero-mean pulse structure)
    const fs = 1200;
    const n = 512;
    const periodQ = 12; // 100 Hz
    const signal = Array.from({ length: n }, (_, i) => {
      const phase = i % periodQ;
      return Math.cos((2 * Math.PI * 1 * phase) / periodQ) + 0.7 * Math.cos((2 * Math.PI * 5 * phase) / periodQ);
    });

    const proj12 = projectOntoRamanujanSubspace(signal, 12);
    const proj11 = projectOntoRamanujanSubspace(signal, 11);
    const proj13 = projectOntoRamanujanSubspace(signal, 13);

    expect(proj12.normalizedScore).toBeGreaterThan(proj11.normalizedScore * 5);
    expect(proj12.normalizedScore).toBeGreaterThan(proj13.normalizedScore * 5);

    const ramanujan = computeRamanujanPeriodicity(signal, fs, 100);
    expect(ramanujan.topPeriods[0].q).toBe(12);
    expect(ramanujan.topPeriods[0].equivalentHz).toBeCloseTo(100, 1);
  });

  it('validates CSVs accurately and rejects corrupt or insufficient datasets', () => {
    const shortCsv = 'timestamp_s,acc_z\n0.001,0.5\n0.002,0.6\n';
    const resShort = parseAndValidateCsv(shortCsv, 'Z', 1000);
    expect(resShort.validationStatus.status).toBe('rejected');

    const clippedCsv = generateSyntheticCsv('noisy_clipped');
    const resClipped = parseAndValidateCsv(clippedCsv, 'Z', 1000);
    expect(resClipped.validationStatus.status).toBe('warning');
    expect(resClipped.validationStatus.clippingDetected).toBe(true);
  });

  it('classifies normal vs elevated amplitude vs poor quality relative to multi-sample baseline', () => {
    const normalCsv1 = generateSyntheticCsv('normal_motor', 0);
    const normalCsv2 = generateSyntheticCsv('normal_motor', 10);
    const normalCsv3 = generateSyntheticCsv('normal_motor', 20);
    const elevatedCsv = generateSyntheticCsv('elevated_amplitude', 0);
    const clippedCsv = generateSyntheticCsv('noisy_clipped', 0);

    const runHealthy = (id: string, csv: string) => {
      const parsed = parseAndValidateCsv(csv, 'Z', 1000);
      return {
        ...runDspPipeline({
          analysisId: id,
          ownerId: 'u1',
          datasetId: `ds_${id}`,
          assetId: 'a1',
          machineName: 'Test Motor',
          fileName: `${id}.csv`,
          isSynthetic: true,
          samplingFrequency: 1000,
          measurementUnit: 'm/s2',
          axis: 'Z',
          rawSamples: parsed.samples,
          timestampsSec: parsed.timestampsSec,
          validationStatus: parsed.validationStatus,
          preprocessingConfig: defaultPreprocess,
        }),
        createdAt: new Date().toISOString(),
      };
    };

    const r1 = runHealthy('r1', normalCsv1);
    const r2 = runHealthy('r2', normalCsv2);
    expect(r1.anomalyResults.classification).toBe('Insufficient baseline data');

    const baseline = {
      ...buildBaselineFromRuns('b1', 'a1', 'u1', [r1, r2]),
      createdAt: new Date().toISOString(),
    };

    const p3 = parseAndValidateCsv(normalCsv3, 'Z', 1000);
    const r3 = runDspPipeline({
      analysisId: 'r3',
      ownerId: 'u1',
      datasetId: 'ds_r3',
      assetId: 'a1',
      machineName: 'Test Motor',
      fileName: 'r3.csv',
      isSynthetic: true,
      samplingFrequency: 1000,
      measurementUnit: 'm/s2',
      axis: 'Z',
      rawSamples: p3.samples,
      timestampsSec: p3.timestampsSec,
      validationStatus: p3.validationStatus,
      preprocessingConfig: defaultPreprocess,
      baseline,
    });
    expect(r3.anomalyResults.classification).toBe('Normal relative to baseline');

    const pElev = parseAndValidateCsv(elevatedCsv, 'Z', 1000);
    const rElev = runDspPipeline({
      analysisId: 'rElev',
      ownerId: 'u1',
      datasetId: 'ds_elev',
      assetId: 'a1',
      machineName: 'Test Motor',
      fileName: 'elev.csv',
      isSynthetic: true,
      samplingFrequency: 1000,
      measurementUnit: 'm/s2',
      axis: 'Z',
      rawSamples: pElev.samples,
      timestampsSec: pElev.timestampsSec,
      validationStatus: pElev.validationStatus,
      preprocessingConfig: defaultPreprocess,
      baseline,
    });
    expect(rElev.anomalyResults.classification).toBe('Unusual deviation');

    const pClip = parseAndValidateCsv(clippedCsv, 'Z', 1000);
    const anClip = evaluateAnomaly(pClip.validationStatus, rElev.statisticalFeatures, rElev.fftResults, baseline);
    expect(anClip.classification).toBe('Poor-quality measurement');
  });
});
