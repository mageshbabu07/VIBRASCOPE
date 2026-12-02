import express from 'express';
import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiRouter } from '../routes.ts';
import { generateAnalysisCsvReport, generateAnalysisPdfReport } from '../reportService.ts';
import { saveDatasetCsv, readDatasetCsv } from '../storageProvider.ts';
import { runDspPipeline } from '../dspEngine/pipeline.ts';
import { parseAndValidateCsv } from '../dspEngine/csvValidator.ts';
import { generateSyntheticCsv } from '../synthetic/syntheticGenerator.ts';

let server: http.Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter());
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('VibraScope Backend API, Security & Report Tests', () => {
  it('returns 200 on health check and synthetic demo endpoints', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    const healthJson = await health.json();
    expect(healthJson.ok).toBe(true);

    const demo = await fetch(`${baseUrl}/api/demo/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: 'periodic_impacts', axis: 'Z', compareWithNormalBaseline: true }),
    });
    expect(demo.status).toBe(200);
    const demoJson = await demo.json();
    expect(demoJson.analysisRun.isSynthetic).toBe(true);
    expect(demoJson.analysisRun.ramanujanResults.topPeriods.length).toBeGreaterThan(0);
    expect(demoJson.analysisRun.fftResults.peaks.length).toBeGreaterThan(0);

    const sandbox = await fetch(`${baseUrl}/api/demo/sandbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frequencyHz: 50,
        amplitude: 2.0,
        noiseStd: 0.05,
        secondaryFreqHz: 150,
        secondaryAmplitude: 0.5,
        waveformMode: 'harmonic',
        samplingFrequency: 1000,
      }),
    });
    expect(sandbox.status).toBe(200);
    const sandboxJson = await sandbox.json();
    expect(sandboxJson.analysisRun.fftResults.dominantFrequencyHz).toBeCloseTo(50, 0);
    expect(sandboxJson.analysisRun.ramanujanResults.topPeriods.length).toBeGreaterThan(0);
  });

  it('rejects unauthenticated requests across all protected endpoints with 401', async () => {
    const endpoints: Array<[string, string]> = [
      ['GET', '/api/assets'],
      ['POST', '/api/assets'],
      ['POST', '/api/datasets/upload'],
      ['POST', '/api/analysis'],
      ['GET', '/api/analysis/history'],
      ['POST', '/api/analysis/run_1/explain'],
      ['POST', '/api/baselines'],
      ['POST', '/api/reports'],
    ];

    for (const [method, path] of endpoints) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      expect(res.status).toBe(401);
    }
  });

  it('rejects invalid token with 401', async () => {
    const res = await fetch(`${baseUrl}/api/assets`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    expect(res.status).toBe(401);
  });

  it('enforces storage confinement and prevents path traversal', () => {
    const savedPath = saveDatasetCsv('user_abc123', 'ds_test_1', 'timestamp_s,acc_z\n0,0.1\n');
    expect(savedPath).toBe('datasets/user_abc123/ds_test_1.csv');
    expect(readDatasetCsv('user_abc123', 'ds_test_1')).toContain('timestamp_s,acc_z');

    expect(() => saveDatasetCsv('../escape', 'ds_1', 'x')).toThrow();
    expect(() => saveDatasetCsv('user_abc123', '../../etc/passwd', 'x')).toThrow();
  });

  it('generates formula-safe CSV and valid PDF binary reports', async () => {
    const csv = generateSyntheticCsv('normal_motor', 0);
    const parsed = parseAndValidateCsv(csv, 'Z', 1000);
    const run = {
      ...runDspPipeline({
        analysisId: 'run_rep_1',
        ownerId: 'u1',
        datasetId: 'ds_1',
        assetId: 'asset_1',
        machineName: '=CMD|calc!A0',
        fileName: 'normal.csv',
        isSynthetic: true,
        samplingFrequency: 1000,
        measurementUnit: 'm/s2',
        axis: 'Z',
        rawSamples: parsed.samples,
        timestampsSec: parsed.timestampsSec,
        validationStatus: parsed.validationStatus,
        preprocessingConfig: {
          removeMean: true,
          detrend: false,
          window: 'hann',
          filterType: 'none',
          cutoffLowHz: null,
          cutoffHighHz: null,
        },
      }),
      createdAt: new Date().toISOString(),
    };

    const csvReport = generateAnalysisCsvReport(run, null, null);
    // Formula injection neutralization check
    expect(csvReport).toContain("'=CMD|calc!A0");

    const pdfBuf = await generateAnalysisPdfReport(run, null, null);
    expect(pdfBuf.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(pdfBuf.length).toBeGreaterThan(800);
  });
});
