import type { MeasurementAxis, ValidationStatus } from '../../shared/types.ts';

export interface ParsedCsvSignal {
  validationStatus: ValidationStatus;
  headers: string[];
  rowCount: number;
  inferredSamplingHz: number | null;
  effectiveSamplingHz: number;
  samples: number[];
  timestampsSec: number[];
  previewRows: Array<Record<string, string | number>>;
}

const TIMESTAMP_ALIASES = ['timestamp', 'time', 'time_s', 'time_ms', 't', 'index', 'sample'];
const X_ALIASES = ['acc_x', 'acceleration_x', 'ax', 'x'];
const Y_ALIASES = ['acc_y', 'acceleration_y', 'ay', 'y'];
const Z_ALIASES = ['acc_z', 'acceleration_z', 'az', 'z'];

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  const norm = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const idx = norm.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseAndValidateCsv(
  csvText: string,
  requestedAxis: MeasurementAxis,
  samplingFrequencyHz: number
): ParsedCsvSignal {
  if (!Number.isFinite(samplingFrequencyHz) || samplingFrequencyHz <= 0 || samplingFrequencyHz > 500000) {
    return {
      validationStatus: {
        status: 'rejected',
        missingCount: 0,
        timestampJitterPct: 0,
        clippingDetected: false,
        messages: ['Sampling frequency must be between 0.1 Hz and 500,000 Hz.'],
      },
      headers: [],
      rowCount: 0,
      inferredSamplingHz: null,
      effectiveSamplingHz: samplingFrequencyHz,
      samples: [],
      timestampsSec: [],
      previewRows: [],
    };
  }

  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length < 2) {
    return {
      validationStatus: {
        status: 'rejected',
        missingCount: 0,
        timestampJitterPct: 0,
        clippingDetected: false,
        messages: ['CSV file must contain a header row and measurement rows.'],
      },
      headers: [],
      rowCount: 0,
      inferredSamplingHz: null,
      effectiveSamplingHz: samplingFrequencyHz,
      samples: [],
      timestampsSec: [],
      previewRows: [],
    };
  }

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = lines[0].split(delimiter).map((h) => h.trim());

  const tIdx = findColumnIndex(headers, TIMESTAMP_ALIASES);
  const xIdx = findColumnIndex(headers, X_ALIASES);
  const yIdx = findColumnIndex(headers, Y_ALIASES);
  const zIdx = findColumnIndex(headers, Z_ALIASES);

  if (xIdx === -1 && yIdx === -1 && zIdx === -1) {
    return {
      validationStatus: {
        status: 'rejected',
        missingCount: 0,
        timestampJitterPct: 0,
        clippingDetected: false,
        messages: [
          `No acceleration columns found. Expected headers like acc_x, acc_y, acc_z (found: ${headers.join(', ')}).`,
        ],
      },
      headers,
      rowCount: 0,
      inferredSamplingHz: null,
      effectiveSamplingHz: samplingFrequencyHz,
      samples: [],
      timestampsSec: [],
      previewRows: [],
    };
  }

  if (requestedAxis === 'X' && xIdx === -1) {
    return rejectedAxisMissing(headers, 'X');
  }
  if (requestedAxis === 'Y' && yIdx === -1) {
    return rejectedAxisMissing(headers, 'Y');
  }
  if (requestedAxis === 'Z' && zIdx === -1) {
    return rejectedAxisMissing(headers, 'Z');
  }

  const dataLines = lines.slice(1);
  if (dataLines.length > 250000) {
    return {
      validationStatus: {
        status: 'rejected',
        missingCount: 0,
        timestampJitterPct: 0,
        clippingDetected: false,
        messages: ['Dataset exceeds maximum 250,000 rows per upload.'],
      },
      headers,
      rowCount: dataLines.length,
      inferredSamplingHz: null,
      effectiveSamplingHz: samplingFrequencyHz,
      samples: [],
      timestampsSec: [],
      previewRows: [],
    };
  }

  const rawValues: Array<number | null> = [];
  const rawTimestamps: Array<number | null> = [];
  const previewRows: Array<Record<string, string | number>> = [];
  let missingCount = 0;

  for (let i = 0; i < dataLines.length; i++) {
    const cols = dataLines[i].split(delimiter).map((c) => c.trim());

    if (i < 12) {
      const previewObj: Record<string, string | number> = {};
      headers.forEach((h, idx) => {
        const val = cols[idx] ?? '';
        const num = Number(val);
        previewObj[h] = val !== '' && Number.isFinite(num) ? num : val;
      });
      previewRows.push(previewObj);
    }

    if (tIdx !== -1) {
      const tVal = Number(cols[tIdx]);
      rawTimestamps.push(cols[tIdx] !== '' && Number.isFinite(tVal) ? tVal : null);
    } else {
      rawTimestamps.push(i / samplingFrequencyHz);
    }

    let sampleVal: number | null = null;
    if (requestedAxis === 'X') {
      sampleVal = parseFinite(cols[xIdx]);
    } else if (requestedAxis === 'Y') {
      sampleVal = parseFinite(cols[yIdx]);
    } else if (requestedAxis === 'Z') {
      sampleVal = parseFinite(cols[zIdx]);
    } else {
      const vx = xIdx !== -1 ? parseFinite(cols[xIdx]) : null;
      const vy = yIdx !== -1 ? parseFinite(cols[yIdx]) : null;
      const vz = zIdx !== -1 ? parseFinite(cols[zIdx]) : null;
      const present = [vx, vy, vz].filter((v): v is number => v !== null);
      if (present.length > 0) {
        sampleVal = Math.sqrt(present.reduce((acc, v) => acc + v * v, 0));
      }
    }

    if (sampleVal === null) {
      missingCount++;
    }
    rawValues.push(sampleVal);
  }

  const totalRows = rawValues.length;
  const messages: string[] = [];

  if (totalRows < 128) {
    return {
      validationStatus: {
        status: 'rejected',
        missingCount,
        timestampJitterPct: 0,
        clippingDetected: false,
        messages: [`Insufficient data: ${totalRows} samples found, minimum 128 samples required for spectral analysis.`],
      },
      headers,
      rowCount: totalRows,
      inferredSamplingHz: null,
      effectiveSamplingHz: samplingFrequencyHz,
      samples: [],
      timestampsSec: [],
      previewRows,
    };
  }

  const corruptRatio = missingCount / totalRows;
  if (corruptRatio > 0.05) {
    return {
      validationStatus: {
        status: 'rejected',
        missingCount,
        timestampJitterPct: 0,
        clippingDetected: false,
        messages: [
          `Dataset rejected: ${missingCount} missing or non-numeric values (${(corruptRatio * 100).toFixed(1)}% exceeds 5% threshold).`,
        ],
      },
      headers,
      rowCount: totalRows,
      inferredSamplingHz: null,
      effectiveSamplingHz: samplingFrequencyHz,
      samples: [],
      timestampsSec: [],
      previewRows,
    };
  }

  // Linear interpolation for <= 5% isolated missing cells
  const samples = interpolateMissing(rawValues);
  if (missingCount > 0) {
    messages.push(`${missingCount} isolated missing/non-numeric sample(s) linearly interpolated.`);
  }

  // Timestamp consistency & jitter evaluation
  let timestampJitterPct = 0;
  let inferredSamplingHz: number | null = null;
  const timestampsSec: number[] = [];

  if (tIdx !== -1 && rawTimestamps.every((t) => t !== null)) {
    const tArr = rawTimestamps as number[];
    const headerLower = normalizeHeader(headers[tIdx]);
    const isMilliseconds = headerLower.includes('ms');
    const isIndexOnly = headerLower === 'index' || headerLower === 'sample';

    if (!isIndexOnly) {
      const scale = isMilliseconds ? 0.001 : 1.0;
      const dts: number[] = [];
      let nonMonotonic = false;
      for (let i = 1; i < tArr.length; i++) {
        const dt = (tArr[i] - tArr[i - 1]) * scale;
        if (dt <= 0) {
          nonMonotonic = true;
        }
        dts.push(dt);
      }

      if (nonMonotonic) {
        messages.push('Non-monotonic or duplicate timestamps detected; falling back to declared sampling frequency.');
        for (let i = 0; i < totalRows; i++) {
          timestampsSec.push(i / samplingFrequencyHz);
        }
      } else {
        const meanDt = dts.reduce((a, b) => a + b, 0) / dts.length;
        // Heuristic: if meanDt looks like integer steps (1.0) while fs >> 1, treat as sample index
        if (Math.abs(meanDt - 1) < 1e-6 && samplingFrequencyHz > 5 && !headerLower.includes('time')) {
          for (let i = 0; i < totalRows; i++) {
            timestampsSec.push(i / samplingFrequencyHz);
          }
        } else {
          inferredSamplingHz = 1 / meanDt;
          const maxDev = dts.reduce((mx, dt) => Math.max(mx, Math.abs(dt - meanDt)), 0);
          timestampJitterPct = Number(((maxDev / meanDt) * 100).toFixed(2));
          const t0 = tArr[0] * scale;
          for (let i = 0; i < totalRows; i++) {
            timestampsSec.push(tArr[i] * scale - t0);
          }

          if (timestampJitterPct > 5) {
            messages.push(
              `Irregular sampling detected (${timestampJitterPct}% timestamp jitter). FFT and Ramanujan periodicity assume uniform sampling.`
            );
          }
          if (Math.abs(inferredSamplingHz - samplingFrequencyHz) / samplingFrequencyHz > 0.15) {
            messages.push(
              `Declared fs (${samplingFrequencyHz} Hz) differs from timestamp-inferred rate (~${inferredSamplingHz.toFixed(1)} Hz).`
            );
          }
        }
      }
    } else {
      for (let i = 0; i < totalRows; i++) {
        timestampsSec.push(i / samplingFrequencyHz);
      }
    }
  } else {
    for (let i = 0; i < totalRows; i++) {
      timestampsSec.push(i / samplingFrequencyHz);
    }
  }

  // Sensor saturation / clipping check (>= 4 consecutive identical extremal samples)
  const clippingDetected = detectClipping(samples);
  if (clippingDetected) {
    messages.push('Possible sensor saturation or ADC clipping detected (flat extremal plateaus).');
  }

  if (totalRows < 256) {
    messages.push('Short recording (< 256 samples); frequency resolution will be coarse.');
  }

  const status: ValidationStatus['status'] =
    clippingDetected || timestampJitterPct > 5 || missingCount > 0 || totalRows < 256
      ? 'warning'
      : 'valid';

  if (messages.length === 0) {
    messages.push('Signal passed all Stage 1 integrity, uniformity, and saturation checks.');
  }

  return {
    validationStatus: {
      status,
      missingCount,
      timestampJitterPct,
      clippingDetected,
      messages,
    },
    headers,
    rowCount: totalRows,
    inferredSamplingHz,
    effectiveSamplingHz: samplingFrequencyHz,
    samples,
    timestampsSec,
    previewRows,
  };
}

function rejectedAxisMissing(headers: string[], axis: string): ParsedCsvSignal {
  return {
    validationStatus: {
      status: 'rejected',
      missingCount: 0,
      timestampJitterPct: 0,
      clippingDetected: false,
      messages: [`Requested axis "${axis}" is not present in CSV headers (${headers.join(', ')}).`],
    },
    headers,
    rowCount: 0,
    inferredSamplingHz: null,
    effectiveSamplingHz: 0,
    samples: [],
    timestampsSec: [],
    previewRows: [],
  };
}

function parseFinite(raw: string | undefined): number | null {
  if (raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function interpolateMissing(values: Array<number | null>): number[] {
  const out = values.map((v) => (v === null ? 0 : v));
  const n = values.length;

  // Fill leading nulls with first valid
  let firstValid = values.findIndex((v) => v !== null);
  if (firstValid === -1) return out;
  for (let i = 0; i < firstValid; i++) {
    out[i] = values[firstValid]!;
  }

  let i = firstValid;
  while (i < n) {
    if (values[i] !== null) {
      out[i] = values[i]!;
      i++;
    } else {
      const start = i - 1;
      let end = i;
      while (end < n && values[end] === null) end++;
      if (end >= n) {
        for (let k = i; k < n; k++) out[k] = out[start];
        break;
      }
      const v0 = out[start];
      const v1 = values[end]!;
      const span = end - start;
      for (let k = i; k < end; k++) {
        out[k] = v0 + ((k - start) / span) * (v1 - v0);
      }
      i = end;
    }
  }
  return out;
}

function detectClipping(samples: number[]): boolean {
  if (samples.length < 16) return false;
  let maxVal = -Infinity;
  let minVal = Infinity;
  for (const s of samples) {
    if (s > maxVal) maxVal = s;
    if (s < minVal) minVal = s;
  }
  const range = maxVal - minVal;
  if (range < 1e-6) return false;

  const eps = range * 1e-4;
  let runTop = 0;
  let runBottom = 0;
  for (const s of samples) {
    if (Math.abs(s - maxVal) <= eps) {
      runTop++;
      if (runTop >= 4) return true;
    } else {
      runTop = 0;
    }
    if (Math.abs(s - minVal) <= eps) {
      runBottom++;
      if (runBottom >= 4) return true;
    } else {
      runBottom = 0;
    }
  }
  return false;
}
