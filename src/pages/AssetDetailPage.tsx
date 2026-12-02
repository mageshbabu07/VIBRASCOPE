import { useEffect, useState } from 'react';
import { ArrowLeft, CheckSquare, Square, UploadCloud } from 'lucide-react';
import type { AnalysisRun, Asset, Baseline } from '../../shared/types.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import { AnomalyStatusText } from '../components/common/StatusIndicator.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import { computeBaselineOnServer } from '../services/apiClient.ts';
import {
  formatTimestamp,
  getAssetBaselines,
  saveBaselineAndActivate,
} from '../services/firestoreRepo.ts';

interface AssetDetailPageProps {
  assetId: string;
  assets: Asset[];
  runs: AnalysisRun[];
  onNavigate: (path: string) => void;
}

export function AssetDetailPage({
  assetId,
  assets,
  runs,
  onNavigate,
}: AssetDetailPageProps) {
  const { user } = useAuth();
  const asset = assets.find((a) => a.assetId === assetId);
  const assetRuns = runs.filter((r) => r.assetId === assetId);

  const [baselines, setBaselines] = useState<Baseline[]>([]);
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([]);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !assetId) return;
    getAssetBaselines(user.uid, assetId)
      .then(setBaselines)
      .catch(() => {});
  }, [user, assetId, asset?.activeBaselineId]);

  const activeBaseline =
    baselines.find((b) => b.baselineId === asset?.activeBaselineId) ?? baselines[0] ?? null;

  const toggleRun = (id: string) => {
    setSelectedRunIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBuildBaseline = async () => {
    if (!asset || selectedRunIds.length < 2) return;
    setBuilding(true);
    setError(null);
    setNotice(null);
    try {
      const selectedRuns = assetRuns.filter((r) => selectedRunIds.includes(r.analysisId));
      const newBaseline = await computeBaselineOnServer(asset.assetId, selectedRuns);
      await saveBaselineAndActivate(newBaseline);
      setBaselines((prev) => [newBaseline, ...prev]);
      setSelectedRunIds([]);
      setNotice(`Baseline created from ${selectedRuns.length} measurements and activated for ${asset.machineName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to build baseline.');
    } finally {
      setBuilding(false);
    }
  };

  if (!asset) {
    return (
      <AppShell currentPath="/app/assets" onNavigate={onNavigate} title="Machine Not Found">
        <div className="space-y-4">
          <p className="text-sm text-slate-400">This machine record could not be found.</p>
          <button
            onClick={() => onNavigate('/app/assets')}
            className="text-xs font-medium text-cyan-400 hover:underline"
          >
            Back to Machines
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      currentPath="/app/assets"
      onNavigate={onNavigate}
      title={asset.machineName}
      breadcrumbs={['Machines', asset.machineName]}
      headerAction={
        <button
          onClick={() => onNavigate(`/app/acquire?assetId=${asset.assetId}`)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
        >
          <UploadCloud className="w-3.5 h-3.5" />
          <span>Acquire Reading</span>
        </button>
      }
    >
      <div className="space-y-8">
        <button
          onClick={() => onNavigate('/app/assets')}
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-200"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Machines</span>
        </button>

        {/* Machine Specifications & Active Baseline */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
            <h2 className="text-base font-semibold">Equipment Specifications</h2>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Category</dt>
                <dd className="font-medium mt-0.5">{asset.machineType}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Manufacturer / Model</dt>
                <dd className="font-medium mt-0.5">
                  {asset.manufacturer || '—'} {asset.model}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Rated Speed</dt>
                <dd className="font-mono mt-0.5">{asset.ratedRpm ? `${asset.ratedRpm} RPM` : 'Unspecified'}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Power Rating</dt>
                <dd className="font-mono mt-0.5">{asset.powerKw ? `${asset.powerKw} kW` : 'Unspecified'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">Operating Conditions</dt>
                <dd className="mt-0.5">{asset.loadCondition}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">Mounting</dt>
                <dd className="mt-0.5">{asset.mountingType}</dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Historical Baseline Reference</h2>
              <span className="text-xs font-mono text-slate-400">
                {activeBaseline ? `${activeBaseline.numberOfSamples} sample runs` : 'No active baseline'}
              </span>
            </div>

            {activeBaseline ? (
              <div className="grid sm:grid-cols-4 gap-4 text-xs font-mono">
                <div className="p-3 rounded bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-400 font-sans block">RMS Median</span>
                  <span className="text-sm font-semibold text-white">
                    {activeBaseline.featureStatistics.rms.median.toFixed(4)}
                  </span>
                  <span className="text-slate-500 block mt-0.5">
                    MAD ±{activeBaseline.featureStatistics.rms.mad.toFixed(4)}
                  </span>
                </div>
                <div className="p-3 rounded bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-400 font-sans block">Crest Median</span>
                  <span className="text-sm font-semibold text-white">
                    {activeBaseline.featureStatistics.crestFactor.median.toFixed(3)}
                  </span>
                  <span className="text-slate-500 block mt-0.5">
                    MAD ±{activeBaseline.featureStatistics.crestFactor.mad.toFixed(3)}
                  </span>
                </div>
                <div className="p-3 rounded bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-400 font-sans block">Kurtosis Median</span>
                  <span className="text-sm font-semibold text-white">
                    {activeBaseline.featureStatistics.kurtosis.median.toFixed(3)}
                  </span>
                  <span className="text-slate-500 block mt-0.5">
                    MAD ±{activeBaseline.featureStatistics.kurtosis.mad.toFixed(3)}
                  </span>
                </div>
                <div className="p-3 rounded bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-400 font-sans block">Dominant Freq</span>
                  <span className="text-sm font-semibold text-white">
                    {activeBaseline.featureStatistics.dominantFreqHz.median.toFixed(1)} Hz
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Select at least 2 validated healthy runs in the table below and click <strong>Establish Baseline</strong> to enable MAD anomaly detection for future readings.
              </p>
            )}

            {notice && <p className="text-xs text-emerald-400">{notice}</p>}
            {error && <p className="text-xs text-red-400">{error}</p>}
          </div>
        </div>

        {/* Machine Analysis History + Multi-run Baseline Builder */}
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Machine Measurement History</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Check 2 or more healthy measurements to establish an updated Median/MAD baseline.
              </p>
            </div>
            <button
              onClick={handleBuildBaseline}
              disabled={selectedRunIds.length < 2 || building}
              className="px-4 py-2 text-xs font-semibold bg-teal-500 text-slate-950 rounded-md hover:bg-teal-400 disabled:opacity-40 transition-colors"
            >
              {building
                ? 'Computing Baseline...'
                : `Establish Baseline (${selectedRunIds.length} selected)`}
            </button>
          </div>

          {assetRuns.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No analysis runs recorded for this machine yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-[#0B1120] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 text-left font-medium w-10">Base</th>
                    <th className="py-3 px-4 text-left font-medium">File</th>
                    <th className="py-3 px-4 text-right font-medium">RMS</th>
                    <th className="py-3 px-4 text-right font-medium">Kurtosis</th>
                    <th className="py-3 px-4 text-right font-medium">Peak Hz</th>
                    <th className="py-3 px-4 text-left font-medium">Status</th>
                    <th className="py-3 px-4 text-left font-medium">Recorded</th>
                    <th className="py-3 px-4 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {assetRuns.map((run) => {
                    const checked = selectedRunIds.includes(run.analysisId);
                    return (
                      <tr key={run.analysisId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => toggleRun(run.analysisId)}
                            aria-label="Select run for baseline"
                            className="text-slate-400 hover:text-cyan-400"
                          >
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-cyan-400" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">
                          {run.fileName}
                          {run.isSynthetic && <span className="ml-2 text-amber-500">· Synthetic</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {run.statisticalFeatures.rms.toFixed(3)} {run.measurementUnit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {run.statisticalFeatures.kurtosis.toFixed(2)}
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
                            Inspect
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
