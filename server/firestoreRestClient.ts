import { getFirebaseConfig } from './authMiddleware.ts';

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function getBaseDocsUrl(): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
}

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(fv: FirestoreValue | undefined): unknown {
  if (!fv) return null;
  if ('nullValue' in fv) return null;
  if ('stringValue' in fv) return fv.stringValue;
  if ('booleanValue' in fv) return fv.booleanValue;
  if ('integerValue' in fv) return Number(fv.integerValue);
  if ('doubleValue' in fv) return fv.doubleValue;
  if ('timestampValue' in fv) return fv.timestampValue;
  if ('arrayValue' in fv) {
    return (fv.arrayValue.values ?? []).map((v) => fromFirestoreValue(v));
  }
  if ('mapValue' in fv) {
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fv.mapValue.fields ?? {})) {
      obj[k] = fromFirestoreValue(v);
    }
    return obj;
  }
  return null;
}

function decodeDocument<T>(doc: FirestoreDocument): T {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    obj[k] = fromFirestoreValue(v);
  }
  return obj as T;
}

function encodeFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

export async function fsGetDoc<T>(
  idToken: string,
  collection: string,
  docId: string
): Promise<T | null> {
  const url = `${getBaseDocsUrl()}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore GET ${collection}/${docId} failed (${res.status}): ${errText}`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return decodeDocument<T>(doc);
}

export async function fsQueryByOwner<T>(
  idToken: string,
  collection: string,
  ownerId: string,
  ownerField = 'ownerId',
  limit = 100
): Promise<T[]> {
  const baseUrl = getBaseDocsUrl();
  const url = `${baseUrl}:runQuery`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where: {
        fieldFilter: {
          field: { fieldPath: ownerField },
          op: 'EQUAL',
          value: { stringValue: ownerId },
        },
      },
      limit,
    },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore QUERY ${collection} failed (${res.status}): ${errText}`);
  }
  const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
  return rows.filter((r) => Boolean(r.document)).map((r) => decodeDocument<T>(r.document!));
}

export async function fsCommitWrite<T>(
  idToken: string,
  collection: string,
  docId: string,
  data: Record<string, unknown>,
  serverTimestampFields: string[] = ['createdAt', 'updatedAt'],
  isUpdate = false,
  updateMaskFields?: string[]
): Promise<T> {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const docPath = `projects/${cfg.projectId}/databases/${dbId}/documents/${collection}/${docId}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents:commit`;

  const cleanData = { ...data };
  for (const field of serverTimestampFields) {
    delete cleanData[field];
  }

  const writeOp: Record<string, unknown> = {
    update: {
      name: docPath,
      fields: encodeFields(cleanData),
    },
    updateTransforms: serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    })),
    currentDocument: { exists: isUpdate },
  };

  if (isUpdate && updateMaskFields) {
    writeOp.updateMask = {
      fieldPaths: updateMaskFields.filter((f) => !serverTimestampFields.includes(f)),
    };
  }

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes: [writeOp] }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore COMMIT ${collection}/${docId} failed (${res.status}): ${errText}`);
  }

  const saved = await fsGetDoc<T>(idToken, collection, docId);
  return (saved ?? data) as T;
}

export async function fsDeleteDoc(
  idToken: string,
  collection: string,
  docId: string
): Promise<void> {
  const url = `${getBaseDocsUrl()}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok && res.status !== 404) {
    const errText = await res.text();
    throw new Error(`Firestore DELETE ${collection}/${docId} failed (${res.status}): ${errText}`);
  }
}
