import { useEffect, useState } from 'react';
import { Activity, ArrowRight, BarChart3, CheckCircle2, Cpu, FileText, Layers } from 'lucide-react';
import type { AnalysisRun, SyntheticScenarioId } from '../../shared/types.ts';
import { runDemoAnalysis } from '../services/apiClient.ts';
import { FftSpectrumChart, RamanujanPeriodicityChart, WaveformChart } from '../components/charts/SignalCharts.tsx';
import { AnomalyStatusText } from '../components/common/StatusIndicator.tsx';

interface LandingPageProps {
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
}

export function LandingPage({ isAuthenticated, onNavigate }: LandingPageProps) {
  const [demoScenario, setDemoScenario] = useState<SyntheticScenarioId>('periodic_impacts');
  const [demoRun, setDemoRun] = useState<AnalysisRun | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'waveform' | 'fft' | 'ramanujan'>('fft');
  const [wavePhase, setWavePhase] = useState(0);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;
    let rafId = 0;
    const tick = () => {
      setWavePhase((p) => (p + 0.04) % (Math.PI * 2));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setDemoLoading(true);
    setDemoError(null);
    runDemoAnalysis({
      scenarioId: demoScenario,
      axis: 'Z',
      compareWithNormalBaseline: true,
    })
      .then((res) => {
        if (!cancelled) setDemoRun(res.analysisRun);
      })
      .catch((err) => {
        if (!cancelled) setDemoError(err instanceof Error ? err.message : 'Unable to load sample preview.');
      })
      .finally(() => {
        if (!cancelled) setDemoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [demoScenario]);

  // Calibrated animated SVG waveform path (fundamental + 2x + impulse modulation)
  const buildHeroPath = (offset: number, ampScale: number) => {
    const pts: string[] = [];
    for (let x = 0; x <= 560; x += 6) {
      const t = x / 560;
      const y =
        110 -
        ampScale *
          (42 * Math.sin(t * 14 + offset) +
            18 * Math.sin(t * 28 + offset * 1.4) +
            9 * Math.cos(t * 49 - offset));
      pts.push(`${x === 0 ? 'M' : 'L'}${x},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="border-b border-slate-800/80 bg-[#070B14]/95 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Activity className="w-5 h-5 text-cyan-400" />
            <span>VibraScope</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#problem" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Problem
            </a>
            <a href="#capabilities" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#preview" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Sample Preview
            </a>
            {!isAuthenticated && (
              <button
                onClick={() => onNavigate('/auth')}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Login
              </button>
            )}
          </nav>

          <div className="shrink-0">
            <button
              onClick={() => onNavigate(isAuthenticated ? '/app/dashboard' : '/auth')}
              className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? 'Open Workspace' : 'Get Started'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs font-mono uppercase tracking-wider text-cyan-400">
            Software Vibration Signal Analysis Platform
          </p>
          <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
            Practical vibration diagnostics without specialized enterprise overhead.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed max-w-xl">
            VibraScope gives small workshops, maintenance technicians, and engineering students deterministic time-domain statistics, FFT spectra, Ramanujan periodicity analysis, and baseline anomaly comparisons from standard CSV sensor exports.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              onClick={() => onNavigate(isAuthenticated ? '/app/dashboard' : '/auth')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors"
            >
              <span>{isAuthenticated ? 'Go to Dashboard' : 'Get Started'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('/demo')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium border border-slate-700 text-slate-200 rounded-md hover:bg-slate-800/70 transition-colors"
            >
              <span>Demo Workspace</span>
            </button>
            <button
              onClick={() => onNavigate('/sandbox')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium border border-slate-700 text-slate-200 rounded-md hover:bg-slate-800/70 transition-colors"
            >
              <span>Signal Sandbox</span>
            </button>
            {!isAuthenticated && (
              <button
                onClick={() => onNavigate('/auth')}
                className="text-sm font-medium text-slate-300 hover:text-white underline underline-offset-4 px-2 py-2"
              >
                Login
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Works with CSV exports in v1 · No dedicated hardware required · Synthetic datasets labeled explicitly
          </p>
        </div>

        {/* Animated Calibrated Waveform Illustration */}
        <div className="lg:col-span-6">
          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>SYNTHETIC HARMONIC TRACE · fs = 1000 Hz</span>
              <span className="text-cyan-400">AXIS: Z (m/s²)</span>
            </div>
            <svg viewBox="0 0 560 220" className="w-full h-52 bg-[#070B14] rounded border border-slate-800/80">
              {/* Coordinate Grid */}
              {[44, 88, 132, 176].map((y) => (
                <line key={y} x1="0" y1={y} x2="560" y2={y} stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              ))}
              {[112, 224, 336, 448].map((x) => (
                <line key={x} x1={x} y1="0" x2={x} y2="220" stroke="#1E293B" strokeDasharray="3 3" strokeWidth="1" />
              ))}
              <line x1="0" y1="110" x2="560" y2="110" stroke="#334155" strokeWidth="1" />
              {/* Reference baseline envelope */}
              <path d={buildHeroPath(wavePhase * 0.5, 0.55)} fill="none" stroke="#14B8A6" strokeWidth="1.5" opacity="0.45" />
              {/* Primary signal */}
              <path d={buildHeroPath(wavePhase, 1.0)} fill="none" stroke="#06B6D4" strokeWidth="2.25" />
            </svg>
            <div className="grid grid-cols-3 gap-4 pt-1 text-xs font-mono">
              <div>
                <span className="text-slate-400 block">Dominant Peak</span>
                <span className="text-slate-100 font-semibold">24.67 Hz</span>
              </div>
              <div>
                <span className="text-slate-400 block">Ramanujan Period</span>
                <span className="text-teal-400 font-semibold">q = 40 (25.0 Hz)</span>
              </div>
              <div>
                <span className="text-slate-400 block">Baseline Comparison</span>
                <span className="text-amber-400 font-semibold">MAD Z-Score</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem & Accessibility Gap */}
      <section id="problem" className="border-t border-slate-800/80 bg-[#0B1120]">
        <div className="max-w-7xl mx-auto px-6 py-16 grid md:grid-cols-12 gap-10">
          <div className="md:col-span-5 space-y-3">
            <h2 className="font-display text-2xl font-bold text-white">The Workshop Accessibility Problem</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Electric motors, centrifugal pumps, industrial fans, and compressors exhibit subtle statistical and spectral changes before mechanical wear becomes audible.
            </p>
          </div>
          <div className="md:col-span-7 grid sm:grid-cols-2 gap-6 text-sm text-slate-300">
            <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-2">
              <h3 className="font-semibold text-white">Raw CSVs Lack Context</h3>
              <p className="text-slate-400 leading-relaxed">
                Low-cost data loggers and accelerometers export thousands of numeric rows that are hard to interpret without repeatable preprocessing, FFT, and baseline history.
              </p>
            </div>
            <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-2">
              <h3 className="font-semibold text-white">Transparent Interpretation</h3>
              <p className="text-slate-400 leading-relaxed">
                Operators need deterministic measurements paired with clear, honest explanations that distinguish verified signal deviations from unverified failure claims.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="max-w-7xl mx-auto px-6 py-16 space-y-10">
        <div className="max-w-2xl space-y-2">
          <h2 className="font-display text-2xl font-bold text-white">Engineering Capabilities</h2>
          <p className="text-sm text-slate-400">
            Every numerical calculation runs deterministically on the server before any AI interpretation is generated.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {[
            {
              icon: Cpu,
              title: 'Machine Registry & Baselines',
              body: 'Track motors, pumps, fans, and compressors with rated RPM, load conditions, and multi-sample Median/MAD historical baselines.',
            },
            {
              icon: BarChart3,
              title: 'FFT & Ramanujan Periodicity',
              body: 'Inspect Radix-2 Welch FFT spectra alongside orthogonal Ramanujan-sum subspace projections to cross-check sinusoidal and impulsive periodicity.',
            },
            {
              icon: Layers,
              title: '6-Stage Validation & Preprocessing',
              body: 'Automatic missing-data checks, timestamp jitter warnings, clipping detection, detrending, windowing, and zero-phase Butterworth filtering.',
            },
            {
              icon: CheckCircle2,
              title: 'Deterministic Anomaly Scoring',
              body: 'Separates Normal relative to baseline, Unusual deviation, Insufficient baseline data, and Poor-quality measurements without inventing scores.',
            },
            {
              icon: Activity,
              title: 'Grounded Gemini Explanations',
              body: 'Translates computed metrics into plain technician language with explicit uncertainty statements and non-invasive inspection questions.',
            },
            {
              icon: FileText,
              title: 'PDF & CSV Maintenance Reports',
              body: 'Export repeatable inspection reports containing machine metadata, statistics, frequency peaks, baseline deltas, and AI observations.',
            },
          ].map((cap) => {
            const Icon = cap.icon;
            return (
              <div key={cap.title} className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-3">
                <Icon className="w-5 h-5 text-cyan-400" />
                <h3 className="text-base font-semibold text-white">{cap.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{cap.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="workflow" className="border-t border-slate-800/80 bg-[#0B1120]">
        <div className="max-w-7xl mx-auto px-6 py-16 space-y-8">
          <h2 className="font-display text-2xl font-bold text-white">How VibraScope Works</h2>
          <div className="grid md:grid-cols-4 gap-6">
            {[
              { step: '01. Register Machine', desc: 'Define category, rated RPM, manufacturer, and operating load.' },
              { step: '02. Acquire CSV Data', desc: 'Upload CSV readings or load clearly labeled synthetic test scenarios.' },
              { step: '03. Analyze & Compare', desc: 'Inspect waveform, FFT peaks, Ramanujan periods, and baseline MAD z-scores.' },
              { step: '04. Explain & Report', desc: 'Generate grounded Gemini explanations and export PDF/CSV reports.' },
            ].map((w) => (
              <div key={w.step} className="border-t-2 border-cyan-500/40 pt-4 space-y-2">
                <h3 className="text-sm font-semibold text-white">{w.step}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{w.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Sample Analysis Preview */}
      <section id="preview" className="max-w-7xl mx-auto px-6 py-16 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-white">Live Synthetic Analysis Preview</h2>
            <p className="text-sm text-slate-400">
              Computed directly by the VibraScope DSP backend on synthetic demonstration signals (not real industrial recordings).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['normal_motor', 'Normal Motor'],
                ['periodic_impacts', 'Periodic Impacts'],
                ['elevated_amplitude', 'Elevated Amplitude'],
              ] as Array<[SyntheticScenarioId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setDemoScenario(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  demoScenario === id
                    ? 'bg-cyan-500/15 border-cyan-500 text-cyan-300'
                    : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-6">
          {demoLoading && <p className="text-sm text-slate-400 font-mono">Running deterministic DSP pipeline...</p>}
          {demoError && <p className="text-sm text-red-400">{demoError}</p>}
          {demoRun && !demoLoading && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <h3 className="text-base font-semibold text-white">{demoRun.machineName}</h3>
                    <AnomalyStatusText classification={demoRun.anomalyResults.classification} />
                  </div>
                  <p className="text-xs text-slate-400 font-mono">
                    Synthetic Demo · fs = {demoRun.samplingFrequency} Hz · RMS = {demoRun.statisticalFeatures.rms.toFixed(3)} {demoRun.measurementUnit} · Kurtosis = {demoRun.statisticalFeatures.kurtosis.toFixed(2)} · Dominant = {demoRun.fftResults.dominantFrequencyHz} Hz
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#070B14] border border-slate-800 rounded-md">
                  {(['waveform', 'fft', 'ramanujan'] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                        activeTab === tab ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tab === 'waveform' ? 'Waveform' : tab === 'fft' ? 'FFT Spectrum' : 'Ramanujan'}
                    </button>
                  ))}
                </div>
              </div>

              {activeTab === 'waveform' && (
                <WaveformChart
                  raw={demoRun.downsampledWaveform.raw}
                  filtered={demoRun.downsampledWaveform.filtered}
                  showFiltered={false}
                  unit={demoRun.measurementUnit}
                />
              )}
              {activeTab === 'fft' && (
                <FftSpectrumChart fftResults={demoRun.fftResults} unit={demoRun.measurementUnit} />
              )}
              {activeTab === 'ramanujan' && (
                <RamanujanPeriodicityChart ramanujan={demoRun.ramanujanResults} />
              )}
            </>
          )}
        </div>
      </section>

      <footer className="border-t border-slate-800/80 py-8 px-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>VibraScope · Deterministic Vibration Signal Analysis Platform</span>
          <div className="flex items-center gap-6">
            <button onClick={() => onNavigate('/demo')} className="hover:text-slate-300">
              Demo Workspace
            </button>
            <button onClick={() => onNavigate('/auth')} className="hover:text-slate-300">
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
