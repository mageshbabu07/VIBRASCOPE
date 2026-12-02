import PDFDocument from 'pdfkit';
import type { AnalysisRun, Asset, Baseline } from '../shared/types.ts';

/**
 * Escapes CSV cell values against spreadsheet formula injection (=, +, -, @, tab, CR).
 */
function csvSafe(val: unknown): string {
  let str = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateAnalysisCsvReport(
  analysis: AnalysisRun,
  asset: Partial<Asset> | null,
  baseline: Partial<Baseline> | null
): string {
  const rows: string[][] = [
    ['VibraScope Vibration Analysis Report'],
    ['Generated At', new Date().toISOString()],
    ['Data Source Classification', analysis.isSynthetic ? 'SYNTHETIC DEMONSTRATION DATA' : 'Uploaded CSV Measurement'],
    [],
    ['Machine Details'],
    ['Machine Name', analysis.machineName],
    ['Category', asset?.machineType ?? 'Unspecified'],
    ['Manufacturer / Model', `${asset?.manufacturer ?? '-'} / ${asset?.model ?? '-'}`],
    ['Rated RPM', asset?.ratedRpm ? String(asset.ratedRpm) : 'Unspecified'],
    ['Load Condition', asset?.loadCondition ?? 'Unspecified'],
    [],
    ['Dataset & Acquisition'],
    ['Analysis ID', analysis.analysisId],
    ['File Name', analysis.fileName],
    ['Sampling Frequency (Hz)', String(analysis.samplingFrequency)],
    ['Axis', analysis.axis],
    ['Measurement Unit', analysis.measurementUnit],
    [],
    ['Anomaly Classification'],
    ['Classification', analysis.anomalyResults.classification],
    ['Baseline Sample Count', String(baseline?.numberOfSamples ?? 0)],
    [],
    ['Statistical Features'],
    ['Feature', 'Value', 'Unit'],
    ['Mean (Raw)', String(analysis.statisticalFeatures.mean), analysis.measurementUnit],
    ['RMS', String(analysis.statisticalFeatures.rms), analysis.measurementUnit],
    ['Std Dev', String(analysis.statisticalFeatures.stdDev), analysis.measurementUnit],
    ['Peak-to-Peak', String(analysis.statisticalFeatures.peakToPeak), analysis.measurementUnit],
    ['Crest Factor', String(analysis.statisticalFeatures.crestFactor), 'ratio'],
    ['Kurtosis', String(analysis.statisticalFeatures.kurtosis), 'ratio'],
    ['Skewness', String(analysis.statisticalFeatures.skewness), 'ratio'],
    ['Variance', String(analysis.statisticalFeatures.variance), `(${analysis.measurementUnit})^2`],
    [],
    ['Detected FFT Frequency Peaks'],
    ['Frequency (Hz)', `Amplitude (${analysis.measurementUnit})`, 'Harmonic Order'],
    ...analysis.fftResults.peaks.map((p) => [
      String(p.frequencyHz),
      String(p.amplitude),
      p.harmonicOrder ? `${p.harmonicOrder}x` : '-',
    ]),
    [],
    ['Ramanujan Periodicity Analysis'],
    ['Integer Period (q)', 'Equivalent Frequency (Hz)', 'Subspace Energy', 'Normalized Score'],
    ...analysis.ramanujanResults.topPeriods.map((r) => [
      String(r.q),
      String(r.equivalentHz),
      String(r.energy),
      String(r.normalizedScore),
    ]),
  ];

  if (analysis.aiExplanation) {
    rows.push(
      [],
      ['AI-Assisted Interpretation (Non-Diagnostic)'],
      ['Summary', analysis.aiExplanation.plainLanguageSummary],
      ['Baseline Note', analysis.aiExplanation.baselineComparisonNote],
      ['Data Limitations', analysis.aiExplanation.dataLimitationsNote],
      ...analysis.aiExplanation.technicianInspectionQuestions.map((q, idx) => [
        `Inspection Question ${idx + 1}`,
        q,
      ])
    );
  }

  return rows.map((row) => row.map(csvSafe).join(',')).join('\n');
}

export function generateAnalysisPdfReport(
  analysis: AnalysisRun,
  asset: Partial<Asset> | null,
  baseline: Partial<Baseline> | null
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header Band
    doc.fontSize(18).fillColor('#0F172A').text('VibraScope — Vibration Analysis Report');
    doc.fontSize(9).fillColor('#475569').text(
      `Analysis ID: ${analysis.analysisId}  |  Generated: ${new Date().toISOString()}`
    );
    if (analysis.isSynthetic) {
      doc.moveDown(0.3);
      doc
        .fontSize(9.5)
        .fillColor('#B45309')
        .text('NOTICE: SYNTHETIC DEMONSTRATION DATASET — NOT ACTUAL INDUSTRIAL FIELD MEASUREMENTS.');
    }
    doc.moveDown(0.7);

    // Section 1: Machine & Acquisition
    sectionTitle(doc, '1. Machine & Dataset Metadata');
    keyVal(doc, 'Machine Name', analysis.machineName);
    keyVal(doc, 'Category / Model', `${asset?.machineType ?? '-'} · ${asset?.manufacturer ?? '-'} ${asset?.model ?? ''}`);
    keyVal(doc, 'Operating Conditions', `${asset?.ratedRpm ? `${asset.ratedRpm} RPM` : 'RPM N/A'} · ${asset?.loadCondition ?? 'Load N/A'}`);
    keyVal(doc, 'Dataset File', `${analysis.fileName} (${analysis.axis} axis · ${analysis.samplingFrequency} Hz · ${analysis.measurementUnit})`);
    doc.moveDown(0.6);

    // Section 2: Anomaly Verdict
    sectionTitle(doc, '2. Deterministic Anomaly & Baseline Assessment');
    keyVal(doc, 'Classification', analysis.anomalyResults.classification);
    keyVal(doc, 'Baseline Samples', baseline ? `${baseline.numberOfSamples} run(s)` : 'No active baseline');
    for (const note of analysis.anomalyResults.spectralShiftNotes) {
      doc.fontSize(9).fillColor('#334155').text(`• ${note}`);
    }
    doc.moveDown(0.6);

    // Section 3: Statistical Features
    sectionTitle(doc, '3. Time-Domain Statistical Features');
    const sf = analysis.statisticalFeatures;
    keyVal(doc, 'RMS / Peak-to-Peak', `${sf.rms.toFixed(4)} ${analysis.measurementUnit}  /  ${sf.peakToPeak.toFixed(4)} ${analysis.measurementUnit}`);
    keyVal(doc, 'Crest Factor / Kurtosis', `${sf.crestFactor.toFixed(3)}  /  ${sf.kurtosis.toFixed(3)}`);
    keyVal(doc, 'Mean / Std Dev / Skewness', `${sf.mean.toFixed(4)}  /  ${sf.stdDev.toFixed(4)}  /  ${sf.skewness.toFixed(3)}`);
    doc.moveDown(0.6);

    // Section 4: Vector Charts (Waveform + FFT Spectrum)
    sectionTitle(doc, '4. Signal Waveform & Frequency Spectrum Charts');
    drawWaveformChart(doc, analysis);
    doc.moveDown(0.4);
    drawFftChart(doc, analysis);

    // New page if low vertical space
    if (doc.y > 620) {
      doc.addPage();
    } else {
      doc.moveDown(0.6);
    }

    // Section 5: FFT Peaks & Ramanujan Periodicity Chart
    sectionTitle(doc, '5. Dominant FFT Peaks & Ramanujan Periodicity');
    keyVal(doc, 'Dominant Frequency', `${analysis.fftResults.dominantFrequencyHz} Hz (Δf = ${analysis.fftResults.frequencyResolutionHz} Hz)`);
    for (const p of analysis.fftResults.peaks.slice(0, 5)) {
      doc
        .fontSize(9)
        .fillColor('#334155')
        .text(`• ${p.frequencyHz.toFixed(2)} Hz — Amplitude: ${p.amplitude.toFixed(4)} ${analysis.measurementUnit}${p.harmonicOrder ? ` (${p.harmonicOrder}x)` : ''}`);
    }
    doc.moveDown(0.4);
    drawRamanujanBarChart(doc, analysis);
    doc.moveDown(0.3);
    for (const r of analysis.ramanujanResults.topPeriods.slice(0, 5)) {
      doc
        .fontSize(9)
        .fillColor('#334155')
        .text(`• q = ${r.q} samples (${r.equivalentHz.toFixed(2)} Hz) — Norm. Score: ${r.normalizedScore.toFixed(3)}, Energy: ${r.energy.toFixed(3)}`);
    }
    doc.fontSize(8.5).fillColor('#475569').text(analysis.ramanujanResults.fftComparisonNote);
    doc.moveDown(0.6);

    // Section 6: AI Explanation
    if (analysis.aiExplanation) {
      if (doc.y > 650) doc.addPage();
      sectionTitle(doc, '6. AI-Assisted Engineering Interpretation (Uncertain / Non-Diagnostic)');
      doc.fontSize(9.5).fillColor('#0F172A').text(analysis.aiExplanation.plainLanguageSummary);
      doc.moveDown(0.3);
      doc.fontSize(9).fillColor('#334155').text(`Baseline Note: ${analysis.aiExplanation.baselineComparisonNote}`);
      doc.moveDown(0.3);
      doc.fontSize(9).fillColor('#0F172A').text('Suggested Non-Invasive Inspection Questions:');
      for (const q of analysis.aiExplanation.technicianInspectionQuestions) {
        doc.fontSize(8.8).fillColor('#334155').text(`• ${q}`);
      }
      doc.moveDown(0.3);
      doc.fontSize(8.5).fillColor('#64748B').text(`Limitations: ${analysis.aiExplanation.dataLimitationsNote}`);
    }

    doc.end();
  });
}

function drawWaveformChart(doc: PDFKit.PDFDocument, analysis: AnalysisRun) {
  const pts = analysis.downsampledWaveform.filtered.length
    ? analysis.downsampledWaveform.filtered
    : analysis.downsampledWaveform.raw;
  if (pts.length < 2) return;

  if (doc.y > 640) doc.addPage();

  const x0 = 48;
  const y0 = doc.y + 12;
  const width = 498;
  const height = 95;

  doc.fontSize(8.5).fillColor('#475569').text(`Time-Domain Waveform (${analysis.measurementUnit})`, x0, doc.y);
  doc.rect(x0, y0, width, height).strokeColor('#CBD5E1').lineWidth(0.75).stroke();

  const vals = pts.map((p) => p.v);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const spanV = Math.max(1e-6, maxV - minV);

  // Zero reference line if within range
  if (minV < 0 && maxV > 0) {
    const zeroY = y0 + height - ((0 - minV) / spanV) * height;
    doc.moveTo(x0, zeroY).lineTo(x0 + width, zeroY).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
  }

  doc.save();
  doc.strokeColor('#0284C7').lineWidth(0.9);
  pts.forEach((pt, idx) => {
    const px = x0 + (idx / (pts.length - 1)) * width;
    const py = y0 + height - ((pt.v - minV) / spanV) * (height - 8) - 4;
    if (idx === 0) doc.moveTo(px, py);
    else doc.lineTo(px, py);
  });
  doc.stroke();
  doc.restore();

  doc.fontSize(7.5).fillColor('#64748B').text(`Max: ${maxV.toFixed(3)} · Min: ${minV.toFixed(3)} ${analysis.measurementUnit}`, x0 + 4, y0 + height + 3);
  doc.y = y0 + height + 16;
}

function drawFftChart(doc: PDFKit.PDFDocument, analysis: AnalysisRun) {
  const spec = analysis.fftResults.downsampledSpectrum;
  if (spec.length < 2) return;

  if (doc.y > 640) doc.addPage();

  const x0 = 48;
  const y0 = doc.y + 12;
  const width = 498;
  const height = 95;

  doc.fontSize(8.5).fillColor('#475569').text(`FFT Frequency Spectrum (0 – ${(analysis.samplingFrequency / 2).toFixed(0)} Hz)`, x0, doc.y);
  doc.rect(x0, y0, width, height).strokeColor('#CBD5E1').lineWidth(0.75).stroke();

  const maxF = Math.max(1, spec[spec.length - 1].f);
  const maxA = Math.max(1e-6, ...spec.map((p) => p.amp));

  doc.save();
  doc.strokeColor('#0D9488').lineWidth(1.0);
  spec.forEach((pt, idx) => {
    const px = x0 + (pt.f / maxF) * width;
    const py = y0 + height - (pt.amp / maxA) * (height - 10) - 2;
    if (idx === 0) doc.moveTo(px, py);
    else doc.lineTo(px, py);
  });
  doc.stroke();
  doc.restore();

  doc.fontSize(7.5).fillColor('#64748B').text(`Dominant Peak: ${analysis.fftResults.dominantFrequencyHz} Hz · Peak Mag: ${maxA.toFixed(4)} ${analysis.measurementUnit}`, x0 + 4, y0 + height + 3);
  doc.y = y0 + height + 16;
}

function drawRamanujanBarChart(doc: PDFKit.PDFDocument, analysis: AnalysisRun) {
  const profile = analysis.ramanujanResults.periodProfile.slice(0, 60);
  if (profile.length === 0) return;

  if (doc.y > 640) doc.addPage();

  const x0 = 48;
  const y0 = doc.y + 12;
  const width = 498;
  const height = 78;

  doc.fontSize(8.5).fillColor('#475569').text('Ramanujan Periodicity Normalized Score (q = 2..60)', x0, doc.y);
  doc.rect(x0, y0, width, height).strokeColor('#CBD5E1').lineWidth(0.75).stroke();

  const maxScore = Math.max(1e-6, ...profile.map((p) => p.normalizedScore));
  const barW = Math.max(2, width / profile.length - 1);

  profile.forEach((p, idx) => {
    const barH = (p.normalizedScore / maxScore) * (height - 10);
    const bx = x0 + idx * (width / profile.length) + 0.5;
    const by = y0 + height - barH - 1;
    doc.rect(bx, by, barW, barH).fillColor('#0F766E').fill();
  });

  doc.y = y0 + height + 10;
}

function sectionTitle(doc: PDFKit.PDFDocument, text: string) {
  doc.fontSize(11).fillColor('#0F172A').text(text);
  doc.moveTo(48, doc.y + 2).lineTo(547, doc.y + 2).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
  doc.moveDown(0.4);
}

function keyVal(doc: PDFKit.PDFDocument, label: string, value: string) {
  doc.fontSize(9.2).fillColor('#475569').text(`${label}: `, { continued: true }).fillColor('#0F172A').text(value);
}
