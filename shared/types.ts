export type MachineCategory =
  | 'Motors'
  | 'Pumps'
  | 'Fans'
  | 'Compressors'
  | 'Other rotating equipment';

export type MeasurementUnit = 'm/s2' | 'g' | 'mm/s';
export type MeasurementAxis = 'X' | 'Y' | 'Z' | 'Magnitude';
export type UserRole = 'technician' | 'owner' | 'researcher';
export type ThemePreference = 'dark' | 'light';

export type AnomalyClassification =
  | 'Normal relative to baseline'
  | 'Unusual deviation'
  | 'Insufficient baseline data'
  | 'Poor-quality measurement';

export type SyntheticScenarioId =
  | 'normal_motor'
  | 'periodic_impacts'
  | 'elevated_amplitude'
  | 'frequency_shift'
  | 'noisy_clipped';

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  unit: MeasurementUnit;
  theme: ThemePreference;
  retentionDays: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Asset {
  assetId: string;
  ownerId: string;
  machineName: string;
  machineType: MachineCategory;
  manufacturer: string;
  model: string;
  ratedRpm: number | null;
  powerKw: number | null;
  loadCondition: string;
  mountingType: string;
  activeBaselineId?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ValidationStatus {
  status: 'valid' | 'warning' | 'rejected';
  missingCount: number;
  timestampJitterPct: number;
  clippingDetected: boolean;
  messages: string[];
}

export interface Dataset {
  datasetId: string;
  ownerId: string;
  assetId: string;
  fileName: string;
  storagePath: string;
  isSynthetic: boolean;
  samplingFrequency: number;
  measurementUnit: MeasurementUnit;
  axis: MeasurementAxis;
  sampleCount: number;
  durationSeconds: number;
  validationStatus: ValidationStatus;
  uploadDate?: unknown;
}

export interface PreprocessingConfig {
  removeMean: boolean;
  detrend: boolean;
  window: 'hann' | 'hamming' | 'rectangular';
  filterType: 'none' | 'highpass' | 'bandpass' | 'lowpass';
  cutoffLowHz: number | null;
  cutoffHighHz: number | null;
}

export interface StatisticalFeatures {
  mean: number;
  stdDev: number;
  rms: number;
  peakToPeak: number;
  crestFactor: number;
  kurtosis: number;
  skewness: number;
  variance: number;
}

export interface FrequencyPeak {
  frequencyHz: number;
  amplitude: number;
  isHarmonic: boolean;
  harmonicOrder: number | null;
}

export interface FftResults {
  frequencyResolutionHz: number;
  spectralEnergy: number;
  dominantFrequencyHz: number;
  peaks: FrequencyPeak[];
  downsampledSpectrum: Array<{ f: number; amp: number }>;
}

export interface RamanujanPeriod {
  q: number;
  equivalentHz: number;
  energy: number;
  normalizedScore: number;
}

export interface RamanujanWindowRow {
  windowIndex: number;
  startTimeSec: number;
  scores: Array<{ q: number; score: number }>;
}

export interface RamanujanResults {
  qMin: number;
  qMax: number;
  topPeriods: RamanujanPeriod[];
  periodProfile: Array<{ q: number; equivalentHz: number; energy: number; normalizedScore: number }>;
  windowMatrix: RamanujanWindowRow[];
  windowComparisonSummary: string;
  fftComparisonNote: string;
}

export interface DeviatingFeature {
  feature: string;
  current: number;
  baselineMedian: number;
  madZScore: number;
  percentChange: number;
}

export interface AnomalyResults {
  classification: AnomalyClassification;
  deviatingFeatures: DeviatingFeature[];
  spectralShiftNotes: string[];
}

export interface AiExplanation {
  plainLanguageSummary: string;
  technicalObservations: string[];
  baselineComparisonNote: string;
  possibleInterpretationsWithUncertainty: string[];
  technicianInspectionQuestions: string[];
  dataLimitationsNote: string;
  generatedAt: string;
}

export interface AnalysisRun {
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
  preprocessingConfig: PreprocessingConfig;
  statisticalFeatures: StatisticalFeatures;
  fftResults: FftResults;
  ramanujanResults: RamanujanResults;
  downsampledWaveform: {
    raw: Array<{ t: number; v: number }>;
    filtered: Array<{ t: number; v: number }>;
  };
  baselineId?: string | null;
  anomalyResults: AnomalyResults;
  aiExplanation?: AiExplanation | null;
  analysisStatus: 'completed' | 'failed';
  createdAt?: unknown;
}

export interface BaselineFeatureStat {
  median: number;
  mad: number;
  mean: number;
  min: number;
  max: number;
}

export interface Baseline {
  baselineId: string;
  assetId: string;
  ownerId: string;
  baselineMeasurements: string[];
  featureStatistics: {
    rms: BaselineFeatureStat;
    crestFactor: BaselineFeatureStat;
    kurtosis: BaselineFeatureStat;
    peakToPeak: BaselineFeatureStat;
    dominantFreqHz: BaselineFeatureStat;
  };
  referencePeaks: Array<{ frequencyHz: number; amplitudeMedian: number }>;
  numberOfSamples: number;
  createdAt?: unknown;
}

export interface ReportRecord {
  reportId: string;
  analysisId: string;
  assetId: string;
  ownerId: string;
  reportPath: string;
  format: 'pdf' | 'csv';
  generatedAt?: unknown;
}
