import { useEffect, useState } from 'react';
import { RotateCcw, Sliders } from 'lucide-react';
import type { AnalysisRun } from '../../shared/types.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import {
  FftSpectrumChart,
  RamanujanPeriodicityChart,
  WaveformChart,
} from '../components/charts/SignalCharts.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import { runSignalSandbox } from '../services/apiClient.ts';

interface SignalSandboxPageProps {
  onNavigate: (path: string) => void;
}

export function SignalSandboxPage({ onNavigate }: SignalSandboxPageProps) {
  const { user, isVerified } = useAuth();
  const [frequencyHz, setFrequencyHz] = useState(25);
  const [amplitude, setAmplitude] = useState(1.4);
  const [noiseStd, setNoiseStd] = useState(0.15);
  const [secondaryFreqHz, setSecondaryFreqHz] = useState(75);
  const [secondaryAmplitude, setSecondaryAmplitude] = useState(0.35);
  const [waveformMode, setWaveformMode] = useState<'harmonic' | 'impulse_train'>('harmonic');
  const [samplingFrequency, setSamplingFrequency] = useState(1000);

  const [run, setRun] = useState<AnalysisRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      runSignalSandbox({
        frequencyHz,
        amplitude,
        noiseStd,
        secondaryFreqHz,
        secondaryAmplitude,
        waveformMode,
        samplingFrequency,
      })
        .then(setRun)
        .catch((err) => setError(err instanceof Error ? err.message : 'Sandbox computation failed.'))
        .finally(() => setLoading(false));
    }, 120);

    return () => clearTimeout(timer);
  }, [
    frequencyHz,
    amplitude,
    noiseStd,
    secondaryFreqHz,
    secondaryAmplitude,
    waveformMode,
    samplingFrequency,
  ]);

  const resetDefaults = () => {
    setFrequencyHz(25);
    setAmplitude(1.4);
    setNoiseStd(0.15);
    setSecondaryFreqHz(75);
    setSecondaryAmplitude(0.35);
    setWaveformMode('harmonic');
    setSamplingFrequency(1000);
  };

  const expectedPeriodQ = Math.round(samplingFrequency / frequencyHz);

  const inner = (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-cyan-500" />
            <h2 className="text-base font-semibold">Interactive Signal Sandbox (Synthetic Explorer)</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Adjust frequency, amplitude, noise floor, and waveform shape to observe real-time FFT spectral peaks and Ramanujan integer-period subspace responses.
          </p>
        </div>
        <button
          onClick={resetDefaults}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      <div className="grid xl:grid-cols-12 gap-6">
        {/* Slider Parameter Column */}
        <div className="xl:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5 h-fit">
          <h3 className="text-sm font-semibold border-b border-slate-200 dark:border-slate-800 pb-3">
            Synthetic Signal Parameters
          </h3>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Waveform Mode</label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setWaveformMode('harmonic')}
                className={`py-1.5 text-xs font-medium rounded ${
                  waveformMode === 'harmonic'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Sinusoidal
              </button>
              <button
                type="button"
                onClick={() => setWaveformMode('impulse_train')}
                className={`py-1.5 text-xs font-medium rounded ${
                  waveformMode === 'impulse_train'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Impulse Train
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-300">Primary Frequency</span>
              <span className="font-mono text-cyan-400">{frequencyHz} Hz (q ≈ {expectedPeriodQ})</span>
            </div>
            <input
              type="range"
              min={10}
              max={250}
              step={1}
              value={frequencyHz}
              onChange={(e) => setFrequencyHz(Number(e.target.value))}
              className="w-full accent-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-300">Primary Amplitude</span>
              <span className="font-mono text-cyan-400">{amplitude.toFixed(2)} m/s²</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={6.0}
              step={0.1}
              value={amplitude}
              onChange={(e) => setAmplitude(Number(e.target.value))}
              className="w-full accent-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-300">Gaussian Noise (σ)</span>
              <span className="font-mono text-amber-400">{noiseStd.toFixed(2)} m/s²</span>
            </div>
            <input
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={noiseStd}
              onChange={(e) => setNoiseStd(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-300">Secondary Tone Freq</span>
              <span className="font-mono text-teal-400">{secondaryFreqHz} Hz</span>
            </div>
            <input
              type="range"
              min={0}
              max={350}
              step={5}
              value={secondaryFreqHz}
              onChange={(e) => setSecondaryFreqHz(Number(e.target.value))}
              className="w-full accent-teal-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-300">Secondary Amplitude</span>
              <span className="font-mono text-teal-400">{secondaryAmplitude.toFixed(2)} m/s²</span>
            </div>
            <input
              type="range"
              min={0}
              max={4.0}
              step={0.1}
              value={secondaryAmplitude}
              onChange={(e) => setSecondaryAmplitude(Number(e.target.value))}
              className="w-full accent-teal-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-300">Sampling Frequency (fs)</span>
              <span className="font-mono">{samplingFrequency} Hz</span>
            </div>
            <select
              value={samplingFrequency}
              onChange={(e) => setSamplingFrequency(Number(e.target.value))}
              className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded"
            >
              <option value={500}>500 Hz</option>
              <option value={1000}>1000 Hz</option>
              <option value={2000}>2000 Hz</option>
            </select>
          </div>

          {run && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs font-mono">
              <div>
                <span className="text-slate-400 font-sans block">RMS</span>
                <span>{run.statisticalFeatures.rms.toFixed(3)} m/s²</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">Crest Factor</span>
                <span>{run.statisticalFeatures.crestFactor.toFixed(3)}</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">Kurtosis</span>
                <span>{run.statisticalFeatures.kurtosis.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">FFT Peak</span>
                <span>{run.fftResults.dominantFrequencyHz.toFixed(1)} Hz</span>
              </div>
            </div>
          )}
        </div>

        {/* Dynamic Charts Column */}
        <div className="xl:col-span-8 space-y-6">
          {error && <p className="text-xs text-red-400">{error}</p>}

          {run && (
            <>
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Time-Domain Signal</h3>
                  <span className="text-xs font-mono text-slate-400">
                    {loading ? 'Updating...' : `${run.samplingFrequency} Hz · Synthetic`}
                  </span>
                </div>
                <WaveformChart
                  raw={run.downsampledWaveform.raw}
                  filtered={run.downsampledWaveform.filtered}
                  showFiltered={false}
                  unit="m/s2"
                />
              </div>

              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">FFT Magnitude Spectrum</h3>
                  <span className="text-xs font-mono text-slate-400">
                    Dominant: {run.fftResults.dominantFrequencyHz.toFixed(1)} Hz
                  </span>
                </div>
                <FftSpectrumChart fftResults={run.fftResults} unit="m/s2" />
              </div>

              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Ramanujan Periodicity Spectrum</h3>
                  <span className="text-xs font-mono text-teal-400">
                    Top q = {run.ramanujanResults.topPeriods[0]?.q ?? '-'} ({run.ramanujanResults.topPeriods[0]?.equivalentHz ?? '-'} Hz)
                  </span>
                </div>
                <RamanujanPeriodicityChart ramanujan={run.ramanujanResults} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (user && isVerified) {
    return (
      <AppShell
        currentPath="/app/sandbox"
        onNavigate={onNavigate}
        title="Signal Sandbox"
        breadcrumbs={['Workspace', 'Signal Sandbox']}
      >
        {inner}
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      <header className="h-14 px-6 border-b border-slate-800 bg-[#0B1120] flex items-center justify-between">
        <button onClick={() => onNavigate('/')} className="font-display text-base font-bold text-white">
          VibraScope · Signal Sandbox
        </button>
        <button
          onClick={() => onNavigate('/auth')}
          className="px-4 py-1.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
        >
          Sign In
        </button>
      </header>
      <main className="max-w-[1440px] mx-auto p-6">{inner}</main>
    </div>
  );
}
