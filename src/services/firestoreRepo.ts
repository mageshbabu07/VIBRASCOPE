import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AiExplanation,
  AnalysisRun,
  Asset,
  Baseline,
  Dataset,
  ReportRecord,
  UserProfile,
} from '../../shared/types.ts';
import { auth, db } from './firebase.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function generateDocId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

export async function getOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      userId: uid,
      name: (displayName || email.split('@')[0] || 'Operator').slice(0, 100),
      email: email.slice(0, 160),
      role: 'technician',
      unit: 'm/s2',
      theme: 'dark',
      retentionDays: 365,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Pick<UserProfile, 'name' | 'role' | 'unit' | 'theme' | 'retentionDays'>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: updates.name.slice(0, 100),
      role: updates.role,
      unit: updates.unit,
      theme: updates.theme,
      retentionDays: updates.retentionDays,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeOwnerAssets(
  uid: string,
  onData: (assets: Asset[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'assets'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Asset);
      list.sort((a, b) => tsMillis(b.updatedAt) - tsMillis(a.updatedAt));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.LIST, 'assets');
    }
  );
}

export async function createAsset(
  uid: string,
  input: Omit<Asset, 'assetId' | 'ownerId' | 'createdAt' | 'updatedAt' | 'activeBaselineId'>
): Promise<Asset> {
  const assetId = generateDocId('asset');
  const path = `assets/${assetId}`;
  const docData: Asset = {
    assetId,
    ownerId: uid,
    machineName: input.machineName.trim().slice(0, 120),
    machineType: input.machineType,
    manufacturer: input.manufacturer.trim().slice(0, 80),
    model: input.model.trim().slice(0, 80),
    ratedRpm: input.ratedRpm ?? null,
    powerKw: input.powerKw ?? null,
    loadCondition: input.loadCondition.trim().slice(0, 120),
    mountingType: input.mountingType.trim().slice(0, 80),
    activeBaselineId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'assets', assetId), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAssetDetails(
  assetId: string,
  input: Omit<Asset, 'assetId' | 'ownerId' | 'createdAt' | 'updatedAt' | 'activeBaselineId'>
): Promise<void> {
  const path = `assets/${assetId}`;
  try {
    await updateDoc(doc(db, 'assets', assetId), {
      machineName: input.machineName.trim().slice(0, 120),
      machineType: input.machineType,
      manufacturer: input.manufacturer.trim().slice(0, 80),
      model: input.model.trim().slice(0, 80),
      ratedRpm: input.ratedRpm ?? null,
      powerKw: input.powerKw ?? null,
      loadCondition: input.loadCondition.trim().slice(0, 120),
      mountingType: input.mountingType.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAssetRecord(assetId: string): Promise<void> {
  const path = `assets/${assetId}`;
  try {
    await deleteDoc(doc(db, 'assets', assetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveDatasetMetadata(dataset: Dataset): Promise<void> {
  const path = `datasets/${dataset.datasetId}`;
  try {
    const existing = await getDoc(doc(db, 'datasets', dataset.datasetId));
    if (existing.exists()) return;
    await setDoc(doc(db, 'datasets', dataset.datasetId), {
      ...dataset,
      uploadDate: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveAnalysisRun(run: AnalysisRun): Promise<void> {
  const path = `analysisRuns/${run.analysisId}`;
  try {
    await setDoc(doc(db, 'analysisRuns', run.analysisId), {
      ...run,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function attachAiExplanation(
  analysisId: string,
  aiExplanation: AiExplanation
): Promise<void> {
  const path = `analysisRuns/${analysisId}`;
  try {
    await updateDoc(doc(db, 'analysisRuns', analysisId), {
      aiExplanation,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function getAnalysisRunById(analysisId: string): Promise<AnalysisRun | null> {
  const path = `analysisRuns/${analysisId}`;
  try {
    const snap = await getDoc(doc(db, 'analysisRuns', analysisId));
    return snap.exists() ? (snap.data() as AnalysisRun) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeOwnerAnalysisRuns(
  uid: string,
  onData: (runs: AnalysisRun[]) => void
): Unsubscribe {
  const q = query(collection(db, 'analysisRuns'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as AnalysisRun);
      list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'analysisRuns');
    }
  );
}

export async function saveBaselineAndActivate(baseline: Baseline): Promise<void> {
  const bPath = `baselines/${baseline.baselineId}`;
  try {
    await setDoc(doc(db, 'baselines', baseline.baselineId), {
      ...baseline,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'assets', baseline.assetId), {
      activeBaselineId: baseline.baselineId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, bPath);
  }
}

export async function getAssetBaselines(uid: string, assetId: string): Promise<Baseline[]> {
  try {
    const q = query(
      collection(db, 'baselines'),
      where('ownerId', '==', uid),
      where('assetId', '==', assetId)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Baseline);
    list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'baselines');
  }
}

export async function saveReportRecord(report: ReportRecord): Promise<void> {
  const path = `reports/${report.reportId}`;
  try {
    await setDoc(doc(db, 'reports', report.reportId), {
      ...report,
      generatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function tsMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'string') return Date.parse(ts) || 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function formatTimestamp(ts: unknown): string {
  const ms = tsMillis(ts);
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
