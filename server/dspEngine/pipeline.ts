import type {
  AnalysisRun,
  Baseline,
  MeasurementAxis,
  MeasurementUnit,
  PreprocessingConfig,
  ValidationStatus,
} from '../../shared/types.ts';
import { evaluateAnomaly } from './anomaly.ts';
import { downsampleLTTB } from './downsample.ts';
import { computeFftAnalysis } from './fft.ts';
import { preprocessSignal } from './preprocess.ts';
import { computeRamanujanPeriodicity } from './ramanujan.ts';
import { computeStatisticalFeatures } from './statistics.ts';

export interface RunDspPipelineInput {
  analysisId: string;
  ownerId: string;
  datasetId: string;
  assetId: string;
  machineName: string;
  fileName: string;
  isSynthetic: boolean;
  samplingFrequency: number;
  measurementUnit: MeasurementUnit;
  axis: MeasurementAxis;
  rawSamples: number[];
  timestampsSec: number[];
  validationStatus: ValidationStatus;
  preprocessingConfig: PreprocessingConfig;
  baseline?: Baseline | null;
}

export function runDspPipeline(input: RunDspPipelineInput): Omit<AnalysisRun, 'createdAt'> {
  const { rawSamples, timestampsSec, samplingFrequency, preprocessingConfig, validationStatus } = input;

  const { cleaned } = preprocessSignal(rawSamples, samplingFrequency, preprocessingConfig);
  const statisticalFeatures = computeStatisticalFeatures(rawSamples, cleaned);
  const fftResults = computeFftAnalysis(cleaned, samplingFrequency, preprocessingConfig.window);
  const ramanujanResults = computeRamanujanPeriodicity(
    cleaned,
    samplingFrequency,
    fftResults.dominantFrequencyHz
  );
  const anomalyResults = evaluateAnomaly(
    validationStatus,
    statisticalFeatures,
    fftResults,
    input.baseline
  );

  // Downsample time-domain traces for responsive charting & bounded Firestore storage
  const rawSeries = rawSamples.map((v, i) => ({
    t: Number((timestampsSec[i] ?? i / samplingFrequency).toFixed(5)),
    v: Number(v.toFixed(5)),
  }));
  const filteredSeries = cleaned.map((v, i) => ({
    t: Number((timestampsSec[i] ?? i / samplingFrequency).toFixed(5)),
    v: Number(v.toFixed(5)),
  }));

  return {
    analysisId: input.analysisId,
    ownerId: input.ownerId,
    datasetId: input.datasetId,
    assetId: input.assetId,
    machineName: input.machineName,
    fileName: input.fileName,
    isSynthetic: input.isSynthetic,
    samplingFrequency,
    measurementUnit: input.measurementUnit,
    axis: input.axis,
    preprocessingConfig,
    statisticalFeatures,
    fftResults,
    ramanujanResults,
    downsampledWaveform: {
      raw: downsampleLTTB(rawSeries, 't', 'v', 500),
      filtered: downsampleLTTB(filteredSeries, 't', 'v', 500),
    },
    baselineId: input.baseline?.baselineId ?? null,
    anomalyResults,
    aiExplanation: null,
    analysisStatus: 'completed',
  };
}
