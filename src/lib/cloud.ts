import {
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';
import { deleteApp } from 'firebase/app';
import { auth, createSecondaryFirebaseApp, createTemporaryPassword, db, emailActionUrl, firebaseConfigured } from './firebase';
import { effectiveDraftDeadline, isPastDeadline, nationalHolidaySeed, reportDateToIso } from './business-days';
import { isComplete, type EmployeeProfile, type ReportDraft } from './report';
import type { CalendarEntry } from './calendar';
import type { LocalConflict, SessionUser } from './local/sqlite';
import * as Crypto from 'expo-crypto';

export type UserRegistration = { username: string; email: string; password: string; name: string; nip: string; position: string };
export type AdminUser = SessionUser & { createdAt: string; updatedAt: string };
export type AdminDraft = {
  id: string; ownerUserId: string; ownerUsername: string; ownerName: string; data: ReportDraft; version: number;
  isComplete: boolean; hidden: boolean; restoreRequested: boolean; deadlineDate: string | null; updatedAt: string;
};
export type Holiday = { date: string; name: string; kind: string; source: string; updated_at?: string };
export type AuditEntry = { id: string; actor: string; actorName: string; actorRole: 'admin' | 'employee' | 'system'; action: string; entityType: string; entityId: string | null; fields: string[]; createdAt: string };
export type RemoteDraft = {
  id: string; ownerUserId: string; data: ReportDraft; version: number; isComplete: boolean; hidden: boolean;
  restoreRequested: boolean; deadlineDate: string | null; updatedAt: string;
};
export type PushDraftResult = { kind: 'synced' | 'conflict'; draft: RemoteDraft; conflictId?: string; serverVersion?: number };

type UserRecord = {
  username: string; email: string; name: string; nip: string; position: string; role: 'employee' | 'admin';
  email_verified_at: string | null; active: boolean; admin_disabled?: boolean; must_reset_password: boolean; created_at: string; updated_at: string;
};
type DraftRecord = DocumentData & {
  id: string; owner_user_id: string; data: ReportDraft; version: number; is_complete: boolean; trip_end_date: string | null;
  deadline_date: string | null; hidden: boolean; hidden_at: string | null; restore_requested: boolean; restored_at: string | null;
  updated_by_user_id: string; created_at: string; updated_at: string; last_version_id?: string; last_audit_id?: string;
};

const timestamp = () => new Date().toISOString();
const normalizeUsername = (value: string) => value.trim().toLowerCase();
const normalizeEmail = (value: string) => value.trim().toLowerCase();
const versionId = (version: number) => `v${String(version).padStart(10, '0')}`;
const actionCodeSettings = () => emailActionUrl ? { url: emailActionUrl, handleCodeInApp: false } : undefined;

function assertConfigured() {
  if (!firebaseConfigured) throw new Error('Konfigurasi Firebase belum lengkap. Isi EXPO_PUBLIC_FIREBASE_API_KEY, EXPO_PUBLIC_FIREBASE_PROJECT_ID, dan EXPO_PUBLIC_FIREBASE_APP_ID.');
}

export function firebaseErrorMessage(error: unknown) {
  const code = String((error as { code?: string })?.code ?? '');
  if (code === 'simpel/username-taken') return 'Username sudah digunakan. Pilih username lain.';
  if (code === 'auth/email-already-in-use') return 'Email tersebut sudah digunakan.';
  if (code === 'auth/invalid-email') return 'Format email belum benar.';
  if (code === 'auth/weak-password') return 'Kata sandi harus memiliki minimal 12 karakter.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'Email atau kata sandi tidak sesuai.';
  if (code === 'auth/email_not_verified') return 'Verifikasi email terlebih dahulu. Tautan verifikasi dapat dikirim ulang dari halaman ini.';
  if (code === 'auth/account-inactive') return 'Akun sedang dinonaktifkan admin kantor. Hubungi admin jika Anda memerlukan akses kembali.';
  if (code === 'auth/too-many-requests') return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
  if (code === 'auth/network-request-failed' || code === 'unavailable' || code === 'deadline-exceeded') return 'Koneksi internet belum tersedia. Data lokal tetap tersimpan dan dapat disinkronkan nanti.';
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return 'Akses Firebase ditolak. Periksa aturan Firestore dan status akun.';
  if (error instanceof Error && error.message) return error.message;
  return 'Permintaan belum berhasil. Periksa koneksi lalu coba kembali.';
}

function throwCode(code: string, message: string): never {
  throw Object.assign(new Error(message), { code });
}

async function usernameDocumentId(username: string) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, normalizeUsername(username));
}

export function mapUser(id: string, row: Partial<UserRecord>, verifiedOverride?: boolean): SessionUser {
  return {
    id, username: String(row.username ?? ''), email: String(row.email ?? ''), name: String(row.name ?? ''),
    nip: String(row.nip ?? '-'), position: String(row.position ?? ''),
    role: row.role === 'admin' ? 'admin' : 'employee', emailVerified: verifiedOverride ?? Boolean(row.email_verified_at),
    active: Boolean(row.active), mustResetPassword: Boolean(row.must_reset_password),
  };
}

export async function readUserRecord(uid: string, store: Firestore = db) {
  assertConfigured();
  const snapshot = await getDocFromServer(doc(store, 'users', uid));
  return snapshot.exists() ? snapshot.data() as UserRecord : null;
}

export async function updateEmailVerified(uid: string, verified: boolean) {
  if (!verified) return;
  const userRef = doc(db, 'users', uid);
  const snapshot = await getDocFromServer(userRef);
  if (!snapshot.exists()) throw new Error('Profil akun SIMPEL-DOK tidak ditemukan.');
  const record = snapshot.data() as UserRecord;
  if (!record.email_verified_at) {
    await updateDoc(userRef, { email_verified_at: timestamp(), updated_at: timestamp() });
  }
  if (record.role === 'employee' && !record.active && record.admin_disabled !== true) {
    await updateDoc(userRef, { active: true, updated_at: timestamp() });
  }
}

async function createUserProfile(uid: string, input: Omit<UserRegistration, 'password'>, store: Firestore = db) {
  assertConfigured();
  const username = normalizeUsername(input.username);
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error('Username harus 3–40 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.');
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('Alamat email belum benar.');
  if (!input.name.trim() || input.name.trim().length > 160) throw new Error('Nama lengkap harus diisi.');
  const usernameId = await usernameDocumentId(username);
  const usernameRef = doc(store, 'usernameIndex', usernameId);
  const existing = await getDocFromServer(usernameRef);
  if (existing.exists()) throwCode('simpel/username-taken', 'Username sudah digunakan.');
  const now = timestamp();
  const userRef = doc(store, 'users', uid);
  const batch = writeBatch(store);
  batch.set(userRef, {
    username, email, name: input.name.trim(), nip: input.nip.trim() || '-', position: input.position.trim(),
    role: 'employee', email_verified_at: null, active: true, admin_disabled: false, must_reset_password: false, created_at: now, updated_at: now,
  });
  batch.set(usernameRef, { user_id: uid, username });
  await batch.commit();
}

export async function createSelfAccount(user: { uid: string }, input: UserRegistration) {
  if (input.password.length < 12) throw new Error('Kata sandi harus memiliki minimal 12 karakter.');
  await createUserProfile(user.uid, input);
}

function auditData(actor: SessionUser, action: string, entityType: string, entityId: string | null, fields: string[], at = timestamp()) {
  return {
    actor_user_id: actor.id, actor_username: actor.username, actor_name: actor.name || actor.username,
    actor_role: actor.role, action, entity_type: entityType, entity_id: entityId, changed_fields: fields, created_at: at,
  };
}

function newAuditRef(store: Firestore = db) {
  return doc(collection(store, 'auditLog'));
}

export async function createAdminAccount(input: Omit<UserRegistration, 'password'>, actor: SessionUser) {
  assertConfigured();
  const temporaryPassword = await createTemporaryPassword();
  const secondary = createSecondaryFirebaseApp();
  let createdUid: string | null = null;
  try {
    const credential = await createUserWithEmailAndPassword(secondary.auth, normalizeEmail(input.email), temporaryPassword);
    createdUid = credential.user.uid;
    await sendEmailVerification(credential.user, actionCodeSettings());
    await sendPasswordResetEmail(secondary.auth, normalizeEmail(input.email), actionCodeSettings());
    await createUserProfile(createdUid, input, secondary.db);
    await signOut(secondary.auth);
  } catch (error) {
    if (createdUid && secondary.auth.currentUser?.uid === createdUid) {
      try { await deleteUser(secondary.auth.currentUser); } catch { /* Preserve the original account creation error. */ }
    }
    throw error;
  } finally {
    await deleteApp(secondary.app);
  }
  const auditRef = newAuditRef();
  await setDoc(auditRef, auditData(actor, 'account.created_by_admin', 'user', createdUid, ['username', 'email', 'name']));
  return 'Akun pegawai dibuat. Email verifikasi dan tautan untuk membuat kata sandi sudah dikirim.';
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  assertConfigured();
  const snapshot = await getDocsFromServer(collection(db, 'users'));
  return snapshot.docs.map((item) => {
    const data = item.data() as UserRecord;
    return { ...mapUser(item.id, data), createdAt: data.created_at ?? '', updatedAt: data.updated_at ?? '' };
  }).sort((a, b) => Number(a.active) - Number(b.active) || Number(a.emailVerified) - Number(b.emailVerified) || a.createdAt.localeCompare(b.createdAt));
}

export async function setAdminUserActive(id: string, active: boolean, actor: SessionUser) {
  assertConfigured();
  const targetRef = doc(db, 'users', id);
  const target = await getDocFromServer(targetRef);
  if (!target.exists()) throw new Error('Akun pegawai tidak ditemukan.');
  if (active && !target.get('email_verified_at')) throw new Error('Pegawai perlu memverifikasi email sebelum akun diaktifkan.');
  if (active) await sendPasswordResetEmail(auth, String(target.get('email')), actionCodeSettings());
  const auditRef = newAuditRef();
  const now = timestamp();
  const batch = writeBatch(db);
  batch.update(targetRef, { active, admin_disabled: !active, must_reset_password: active ? true : Boolean(target.get('must_reset_password')), updated_at: now, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, active ? 'account.activated_by_admin' : 'account.deactivated_by_admin', 'user', id, ['active', 'admin_disabled', ...(active ? ['password'] : [])], now));
  await batch.commit();
  return active ? 'Akun diaktifkan. Tautan untuk membuat kata sandi sudah dikirim ke email pegawai.' : 'Akun dinonaktifkan.';
}

export async function adminSendPasswordReset(id: string, actor: SessionUser) {
  assertConfigured();
  const targetRef = doc(db, 'users', id);
  const target = await getDocFromServer(targetRef);
  if (!target.exists()) throw new Error('Akun pegawai tidak ditemukan.');
  await sendPasswordResetEmail(auth, String(target.get('email')), actionCodeSettings());
  const auditRef = newAuditRef();
  const now = timestamp();
  const batch = writeBatch(db);
  batch.update(targetRef, { must_reset_password: true, admin_disabled: !Boolean(target.get('active')), updated_at: now, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, 'password.reset_started_by_admin', 'user', id, ['password'], now));
  await batch.commit();
  return 'Tautan reset kata sandi dikirim ke email pegawai.';
}

export async function updateUserProfile(uid: string, profile: EmployeeProfile, actor: SessionUser) {
  assertConfigured();
  const userRef = doc(db, 'users', uid);
  const auditRef = newAuditRef();
  const now = timestamp();
  const batch = writeBatch(db);
  batch.update(userRef, { name: profile.name.trim(), nip: profile.nip.trim() || '-', position: profile.position.trim(), updated_at: now, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, 'account.profile_updated', 'user', uid, ['name', 'nip', 'position'], now));
  await batch.commit();
}

async function cloudHolidayRecords(): Promise<Holiday[]> {
  const [rows, seed] = await Promise.all([
    getDocsFromServer(collection(db, 'holidays')),
    getDocFromServer(doc(db, 'appSettings', 'national_holidays_seed_v1')),
  ]);
  const records = rows.docs.map((item) => item.data() as Holiday);
  if (!seed.exists()) {
    const byDate = new Map(records.map((item) => [item.date, item]));
    for (const item of nationalHolidaySeed) if (!byDate.has(item.date)) byDate.set(item.date, item);
    return [...byDate.values()];
  }
  return records;
}

async function currentHolidayDates() {
  const holidays = await cloudHolidayRecords();
  return new Set(holidays.filter((item) => item.kind === 'national' || item.kind === 'closure').map((item) => item.date));
}

function actorType(actor: SessionUser) {
  return actor.role === 'admin' ? 'admin' : 'employee';
}

function remoteDraft(id: string, record: DraftRecord, holidays?: Set<string>): RemoteDraft {
  return {
    id, ownerUserId: record.owner_user_id, data: record.data, version: Number(record.version), isComplete: Boolean(record.is_complete),
    hidden: Boolean(record.hidden), restoreRequested: Boolean(record.restore_requested),
    deadlineDate: holidays && record.restored_at
      ? effectiveDraftDeadline(record.data.tripEnd, record.restored_at, holidays) ?? record.deadline_date ?? null
      : record.deadline_date ?? null,
    updatedAt: record.updated_at ?? '',
  };
}

async function hideExpiredDraft(draftRef: ReturnType<typeof doc>, actor: SessionUser, holidays: Set<string>) {
  const existing = await getDocFromServer(draftRef);
  if (!existing.exists()) return false;
  const record = existing.data() as DraftRecord;
  if (record.hidden || record.is_complete) return false;
  const deadline = effectiveDraftDeadline(record.data.tripEnd, record.restored_at, holidays);
  if (!deadline || !isPastDeadline(deadline)) return false;
  const now = timestamp();
  const auditRef = newAuditRef();
  const batch = writeBatch(db);
  batch.update(draftRef, { hidden: true, hidden_at: now, deadline_date: deadline, updated_at: now, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, 'draft.hidden_after_deadline', 'draft', record.id, ['hidden'], now));
  await batch.commit();
  return true;
}

export async function listCloudDrafts(actor: SessionUser): Promise<RemoteDraft[]> {
  assertConfigured();
  const ref = collection(db, 'drafts');
  const request = actor.role === 'admin'
    ? ref
    : query(ref, where('owner_user_id', '==', actor.id));
  let result = await getDocsFromServer(request);
  const holidays = await currentHolidayDates();
  for (const item of result.docs) await hideExpiredDraft(doc(db, 'drafts', item.id), actor, holidays);
  if (result.docs.length) result = await getDocsFromServer(request);
  return result.docs.map((item) => remoteDraft(item.id, item.data() as DraftRecord, holidays)).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

async function listOwnerProfiles(ids: string[]) {
  const unique = [...new Set(ids)];
  const profiles = await Promise.all(unique.map(async (id) => {
    const snapshot = await getDocFromServer(doc(db, 'users', id));
    return [id, snapshot.exists() ? snapshot.data() as UserRecord : null] as const;
  }));
  return new Map(profiles);
}

export async function listAdminDrafts(actor: SessionUser): Promise<AdminDraft[]> {
  if (actor.role !== 'admin') throw new Error('Akses admin diperlukan.');
  const rows = await listCloudDrafts(actor);
  const owners = await listOwnerProfiles(rows.map((item) => item.ownerUserId));
  return rows.map((item) => {
    const owner = owners.get(item.ownerUserId);
    return {
      id: item.id, ownerUserId: item.ownerUserId, ownerUsername: owner?.username ?? 'akun tidak ditemukan', ownerName: owner?.name ?? '',
      data: item.data, version: item.version, isComplete: item.isComplete, hidden: item.hidden, restoreRequested: item.restoreRequested,
      deadlineDate: item.deadlineDate, updatedAt: item.updatedAt,
    };
  });
}

function draftDocument(report: ReportDraft, ownerId: string, actor: SessionUser, version: number, previous: Partial<DraftRecord>, now: string, auditId: string, holidays: Set<string>) {
  const tripEndDate = reportDateToIso(report.tripEnd);
  const restoredAt = actor.role === 'admin' && previous.hidden ? now : previous.restored_at ?? null;
  const deadline = effectiveDraftDeadline(report.tripEnd, restoredAt, holidays);
  const remainsHidden = Boolean(previous.hidden && actor.role !== 'admin');
  return {
    id: report.id, owner_user_id: ownerId, data: report, version,
    is_complete: isComplete(report), trip_end_date: tripEndDate, deadline_date: deadline,
    hidden: remainsHidden, hidden_at: remainsHidden ? previous.hidden_at ?? now : null,
    restore_requested: remainsHidden ? Boolean(previous.restore_requested) : false,
    restored_at: restoredAt,
    updated_by_user_id: actor.id, created_at: previous.created_at ?? now, updated_at: now,
    last_version_id: versionId(version), last_audit_id: auditId,
  };
}

function versionRecord(version: number, report: ReportDraft, actor: SessionUser, now: string) {
  return { version, data: report, actor_user_id: actor.id, actor_role: actorType(actor), created_at: now };
}

function asRemoteDraft(id: string, data: DocumentData) {
  return remoteDraft(id, data as DraftRecord);
}

export async function pushCloudDraft(report: ReportDraft, ownerId: string, baseVersion: number, actor: SessionUser): Promise<PushDraftResult> {
  assertConfigured();
  const draftRef = doc(db, 'drafts', report.id);
  const openRef = doc(db, 'openDraftConflicts', report.id);
  const auditRef = newAuditRef();
  const conflictRef = doc(collection(db, 'draftConflicts'));
  const now = timestamp();
  const holidays = await currentHolidayDates();
  const result = await runTransaction(db, async (transaction) => {
    const [draftSnapshot, openSnapshot] = await Promise.all([transaction.get(draftRef), transaction.get(openRef)]);
    const previous = draftSnapshot.exists() ? draftSnapshot.data() as DraftRecord : null;
    const openIds = openSnapshot.exists() ? (openSnapshot.get('conflict_ids') as string[] | undefined) ?? [] : [];
    if (!previous) {
      if (baseVersion !== 0) throw new Error('Draft bersama sudah dihapus atau versinya berubah. Muat ulang draft sebelum menyimpan.');
      const document = draftDocument(report, ownerId, actor, 1, {}, now, auditRef.id, holidays);
      transaction.set(draftRef, document);
      transaction.set(doc(draftRef, 'versions', versionId(1)), versionRecord(1, report, actor, now));
      transaction.set(auditRef, auditData(actor, 'draft.created', 'draft', report.id, ['report'], now));
      return { kind: 'synced' as const, draft: document };
    }
    if (previous.owner_user_id !== ownerId && actor.role !== 'admin') throw new Error('Draft ini dimiliki akun lain.');
    if (previous.hidden && actor.role !== 'admin') throw new Error('Draft ini sudah disembunyikan. Minta admin menampilkannya kembali.');
    if (previous.version !== baseVersion || openIds.length > 0) {
      const conflictId = conflictRef.id;
      transaction.set(conflictRef, {
        id: conflictId, draft_id: report.id, owner_user_id: previous.owner_user_id, base_version: baseVersion,
        server_version: previous.version, client_data: report, client_actor_user_id: actor.id,
        status: 'open', reconciled_from_id: null, created_at: now,
      });
      transaction.set(openRef, { draft_id: report.id, owner_user_id: previous.owner_user_id, conflict_ids: [...new Set([...openIds, conflictId])] });
      transaction.set(auditRef, auditData(actor, 'draft.conflict_detected', 'draft', report.id, ['version'], now));
      return { kind: 'conflict' as const, draft: previous, conflictId, serverVersion: previous.version };
    }
    const nextVersion = previous.version + 1;
    const document = draftDocument(report, previous.owner_user_id, actor, nextVersion, previous, now, auditRef.id, holidays);
    transaction.set(draftRef, document);
    transaction.set(doc(draftRef, 'versions', versionId(nextVersion)), versionRecord(nextVersion, report, actor, now));
    transaction.set(auditRef, auditData(actor, actor.role === 'admin' ? 'draft.edited_by_admin' : 'draft.edited_by_employee', 'draft', report.id, changedFields(previous.data, report), now));
    return { kind: 'synced' as const, draft: document };
  });
  return { ...result, draft: asRemoteDraft(report.id, result.draft) };
}

function changedFields(before: ReportDraft | undefined, after: ReportDraft) {
  const keys: (keyof ReportDraft)[] = ['identityMode', 'employeeName', 'nip', 'position', 'taskNumber', 'activityType', 'purpose', 'village', 'villageType', 'district', 'purposeStart', 'purposeEnd', 'tripStart', 'tripEnd', 'titleYear', 'reportDate', 'place', 'activities', 'documentationPhoto', 'documentationPhotos', 'pdfOrientation'];
  return keys.filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after[key]));
}

export async function listCloudConflicts(actor: SessionUser) {
  assertConfigured();
  const source = collection(db, 'draftConflicts');
  const request = actor.role === 'admin'
    ? query(source, where('status', '==', 'open'))
    : query(source, where('owner_user_id', '==', actor.id));
  const rows = await getDocsFromServer(request);
  const conflicts = await Promise.all(rows.docs.filter((item) => item.get('status') === 'open').map(async (item) => {
    const value = item.data();
    const draft = await getDocFromServer(doc(db, 'drafts', String(value.draft_id)));
    if (!draft.exists()) return null;
    return {
      conflictId: item.id, draftId: String(value.draft_id), ownerUserId: String(value.owner_user_id),
      serverVersion: Number(draft.get('version')), serverData: draft.get('data') as ReportDraft,
      localVersion: value.client_data as ReportDraft, createdAt: String(value.created_at ?? ''),
    };
  }));
  return conflicts.filter((item): item is NonNullable<typeof item> => Boolean(item));
}

async function closeConflict(transaction: Transaction, conflictRef: ReturnType<typeof doc>, openRef: ReturnType<typeof doc>, openIds: string[], conflictId: string, status: string, actor: SessionUser, now: string) {
  transaction.update(conflictRef, { status, resolved_at: now, resolved_by_user_id: actor.id });
  const remaining = openIds.filter((item) => item !== conflictId);
  transaction.set(openRef, { conflict_ids: remaining });
}

export async function resolveCloudConflict(conflict: LocalConflict, actor: SessionUser, strategy: 'server' | 'client' | 'merged', report?: ReportDraft) {
  assertConfigured();
  const draftRef = doc(db, 'drafts', conflict.draftId);
  const conflictRef = doc(db, 'draftConflicts', conflict.conflictId);
  const openRef = doc(db, 'openDraftConflicts', conflict.draftId);
  const auditRef = newAuditRef();
  const now = timestamp();
  const holidays = strategy === 'server' ? new Set<string>() : await currentHolidayDates();
  const result = await runTransaction(db, async (transaction) => {
    const [draftSnapshot, conflictSnapshot, openSnapshot] = await Promise.all([transaction.get(draftRef), transaction.get(conflictRef), transaction.get(openRef)]);
    if (!draftSnapshot.exists() || !conflictSnapshot.exists()) throw new Error('Konflik sudah tidak tersedia. Sinkronkan ulang.');
    const draft = draftSnapshot.data() as DraftRecord;
    const conflictData = conflictSnapshot.data();
    if (conflictData.status !== 'open') throw new Error('Konflik sudah diselesaikan dari perangkat lain.');
    const openIds = openSnapshot.exists() ? (openSnapshot.get('conflict_ids') as string[] | undefined) ?? [] : [];
    if (Number(conflictData.server_version) !== draft.version) {
      transaction.update(conflictRef, { server_version: draft.version, client_data: conflict.localData, base_version: Number(conflictData.base_version ?? 0) });
      transaction.update(openRef, { conflict_ids: openIds.includes(conflict.conflictId) ? openIds : [...openIds, conflict.conflictId] });
      return { kind: 'stale' as const, draft };
    }
    let updated = draft;
    if (strategy !== 'server') {
      const chosen = strategy === 'merged' ? report : conflict.localData;
      if (!chosen) throw new Error('Isi laporan gabungan tidak tersedia.');
      const nextVersion = draft.version + 1;
      const document = draftDocument(chosen, draft.owner_user_id, actor, nextVersion, draft, now, auditRef.id, holidays);
      transaction.set(draftRef, document);
      transaction.set(doc(draftRef, 'versions', versionId(nextVersion)), versionRecord(nextVersion, chosen, actor, now));
      updated = document as DraftRecord;
    }
    await closeConflict(transaction, conflictRef, openRef, openIds, conflict.conflictId, strategy === 'server' ? 'kept_server' : strategy === 'client' ? 'kept_client' : 'merged', actor, now);
    transaction.set(auditRef, auditData(actor, strategy === 'server' ? 'draft.conflict_kept_server' : strategy === 'client' ? 'draft.conflict_kept_client' : 'draft.conflict_merged', 'draft', conflict.draftId, ['version'], now));
    return { kind: 'resolved' as const, draft: updated };
  });
  return { kind: result.kind, draft: asRemoteDraft(conflict.draftId, result.draft) };
}

export async function clearCloudConflict(conflict: LocalConflict, actor: SessionUser) {
  if (actor.role !== 'admin') throw new Error('Akses admin diperlukan untuk menandai konflik selesai.');
  assertConfigured();
  const draftRef = doc(db, 'drafts', conflict.draftId);
  const conflictRef = doc(db, 'draftConflicts', conflict.conflictId);
  const openRef = doc(db, 'openDraftConflicts', conflict.draftId);
  const auditRef = newAuditRef();
  const now = timestamp();
  const result = await runTransaction(db, async (transaction) => {
    const [draftSnapshot, conflictSnapshot, openSnapshot] = await Promise.all([
      transaction.get(draftRef), transaction.get(conflictRef), transaction.get(openRef),
    ]);
    if (!draftSnapshot.exists() || !conflictSnapshot.exists()) throw new Error('Konflik sudah tidak tersedia. Sinkronkan ulang.');
    const draft = draftSnapshot.data() as DraftRecord;
    if (conflictSnapshot.get('status') !== 'open') throw new Error('Konflik sudah diselesaikan dari perangkat lain.');
    const openIds = openSnapshot.exists() ? (openSnapshot.get('conflict_ids') as string[] | undefined) ?? [] : [];
    transaction.update(conflictRef, {
      status: 'cleared_by_admin', resolved_at: now, resolved_by_user_id: actor.id, resolved_audit_id: auditRef.id,
    });
    transaction.set(openRef, {
      draft_id: conflict.draftId, owner_user_id: draft.owner_user_id,
      conflict_ids: openIds.filter((id) => id !== conflict.conflictId),
    });
    transaction.set(auditRef, auditData(actor, 'draft.conflict_cleared_by_admin', 'draft', conflict.draftId, ['conflict'], now));
    return draft;
  });
  return asRemoteDraft(conflict.draftId, result);
}

export async function requestDraftRestore(id: string, actor: SessionUser) {
  assertConfigured();
  const draftRef = doc(db, 'drafts', id);
  const existing = await getDocFromServer(draftRef);
  if (!existing.exists() || existing.get('owner_user_id') !== actor.id || !existing.get('hidden')) throw new Error('Draft tersembunyi tidak ditemukan.');
  if (existing.get('restore_requested')) return 'Permintaan pemunculan draft sudah dikirim kepada admin kantor.';
  const auditRef = newAuditRef();
  const now = timestamp();
  const batch = writeBatch(db);
  batch.update(draftRef, { restore_requested: true, updated_at: now, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, 'draft.restore_requested', 'draft', id, ['restoreRequested'], now));
  await batch.commit();
  return 'Permintaan pemunculan draft sudah dikirim kepada admin kantor.';
}

export async function hideOwnedDraft(id: string, actor: SessionUser) {
  assertConfigured();
  const draftRef = doc(db, 'drafts', id);
  const existing = await getDocFromServer(draftRef);
  if (!existing.exists() || existing.get('owner_user_id') !== actor.id) throw new Error('Draft tidak ditemukan di akun Anda.');
  if (existing.get('hidden')) return;

  const now = timestamp();
  const auditRef = newAuditRef();
  const batch = writeBatch(db);
  batch.update(draftRef, { hidden: true, hidden_at: now, restore_requested: false, updated_at: now, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, 'draft.hidden_by_owner', 'draft', id, ['hidden'], now));
  await batch.commit();
}

export async function restoreAdminDraft(id: string, actor: SessionUser) {
  assertConfigured();
  const draftRef = doc(db, 'drafts', id);
  const existing = await getDocFromServer(draftRef);
  if (!existing.exists()) throw new Error('Draft tidak ditemukan.');
  const auditRef = newAuditRef();
  const now = timestamp();
  const batch = writeBatch(db);
  batch.update(draftRef, { hidden: false, hidden_at: null, restore_requested: false, restored_at: now, updated_at: now, updated_by_user_id: actor.id, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, 'draft.restored_by_admin', 'draft', id, ['hidden'], now));
  await batch.commit();
}

export async function deleteAdminDraft(id: string, actor: SessionUser) {
  assertConfigured();
  const draftRef = doc(db, 'drafts', id);
  const [versions, conflicts] = await Promise.all([
    getDocsFromServer(collection(draftRef, 'versions')),
    getDocsFromServer(query(collection(db, 'draftConflicts'), where('draft_id', '==', id))),
  ]);
  const childRefs = [...versions.docs.map((item) => item.ref), ...conflicts.docs.map((item) => item.ref)];
  for (let start = 0; start < childRefs.length; start += 450) {
    const batch = writeBatch(db);
    childRefs.slice(start, start + 450).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
  const openRef = doc(db, 'openDraftConflicts', id);
  const open = await getDocFromServer(openRef);
  const auditRef = newAuditRef();
  const batch = writeBatch(db);
  batch.delete(draftRef);
  if (open.exists()) batch.delete(openRef);
  batch.set(auditRef, auditData(actor, 'draft.permanently_deleted_by_admin', 'draft', id, ['draft'], timestamp()));
  await batch.commit();
}

export async function listHiddenDrafts(actor: SessionUser) {
  const rows = await listCloudDrafts(actor);
  return rows.filter((item) => item.hidden && item.ownerUserId === actor.id).map((item) => ({
    id: item.id, title: item.data.employeeName || 'Laporan tanpa nama', purpose: item.data.purpose || '',
    deadlineDate: item.deadlineDate, hiddenAt: item.updatedAt, restoreRequested: item.restoreRequested,
  }));
}

export async function listAuditEntries(actor: SessionUser, draftId?: string): Promise<AuditEntry[]> {
  assertConfigured();
  if (actor.role !== 'admin') throw new Error('Akses admin diperlukan.');
  const rows = await getDocsFromServer(query(collection(db, 'auditLog'), orderBy('created_at', 'desc'), limit(250)));
  return rows.docs.filter((item) => !draftId || item.get('entity_id') === draftId).map((item) => {
    const row = item.data();
    return {
      id: item.id, actor: String(row.actor_username ?? ''), actorName: String(row.actor_name ?? row.actor_username ?? ''),
      actorRole: row.actor_role === 'admin' || row.actor_role === 'system' ? row.actor_role : 'employee',
      action: String(row.action ?? ''), entityType: String(row.entity_type ?? ''), entityId: row.entity_id ? String(row.entity_id) : null,
      fields: Array.isArray(row.changed_fields) ? row.changed_fields as string[] : [], createdAt: String(row.created_at ?? ''),
    };
  });
}

export async function ensureHolidaySeed(actor: SessionUser) {
  if (actor.role !== 'admin') throw new Error('Akses admin diperlukan.');
  const settingRef = doc(db, 'appSettings', 'national_holidays_seed_v1');
  const setting = await getDocFromServer(settingRef);
  if (setting.exists()) return;
  const existing = await getDocsFromServer(collection(db, 'holidays'));
  const knownDates = new Set(existing.docs.map((item) => item.id));
  const batch = writeBatch(db);
  const now = timestamp();
  for (const holiday of nationalHolidaySeed) {
    if (!knownDates.has(holiday.date)) {
      const auditRef = newAuditRef();
      batch.set(doc(db, 'holidays', holiday.date), { ...holiday, updated_by_user_id: actor.id, updated_at: now, last_audit_id: auditRef.id });
      batch.set(auditRef, auditData(actor, 'holiday.calendar_seeded', 'holiday', holiday.date, ['date', 'name', 'kind'], now));
    }
  }
  batch.set(settingRef, { value: 'Hari libur nasional 2026–2027', updated_at: now, updated_by_user_id: actor.id });
  await batch.commit();
}

export async function listHolidays(year: number): Promise<{ holidays: Holiday[]; seedSource: string }> {
  assertConfigured();
  const [rows, setting] = await Promise.all([
    getDocsFromServer(collection(db, 'holidays')),
    getDocFromServer(doc(db, 'appSettings', 'national_holidays_seed_v1')),
  ]);
  const stored = rows.docs.map((item) => item.data() as Holiday);
  const records = setting.exists() ? stored : [...stored, ...nationalHolidaySeed.filter((item) => !stored.some((row) => row.date === item.date))];
  return {
    holidays: records.filter((item) => item.date.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date)),
    seedSource: setting.exists() ? String(setting.get('value')) : 'Kalender awal 2026–2027 tersedia pada aplikasi dan akan disalin saat admin membuka kalender.',
  };
}

export async function saveHoliday(item: { date: string; name: string; kind: 'national' | 'closure' }, actor: SessionUser) {
  assertConfigured();
  const now = timestamp();
  const ref = doc(db, 'holidays', item.date);
  const auditRef = newAuditRef();
  const batch = writeBatch(db);
  batch.set(ref, { ...item, source: item.kind === 'national' ? 'Dikelola admin SIMPEL-DOK' : 'Penutupan kantor', updated_by_user_id: actor.id, updated_at: now, last_audit_id: auditRef.id });
  batch.set(auditRef, auditData(actor, 'holiday.calendar_updated', 'holiday', item.date, ['date', 'name', 'kind'], now));
  await batch.commit();
}

export async function deleteHoliday(date: string, actor: SessionUser) {
  assertConfigured();
  const ref = doc(db, 'holidays', date);
  const existing = await getDocFromServer(ref);
  if (!existing.exists()) return;
  const auditRef = newAuditRef();
  const batch = writeBatch(db);
  batch.delete(ref);
  batch.set(auditRef, auditData(actor, 'holiday.removed', 'holiday', date, ['date'], timestamp()));
  await batch.commit();
}

export async function listCloudCalendarEntries(actor: SessionUser): Promise<CalendarEntry[]> {
  assertConfigured();
  const rows = await getDocsFromServer(query(collection(db, 'calendarEntries'), where('owner_user_id', '==', actor.id)));
  return rows.docs.map((item) => {
    const value = item.data();
    return {
      id: item.id,
      ownerUserId: String(value.owner_user_id ?? actor.id),
      date: String(value.date ?? ''),
      documentType: value.document_type === 'sk' || value.document_type === 'st' ? value.document_type : 'perjadin',
      note: String(value.note ?? ''),
      draftId: typeof value.draft_id === 'string' ? value.draft_id : null,
      village: String(value.village ?? ''),
      villageType: value.village_type === 'kelurahan' || value.village_type === 'desa' ? value.village_type : undefined,
      district: String(value.district ?? ''),
      createdAt: String(value.created_at ?? ''),
      updatedAt: String(value.updated_at ?? ''),
      deleted: Boolean(value.deleted),
    };
  });
}

export async function saveCloudCalendarEntry(entry: CalendarEntry, actor: SessionUser) {
  assertConfigured();
  await setDoc(doc(db, 'calendarEntries', entry.id), {
    id: entry.id,
    owner_user_id: actor.id,
    date: entry.date,
    document_type: entry.documentType,
    note: entry.note,
    draft_id: entry.draftId,
    village: entry.village,
    ...(entry.villageType ? { village_type: entry.villageType } : {}),
    district: entry.district,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
    deleted: entry.deleted,
    updated_by_user_id: actor.id,
  });
}
