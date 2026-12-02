import type {
  AnalysisRun,
  AnomalyResults,
  Baseline,
  BaselineFeatureStat,
  DeviatingFeature,
  FftResults,
  StatisticalFeatures,
  ValidationStatus,
} from '../../shared/types.ts';

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = vals.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function mad(vals: number[], med: number): number {
  if (vals.length === 0) return 0;
  const devs = vals.map((v) => Math.abs(v - med));
  return median(devs);
}

function summarizeFeature(vals: number[]): BaselineFeatureStat {
  const med = median(vals);
  const m = mad(vals, med);
  const mean = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
  return {
    median: Number(med.toFixed(6)),
    mad: Number(m.toFixed(6)),
    mean: Number(mean.toFixed(6)),
    min: Number(Math.min(...vals).toFixed(6)),
    max: Number(Math.max(...vals).toFixed(6)),
  };
}

export function buildBaselineFromRuns(
  baselineId: string,
  assetId: string,
  ownerId: string,
  runs: AnalysisRun[]
): Omit<Baseline, 'createdAt'> {
  const rmsVals = runs.map((r) => r.statisticalFeatures.rms);
  const crestVals = runs.map((r) => r.statisticalFeatures.crestFactor);
  const kurtVals = runs.map((r) => r.statisticalFeatures.kurtosis);
  const p2pVals = runs.map((r) => r.statisticalFeatures.peakToPeak);
  const domFreqVals = runs.map((r) => r.fftResults.dominantFrequencyHz);

  // Aggregate reference spectral peaks across baseline runs by frequency clustering (±3 Hz)
  const clusters: Array<{ freqs: number[]; amps: number[] }> = [];
  for (const r of runs) {
    for (const p of r.fftResults.peaks.slice(0, 5)) {
      const hit = clusters.find((c) => Math.abs(c.freqs[0] - p.frequencyHz) <= 3.0);
      if (hit) {
        hit.freqs.push(p.frequencyHz);
        hit.amps.push(p.amplitude);
      } else {
        clusters.push({ freqs: [p.frequencyHz], amps: [p.amplitude] });
      }
    }
  }

  const referencePeaks = clusters
    .filter((c) => c.amps.length >= Math.max(1, Math.floor(runs.length / 2)))
    .map((c) => ({
      frequencyHz: Number((c.freqs.reduce((a, b) => a + b, 0) / c.freqs.length).toFixed(2)),
      amplitudeMedian: Number(median(c.amps).toFixed(6)),
    }))
    .sort((a, b) => b.amplitudeMedian - a.amplitudeMedian)
    .slice(0, 8);

  return {
    baselineId,
    assetId,
    ownerId,
    baselineMeasurements: runs.map((r) => r.analysisId),
    featureStatistics: {
      rms: summarizeFeature(rmsVals),
      crestFactor: summarizeFeature(crestVals),
      kurtosis: summarizeFeature(kurtVals),
      peakToPeak: summarizeFeature(p2pVals),
      dominantFreqHz: summarizeFeature(domFreqVals),
    },
    referencePeaks,
    numberOfSamples: runs.length,
  };
}

export function evaluateAnomaly(
  validationStatus: ValidationStatus,
  stats: StatisticalFeatures,
  fft: FftResults,
  baseline: Baseline | null | undefined
): AnomalyResults {
  // 1. Quality gate
  if (validationStatus.status === 'rejected' || validationStatus.clippingDetected) {
    return {
      classification: 'Poor-quality measurement',
      deviatingFeatures: [],
      spectralShiftNotes: validationStatus.clippingDetected
        ? ['Sensor clipping/saturation detected; amplitude and kurtosis metrics are unreliable for anomaly classification.']
        : validationStatus.messages,
    };
  }

  // 2. Insufficient baseline gate
  if (!baseline || baseline.numberOfSamples < 2) {
    return {
      classification: 'Insufficient baseline data',
      deviatingFeatures: [],
      spectralShiftNotes: [
        baseline
          ? `Current baseline has only ${baseline.numberOfSamples} sample; at least 2 validated healthy runs are required for MAD deviation scoring.`
          : 'No active baseline configured for this machine. Establish a baseline from 2+ healthy measurements.',
      ],
    };
  }

  const featureChecks: Array<{ key: string; current: number; base: BaselineFeatureStat }> = [
    { key: 'RMS', current: stats.rms, base: baseline.featureStatistics.rms },
    { key: 'Peak-to-Peak', current: stats.peakToPeak, base: baseline.featureStatistics.peakToPeak },
    { key: 'Crest Factor', current: stats.crestFactor, base: baseline.featureStatistics.crestFactor },
    { key: 'Kurtosis', current: stats.kurtosis, base: baseline.featureStatistics.kurtosis },
  ];

  const deviatingFeatures: DeviatingFeature[] = [];
  let hasSignificantFeatureShift = false;

  for (const item of featureChecks) {
    const med = item.base.median;
    const m = item.base.mad;
    // Scale MAD for consistency with normal sigma (1.4826 * MAD); floor prevents divide-by-zero on identical runs
    const effectiveScale = Math.max(1.4826 * m, Math.abs(med) * 0.08, 1e-6);
    const madZScore = Number(((item.current - med) / effectiveScale).toFixed(2));
    const percentChange =
      Math.abs(med) > 1e-9 ? Number((((item.current - med) / Math.abs(med)) * 100).toFixed(1)) : 0;

    if (Math.abs(madZScore) >= 3.0 || Math.abs(percentChange) >= 35) {
      hasSignificantFeatureShift = true;
    }

    deviatingFeatures.push({
      feature: item.key,
      current: Number(item.current.toFixed(4)),
      baselineMedian: Number(med.toFixed(4)),
      madZScore,
      percentChange,
    });
  }

  // 3. Spectral comparison against referencePeaks
  const spectralShiftNotes: string[] = [];
  let hasSpectralShift = false;

  const baseDom = baseline.featureStatistics.dominantFreqHz.median;
  if (baseDom > 0 && fft.dominantFrequencyHz > 0) {
    const freqDiffPct = (Math.abs(fft.dominantFrequencyHz - baseDom) / baseDom) * 100;
    if (freqDiffPct > 8) {
      hasSpectralShift = true;
      spectralShiftNotes.push(
        `Dominant frequency shifted from baseline ${baseDom.toFixed(1)} Hz to ${fft.dominantFrequencyHz.toFixed(1)} Hz (${freqDiffPct.toFixed(1)}% shift).`
      );
    }
  }

  const baseRmsMed = baseline.featureStatistics.rms.median;
  for (const peak of fft.peaks.slice(0, 4)) {
    const matchedRef = baseline.referencePeaks.find(
      (rp) => Math.abs(rp.frequencyHz - peak.frequencyHz) <= 3.5
    );
    if (!matchedRef && peak.amplitude > Math.max(baseRmsMed * 0.2, 0.02)) {
      hasSpectralShift = true;
      spectralShiftNotes.push(
        `New spectral component detected at ${peak.frequencyHz.toFixed(1)} Hz (amp ${peak.amplitude.toFixed(3)}) not prominent in baseline.`
      );
    } else if (matchedRef && matchedRef.amplitudeMedian > 1e-6) {
      const ampRatio = peak.amplitude / matchedRef.amplitudeMedian;
      if (ampRatio >= 1.6) {
        hasSpectralShift = true;
        spectralShiftNotes.push(
          `Amplitude at ${peak.frequencyHz.toFixed(1)} Hz increased by ${((ampRatio - 1) * 100).toFixed(0)}% relative to baseline.`
        );
      }
    }
  }

  if (spectralShiftNotes.length === 0) {
    spectralShiftNotes.push('Frequency peaks remain consistent with historical baseline reference peaks.');
  }

  const classification =
    hasSignificantFeatureShift || hasSpectralShift
      ? 'Unusual deviation'
      : 'Normal relative to baseline';

  return {
    classification,
    deviatingFeatures,
    spectralShiftNotes,
  };
}
