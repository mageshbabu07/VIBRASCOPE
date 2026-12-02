import { GoogleGenAI, Type } from '@google/genai';
import type { AiExplanation, AnalysisRun, Asset, Baseline } from '../shared/types.ts';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const SYSTEM_INSTRUCTION = `You are a vibration signal interpretation assistant for VibraScope.
Your strict engineering rules:
1. You ONLY interpret the structured mathematical outputs provided in the JSON payload. NEVER invent numbers, measurements, frequencies, or sensor readings.
2. NEVER declare a confirmed mechanical fault or replace physical inspection. Always express possible mechanical causes with explicit uncertainty (e.g., "may indicate", "can be associated with", "requires physical verification").
3. If anomaly classification is "Insufficient baseline data", explicitly state that normal vs. abnormal status relative to machine history cannot be established yet.
4. If anomaly classification is "Poor-quality measurement" or clipping is flagged, warn that amplitude/kurtosis metrics are compromised by data quality.
5. If isSynthetic is true, explicitly note that the recording is a synthetic demonstration dataset, not a field measurement.
6. Provide clear, plain-language explanations tailored to workshop owners and maintenance technicians, along with practical non-invasive inspection questions.`;

export interface ExplanationInput {
  analysis: Pick<
    AnalysisRun,
    | 'analysisId'
    | 'machineName'
    | 'fileName'
    | 'isSynthetic'
    | 'samplingFrequency'
    | 'measurementUnit'
    | 'axis'
    | 'statisticalFeatures'
    | 'fftResults'
    | 'ramanujanResults'
    | 'anomalyResults'
  >;
  asset?: Partial<Asset> | null;
  baseline?: Partial<Baseline> | null;
}

export async function generateAnalysisExplanation(input: ExplanationInput): Promise<AiExplanation> {
  const ai = createGeminiClient();

  const structuredPayload = {
    machine: {
      name: input.analysis.machineName,
      category: input.asset?.machineType ?? 'Rotating equipment',
      manufacturer: input.asset?.manufacturer ?? 'Unspecified',
      model: input.asset?.model ?? 'Unspecified',
      ratedRpm: input.asset?.ratedRpm ?? null,
      loadCondition: input.asset?.loadCondition ?? 'Unspecified',
    },
    dataset: {
      fileName: input.analysis.fileName,
      isSynthetic: input.analysis.isSynthetic,
      samplingFrequencyHz: input.analysis.samplingFrequency,
      unit: input.analysis.measurementUnit,
      axis: input.analysis.axis,
    },
    statisticalFeatures: input.analysis.statisticalFeatures,
    topFftPeaks: input.analysis.fftResults.peaks.slice(0, 5),
    dominantFrequencyHz: input.analysis.fftResults.dominantFrequencyHz,
    spectralEnergy: input.analysis.fftResults.spectralEnergy,
    topRamanujanPeriods: input.analysis.ramanujanResults.topPeriods.slice(0, 5),
    ramanujanSummary: input.analysis.ramanujanResults.windowComparisonSummary,
    ramanujanVsFftNote: input.analysis.ramanujanResults.fftComparisonNote,
    anomalyVerdict: input.analysis.anomalyResults,
    baselineAvailable: Boolean(input.baseline && (input.baseline.numberOfSamples ?? 0) >= 2),
    baselineSampleCount: input.baseline?.numberOfSamples ?? 0,
  };

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analyze these deterministic vibration DSP outputs and produce a grounded, plain-language technical interpretation with explicit uncertainty and non-invasive inspection questions:\n\n${JSON.stringify(structuredPayload, null, 2)}`,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          plainLanguageSummary: {
            type: Type.STRING,
            description: '2-4 sentence plain-language summary of what the computed metrics and spectrum show.',
          },
          technicalObservations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3-5 factual observations citing exact numbers from the input JSON.',
          },
          baselineComparisonNote: {
            type: Type.STRING,
            description: 'Summary of comparison against historical baseline or explicit note if baseline is insufficient.',
          },
          possibleInterpretationsWithUncertainty: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Possible non-definitive interpretations framed with explicit uncertainty.',
          },
          technicianInspectionQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3-5 practical, non-invasive physical inspection questions for the operator.',
          },
          dataLimitationsNote: {
            type: Type.STRING,
            description: 'Explicit note on sampling limits, synthetic status if applicable, and diagnostic uncertainty.',
          },
        },
        required: [
          'plainLanguageSummary',
          'technicalObservations',
          'baselineComparisonNote',
          'possibleInterpretationsWithUncertainty',
          'technicianInspectionQuestions',
          'dataLimitationsNote',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<AiExplanation, 'generatedAt'>;
  return {
    plainLanguageSummary: parsed.plainLanguageSummary ?? 'Explanation unavailable.',
    technicalObservations: parsed.technicalObservations ?? [],
    baselineComparisonNote: parsed.baselineComparisonNote ?? 'No baseline comparison available.',
    possibleInterpretationsWithUncertainty: parsed.possibleInterpretationsWithUncertainty ?? [],
    technicianInspectionQuestions: parsed.technicianInspectionQuestions ?? [],
    dataLimitationsNote: parsed.dataLimitationsNote ?? 'Interpret alongside physical inspection.',
    generatedAt: new Date().toISOString(),
  };
}

export async function answerAnalysisQuestion(
  input: ExplanationInput,
  question: string
): Promise<string> {
  const ai = createGeminiClient();
  const compactContext = {
    machineName: input.analysis.machineName,
    isSynthetic: input.analysis.isSynthetic,
    unit: input.analysis.measurementUnit,
    fs: input.analysis.samplingFrequency,
    stats: input.analysis.statisticalFeatures,
    topFftPeaks: input.analysis.fftResults.peaks.slice(0, 5),
    topRamanujanPeriods: input.analysis.ramanujanResults.topPeriods.slice(0, 5),
    anomaly: input.analysis.anomalyResults,
    baselineSamples: input.baseline?.numberOfSamples ?? 0,
  };

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analysis Context:\n${JSON.stringify(compactContext, null, 2)}\n\nOperator Question: ${question}`,
    config: {
      systemInstruction: `${SYSTEM_INSTRUCTION}\nAnswer concisely in 2-5 plain sentences. Reference only values present in the Analysis Context. State clearly if the available metrics cannot answer the question.`,
    },
  });

  return (response.text ?? 'Unable to generate an answer from the current analysis context.').trim();
}
