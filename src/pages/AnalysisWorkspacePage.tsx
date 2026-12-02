import React, { useEffect, useState } from 'react';
import {
  FileText,
  MessageSquare,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type {
  AnalysisRun,
  Asset,
  Baseline,
  PreprocessingConfig,
  SyntheticScenarioId,
} from '../../shared/types.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import {
  FftSpectrumChart,
  RamanujanPeriodicityChart,
  WaveformChart,
} from '../components/charts/SignalCharts.tsx';
import { AnomalyStatusText } from '../components/common/StatusIndicator.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import {
  askGeminiQuestion,
  executeServerAnalysis,
  requestGeminiExplanation,
  runDemoAnalysis,
} from '../services/apiClient.ts';
import {
  attachAiExplanation,
  getAnalysisRunById,
  getAssetBaselines,
  saveAnalysisRun,
} from '../services/firestoreRepo.ts';

interface AnalysisWorkspaceProps {
  analysisId?: string;
  isDemoMode?: boolean;
  assets?: Asset[];
  onNavigate: (path: string) => void;
}

export function AnalysisWorkspacePage({
  analysisId,
  isDemoMode = false,
  assets = [],
  onNavigate,
}: AnalysisWorkspaceProps) {
  const { user } = useAuth();
  const [run, setRun] = useState<AnalysisRun | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Demo mode controls
  const [demoScenario, setDemoScenario] = useState<SyntheticScenarioId>('periodic_impacts');

  // Preprocessing controls
  const [prep, setPrep] = useState<PreprocessingConfig>({
    removeMean: true,
    detrend: false,
    window: 'hann',
    filterType: 'none',
    cutoffLowHz: null,
    cutoffHighHz: null,
  });
  const [recomputing, setRecomputing] = useState(false);

  // AI Explanation & Q&A
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [qaHistory, setQaHistory] = useState<Array<{ q: string; a: string }>>([]);
  const [qaBusy, setQaBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    if (isDemoMode) {
      runDemoAnalysis({
        scenarioId: demoScenario,
        axis: 'Z',
        compareWithNormalBaseline: true,
        preprocessingConfig: prep,
      })
        .then((res) => {
          if (!cancelled) {
            setRun(res.analysisRun);
            setBaseline(res.baseline);
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to run demo analysis.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (!analysisId || !user) {
      setLoading(false);
      return;
    }

    getAnalysisRunById(analysisId)
      .then(async (fetched) => {
        if (cancelled) return;
        if (!fetched) {
          setError('Analysis session not found.');
          return;
        }
        setRun(fetched);
        setPrep(fetched.preprocessingConfig);
        if (fetched.baselineId) {
          const list = await getAssetBaselines(user.uid, fetched.assetId);
          const match = list.find((b) => b.baselineId === fetched.baselineId) ?? null;
          if (!cancelled) setBaseline(match);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load analysis run.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [analysisId, isDemoMode, demoScenario, user]);

  const handleRecompute = async () => {
    if (!run) return;
    setRecomputing(true);
    setError(null);
    try {
      if (isDemoMode) {
        const res = await runDemoAnalysis({
          scenarioId: demoScenario,
          axis: run.axis,
          compareWithNormalBaseline: true,
          preprocessingConfig: prep,
        });
        setRun(res.analysisRun);
        setBaseline(res.baseline);
      } else {
        const updated = await executeServerAnalysis({
          datasetId: run.datasetId,
          assetId: run.assetId,
          machineName: run.machineName,
          fileName: run.fileName,
          isSynthetic: run.isSynthetic,
          samplingFrequency: run.samplingFrequency,
          measurementUnit: run.measurementUnit,
          axis: run.axis,
          preprocessingConfig: prep,
          baseline,
        });
        await saveAnalysisRun(updated);
        onNavigate(`/app/analysis/${updated.analysisId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to recompute DSP pipeline.');
    } finally {
      setRecomputing(false);
    }
  };

  const handleGenerateExplanation = async () => {
    if (!run || isDemoMode) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const asset = assets.find((a) => a.assetId === run.assetId) ?? null;
      const explanation = await requestGeminiExplanation({
        analysis: run,
        asset,
        baseline,
      });
      await attachAiExplanation(run.analysisId, explanation);
      setRun({ ...run, aiExplanation: explanation });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to generate explanation.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!run || !question.trim() || isDemoMode) return;
    const qText = question.trim();
    setQuestion('');
    setQaBusy(true);
    setAiError(null);
    try {
      const asset = assets.find((a) => a.assetId === run.assetId) ?? null;
      const answer = await askGeminiQuestion({
        analysis: run,
        asset,
        baseline,
        question: qText,
      });
      setQaHistory((prev) => [...prev, { q: qText, a: answer }]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to answer question.');
    } finally {
      setQaBusy(false);
    }
  };

  const content = (
    <div className="space-y-6">
      {isDemoMode && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-amber-300">
              Synthetic Demonstration Workspace — Not Actual Field Measurements
            </p>
            <p className="text-xs text-slate-300">
              Explore deterministic DSP, FFT, and Ramanujan periodicity without hardware. Sign in to save machines, baselines, AI explanations, and PDF reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={demoScenario}
              onChange={(e) => setDemoScenario(e.target.value as SyntheticScenarioId)}
              className="px-3 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded-md text-white"
            >
              <option value="normal_motor">Normal Motor Operation (Synthetic)</option>
              <option value="periodic_impacts">Periodic Impulse Train (Synthetic)</option>
              <option value="elevated_amplitude">Increased Vibration Amplitude (Synthetic)</option>
              <option value="frequency_shift">Frequency-Component Change (Synthetic)</option>
              <option value="noisy_clipped">Noisy & Clipped Sensor (Synthetic)</option>
            </select>
            <button
              onClick={() => onNavigate('/auth')}
              className="px-4 py-1.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
            >
              Sign In to Save
            </button>
          </div>
        </div>
      )}

      {loading && (
        <div className="p-12 text-center text-sm font-mono text-slate-400">
          Loading signal analysis workspace...
        </div>
      )}

      {error && (
        <div className="p-4 rounded-md bg-red-500/10 border border-red-500/30 text-sm text-red-400">
          {error}
        </div>
      )}

      {run && !loading && (
        <>
          {/* Summary Banner */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold">{run.machineName}</h2>
                <AnomalyStatusText classification={run.anomalyResults.classification} />
              </div>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {run.fileName} · {run.isSynthetic ? 'SYNTHETIC DATA' : 'Uploaded CSV'} · Axis: {run.axis} · fs: {run.samplingFrequency} Hz · Δf: {run.fftResults.frequencyResolutionHz} Hz
              </p>
            </div>
            {!isDemoMode && (
              <button
                onClick={() => onNavigate(`/app/reports/${run.analysisId}`)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>View & Export Report</span>
              </button>
            )}
          </div>

          {/* Preprocessing Toolbar */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-end gap-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-300 self-center pr-2">
              <SlidersHorizontal className="w-4 h-4 text-cyan-500" />
              <span>Signal Conditioning</span>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer self-center">
              <input
                type="checkbox"
                checked={prep.removeMean}
                onChange={(e) => setPrep({ ...prep, removeMean: e.target.checked })}
                className="accent-cyan-500"
              />
              <span>Remove Mean</span>
            </label>

            <label className="flex items-center gap-2 text-xs cursor-pointer self-center">
              <input
                type="checkbox"
                checked={prep.detrend}
                onChange={(e) => setPrep({ ...prep, detrend: e.target.checked })}
                className="accent-cyan-500"
              />
              <span>Linear Detrend</span>
            </label>

            <div className="space-y-1">
              <label className="block text-[11px] text-slate-400">Window</label>
              <select
                value={prep.window}
                onChange={(e) =>
                  setPrep({ ...prep, window: e.target.value as PreprocessingConfig['window'] })
                }
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded"
              >
                <option value="hann">Hann</option>
                <option value="hamming">Hamming</option>
                <option value="rectangular">Rectangular</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] text-slate-400">Butterworth Filter</label>
              <select
                value={prep.filterType}
                onChange={(e) =>
                  setPrep({
                    ...prep,
                    filterType: e.target.value as PreprocessingConfig['filterType'],
                    cutoffLowHz: e.target.value === 'highpass' || e.target.value === 'bandpass' ? 10 : null,
                    cutoffHighHz: e.target.value === 'lowpass' || e.target.value === 'bandpass' ? 200 : null,
                  })
                }
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded"
              >
                <option value="none">None (Full Band)</option>
                <option value="highpass">High-pass</option>
                <option value="lowpass">Low-pass</option>
                <option value="bandpass">Band-pass</option>
              </select>
            </div>

            {(prep.filterType === 'highpass' || prep.filterType === 'bandpass') && (
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400">Low Cutoff (Hz)</label>
                <input
                  type="number"
                  min={1}
                  max={run.samplingFrequency / 2 - 1}
                  value={prep.cutoffLowHz ?? 10}
                  onChange={(e) => setPrep({ ...prep, cutoffLowHz: Number(e.target.value) })}
                  className="w-24 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded"
                />
              </div>
            )}

            {(prep.filterType === 'lowpass' || prep.filterType === 'bandpass') && (
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400">High Cutoff (Hz)</label>
                <input
                  type="number"
                  min={2}
                  max={run.samplingFrequency / 2 - 1}
                  value={prep.cutoffHighHz ?? 200}
                  onChange={(e) => setPrep({ ...prep, cutoffHighHz: Number(e.target.value) })}
                  className="w-24 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleRecompute}
              disabled={recomputing}
              className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-teal-500 text-slate-950 rounded hover:bg-teal-400 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${recomputing ? 'animate-spin' : ''}`} />
              <span>{recomputing ? 'Computing...' : 'Apply & Recompute'}</span>
            </button>
          </div>

          {/* Primary Charts Grid */}
          <div className="grid xl:grid-cols-2 gap-6">
            {/* Waveform Chart */}
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Time-Domain Waveform (Zoomable)</h3>
                <span className="text-xs font-mono text-slate-400">
                  {prep.filterType !== 'none' ? 'Raw (faded) + Filtered (teal)' : 'Raw signal'}
                </span>
              </div>
              <WaveformChart
                raw={run.downsampledWaveform.raw}
                filtered={run.downsampledWaveform.filtered}
                showFiltered={prep.filterType !== 'none' || prep.detrend}
                unit={run.measurementUnit}
              />
            </div>

            {/* FFT Frequency Spectrum */}
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">FFT Frequency Spectrum</h3>
                <span className="text-xs font-mono text-slate-400">
                  Dominant: {run.fftResults.dominantFrequencyHz} Hz · Energy: {run.fftResults.spectralEnergy.toFixed(3)}
                </span>
              </div>
              <FftSpectrumChart
                fftResults={run.fftResults}
                unit={run.measurementUnit}
                baseline={baseline}
              />
            </div>
          </div>

          {/* Ramanujan Periodicity & Statistical Comparison */}
          <div className="grid xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Ramanujan Periodicity Analysis</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Subspace projection scores over candidate integer periods q ∈ [{run.ramanujanResults.qMin}, {run.ramanujanResults.qMax}] (f_q = fs / q). Complementary to FFT; integer quantization limits fine resolution at small q.
                  </p>
                </div>
              </div>

              <RamanujanPeriodicityChart ramanujan={run.ramanujanResults} />

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <p>{run.ramanujanResults.windowComparisonSummary}</p>
                <p>{run.ramanujanResults.fftComparisonNote}</p>
              </div>
            </div>

            {/* Statistical Features + Anomaly Evidence */}
            <div className="xl:col-span-5 space-y-6">
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                <h3 className="text-sm font-semibold">Statistical Features & Baseline Comparison</h3>
                <table className="w-full text-xs font-mono">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 text-left font-medium">Metric</th>
                      <th className="py-2 text-right font-medium">Current</th>
                      <th className="py-2 text-right font-medium">Base Med</th>
                      <th className="py-2 text-right font-medium">MAD Z</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                    {[
                      ['RMS', run.statisticalFeatures.rms, 'RMS'],
                      ['Peak-to-Peak', run.statisticalFeatures.peakToPeak, 'Peak-to-Peak'],
                      ['Crest Factor', run.statisticalFeatures.crestFactor, 'Crest Factor'],
                      ['Kurtosis', run.statisticalFeatures.kurtosis, 'Kurtosis'],
                      ['Std Dev', run.statisticalFeatures.stdDev, ''],
                      ['Skewness', run.statisticalFeatures.skewness, ''],
                      ['Mean (Raw)', run.statisticalFeatures.mean, ''],
                      ['Variance', run.statisticalFeatures.variance, ''],
                    ].map(([label, val, devKey]) => {
                      const dev = run.anomalyResults.deviatingFeatures.find((d) => d.feature === devKey);
                      const highZ = dev && Math.abs(dev.madZScore) >= 3;
                      return (
                        <tr key={String(label)}>
                          <td className="py-2 font-sans text-slate-600 dark:text-slate-300">{label}</td>
                          <td className="py-2 text-right tabular-nums">{Number(val).toFixed(4)}</td>
                          <td className="py-2 text-right tabular-nums text-slate-400">
                            {dev ? dev.baselineMedian.toFixed(4) : '—'}
                          </td>
                          <td
                            className={`py-2 text-right tabular-nums ${
                              highZ ? 'text-amber-400 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {dev ? `${dev.madZScore > 0 ? '+' : ''}${dev.madZScore.toFixed(2)}` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <span className="text-xs font-semibold block">Spectral & Anomaly Notes</span>
                  {run.anomalyResults.spectralShiftNotes.map((n, idx) => (
                    <p key={idx} className="text-xs text-slate-500 dark:text-slate-400">
                      • {n}
                    </p>
                  ))}
                </div>
              </div>

              {/* FFT Peaks Summary */}
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold">Detected Frequency Peaks</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-1.5 text-left">Frequency</th>
                        <th className="py-1.5 text-right">Amplitude ({run.measurementUnit})</th>
                        <th className="py-1.5 text-right">Harmonic</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                      {run.fftResults.peaks.slice(0, 6).map((p, i) => (
                        <tr key={i}>
                          <td className="py-1.5">{p.frequencyHz.toFixed(2)} Hz</td>
                          <td className="py-1.5 text-right">{p.amplitude.toFixed(4)}</td>
                          <td className="py-1.5 text-right text-cyan-400">
                            {p.harmonicOrder ? `${p.harmonicOrder}x` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* Gemini Grounded Interpretation Panel */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-base font-semibold">AI-Assisted Engineering Explanation</h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Gemini interprets only the computed mathematical results above and never replaces physical inspection.
                </p>
              </div>
              {!isDemoMode && (
                <button
                  type="button"
                  onClick={handleGenerateExplanation}
                  disabled={aiBusy}
                  className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 disabled:opacity-50"
                >
                  {aiBusy
                    ? 'Generating Explanation...'
                    : run.aiExplanation
                    ? 'Regenerate Explanation'
                    : 'Generate Technical Explanation'}
                </button>
              )}
            </div>

            {aiError && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-400">
                {aiError}
              </div>
            )}

            {isDemoMode ? (
              <p className="text-xs text-slate-400">
                Sign in to request grounded Gemini explanations and ask follow-up technician questions on your machine recordings.
              </p>
            ) : run.aiExplanation ? (
              <div className="grid lg:grid-cols-2 gap-6 text-sm">
                <div className="space-y-4">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                      Plain-Language Summary
                    </h4>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                      {run.aiExplanation.plainLanguageSummary}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                      Baseline Comparison
                    </h4>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {run.aiExplanation.baselineComparisonNote}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                      Technical Observations
                    </h4>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {run.aiExplanation.technicalObservations.map((o, i) => (
                        <li key={i}>• {o}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                      Possible Interpretations (With Uncertainty)
                    </h4>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {run.aiExplanation.possibleInterpretationsWithUncertainty.map((p, i) => (
                        <li key={i}>• {p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                      Suggested Non-Invasive Inspection Questions
                    </h4>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {run.aiExplanation.technicianInspectionQuestions.map((q, i) => (
                        <li key={i}>• {q}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-xs text-amber-500/90 leading-relaxed">
                    Limitations: {run.aiExplanation.dataLimitationsNote}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Click <strong>Generate Technical Explanation</strong> to translate the computed statistics, FFT peaks, and Ramanujan results into technician-friendly guidance.
              </p>
            )}

            {/* Grounded Follow-Up Q&A */}
            {!isDemoMode && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Ask a follow-up question about this analysis</span>
                </div>
                {qaHistory.map((item, idx) => (
                  <div key={idx} className="space-y-1.5 text-xs bg-slate-50 dark:bg-[#070B14] p-3 rounded border border-slate-200 dark:border-slate-800">
                    <p className="font-semibold text-cyan-500">Q: {item.q}</p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{item.a}</p>
                  </div>
                ))}
                <form onSubmit={handleAskQuestion} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={500}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g., Why did Ramanujan q=40 score high alongside the 24.7 Hz peak?"
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                  <button
                    type="submit"
                    disabled={qaBusy || !question.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-800 text-white rounded-md hover:bg-slate-700 disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{qaBusy ? 'Asking...' : 'Ask'}</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );

  if (isDemoMode) {
    return (
      <div className="min-h-screen bg-[#070B14] text-slate-100">
        <header className="h-14 px-6 border-b border-slate-800 bg-[#0B1120] flex items-center justify-between">
          <button
            onClick={() => onNavigate('/')}
            className="font-display text-base font-bold text-white"
          >
            VibraScope · Demo Workspace
          </button>
          <button
            onClick={() => onNavigate('/auth')}
            className="px-4 py-1.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
          >
            Login / Get Started
          </button>
        </header>
        <main className="max-w-[1440px] mx-auto p-6">{content}</main>
      </div>
    );
  }

  return (
    <AppShell
      currentPath="/app/analysis"
      onNavigate={onNavigate}
      title="Signal Analysis Workspace"
      breadcrumbs={['Workspace', 'Signal Analysis', run?.machineName ?? 'Session']}
    >
      {content}
    </AppShell>
  );
}
