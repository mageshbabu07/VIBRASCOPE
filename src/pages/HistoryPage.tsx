import { useState } from 'react';
import { ArrowLeftRight, Download, FileText } from 'lucide-react';
import type { AnalysisRun, Asset } from '../../shared/types.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import { AnomalyStatusText } from '../components/common/StatusIndicator.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import { generateAndDownloadReport } from '../services/apiClient.ts';
import {
  formatTimestamp,
  getAssetBaselines,
  saveReportRecord,
} from '../services/firestoreRepo.ts';

interface HistoryPageProps {
  assets: Asset[];
  runs: AnalysisRun[];
  onNavigate: (path: string) => void;
}

export function HistoryPage({ assets, runs, onNavigate }: HistoryPageProps) {
  const { user } = useAuth();
  const [assetFilter, setAssetFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const filtered = runs.filter((r) => {
    if (assetFilter !== 'All' && r.assetId !== assetFilter) return false;
    if (statusFilter !== 'All' && r.anomalyResults.classification !== statusFilter) return false;
    return true;
  });

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleDirectDownload = async (run: AnalysisRun, format: 'pdf' | 'csv') => {
    if (!user) return;
    const key = `${run.analysisId}:${format}`;
    setDownloadingKey(key);
    setDownloadError(null);
    try {
      const asset = assets.find((a) => a.assetId === run.assetId) ?? null;
      let baseline = null;
      if (run.baselineId) {
        const list = await getAssetBaselines(user.uid, run.assetId);
        baseline = list.find((b) => b.baselineId === run.baselineId) ?? null;
      }
      const record = await generateAndDownloadReport({
        analysis: run,
        asset,
        baseline,
        format,
      });
      await saveReportRecord(record);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : `Failed to download ${format.toUpperCase()} report.`
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const runA = runs.find((r) => r.analysisId === compareIds[0]);
  const runB = runs.find((r) => r.analysisId === compareIds[1]);

  return (
    <AppShell
      currentPath="/app/history"
      onNavigate={onNavigate}
      title="Analysis History & Comparison"
      breadcrumbs={['Workspace', 'History & Reports']}
    >
      <div className="space-y-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-4">
          <select
            value={assetFilter}
            onChange={(e) => setAssetFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-md"
          >
            <option value="All">All Machines</option>
            {assets.map((a) => (
              <option key={a.assetId} value={a.assetId}>
                {a.machineName}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-md"
          >
            <option value="All">All Statuses</option>
            <option value="Normal relative to baseline">Normal relative to baseline</option>
            <option value="Unusual deviation">Unusual deviation</option>
            <option value="Insufficient baseline data">Insufficient baseline data</option>
            <option value="Poor-quality measurement">Poor-quality measurement</option>
          </select>

          <span className="text-xs text-slate-500 dark:text-slate-400 ml-auto">
            Select up to 2 sessions below for side-by-side comparison
          </span>
        </div>

        {downloadError && (
          <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-400">
            {downloadError}
          </div>
        )}

        {/* Side-by-Side Comparison Card */}
        {runA && runB && (
          <div className="bg-white dark:bg-[#0F172A] border border-cyan-500/40 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-semibold">Side-by-Side Measurement Comparison</h2>
              </div>
              <button
                onClick={() => setCompareIds([])}
                className="text-xs text-slate-400 hover:text-white"
              >
                Clear Comparison
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 text-left">Metric</th>
                    <th className="py-2 text-right">{runA.machineName} ({runA.fileName})</th>
                    <th className="py-2 text-right">{runB.machineName} ({runB.fileName})</th>
                    <th className="py-2 text-right">Delta (B - A)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                  {(
                    [
                      ['RMS', runA.statisticalFeatures.rms, runB.statisticalFeatures.rms],
                      ['Peak-to-Peak', runA.statisticalFeatures.peakToPeak, runB.statisticalFeatures.peakToPeak],
                      ['Crest Factor', runA.statisticalFeatures.crestFactor, runB.statisticalFeatures.crestFactor],
                      ['Kurtosis', runA.statisticalFeatures.kurtosis, runB.statisticalFeatures.kurtosis],
                      ['Dominant Hz', runA.fftResults.dominantFrequencyHz, runB.fftResults.dominantFrequencyHz],
                    ] as Array<[string, number, number]>
                  ).map(([label, a, b]) => {
                    const diff = b - a;
                    return (
                      <tr key={label}>
                        <td className="py-2 font-sans">{label}</td>
                        <td className="py-2 text-right">{a.toFixed(4)}</td>
                        <td className="py-2 text-right">{b.toFixed(4)}</td>
                        <td
                          className={`py-2 text-right ${
                            Math.abs(diff) > 0.001 ? 'text-cyan-400' : 'text-slate-400'
                          }`}
                        >
                          {diff > 0 ? '+' : ''}
                          {diff.toFixed(4)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* History Table */}
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No analysis sessions match your current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 text-left font-medium">Compare</th>
                    <th className="py-3 px-4 text-left font-medium">Machine</th>
                    <th className="py-3 px-4 text-left font-medium">Dataset</th>
                    <th className="py-3 px-4 text-right font-medium">RMS</th>
                    <th className="py-3 px-4 text-right font-medium">Dominant Hz</th>
                    <th className="py-3 px-4 text-left font-medium">Status</th>
                    <th className="py-3 px-4 text-left font-medium">Date</th>
                    <th className="py-3 px-4 text-right font-medium">Actions & Reports</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.map((run) => {
                    const selected = compareIds.includes(run.analysisId);
                    const pdfBusy = downloadingKey === `${run.analysisId}:pdf`;
                    const csvBusy = downloadingKey === `${run.analysisId}:csv`;
                    return (
                      <tr key={run.analysisId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleCompare(run.analysisId)}
                            aria-label={`Select ${run.fileName} for comparison`}
                            className="accent-cyan-500"
                          />
                        </td>
                        <td className="py-3 px-4 font-medium">
                          {run.machineName}
                          {run.isSynthetic && (
                            <span className="ml-2 text-xs font-mono text-amber-500">· Synthetic</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {run.fileName}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {run.statisticalFeatures.rms.toFixed(3)} {run.measurementUnit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {run.fftResults.dominantFrequencyHz.toFixed(1)} Hz
                        </td>
                        <td className="py-3 px-4">
                          <AnomalyStatusText classification={run.anomalyResults.classification} />
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                          {formatTimestamp(run.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                          <button
                            onClick={() => onNavigate(`/app/analysis/${run.analysisId}`)}
                            className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                          >
                            Workspace
                          </button>
                          <button
                            onClick={() => onNavigate(`/app/reports/${run.analysisId}`)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-300 hover:text-white"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            onClick={() => handleDirectDownload(run, 'pdf')}
                            disabled={downloadingKey !== null}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-500 hover:text-teal-400 disabled:opacity-40"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{pdfBusy ? 'PDF...' : 'PDF'}</span>
                          </button>
                          <button
                            onClick={() => handleDirectDownload(run, 'csv')}
                            disabled={downloadingKey !== null}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-white disabled:opacity-40"
                          >
                            <span>{csvBusy ? 'CSV...' : 'CSV'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
