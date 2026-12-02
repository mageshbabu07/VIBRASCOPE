import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Play, UploadCloud } from 'lucide-react';
import type {
  Asset,
  MeasurementAxis,
  MeasurementUnit,
  PreprocessingConfig,
  SyntheticScenarioId,
} from '../../shared/types.ts';
import type { SyntheticDatasetSpec } from '../../server/synthetic/syntheticGenerator.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import { ValidationStatusText } from '../components/common/StatusIndicator.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import {
  executeServerAnalysis,
  fetchDemoScenarios,
  uploadDatasetToBackend,
  type UploadDatasetResponse,
} from '../services/apiClient.ts';
import {
  getAssetBaselines,
  saveAnalysisRun,
  saveDatasetMetadata,
} from '../services/firestoreRepo.ts';

interface AcquirePageProps {
  assets: Asset[];
  initialAssetId?: string;
  onNavigate: (path: string) => void;
}

export function AcquirePage({ assets, initialAssetId, onNavigate }: AcquirePageProps) {
  const { user, profile } = useAuth();
  const [sourceMode, setSourceMode] = useState<'csv' | 'synthetic'>('csv');
  const [assetId, setAssetId] = useState(initialAssetId || assets[0]?.assetId || '');
  const [samplingFrequency, setSamplingFrequency] = useState('1000');
  const [unit, setUnit] = useState<MeasurementUnit>(profile?.unit ?? 'm/s2');
  const [axis, setAxis] = useState<MeasurementAxis>('Z');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [scenarios, setScenarios] = useState<SyntheticDatasetSpec[]>([]);
  const [selectedScenario, setSelectedScenario] = useState<SyntheticScenarioId>('normal_motor');

  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [uploadResult, setUploadResult] = useState<UploadDatasetResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId && assets.length > 0) {
      setAssetId(assets[0].assetId);
    }
  }, [assets, assetId]);

  useEffect(() => {
    fetchDemoScenarios().then(setScenarios).catch(() => {});
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setSelectedFile(file);
      setUploadResult(null);
      setError(null);
    }
  };

  const handleValidateAndStage = async () => {
    if (!assetId) {
      setError('Please register or select a machine asset first.');
      return;
    }
    const fsNum = Number(samplingFrequency);
    if (!Number.isFinite(fsNum) || fsNum <= 0) {
      setError('Sampling frequency must be a positive number in Hz.');
      return;
    }
    if (sourceMode === 'csv' && !selectedFile) {
      setError('Please select or drop a .csv vibration file.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const res = await uploadDatasetToBackend({
        assetId,
        samplingFrequency: fsNum,
        measurementUnit: unit,
        axis,
        file: sourceMode === 'csv' ? selectedFile! : undefined,
        syntheticScenarioId: sourceMode === 'synthetic' ? selectedScenario : undefined,
      });
      await saveDatasetMetadata(res.dataset);
      setUploadResult(res);
    } catch (err) {
      setUploadResult(null);
      setError(err instanceof Error ? err.message : 'Dataset validation failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunAnalysis = async () => {
    if (!uploadResult || !user) return;
    setAnalyzing(true);
    setError(null);
    try {
      const targetAsset = assets.find((a) => a.assetId === uploadResult.dataset.assetId);
      let activeBaseline = null;
      if (targetAsset?.activeBaselineId) {
        const list = await getAssetBaselines(user.uid, targetAsset.assetId);
        activeBaseline = list.find((b) => b.baselineId === targetAsset.activeBaselineId) ?? list[0] ?? null;
      }

      const defaultPrep: PreprocessingConfig = {
        removeMean: true,
        detrend: false,
        window: 'hann',
        filterType: 'none',
        cutoffLowHz: null,
        cutoffHighHz: null,
      };

      const run = await executeServerAnalysis({
        datasetId: uploadResult.dataset.datasetId,
        assetId: uploadResult.dataset.assetId,
        machineName: targetAsset?.machineName ?? 'Registered Machine',
        fileName: uploadResult.dataset.fileName,
        isSynthetic: uploadResult.dataset.isSynthetic,
        samplingFrequency: uploadResult.dataset.samplingFrequency,
        measurementUnit: uploadResult.dataset.measurementUnit,
        axis: uploadResult.dataset.axis,
        preprocessingConfig: defaultPrep,
        baseline: activeBaseline,
        syntheticScenarioId: sourceMode === 'synthetic' ? selectedScenario : undefined,
      });

      await saveAnalysisRun(run);
      onNavigate(`/app/analysis/${run.analysisId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis execution failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <AppShell
      currentPath="/app/acquire"
      onNavigate={onNavigate}
      title="Data Acquisition"
      breadcrumbs={['Workspace', 'Data Acquisition']}
    >
      <div className="space-y-8">
        {assets.length === 0 && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-amber-200">
              No machines registered yet. Register an equipment asset before uploading sensor measurements.
            </p>
            <button
              onClick={() => onNavigate('/app/assets')}
              className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-md hover:bg-amber-400"
            >
              Add Machine
            </button>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Form Column */}
          <div className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <h2 className="text-base font-semibold">Measurement Source</h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => { setSourceMode('csv'); setUploadResult(null); setError(null); }}
                  className={`px-3 py-1 text-xs font-medium rounded ${
                    sourceMode === 'csv'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  CSV File Upload
                </button>
                <button
                  type="button"
                  onClick={() => { setSourceMode('synthetic'); setUploadResult(null); setError(null); }}
                  className={`px-3 py-1 text-xs font-medium rounded ${
                    sourceMode === 'synthetic'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Synthetic Sample Dataset
                </button>
              </div>
            </div>

            {/* Machine & Sensor Metadata */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-300">
                  Target Machine Asset *
                </label>
                <select
                  value={assetId}
                  onChange={(e) => setAssetId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  {assets.length === 0 && <option value="">No machines registered</option>}
                  {assets.map((a) => (
                    <option key={a.assetId} value={a.assetId}>
                      {a.machineName} ({a.machineType})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-300">
                  Sampling Frequency (Hz) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={500000}
                  step="0.1"
                  value={samplingFrequency}
                  onChange={(e) => setSamplingFrequency(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-300">
                  Measurement Axis *
                </label>
                <select
                  value={axis}
                  onChange={(e) => setAxis(e.target.value as MeasurementAxis)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="Z">Z-Axis (Vertical / Radial)</option>
                  <option value="X">X-Axis (Horizontal)</option>
                  <option value="Y">Y-Axis (Axial)</option>
                  <option value="Magnitude">Tri-Axial Vector Magnitude</option>
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-300">
                  Sensor Engineering Unit *
                </label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  <option value="m/s2">Acceleration (m/s²)</option>
                  <option value="g">Acceleration (g)</option>
                  <option value="mm/s">Velocity (mm/s)</option>
                </select>
              </div>
            </div>

            {sourceMode === 'csv' ? (
              <div
                onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
                  dragActive
                    ? 'border-cyan-500 bg-cyan-500/10'
                    : 'border-slate-300 dark:border-slate-700 hover:border-cyan-500/60'
                }`}
              >
                <UploadCloud className="w-8 h-8 mx-auto text-cyan-500 mb-3" />
                <p className="text-sm font-medium">
                  {selectedFile ? selectedFile.name : 'Drag & drop vibration CSV file here'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {selectedFile
                    ? `${(selectedFile.size / 1024).toFixed(1)} KB selected`
                    : 'Supports .csv up to 10 MB (max 250,000 rows)'}
                </p>
                <label className="mt-4 inline-block px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                  <span>Browse CSV File</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setSelectedFile(f);
                      setUploadResult(null);
                      setError(null);
                    }}
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-amber-500 font-medium">
                  Synthetic Demonstration Datasets — Clearly labeled, generated mathematically for testing without hardware.
                </p>
                <div className="space-y-2">
                  {scenarios.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        setSelectedScenario(sc.id);
                        setSamplingFrequency(String(sc.samplingFrequency));
                        setUnit(sc.unit);
                        setUploadResult(null);
                        setError(null);
                      }}
                      className={`w-full text-left p-3.5 rounded-md border transition-colors ${
                        selectedScenario === sc.id
                          ? 'border-cyan-500 bg-cyan-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{sc.title}</span>
                        <span className="text-xs font-mono text-slate-400">{sc.samplingFrequency} Hz</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{sc.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleValidateAndStage}
                disabled={uploading || !assetId}
                className="px-5 py-2.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 disabled:opacity-40 transition-colors"
              >
                {uploading ? 'Validating CSV...' : 'Validate & Preview Signal'}
              </button>
            </div>
          </div>

          {/* Right Documentation & Validation Preview Column */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-cyan-500" />
                <h2 className="text-base font-semibold">Supported CSV Format</h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Files must include a header row, at least 128 valid rows, and uniform sampling at your declared <span className="font-mono">fs</span> (Nyquist limit = <span className="font-mono">fs / 2</span>).
              </p>
              <pre className="p-3 rounded bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">
{`timestamp_s,acc_x,acc_y,acc_z
0.000,0.842,0.411,1.150
0.001,0.819,0.520,1.284
0.002,0.774,0.618,1.341`}
              </pre>
              <ul className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <li>• Accepted time/index columns: <span className="font-mono">timestamp_s, time_ms, time, index</span></li>
                <li>• Accepted axes: <span className="font-mono">acc_x/x, acc_y/y, acc_z/z</span></li>
                <li>• Rejects files with &gt; 5% missing/NaN values or &lt; 128 samples</li>
              </ul>
            </div>

            {uploadResult && (
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <ValidationStatusText status={uploadResult.dataset.validationStatus.status} />
                  <span className="text-xs font-mono text-slate-400">
                    {uploadResult.dataset.sampleCount} samples · {uploadResult.dataset.durationSeconds}s
                  </span>
                </div>

                <ul className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                  {uploadResult.dataset.validationStatus.messages.map((m, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-500 shrink-0 mt-0.5" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>

                {uploadResult.preview.rows.length > 0 && (
                  <div className="overflow-x-auto max-h-44 border border-slate-200 dark:border-slate-800 rounded">
                    <table className="w-full text-[11px] font-mono">
                      <thead className="bg-slate-50 dark:bg-[#070B14] border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          {uploadResult.preview.headers.map((h) => (
                            <th key={h} className="py-1.5 px-2 text-left text-slate-400">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {uploadResult.preview.rows.slice(0, 6).map((row, rIdx) => (
                          <tr key={rIdx} className="border-b border-slate-200/50 dark:border-slate-800/50">
                            {uploadResult.preview.headers.map((h) => (
                              <td key={h} className="py-1 px-2">
                                {String(row[h] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleRunAnalysis}
                  disabled={analyzing}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-teal-500 text-slate-950 rounded-md hover:bg-teal-400 disabled:opacity-50 transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{analyzing ? 'Running DSP Engine...' : 'Run Deterministic Signal Analysis'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
