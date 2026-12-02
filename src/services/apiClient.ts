import type {
  AiExplanation,
  AnalysisRun,
  Asset,
  Baseline,
  Dataset,
  MeasurementAxis,
  MeasurementUnit,
  PreprocessingConfig,
  ReportRecord,
  SyntheticScenarioId,
  ValidationStatus,
} from '../../shared/types.ts';
import type { SyntheticDatasetSpec } from '../../server/synthetic/syntheticGenerator.ts';
import { auth } from './firebase.ts';

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in.');
  }
  return user.getIdToken();
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') ?? '';
  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const errJson = (await res.json()) as { error?: { message?: string } };
      throw new Error(errJson.error?.message || `Request failed (${res.status})`);
    }
    throw new Error(`Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function fetchDemoScenarios(): Promise<SyntheticDatasetSpec[]> {
  const res = await fetch('/api/demo/scenarios');
  const data = await handleApiResponse<{ scenarios: SyntheticDatasetSpec[] }>(res);
  return data.scenarios;
}

export async function runDemoAnalysis(params: {
  scenarioId: SyntheticScenarioId;
  axis: MeasurementAxis;
  compareWithNormalBaseline: boolean;
  preprocessingConfig?: PreprocessingConfig;
}): Promise<{
  analysisRun: AnalysisRun;
  validationStatus: ValidationStatus;
  baseline: Baseline | null;
}> {
  const res = await fetch('/api/demo/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleApiResponse(res);
}

export async function runSignalSandbox(params: {
  frequencyHz: number;
  amplitude: number;
  noiseStd: number;
  secondaryFreqHz: number;
  secondaryAmplitude: number;
  waveformMode: 'harmonic' | 'impulse_train';
  samplingFrequency: number;
}): Promise<AnalysisRun> {
  const res = await fetch('/api/demo/sandbox', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await handleApiResponse<{ analysisRun: AnalysisRun }>(res);
  return data.analysisRun;
}

export interface UploadDatasetResponse {
  dataset: Dataset;
  preview: {
    headers: string[];
    rows: Array<Record<string, string | number>>;
    inferredSamplingHz: number | null;
    downsampledTrace: Array<{ t: number; v: number }>;
  };
}

export async function uploadDatasetToBackend(params: {
  assetId: string;
  samplingFrequency: number;
  measurementUnit: MeasurementUnit;
  axis: MeasurementAxis;
  file?: File;
  syntheticScenarioId?: SyntheticScenarioId;
}): Promise<UploadDatasetResponse> {
  const token = await getIdToken();
  const form = new FormData();
  form.append('assetId', params.assetId);
  form.append('samplingFrequency', String(params.samplingFrequency));
  form.append('measurementUnit', params.measurementUnit);
  form.append('axis', params.axis);
  if (params.syntheticScenarioId) {
    form.append('syntheticScenarioId', params.syntheticScenarioId);
  } else if (params.file) {
    form.append('file', params.file);
  }

  const res = await fetch('/api/datasets/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return handleApiResponse<UploadDatasetResponse>(res);
}

export async function executeServerAnalysis(params: {
  datasetId: string;
  assetId: string;
  machineName: string;
  fileName: string;
  isSynthetic: boolean;
  samplingFrequency: number;
  measurementUnit: MeasurementUnit;
  axis: MeasurementAxis;
  preprocessingConfig: PreprocessingConfig;
  baseline?: Baseline | null;
  syntheticScenarioId?: SyntheticScenarioId;
}): Promise<AnalysisRun> {
  const token = await getIdToken();
  const res = await fetch('/api/analysis', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await handleApiResponse<{ analysisRun: AnalysisRun }>(res);
  return data.analysisRun;
}

export async function requestGeminiExplanation(params: {
  analysis: AnalysisRun;
  asset?: Asset | null;
  baseline?: Baseline | null;
}): Promise<AiExplanation> {
  const token = await getIdToken();
  const res = await fetch(`/api/analysis/${encodeURIComponent(params.analysis.analysisId)}/explain`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      analysisPayload: params.analysis,
      assetContext: params.asset ?? null,
      baselineContext: params.baseline ?? null,
    }),
  });
  const data = await handleApiResponse<{ explanation: AiExplanation }>(res);
  return data.explanation;
}

export async function askGeminiQuestion(params: {
  analysis: AnalysisRun;
  asset?: Asset | null;
  baseline?: Baseline | null;
  question: string;
}): Promise<string> {
  const token = await getIdToken();
  const res = await fetch(`/api/analysis/${encodeURIComponent(params.analysis.analysisId)}/explain`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      analysisPayload: params.analysis,
      assetContext: params.asset ?? null,
      baselineContext: params.baseline ?? null,
      question: params.question,
    }),
  });
  const data = await handleApiResponse<{ answer: string }>(res);
  return data.answer;
}

export async function computeBaselineOnServer(
  assetId: string,
  analysisRuns: AnalysisRun[]
): Promise<Baseline> {
  const token = await getIdToken();
  const res = await fetch('/api/baselines', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ assetId, analysisRuns }),
  });
  const data = await handleApiResponse<{ baseline: Baseline }>(res);
  return data.baseline;
}

export async function generateAndDownloadReport(params: {
  analysis: AnalysisRun;
  asset?: Asset | null;
  baseline?: Baseline | null;
  format: 'pdf' | 'csv';
}): Promise<ReportRecord> {
  const token = await getIdToken();
  const res = await fetch('/api/reports', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      analysisPayload: params.analysis,
      asset: params.asset ?? null,
      baseline: params.baseline ?? null,
      format: params.format,
    }),
  });
  const data = await handleApiResponse<{ report: ReportRecord; downloadUrl: string }>(res);

  const fileRes = await fetch(data.downloadUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!fileRes.ok) {
    throw new Error('Failed to download generated report file.');
  }
  const blob = await fileRes.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vibrascope_${params.analysis.analysisId}.${params.format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  return data.report;
}
