import fs from 'fs';
import path from 'path';

const STORAGE_ROOT = path.resolve(process.cwd(), 'server', 'storage');
const DATASETS_DIR = path.resolve(STORAGE_ROOT, 'datasets');
const REPORTS_DIR = path.resolve(STORAGE_ROOT, 'reports');

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function assertSafeSegment(segment: string, label: string): void {
  if (!SAFE_ID_REGEX.test(segment)) {
    throw new Error(`Invalid ${label} identifier.`);
  }
}

function resolveConfinedPath(baseDir: string, ownerUid: string, fileName: string): string {
  assertSafeSegment(ownerUid, 'owner');
  const userDir = path.resolve(baseDir, ownerUid);
  if (!userDir.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid storage directory boundary.');
  }
  fs.mkdirSync(userDir, { recursive: true });

  const resolved = path.resolve(userDir, fileName);
  if (!resolved.startsWith(userDir + path.sep)) {
    throw new Error('Invalid storage file boundary.');
  }
  return resolved;
}

export function saveDatasetCsv(ownerUid: string, datasetId: string, csvContent: string): string {
  assertSafeSegment(datasetId, 'datasetId');
  const fileName = `${datasetId}.csv`;
  const target = resolveConfinedPath(DATASETS_DIR, ownerUid, fileName);
  fs.writeFileSync(target, csvContent, 'utf-8');
  return `datasets/${ownerUid}/${fileName}`;
}

export function readDatasetCsv(ownerUid: string, datasetId: string): string {
  assertSafeSegment(datasetId, 'datasetId');
  const fileName = `${datasetId}.csv`;
  const target = resolveConfinedPath(DATASETS_DIR, ownerUid, fileName);
  if (!fs.existsSync(target)) {
    throw new Error('Dataset CSV file not found in storage.');
  }
  return fs.readFileSync(target, 'utf-8');
}

export function saveReportArtifact(
  ownerUid: string,
  reportId: string,
  format: 'pdf' | 'csv',
  data: Buffer | string
): string {
  assertSafeSegment(reportId, 'reportId');
  const fileName = `${reportId}.${format}`;
  const target = resolveConfinedPath(REPORTS_DIR, ownerUid, fileName);
  if (typeof data === 'string') {
    fs.writeFileSync(target, data, 'utf-8');
  } else {
    fs.writeFileSync(target, data);
  }
  return `reports/${ownerUid}/${fileName}`;
}

export function readReportArtifact(
  ownerUid: string,
  reportId: string,
  format: 'pdf' | 'csv'
): Buffer {
  assertSafeSegment(reportId, 'reportId');
  const fileName = `${reportId}.${format}`;
  const target = resolveConfinedPath(REPORTS_DIR, ownerUid, fileName);
  if (!fs.existsSync(target)) {
    throw new Error('Report artifact not found in storage.');
  }
  return fs.readFileSync(target);
}
