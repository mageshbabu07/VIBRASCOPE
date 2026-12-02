import {
  Bar,
  BarChart,
  Brush,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Baseline,
  FftResults,
  MeasurementUnit,
  RamanujanResults,
} from '../../../shared/types.ts';

interface WaveformProps {
  raw: Array<{ t: number; v: number }>;
  filtered: Array<{ t: number; v: number }>;
  showFiltered: boolean;
  unit: MeasurementUnit;
}

export function WaveformChart({ raw, filtered, showFiltered, unit }: WaveformProps) {
  const merged = raw.map((pt, idx) => ({
    t: pt.t,
    raw: pt.v,
    filtered: filtered[idx]?.v ?? pt.v,
  }));

  return (
    <div className="w-full h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={merged} margin={{ top: 10, right: 20, left: 6, bottom: 12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.6} />
          <XAxis
            dataKey="t"
            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
            tickFormatter={(v) => `${Number(v).toFixed(2)}s`}
            minTickGap={32}
          />
          <YAxis
            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
            width={56}
            label={{
              value: unit,
              angle: -90,
              position: 'insideLeft',
              fill: '#94A3B8',
              fontSize: 11,
            }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0F172A',
              borderColor: '#334155',
              borderRadius: '6px',
              fontSize: '12px',
              fontFamily: 'IBM Plex Mono',
              color: '#F8FAFC',
            }}
            formatter={(val, name) => [`${Number(val).toFixed(4)} ${unit}`, name === 'raw' ? 'Raw' : 'Preprocessed']}
            labelFormatter={(label) => `Time: ${Number(label).toFixed(4)} s`}
          />
          <ReferenceLine y={0} stroke="#334155" />
          <Line
            type="monotone"
            dataKey="raw"
            stroke="#06B6D4"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
            opacity={showFiltered ? 0.35 : 1}
          />
          {showFiltered && (
            <Line
              type="monotone"
              dataKey="filtered"
              stroke="#14B8A6"
              strokeWidth={1.75}
              dot={false}
              isAnimationActive={false}
            />
          )}
          <Brush
            dataKey="t"
            height={22}
            stroke="#06B6D4"
            fill="#0F172A"
            tickFormatter={(v) => `${Number(v).toFixed(2)}s`}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface FftProps {
  fftResults: FftResults;
  unit: MeasurementUnit;
  baseline?: Baseline | null;
}

export function FftSpectrumChart({ fftResults, unit, baseline }: FftProps) {
  const data = fftResults.downsampledSpectrum.map((pt) => {
    const refMatch = baseline?.referencePeaks?.find(
      (rp) => Math.abs(rp.frequencyHz - pt.f) <= Math.max(2.0, fftResults.frequencyResolutionHz * 2)
    );
    return {
      f: pt.f,
      amp: pt.amp,
      baselineAmp: refMatch ? refMatch.amplitudeMedian : null,
    };
  });

  return (
    <div className="w-full h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 20, left: 6, bottom: 12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.6} />
          <XAxis
            dataKey="f"
            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
            tickFormatter={(v) => `${Number(v).toFixed(0)}Hz`}
            minTickGap={30}
          />
          <YAxis
            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
            width={56}
            label={{
              value: unit,
              angle: -90,
              position: 'insideLeft',
              fill: '#94A3B8',
              fontSize: 11,
            }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0F172A',
              borderColor: '#334155',
              borderRadius: '6px',
              fontSize: '12px',
              fontFamily: 'IBM Plex Mono',
              color: '#F8FAFC',
            }}
            formatter={(val, name) => [
              `${Number(val).toFixed(4)} ${unit}`,
              name === 'amp' ? 'FFT Magnitude' : 'Baseline Peak',
            ]}
            labelFormatter={(label) => `Frequency: ${Number(label).toFixed(2)} Hz`}
          />
          {fftResults.peaks.slice(0, 3).map((p) => (
            <ReferenceLine
              key={p.frequencyHz}
              x={p.frequencyHz}
              stroke="#F59E0B"
              strokeDasharray="3 3"
              opacity={0.55}
            />
          ))}
          <Line
            type="monotone"
            dataKey="amp"
            stroke="#06B6D4"
            strokeWidth={1.75}
            dot={false}
            isAnimationActive={false}
          />
          {baseline && (
            <Line
              type="monotone"
              dataKey="baselineAmp"
              stroke="#14B8A6"
              strokeWidth={2}
              connectNulls={false}
              dot={{ r: 3, fill: '#14B8A6' }}
              isAnimationActive={false}
            />
          )}
          <Brush
            dataKey="f"
            height={22}
            stroke="#06B6D4"
            fill="#0F172A"
            tickFormatter={(v) => `${Number(v).toFixed(0)}Hz`}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RamanujanPeriodicityChart({ ramanujan }: { ramanujan: RamanujanResults }) {
  return (
    <div className="space-y-4">
      <div className="w-full h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={ramanujan.periodProfile}
            margin={{ top: 10, right: 20, left: 6, bottom: 10 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.6} />
            <XAxis
              dataKey="q"
              tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
              tickFormatter={(q) => `q=${q}`}
              minTickGap={22}
            />
            <YAxis
              tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
              width={50}
              label={{
                value: 'Norm. Score',
                angle: -90,
                position: 'insideLeft',
                fill: '#94A3B8',
                fontSize: 11,
              }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0F172A',
                borderColor: '#334155',
                borderRadius: '6px',
                fontSize: '12px',
                fontFamily: 'IBM Plex Mono',
                color: '#F8FAFC',
              }}
              formatter={(val) => [Number(val).toFixed(3), 'Normalized Score']}
              labelFormatter={(q) => {
                const match = ramanujan.periodProfile.find((p) => p.q === Number(q));
                return `Period q=${q} (~${match?.equivalentHz ?? '?'} Hz)`;
              }}
            />
            <Bar dataKey="normalizedScore" fill="#14B8A6" radius={[2, 2, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {ramanujan.windowMatrix.length > 1 && ramanujan.topPeriods.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Windowed Periodicity Stability Matrix (Top Integer Periods)</span>
            <span className="font-mono">Score Intensity</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 px-2 text-left font-medium">Window</th>
                  {ramanujan.topPeriods.slice(0, 5).map((tp) => (
                    <th key={tp.q} className="py-1.5 px-2 text-right font-medium">
                      q={tp.q} ({tp.equivalentHz}Hz)
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ramanujan.windowMatrix.map((row) => {
                  const maxScore = Math.max(
                    1,
                    ...row.scores.map((s) => s.score)
                  );
                  return (
                    <tr key={row.windowIndex} className="border-b border-slate-200/60 dark:border-slate-800/60">
                      <td className="py-1.5 px-2 text-slate-600 dark:text-slate-300">
                        W{row.windowIndex} ({row.startTimeSec.toFixed(2)}s)
                      </td>
                      {row.scores.map((cell) => {
                        const alpha = Math.min(0.85, Math.max(0.08, cell.score / maxScore));
                        return (
                          <td key={cell.q} className="py-1.5 px-2 text-right">
                            <span
                              className="inline-block px-2 py-0.5 rounded text-slate-100"
                              style={{ backgroundColor: `rgba(6, 182, 212, ${alpha.toFixed(2)})` }}
                            >
                              {cell.score.toFixed(2)}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function MachineTrendChart({
  data,
  unit,
}: {
  data: Array<{ label: string; rms: number; crestFactor: number }>;
  unit: string;
}) {
  return (
    <div className="w-full h-[260px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 20, left: 6, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" opacity={0.6} />
          <XAxis
            dataKey="label"
            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
          />
          <YAxis
            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
            width={48}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0F172A',
              borderColor: '#334155',
              borderRadius: '6px',
              fontSize: '12px',
              fontFamily: 'IBM Plex Mono',
              color: '#F8FAFC',
            }}
            formatter={(val, name) => [
              name === 'rms' ? `${Number(val).toFixed(4)} ${unit}` : Number(val).toFixed(3),
              name === 'rms' ? 'RMS Velocity/Accel' : 'Crest Factor',
            ]}
          />
          <Line
            type="monotone"
            dataKey="rms"
            stroke="#06B6D4"
            strokeWidth={2}
            dot={{ r: 3, fill: '#06B6D4' }}
          />
          <Line
            type="monotone"
            dataKey="crestFactor"
            stroke="#F59E0B"
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: '#F59E0B' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
