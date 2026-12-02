import { ArrowRight, Plus, UploadCloud } from 'lucide-react';
import type { AnalysisRun, Asset } from '../../shared/types.ts';
import { MachineTrendChart } from '../components/charts/SignalCharts.tsx';
import { AnomalyStatusText } from '../components/common/StatusIndicator.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import { formatTimestamp } from '../services/firestoreRepo.ts';

interface DashboardPageProps {
  assets: Asset[];
  runs: AnalysisRun[];
  onNavigate: (path: string) => void;
}

export function DashboardPage({ assets, runs, onNavigate }: DashboardPageProps) {
  const machinesWithMeasurements = new Set(runs.map((r) => r.assetId)).size;
  const activeWarnings = runs.filter(
    (r) => r.anomalyResults.classification === 'Unusual deviation'
  ).length;

  const recentRuns = runs.slice(0, 6);
  const trendData = runs
    .slice(0, 12)
    .reverse()
    .map((r, idx) => ({
      label: `#${idx + 1} ${r.machineName.slice(0, 10)}`,
      rms: Number(r.statisticalFeatures.rms.toFixed(4)),
      crestFactor: Number(r.statisticalFeatures.crestFactor.toFixed(3)),
    }));

  const hasOnlySynthetic = runs.length > 0 && runs.every((r) => r.isSynthetic);

  return (
    <AppShell
      currentPath="/app/dashboard"
      onNavigate={onNavigate}
      title="Engineering Overview"
      breadcrumbs={['Workspace', 'Dashboard']}
      headerAction={
        <button
          onClick={() => onNavigate('/app/acquire')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
        >
          <UploadCloud className="w-3.5 h-3.5" />
          <span>Upload Vibration CSV</span>
        </button>
      }
    >
      <div className="space-y-8">
        {/* Top Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <span className="text-xs text-slate-500 dark:text-slate-400">Registered Machines</span>
            <p className="text-3xl font-mono font-bold mt-2 tabular-nums">{assets.length}</p>
          </div>
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <span className="text-xs text-slate-500 dark:text-slate-400">With Measurements</span>
            <p className="text-3xl font-mono font-bold mt-2 tabular-nums">{machinesWithMeasurements}</p>
          </div>
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <span className="text-xs text-slate-500 dark:text-slate-400">Analysis Sessions</span>
            <p className="text-3xl font-mono font-bold mt-2 tabular-nums">{runs.length}</p>
          </div>
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <span className="text-xs text-slate-500 dark:text-slate-400">Deviation Warnings</span>
            <p
              className={`text-3xl font-mono font-bold mt-2 tabular-nums ${
                activeWarnings > 0 ? 'text-amber-500' : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {activeWarnings}
            </p>
          </div>
        </div>

        {/* Trend & Quick Actions */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">RMS & Crest Factor Measurement Trend</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {runs.length === 0
                    ? 'No measurements uploaded yet — register a machine and acquire data to view trends.'
                    : hasOnlySynthetic
                    ? 'Current sessions contain synthetic demonstration data only (no fabricated health scores).'
                    : 'Measured RMS vibration and crest factor across recent sessions.'}
                </p>
              </div>
            </div>

            {trendData.length > 0 ? (
              <MachineTrendChart data={trendData} unit={runs[0]?.measurementUnit ?? 'm/s2'} />
            ) : (
              <div className="h-[260px] flex flex-col items-center justify-center border border-dashed border-slate-300 dark:border-slate-800 rounded-md text-center p-6 space-y-3">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Insufficient measurement data for trend plotting.
                </p>
                <button
                  onClick={() => onNavigate('/app/acquire')}
                  className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
                >
                  Acquire First Signal
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <h2 className="text-base font-semibold">Quick Actions</h2>
              <div className="space-y-2.5">
                <button
                  onClick={() => onNavigate('/app/assets')}
                  className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Plus className="w-4 h-4 text-cyan-500" />
                    <span>Register Machine Asset</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </button>
                <button
                  onClick={() => onNavigate('/app/acquire')}
                  className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <UploadCloud className="w-4 h-4 text-teal-500" />
                    <span>Upload CSV / Load Synthetic</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Baselines require at least 2 validated healthy measurements per machine before MAD anomaly comparisons are enabled.
            </div>
          </div>
        </div>

        {/* Recent Analysis Sessions */}
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold">Latest Machine Activity</h2>
            <button
              onClick={() => onNavigate('/app/history')}
              className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              View All History
            </button>
          </div>

          {recentRuns.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No analysis sessions recorded yet. Upload a CSV or run a synthetic scenario from Data Acquisition.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 text-left font-medium">Machine</th>
                    <th className="py-3 px-4 text-left font-medium">Source File</th>
                    <th className="py-3 px-4 text-right font-medium">RMS</th>
                    <th className="py-3 px-4 text-right font-medium">Dominant Hz</th>
                    <th className="py-3 px-4 text-left font-medium">Assessment</th>
                    <th className="py-3 px-4 text-left font-medium">Date</th>
                    <th className="py-3 px-4 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {recentRuns.map((run) => (
                    <tr key={run.analysisId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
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
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => onNavigate(`/app/analysis/${run.analysisId}`)}
                          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                        >
                          Open Workspace
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
