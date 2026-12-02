# VibraScope Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Isolation:** A user can only read, list, create, update, or delete `assets`, `datasets`, `analysisRuns`, `baselines`, and `reports` where `ownerId == request.auth.uid`.
2. **PII Isolation:** `users/{userId}` cannot be listed (`allow list: if false`) and can only be read/written by `request.auth.uid == userId`.
3. **Referential Integrity:** A `dataset` cannot be created without an existing `assetId` owned by the caller. An `analysisRun` cannot be created without existing `assetId` and `datasetId` owned by the caller. A `baseline` cannot be created without an existing `assetId` owned by the caller. A `report` cannot be created without an existing `analysisId` owned by the caller.
4. **Immutability & Terminal Locking:** `ownerId`, `assetId`, `datasetId`, `createdAt`, and deterministic DSP results (`statisticalFeatures`, `fftResults`, `ramanujanResults`, `anomalyResults`) are immutable after creation; `analysisRuns` updates may only attach `aiExplanation`.
5. **Temporal & Volumetric Integrity:** Server timestamps (`request.time`) are mandatory for `createdAt`, `updatedAt`, `uploadDate`, and `generatedAt`. All strings and arrays have bounded `.size()` limits.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Asset Creation:** `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof:** `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create:** Creating an asset with `ownerId: "otherUserUid"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection:** Creating an asset with an extra undocumented field `isAdminApproved: true` -> `PERMISSION_DENIED`.
5. **ID Poisoning:** Creating a document at `/assets/${'a'.repeat(500)}` or `/assets/bad$id` -> `PERMISSION_DENIED`.
6. **Client-Forged Timestamp:** Creating an asset with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Orphaned Dataset Creation:** Creating a dataset referencing a non-existent or another user's `assetId` -> `PERMISSION_DENIED`.
8. **Cross-User Query Scraping:** Listing `/assets` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
9. **PII Directory Scraping:** Listing `/users` -> `PERMISSION_DENIED`.
10. **Owner Hijack on Update:** Updating an asset to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **DSP Tampering on Update:** Updating `analysisRuns/{id}` to modify `statisticalFeatures` or `anomalyResults` -> `PERMISSION_DENIED`.
12. **Value Poisoning:** Updating `assets/{id}` `machineName` to a 5,000-character string or non-string -> `PERMISSION_DENIED`.
