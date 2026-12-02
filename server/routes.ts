import crypto from 'crypto';
import express, { type Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import type {
  AnalysisRun,
  Asset,
  Baseline,
  Dataset,
  MeasurementAxis,
  MeasurementUnit,
  PreprocessingConfig,
  ReportRecord,
  SyntheticScenarioId,
  UserProfile,
} from '../shared/types.ts';
import { requireFirebaseAuth, type AuthenticatedRequest } from './authMiddleware.ts';
import { buildBaselineFromRuns } from './dspEngine/anomaly.ts';
import { parseAndValidateCsv } from './dspEngine/csvValidator.ts';
import { downsampleLTTB } from './dspEngine/downsample.ts';
import { runDspPipeline } from './dspEngine/pipeline.ts';
import {
  fsCommitWrite,
  fsDeleteDoc,
  fsGetDoc,
  fsQueryByOwner,
} from './firestoreRestClient.ts';
import { answerAnalysisQuestion, generateAnalysisExplanation } from './geminiService.ts';
import { generateAnalysisCsvReport, generateAnalysisPdfReport } from './reportService.ts';
import {
  readDatasetCsv,
  readReportArtifact,
  saveDatasetCsv,
  saveReportArtifact,
} from './storageProvider.ts';
import { generateSyntheticCsv, SYNTHETIC_SCENARIOS } from './synthetic/syntheticGenerator.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB hard cap
});

const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many AI explanation requests. Please wait a minute.' } },
});

const uploadRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Upload rate limit exceeded. Please wait briefly.' } },
});

const safeIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);

const preprocessingSchema = z.object({
  removeMean: z.boolean().default(true),
  detrend: z.boolean().default(false),
  window: z.enum(['hann', 'hamming', 'rectangular']).default('hann'),
  filterType: z.enum(['none', 'highpass', 'bandpass', 'lowpass']).default('none'),
  cutoffLowHz: z.number().positive().nullable().optional().default(null),
  cutoffHighHz: z.number().positive().nullable().optional().default(null),
});

const assetSchema = z.object({
  machineName: z.string().trim().min(1).max(120),
  machineType: z.enum(['Motors', 'Pumps', 'Fans', 'Compressors', 'Other rotating equipment']),
  manufacturer: z.string().trim().max(80).default(''),
  model: z.string().trim().max(80).default(''),
  ratedRpm: z.number().min(0).max(100000).nullable().optional().default(null),
  powerKw: z.number().min(0).max(100000).nullable().optional().default(null),
  loadCondition: z.string().trim().max(120).default('Normal operating load'),
  mountingType: z.string().trim().max(80).default('Rigid base'),
});

const profileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  role: z.enum(['technician', 'owner', 'researcher']).default('technician'),
  unit: z.enum(['m/s2', 'g', 'mm/s']).default('m/s2'),
  theme: z.enum(['dark', 'light']).default('dark'),
  retentionDays: z.number().int().min(30).max(3650).default(365),
});

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function sendError(res: Response, status: number, code: string, message: string, details?: unknown) {
  res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'VibraScope API', timestamp: new Date().toISOString() });
  });

  // Public synthetic demonstration routes (no hardware or private user data)
  router.get('/demo/scenarios', (_req, res) => {
    res.json({ scenarios: SYNTHETIC_SCENARIOS });
  });

  router.post('/demo/analyze', (req, res) => {
    const schema = z.object({
      scenarioId: z.enum([
        'normal_motor',
        'periodic_impacts',
        'elevated_amplitude',
        'frequency_shift',
        'noisy_clipped',
      ]),
      axis: z.enum(['X', 'Y', 'Z', 'Magnitude']).default('Z'),
      compareWithNormalBaseline: z.boolean().default(true),
      preprocessingConfig: preprocessingSchema.optional(),
    });

    const parsedBody = schema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid demo parameters.', parsedBody.error.flatten());
      return;
    }

    const { scenarioId, axis, compareWithNormalBaseline, preprocessingConfig } = parsedBody.data;
    const spec = SYNTHETIC_SCENARIOS.find((s) => s.id === scenarioId)!;
    const prep: PreprocessingConfig = preprocessingConfig ?? {
      removeMean: true,
      detrend: false,
      window: 'hann',
      filterType: 'none',
      cutoffLowHz: null,
      cutoffHighHz: null,
    };

    const csv = generateSyntheticCsv(scenarioId as SyntheticScenarioId, 0);
    const parsedCsv = parseAndValidateCsv(csv, axis as MeasurementAxis, spec.samplingFrequency);

    let baseline = null;
    if (compareWithNormalBaseline) {
      const bRuns: AnalysisRun[] = [0, 7, 14].map((seedOffset, idx) => {
        const bCsv = generateSyntheticCsv('normal_motor', seedOffset);
        const bParsed = parseAndValidateCsv(bCsv, axis as MeasurementAxis, 1000);
        return {
          ...runDspPipeline({
            analysisId: `demo_base_${idx}`,
            ownerId: 'demo',
            datasetId: `demo_ds_${idx}`,
            assetId: 'demo_motor',
            machineName: 'Demo Induction Motor (Synthetic)',
            fileName: `normal_motor_base_${idx}.csv`,
            isSynthetic: true,
            samplingFrequency: 1000,
            measurementUnit: 'm/s2',
            axis: axis as MeasurementAxis,
            rawSamples: bParsed.samples,
            timestampsSec: bParsed.timestampsSec,
            validationStatus: bParsed.validationStatus,
            preprocessingConfig: prep,
          }),
          createdAt: new Date().toISOString(),
        };
      });
      baseline = {
        ...buildBaselineFromRuns('demo_baseline_normal', 'demo_motor', 'demo', bRuns),
        createdAt: new Date().toISOString(),
      };
    }

    const result = runDspPipeline({
      analysisId: `demo_${scenarioId}`,
      ownerId: 'demo',
      datasetId: `demo_ds_${scenarioId}`,
      assetId: 'demo_motor',
      machineName: spec.title,
      fileName: `${scenarioId}_synthetic.csv`,
      isSynthetic: true,
      samplingFrequency: spec.samplingFrequency,
      measurementUnit: spec.unit,
      axis: axis as MeasurementAxis,
      rawSamples: parsedCsv.samples,
      timestampsSec: parsedCsv.timestampsSec,
      validationStatus: parsedCsv.validationStatus,
      preprocessingConfig: prep,
      baseline,
    });

    res.json({
      analysisRun: { ...result, createdAt: new Date().toISOString() },
      validationStatus: parsedCsv.validationStatus,
      baseline,
    });
  });

  router.post('/demo/sandbox', (req, res) => {
    const sandboxSchema = z.object({
      frequencyHz: z.number().min(2).max(400),
      amplitude: z.number().min(0.1).max(10),
      noiseStd: z.number().min(0).max(3),
      secondaryFreqHz: z.number().min(0).max(450).default(0),
      secondaryAmplitude: z.number().min(0).max(5).default(0),
      waveformMode: z.enum(['harmonic', 'impulse_train']).default('harmonic'),
      samplingFrequency: z.number().min(200).max(4000).default(1000),
    });

    const parsed = sandboxSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid sandbox parameters.', parsed.error.flatten());
      return;
    }

    const {
      frequencyHz,
      amplitude,
      noiseStd,
      secondaryFreqHz,
      secondaryAmplitude,
      waveformMode,
      samplingFrequency,
    } = parsed.data;

    const n = 2048;
    const rawSamples = new Array<number>(n);
    const timestampsSec = new Array<number>(n);

    // Deterministic seeded PRNG so noise stays stable for identical slider positions
    let seed = 9001;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const periodSamples = Math.max(2, Math.round(samplingFrequency / frequencyHz));

    for (let i = 0; i < n; i++) {
      const t = i / samplingFrequency;
      timestampsSec[i] = t;

      let sig = 0;
      if (waveformMode === 'harmonic') {
        sig = amplitude * Math.sin(2 * Math.PI * frequencyHz * t);
      } else {
        const phase = i % periodSamples;
        const decay = Math.exp(-phase * 0.45);
        sig =
          0.35 * amplitude * Math.sin(2 * Math.PI * frequencyHz * t) +
          (phase < Math.min(14, periodSamples) ? amplitude * 1.9 * decay * Math.sin(2 * Math.PI * 180 * (phase / samplingFrequency)) : 0);
      }

      if (secondaryFreqHz > 0 && secondaryAmplitude > 0) {
        sig += secondaryAmplitude * Math.sin(2 * Math.PI * secondaryFreqHz * t + 0.4);
      }

      if (noiseStd > 0) {
        const u1 = Math.max(1e-9, rand());
        const u2 = rand();
        sig += noiseStd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      }

      rawSamples[i] = sig;
    }

    const run = runDspPipeline({
      analysisId: 'sandbox_live',
      ownerId: 'demo',
      datasetId: 'sandbox_ds',
      assetId: 'sandbox_asset',
      machineName: 'Signal Sandbox (Synthetic)',
      fileName: 'sandbox_synthetic.csv',
      isSynthetic: true,
      samplingFrequency,
      measurementUnit: 'm/s2',
      axis: 'Z',
      rawSamples,
      timestampsSec,
      validationStatus: {
        status: 'valid',
        missingCount: 0,
        timestampJitterPct: 0,
        clippingDetected: false,
        messages: ['Synthetic sandbox signal generated at uniform sampling frequency.'],
      },
      preprocessingConfig: {
        removeMean: true,
        detrend: false,
        window: 'hann',
        filterType: 'none',
        cutoffLowHz: null,
        cutoffHighHz: null,
      },
    });

    res.json({ analysisRun: { ...run, createdAt: new Date().toISOString() } });
  });

  // All routes below require authenticated Firebase user token
  router.use(requireFirebaseAuth);

  // Authentication Profile
  router.post('/auth/profile', async (req: AuthenticatedRequest, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid profile data.', parsed.error.flatten());
      return;
    }

    try {
      const user = req.user!;
      const existing = await fsGetDoc<UserProfile>(user.idToken, 'users', user.uid);
      const saved = await fsCommitWrite<UserProfile>(
        user.idToken,
        'users',
        user.uid,
        {
          userId: user.uid,
          email: user.email,
          ...parsed.data,
        },
        existing ? ['updatedAt'] : ['createdAt', 'updatedAt'],
        Boolean(existing),
        existing ? ['name', 'role', 'unit', 'theme', 'retentionDays'] : undefined
      );
      res.json({ profile: saved });
    } catch (err) {
      sendError(res, 500, 'PROFILE_ERROR', err instanceof Error ? err.message : 'Unable to save profile.');
    }
  });

  // Assets CRUD
  router.get('/assets', async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user!;
      const assets = await fsQueryByOwner<Asset>(user.idToken, 'assets', user.uid);
      const category = typeof req.query.category === 'string' ? req.query.category : null;
      const filtered = category && category !== 'All' ? assets.filter((a) => a.machineType === category) : assets;
      res.json({ assets: filtered });
    } catch (err) {
      sendError(res, 500, 'ASSETS_FETCH_ERROR', err instanceof Error ? err.message : 'Unable to fetch assets.');
    }
  });

  router.post('/assets', async (req: AuthenticatedRequest, res) => {
    const parsed = assetSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid machine fields.', parsed.error.flatten());
      return;
    }

    try {
      const user = req.user!;
      const assetId = genId('asset');
      const asset = await fsCommitWrite<Asset>(
        user.idToken,
        'assets',
        assetId,
        {
          assetId,
          ownerId: user.uid,
          ...parsed.data,
          activeBaselineId: null,
        },
        ['createdAt', 'updatedAt'],
        false
      );
      res.status(201).json({ asset });
    } catch (err) {
      sendError(res, 500, 'ASSET_CREATE_ERROR', err instanceof Error ? err.message : 'Unable to create asset.');
    }
  });

  router.get('/assets/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      sendError(res, 400, 'INVALID_ID', 'Invalid asset ID.');
      return;
    }
    try {
      const user = req.user!;
      const asset = await fsGetDoc<Asset>(user.idToken, 'assets', idCheck.data);
      if (!asset || asset.ownerId !== user.uid) {
        sendError(res, 404, 'NOT_FOUND', 'Asset not found.');
        return;
      }
      res.json({ asset });
    } catch (err) {
      sendError(res, 500, 'ASSET_FETCH_ERROR', err instanceof Error ? err.message : 'Unable to load asset.');
    }
  });

  router.put('/assets/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    const parsed = assetSchema.partial().safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid asset update payload.');
      return;
    }
    try {
      const user = req.user!;
      const existing = await fsGetDoc<Asset>(user.idToken, 'assets', idCheck.data);
      if (!existing || existing.ownerId !== user.uid) {
        sendError(res, 404, 'NOT_FOUND', 'Asset not found.');
        return;
      }
      const updated = await fsCommitWrite<Asset>(
        user.idToken,
        'assets',
        idCheck.data,
        { ...existing, ...parsed.data },
        ['updatedAt'],
        true,
        Object.keys(parsed.data)
      );
      res.json({ asset: updated });
    } catch (err) {
      sendError(res, 500, 'ASSET_UPDATE_ERROR', err instanceof Error ? err.message : 'Unable to update asset.');
    }
  });

  router.delete('/assets/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      sendError(res, 400, 'INVALID_ID', 'Invalid asset ID.');
      return;
    }
    try {
      const user = req.user!;
      const existing = await fsGetDoc<Asset>(user.idToken, 'assets', idCheck.data);
      if (!existing || existing.ownerId !== user.uid) {
        sendError(res, 404, 'NOT_FOUND', 'Asset not found.');
        return;
      }
      await fsDeleteDoc(user.idToken, 'assets', idCheck.data);
      res.json({ deleted: true });
    } catch (err) {
      sendError(res, 500, 'ASSET_DELETE_ERROR', err instanceof Error ? err.message : 'Unable to delete asset.');
    }
  });

  // Dataset Upload & Validation (supports multipart CSV file OR synthetic scenario generation)
  router.post(
    '/datasets/upload',
    uploadRateLimiter,
    upload.single('file'),
    async (req: AuthenticatedRequest, res) => {
      const metaSchema = z.object({
        assetId: safeIdSchema,
        samplingFrequency: z.coerce.number().positive().max(500000),
        measurementUnit: z.enum(['m/s2', 'g', 'mm/s']).default('m/s2'),
        axis: z.enum(['X', 'Y', 'Z', 'Magnitude']).default('Z'),
        syntheticScenarioId: z
          .enum([
            'normal_motor',
            'periodic_impacts',
            'elevated_amplitude',
            'frequency_shift',
            'noisy_clipped',
          ])
          .optional(),
      });

      const metaParsed = metaSchema.safeParse(req.body);
      if (!metaParsed.success) {
        sendError(res, 400, 'INVALID_INPUT', 'Invalid dataset upload metadata.', metaParsed.error.flatten());
        return;
      }

      const { assetId, samplingFrequency, measurementUnit, axis, syntheticScenarioId } = metaParsed.data;
      const user = req.user!;

      let csvText = '';
      let fileName = '';
      let isSynthetic = false;

      if (syntheticScenarioId) {
        isSynthetic = true;
        fileName = `${syntheticScenarioId}_synthetic.csv`;
        csvText = generateSyntheticCsv(syntheticScenarioId as SyntheticScenarioId, Date.now() % 100);
      } else if (req.file) {
        const lower = req.file.originalname.toLowerCase();
        if (!lower.endsWith('.csv') && !req.file.mimetype.includes('csv') && !req.file.mimetype.includes('text')) {
          sendError(res, 400, 'INVALID_FILE_TYPE', 'Only .csv vibration measurement files are supported.');
          return;
        }
        fileName = req.file.originalname.slice(0, 255);
        csvText = req.file.buffer.toString('utf-8');
      } else {
        sendError(res, 400, 'MISSING_FILE', 'Please provide a CSV file or select a synthetic scenario.');
        return;
      }

      const parsed = parseAndValidateCsv(csvText, axis as MeasurementAxis, samplingFrequency);
      if (parsed.validationStatus.status === 'rejected') {
        res.status(422).json({
          error: {
            code: 'DATASET_VALIDATION_FAILED',
            message: parsed.validationStatus.messages[0] ?? 'CSV validation failed.',
            details: parsed.validationStatus,
          },
        });
        return;
      }

      const datasetId = genId('ds');
      const storagePath = saveDatasetCsv(user.uid, datasetId, csvText);
      const downsampledPreview = downsampleLTTB(
        parsed.samples.map((v, i) => ({
          t: Number((parsed.timestampsSec[i] ?? i / samplingFrequency).toFixed(5)),
          v: Number(v.toFixed(5)),
        })),
        't',
        'v',
        400
      );

      const datasetRecord: Omit<Dataset, 'uploadDate'> = {
        datasetId,
        ownerId: user.uid,
        assetId,
        fileName,
        storagePath,
        isSynthetic,
        samplingFrequency,
        measurementUnit: measurementUnit as MeasurementUnit,
        axis: axis as MeasurementAxis,
        sampleCount: parsed.rowCount,
        durationSeconds: Number((parsed.rowCount / samplingFrequency).toFixed(3)),
        validationStatus: parsed.validationStatus,
      };

      // Also persist metadata to Firestore if client did not already persist it
      let persistedDataset: Dataset = { ...datasetRecord, uploadDate: new Date().toISOString() };
      try {
        persistedDataset = await fsCommitWrite<Dataset>(
          user.idToken,
          'datasets',
          datasetId,
          datasetRecord,
          ['uploadDate'],
          false
        );
      } catch {
        // If asset was not yet synced or client persists directly, still return storage-backed dataset payload
      }

      res.status(201).json({
        dataset: persistedDataset,
        preview: {
          headers: parsed.headers,
          rows: parsed.previewRows,
          inferredSamplingHz: parsed.inferredSamplingHz,
          downsampledTrace: downsampledPreview,
        },
      });
    }
  );

  router.get('/datasets/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      sendError(res, 400, 'INVALID_ID', 'Invalid dataset ID.');
      return;
    }
    try {
      const user = req.user!;
      const ds = await fsGetDoc<Dataset>(user.idToken, 'datasets', idCheck.data);
      if (!ds || ds.ownerId !== user.uid) {
        sendError(res, 404, 'NOT_FOUND', 'Dataset not found.');
        return;
      }
      res.json({ dataset: ds });
    } catch (err) {
      sendError(res, 500, 'DATASET_FETCH_ERROR', err instanceof Error ? err.message : 'Unable to fetch dataset.');
    }
  });

  router.get('/datasets/:id/preview', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      sendError(res, 400, 'INVALID_ID', 'Invalid dataset ID.');
      return;
    }
    try {
      const user = req.user!;
      const ds = await fsGetDoc<Dataset>(user.idToken, 'datasets', idCheck.data);
      if (!ds || ds.ownerId !== user.uid) {
        sendError(res, 404, 'NOT_FOUND', 'Dataset not found.');
        return;
      }
      const csvText = readDatasetCsv(user.uid, ds.datasetId);
      const parsed = parseAndValidateCsv(csvText, ds.axis, ds.samplingFrequency);
      res.json({
        headers: parsed.headers,
        rows: parsed.previewRows,
        downsampledTrace: downsampleLTTB(
          parsed.samples.map((v, i) => ({ t: parsed.timestampsSec[i], v })),
          't',
          'v',
          400
        ),
      });
    } catch (err) {
      sendError(res, 500, 'DATASET_PREVIEW_ERROR', err instanceof Error ? err.message : 'Unable to preview dataset.');
    }
  });

  // Deterministic Signal-Processing Execution
  router.post('/analysis', async (req: AuthenticatedRequest, res) => {
    const bodySchema = z.object({
      datasetId: safeIdSchema,
      assetId: safeIdSchema,
      machineName: z.string().trim().min(1).max(120).optional(),
      fileName: z.string().trim().min(1).max(255).optional(),
      isSynthetic: z.boolean().optional(),
      samplingFrequency: z.number().positive().max(500000).optional(),
      measurementUnit: z.enum(['m/s2', 'g', 'mm/s']).optional(),
      axis: z.enum(['X', 'Y', 'Z', 'Magnitude']).optional(),
      preprocessingConfig: preprocessingSchema.optional(),
      baseline: z.any().optional(),
      syntheticScenarioId: z
        .enum([
          'normal_motor',
          'periodic_impacts',
          'elevated_amplitude',
          'frequency_shift',
          'noisy_clipped',
        ])
        .optional(),
    });

    const parsedBody = bodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid analysis parameters.', parsedBody.error.flatten());
      return;
    }

    const user = req.user!;
    const data = parsedBody.data;
    const prep: PreprocessingConfig = data.preprocessingConfig ?? {
      removeMean: true,
      detrend: false,
      window: 'hann',
      filterType: 'none',
      cutoffLowHz: null,
      cutoffHighHz: null,
    };

    try {
      const ds = await fsGetDoc<Dataset>(user.idToken, 'datasets', data.datasetId);
      const asset = await fsGetDoc<Asset>(user.idToken, 'assets', data.assetId);

      const fs = data.samplingFrequency ?? ds?.samplingFrequency ?? 1000;
      const unit: MeasurementUnit = data.measurementUnit ?? ds?.measurementUnit ?? 'm/s2';
      const axis: MeasurementAxis = data.axis ?? ds?.axis ?? 'Z';
      const machineName = data.machineName ?? asset?.machineName ?? 'Registered Machine';
      const fileName = data.fileName ?? ds?.fileName ?? 'measurement.csv';
      const isSynthetic = data.isSynthetic ?? ds?.isSynthetic ?? Boolean(data.syntheticScenarioId);

      let csvText = '';
      try {
        csvText = readDatasetCsv(user.uid, data.datasetId);
      } catch {
        if (data.syntheticScenarioId) {
          csvText = generateSyntheticCsv(data.syntheticScenarioId as SyntheticScenarioId, 0);
        } else if (ds?.storagePath?.startsWith('synthetic://')) {
          const scen = ds.storagePath.replace('synthetic://', '') as SyntheticScenarioId;
          csvText = generateSyntheticCsv(scen, 0);
        } else {
          sendError(
            res,
            404,
            'RAW_CSV_UNAVAILABLE',
            'Raw CSV file is no longer in ephemeral storage; please re-upload the CSV to re-run DSP with new filter parameters.'
          );
          return;
        }
      }

      const parsedCsv = parseAndValidateCsv(csvText, axis, fs);
      if (parsedCsv.validationStatus.status === 'rejected') {
        sendError(res, 422, 'VALIDATION_FAILED', parsedCsv.validationStatus.messages[0]);
        return;
      }

      let activeBaseline: Baseline | null = (data.baseline as Baseline | null) ?? null;
      if (!activeBaseline && asset?.activeBaselineId) {
        activeBaseline = await fsGetDoc<Baseline>(user.idToken, 'baselines', asset.activeBaselineId);
      }

      const analysisId = genId('run');
      const run = runDspPipeline({
        analysisId,
        ownerId: user.uid,
        datasetId: data.datasetId,
        assetId: data.assetId,
        machineName,
        fileName,
        isSynthetic,
        samplingFrequency: fs,
        measurementUnit: unit,
        axis,
        rawSamples: parsedCsv.samples,
        timestampsSec: parsedCsv.timestampsSec,
        validationStatus: parsedCsv.validationStatus,
        preprocessingConfig: prep,
        baseline: activeBaseline,
      });

      res.status(200).json({ analysisRun: run });
    } catch (err) {
      sendError(res, 500, 'ANALYSIS_ERROR', err instanceof Error ? err.message : 'Signal analysis failed.');
    }
  });

  router.get('/analysis/history', async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user!;
      const runs = await fsQueryByOwner<AnalysisRun>(user.idToken, 'analysisRuns', user.uid);
      const assetId = typeof req.query.assetId === 'string' ? req.query.assetId : null;
      const filtered = assetId ? runs.filter((r) => r.assetId === assetId) : runs;
      res.json({ runs: filtered });
    } catch (err) {
      sendError(res, 500, 'HISTORY_ERROR', err instanceof Error ? err.message : 'Unable to fetch analysis history.');
    }
  });

  router.get('/analysis/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      sendError(res, 400, 'INVALID_ID', 'Invalid analysis ID.');
      return;
    }
    try {
      const user = req.user!;
      const run = await fsGetDoc<AnalysisRun>(user.idToken, 'analysisRuns', idCheck.data);
      if (!run || run.ownerId !== user.uid) {
        sendError(res, 404, 'NOT_FOUND', 'Analysis run not found.');
        return;
      }
      res.json({ analysisRun: run });
    } catch (err) {
      sendError(res, 500, 'ANALYSIS_FETCH_ERROR', err instanceof Error ? err.message : 'Unable to fetch analysis.');
    }
  });

  // Gemini AI Grounded Explanation & Follow-up Q&A
  router.post('/analysis/:id/explain', aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    const bodySchema = z.object({
      analysisPayload: z.any().optional(),
      assetContext: z.any().optional(),
      baselineContext: z.any().optional(),
      question: z.string().trim().max(500).optional(),
    });

    const parsedBody = bodySchema.safeParse(req.body);
    if (!idCheck.success || !parsedBody.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid explanation request.');
      return;
    }

    try {
      const user = req.user!;
      let run: AnalysisRun | null = (parsedBody.data.analysisPayload as AnalysisRun) ?? null;
      if (!run) {
        run = await fsGetDoc<AnalysisRun>(user.idToken, 'analysisRuns', idCheck.data);
      }
      if (!run || (run.ownerId !== user.uid && run.ownerId !== 'demo')) {
        sendError(res, 404, 'NOT_FOUND', 'Analysis run not found.');
        return;
      }

      const asset = parsedBody.data.assetContext ?? (await fsGetDoc<Asset>(user.idToken, 'assets', run.assetId));
      const baseline =
        parsedBody.data.baselineContext ??
        (run.baselineId ? await fsGetDoc<Baseline>(user.idToken, 'baselines', run.baselineId) : null);

      if (parsedBody.data.question) {
        const answer = await answerAnalysisQuestion(
          { analysis: run, asset, baseline },
          parsedBody.data.question
        );
        res.json({ answer });
        return;
      }

      const explanation = await generateAnalysisExplanation({ analysis: run, asset, baseline });
      res.json({ explanation });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI explanation failed.';
      sendError(res, 502, 'AI_SERVICE_ERROR', msg);
    }
  });

  // Baselines
  router.post('/baselines', async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      assetId: safeIdSchema,
      analysisRuns: z.array(z.any()).min(2).max(20),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'INVALID_INPUT', 'At least 2 validated analysis runs are required to build a baseline.');
      return;
    }
    const user = req.user!;
    const baselineId = genId('base');
    const baseline = buildBaselineFromRuns(
      baselineId,
      parsed.data.assetId,
      user.uid,
      parsed.data.analysisRuns as AnalysisRun[]
    );
    res.status(201).json({ baseline });
  });

  router.get('/baselines/:assetId', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.assetId);
    if (!idCheck.success) {
      sendError(res, 400, 'INVALID_ID', 'Invalid asset ID.');
      return;
    }
    try {
      const user = req.user!;
      const baselines = await fsQueryByOwner<Baseline>(user.idToken, 'baselines', user.uid);
      const matching = baselines.filter((b) => b.assetId === idCheck.data);
      res.json({ baselines: matching });
    } catch (err) {
      sendError(res, 500, 'BASELINE_FETCH_ERROR', err instanceof Error ? err.message : 'Unable to fetch baselines.');
    }
  });

  // Reports (PDF & CSV)
  router.post('/reports', async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      analysisPayload: z.any(),
      asset: z.any().optional(),
      baseline: z.any().optional(),
      format: z.enum(['pdf', 'csv']).default('pdf'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'INVALID_INPUT', 'Invalid report payload.');
      return;
    }

    try {
      const user = req.user!;
      const analysis = parsed.data.analysisPayload as AnalysisRun;
      if (!analysis || !analysis.analysisId || analysis.ownerId !== user.uid) {
        sendError(res, 403, 'FORBIDDEN', 'You do not have permission to export this analysis.');
        return;
      }

      const reportId = genId('rep');
      const format = parsed.data.format;
      const asset = parsed.data.asset ?? null;
      const baseline = parsed.data.baseline ?? null;

      let reportPath = '';
      if (format === 'csv') {
        const csv = generateAnalysisCsvReport(analysis, asset, baseline);
        reportPath = saveReportArtifact(user.uid, reportId, 'csv', csv);
      } else {
        const pdfBuf = await generateAnalysisPdfReport(analysis, asset, baseline);
        reportPath = saveReportArtifact(user.uid, reportId, 'pdf', pdfBuf);
      }

      const reportRecord: Omit<ReportRecord, 'generatedAt'> = {
        reportId,
        analysisId: analysis.analysisId,
        assetId: analysis.assetId,
        ownerId: user.uid,
        reportPath,
        format,
      };

      res.status(201).json({
        report: reportRecord,
        downloadUrl: `/api/reports/${reportId}?format=${format}`,
      });
    } catch (err) {
      sendError(res, 500, 'REPORT_ERROR', err instanceof Error ? err.message : 'Unable to generate report.');
    }
  });

  router.get('/reports/:id', async (req: AuthenticatedRequest, res) => {
    const idCheck = safeIdSchema.safeParse(req.params.id);
    const format = req.query.format === 'csv' ? 'csv' : 'pdf';
    if (!idCheck.success) {
      sendError(res, 400, 'INVALID_ID', 'Invalid report ID.');
      return;
    }
    try {
      const user = req.user!;
      const buffer = readReportArtifact(user.uid, idCheck.data, format);
      res.setHeader(
        'Content-Type',
        format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="vibrascope_${idCheck.data}.${format}"`
      );
      res.send(buffer);
    } catch {
      sendError(res, 404, 'NOT_FOUND', 'Report file not found.');
    }
  });

  return router;
}
