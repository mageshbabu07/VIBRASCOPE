import { useEffect, useState } from 'react';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import type { AnalysisRun, Asset, Baseline } from '../../shared/types.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import { AnomalyStatusText } from '../components/common/StatusIndicator.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import { generateAndDownloadReport } from '../services/apiClient.ts';
import {
  formatTimestamp,
  getAnalysisRunById,
  getAssetBaselines,
  saveReportRecord,
} from '../services/firestoreRepo.ts';

interface ReportPageProps {
  analysisId: string;
  assets: Asset[];
  onNavigate: (path: string) => void;
}

export function ReportPage({ analysisId, assets, onNavigate }: ReportPageProps) {
  const { user } = useAuth();
  const [run, setRun] = useState<AnalysisRun | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!analysisId || !user) return;
    getAnalysisRunById(analysisId)
      .then(async (fetched) => {
        setRun(fetched);
        if (fetched?.baselineId) {
          const list = await getAssetBaselines(user.uid, fetched.assetId);
          setBaseline(list.find((b) => b.baselineId === fetched.baselineId) ?? null);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load report data.'))
      .finally(() => setLoading(false));
  }, [analysisId, user]);

  const asset = assets.find((a) => a.assetId === run?.assetId) ?? null;

  const handleExport = async (format: 'pdf' | 'csv') => {
    if (!run) return;
    setExporting(format);
    setError(null);
    try {
      const record = await generateAndDownloadReport({
        analysis: run,
        asset,
        baseline,
        format,
      });
      await saveReportRecord(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to export ${format.toUpperCase()} report.`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <AppShell
      currentPath="/app/history"
      onNavigate={onNavigate}
      title="Engineering Analysis Report"
      breadcrumbs={['History & Reports', run?.machineName ?? 'Report']}
      headerAction={
        run && (
          <div className="flex items-center gap-2 no-print">
            <button
              onClick={() => handleExport('csv')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'csv' ? 'Exporting...' : 'Export CSV'}</span>
            </button>
            <button
              onClick={() => handleExport('pdf')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'pdf' ? 'Building PDF...' : 'Export PDF'}</span>
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        )
      }
    >
      <div className="space-y-6 max-w-4xl">
        <button
          onClick={() => onNavigate(`/app/analysis/${analysisId}`)}
          className="no-print inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-200"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Analysis Workspace</span>
        </button>

        {loading && <p className="text-sm font-mono text-slate-400">Loading report...</p>}
        {error && <p className="text-sm text-red-400">{error}</p>}

        {run && (
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-8 space-y-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
              <div>
                <h2 className="font-display text-xl font-bold">
                  VibraScope Vibration Inspection Report
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                  Run ID: {run.analysisId} · Recorded: {formatTimestamp(run.createdAt)}
                </p>
                {run.isSynthetic && (
                  <p className="text-xs font-semibold text-amber-500 mt-2">
                    NOTICE: SYNTHETIC DEMONSTRATION DATASET — NOT ACTUAL INDUSTRIAL MEASUREMENTS
                  </p>
                )}
              </div>
              <AnomalyStatusText classification={run.anomalyResults.classification} />
            </div>

            <div className="grid sm:grid-cols-2 gap-6 text-xs">
              <div className="space-y-2">
                <h3 className="font-semibold text-sm">Machine Details</h3>
                <p>Machine: <span className="font-medium">{run.machineName}</span></p>
                <p>Category: {asset?.machineType ?? 'Unspecified'}</p>
                <p>Model: {asset?.manufacturer || '—'} {asset?.model}</p>
                <p>Operating Conditions: {asset?.loadCondition || 'Unspecified'}</p>
              </div>
              <div className="space-y-2">
                <h3 className="font-semibold text-sm">Dataset & Signal Quality</h3>
                <p>File: <span className="font-mono">{run.fileName}</span></p>
                <p>Sampling Rate: <span className="font-mono">{run.samplingFrequency} Hz</span></p>
                <p>Axis / Unit: <span className="font-mono">{run.axis} / {run.measurementUnit}</span></p>
                <p>Baseline Samples: <span className="font-mono">{baseline?.numberOfSamples ?? 0}</span></p>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-semibold text-sm">Statistical Measurements</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                {[
                  ['RMS', run.statisticalFeatures.rms],
                  ['Peak-to-Peak', run.statisticalFeatures.peakToPeak],
                  ['Crest Factor', run.statisticalFeatures.crestFactor],
                  ['Kurtosis', run.statisticalFeatures.kurtosis],
                  ['Std Dev', run.statisticalFeatures.stdDev],
                  ['Skewness', run.statisticalFeatures.skewness],
                  ['Mean (Raw)', run.statisticalFeatures.mean],
                  ['Variance', run.statisticalFeatures.variance],
                ].map(([label, val]) => (
                  <div key={String(label)} className="p-3 rounded bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-400 font-sans block">{label}</span>
                    <span className="text-sm font-semibold">{Number(val).toFixed(4)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <h3 className="font-semibold text-sm">Detected FFT Peaks</h3>
                <ul className="text-xs font-mono space-y-1.5 text-slate-600 dark:text-slate-300">
                  {run.fftResults.peaks.slice(0, 6).map((p, idx) => (
                    <li key={idx}>
                      {p.frequencyHz.toFixed(2)} Hz — {p.amplitude.toFixed(4)} {run.measurementUnit}
                      {p.harmonicOrder ? ` (${p.harmonicOrder}x)` : ''}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="font-semibold text-sm">Ramanujan Periodicity Results</h3>
                <ul className="text-xs font-mono space-y-1.5 text-slate-600 dark:text-slate-300">
                  {run.ramanujanResults.topPeriods.slice(0, 5).map((r, idx) => (
                    <li key={idx}>
                      q={r.q} ({r.equivalentHz.toFixed(2)} Hz) — Score: {r.normalizedScore.toFixed(3)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="font-semibold text-sm">Anomaly & Baseline Evidence</h3>
              {run.anomalyResults.spectralShiftNotes.map((n, i) => (
                <p key={i} className="text-xs text-slate-600 dark:text-slate-300">• {n}</p>
              ))}
            </div>

            {run.aiExplanation && (
              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="font-semibold text-sm">AI-Generated Technical Explanation (Non-Diagnostic)</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {run.aiExplanation.plainLanguageSummary}
                </p>
                <div className="space-y-1">
                  <span className="text-xs font-semibold block">Inspection Questions:</span>
                  {run.aiExplanation.technicianInspectionQuestions.map((q, i) => (
                    <p key={i} className="text-xs text-slate-600 dark:text-slate-300">• {q}</p>
                  ))}
                </div>
                <p className="text-xs text-amber-500">
                  Uncertainty & Limitations: {run.aiExplanation.dataLimitationsNote}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
