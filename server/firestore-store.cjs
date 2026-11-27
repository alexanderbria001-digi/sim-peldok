const crypto = require('node:crypto');
const { applicationDefault, cert, getApp, getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const holidaySeed = require('./holidays.json');

function credentials() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (json) {
    let serviceAccount;
    try { serviceAccount = JSON.parse(json); }
    catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON bukan JSON yang valid.'); }
    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON harus memuat project_id, client_email, dan private_key.');
    }
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    return { credential: cert(serviceAccount), projectId: serviceAccount.project_id };
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return { credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID || undefined };
  if (process.env.FIRESTORE_EMULATOR_HOST) return { projectId: process.env.FIREBASE_PROJECT_ID || 'demo-simpel' };
  throw new Error('Kredensial Firebase belum tersedia. Atur GOOGLE_APPLICATION_CREDENTIALS atau FIREBASE_SERVICE_ACCOUNT_JSON.');
}

const app = getApps().length ? getApp() : initializeApp(credentials());
const db = getFirestore(app);
const auth = getAuth(app);
const collections = {
  users: 'users', usernames: 'usernameIndex', emails: 'emailIndex', sessions: 'sessions',
  drafts: 'drafts',
  conflicts: 'draftConflicts', openConflicts: 'openDraftConflicts', reconcileKeys: 'conflictReconcileKeys',
  audit: 'auditLog', holidays: 'holidays', settings: 'appSettings',
};
const col = (name) => db.collection(collections[name] || name);
const ref = (name, id) => col(name).doc(String(id));
const nowIso = () => new Date().toISOString();
const makeId = () => crypto.randomUUID();
const snapshotData = (snapshot) => snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null;
const cleanKey = (value) => String(value).trim().toLowerCase();
const indexDocumentId = (value) => crypto.createHash('sha256').update(cleanKey(value)).digest('hex');
const versionId = (version) => `v${String(version).padStart(10, '0')}`;

function asAudit(actor, action, entityType, entityId, fields = [], timestamp = nowIso()) {
  return {
    actor_user_id: actor?.id ?? null,
    actor_username: actor?.username ?? 'system',
    actor_name: actor?.name ?? actor?.username ?? 'system',
    actor_role: actor?.role ?? 'system',
    action,
    entity_type: entityType,
    entity_id: entityId ?? null,
    changed_fields: fields,
    created_at: timestamp,
  };
}

async function audit(actor, action, entityType, entityId, fields = []) {
  await col('audit').add(asAudit(actor, action, entityType, entityId, fields));
}

async function ensureHolidaySeed() {
  const settingRef = ref('settings', 'national_holidays_seed_v1');
  await db.runTransaction(async (transaction) => {
    if ((await transaction.get(settingRef)).exists) return;
    const timestamp = nowIso();
    for (const holiday of holidaySeed.holidays) {
      transaction.set(ref('holidays', holiday.date), {
        date: holiday.date, name: holiday.name, kind: 'national',
        source: 'SKB 3 Menteri 2026/2027', updated_by_user_id: null, updated_at: timestamp,
      }, { merge: true });
    }
    transaction.set(settingRef, { value: holidaySeed.source, updated_at: timestamp });
  });
}

async function getUser(id) { return snapshotData(await ref('users', id).get()); }

async function getUserByIdentity(identity) {
  const normalized = cleanKey(identity);
  const key = indexDocumentId(normalized);
  const [username, email] = await Promise.all([ref('usernames', key).get(), ref('emails', key).get()]);
  const userId = username.exists ? username.get('user_id') : email.exists ? email.get('user_id') : null;
  return userId ? getUser(userId) : null;
}

async function getUserByEmail(email) {
  const index = await ref('emails', indexDocumentId(email)).get();
  return index.exists ? getUser(index.get('user_id')) : null;
}

async function createUser(user, password) {
  const userRef = ref('users', user.id);
  const usernameRef = ref('usernames', indexDocumentId(user.username));
  const emailRef = ref('emails', indexDocumentId(user.email));
  const [username, email] = await Promise.all([usernameRef.get(), emailRef.get()]);
  if (username.exists || email.exists) return false;
  await auth.createUser({
    uid: user.id, email: user.email, password, displayName: user.name,
    emailVerified: Boolean(user.email_verified_at), disabled: false,
  });
  try {
    const created = await db.runTransaction(async (transaction) => {
      const [currentUsername, currentEmail] = await Promise.all([transaction.get(usernameRef), transaction.get(emailRef)]);
      if (currentUsername.exists || currentEmail.exists) return false;
      transaction.set(userRef, user);
      transaction.set(usernameRef, { user_id: user.id, username: cleanKey(user.username) });
      transaction.set(emailRef, { user_id: user.id, email: cleanKey(user.email) });
      return true;
    });
    if (!created) await auth.deleteUser(user.id);
    return created;
  } catch (error) {
    try { await auth.deleteUser(user.id); } catch { /* Keep the Firestore error as the primary failure. */ }
    throw error;
  }
}

async function updateUser(id, updates) {
  const userRef = ref('users', id);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(userRef);
    if (!snapshot.exists) return null;
    const updated = { ...snapshot.data(), ...updates };
    transaction.set(userRef, updated);
    return { id, ...updated };
  });
}

async function deleteUnverifiedUser(id) {
  const deleted = await db.runTransaction(async (transaction) => {
    const userRef = ref('users', id);
    const snapshot = await transaction.get(userRef);
    if (!snapshot.exists || snapshot.get('email_verified_at')) return false;
    transaction.delete(userRef);
    transaction.delete(ref('usernames', indexDocumentId(snapshot.get('username'))));
    transaction.delete(ref('emails', indexDocumentId(snapshot.get('email'))));
    return true;
  });
  if (deleted) {
    try { await auth.deleteUser(id); } catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
  }
  return deleted;
}

async function removeLegacyPasswordHash(id) {
  await ref('users', id).update({ password_hash: FieldValue.delete(), updated_at: nowIso() });
}

async function listUsers() {
  const snapshot = await col('users').get();
  return snapshot.docs.map(snapshotData).sort((a, b) => Number(a.active) - Number(b.active) || Number(Boolean(a.email_verified_at)) - Number(Boolean(b.email_verified_at)) || a.created_at.localeCompare(b.created_at));
}

async function createSession(tokenHash, userId, expiresAt) {
  await ref('sessions', tokenHash).set({ user_id: userId, expires_at: expiresAt, created_at: nowIso() });
}

async function getSession(tokenHash) { return snapshotData(await ref('sessions', tokenHash).get()); }
async function deleteSession(tokenHash) { await ref('sessions', tokenHash).delete(); }

async function deleteSessionsForUser(userId) {
  const snapshot = await col('sessions').where('user_id', '==', userId).get();
  for (let offset = 0; offset < snapshot.docs.length; offset += 450) {
    const batch = db.batch();
    for (const item of snapshot.docs.slice(offset, offset + 450)) batch.delete(item.ref);
    await batch.commit();
  }
}

async function listHolidays() {
  const snapshot = await col('holidays').get();
  return snapshot.docs.map(snapshotData).sort((a, b) => a.date.localeCompare(b.date));
}

async function saveHoliday(item, actor) {
  await ref('holidays', item.date).set({
    date: item.date, name: item.name, kind: item.kind, source: 'admin',
    updated_by_user_id: actor.id, updated_at: nowIso(),
  }, { merge: true });
}

async function saveHolidays(items, actor) {
  for (let offset = 0; offset < items.length; offset += 450) {
    const batch = db.batch();
    for (const item of items.slice(offset, offset + 450)) {
      batch.set(ref('holidays', item.date), {
        date: item.date, name: item.name, kind: item.kind, source: 'admin',
        updated_by_user_id: actor.id, updated_at: nowIso(),
      }, { merge: true });
    }
    await batch.commit();
  }
}

async function deleteHoliday(date) {
  const holidayRef = ref('holidays', date);
  const snapshot = await holidayRef.get();
  if (!snapshot.exists) return false;
  await holidayRef.delete();
  return true;
}

async function getDraft(id) { return snapshotData(await ref('drafts', id).get()); }

async function listDrafts(ownerId) {
  const query = ownerId ? col('drafts').where('owner_user_id', '==', ownerId) : col('drafts');
  const snapshot = await query.get();
  return snapshot.docs.map(snapshotData).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

async function listIncompleteDrafts() {
  const snapshot = await col('drafts').where('is_complete', '==', false).get();
  return snapshot.docs.map(snapshotData);
}

async function getDraftVersions(id) {
  const snapshot = await ref('drafts', id).collection('versions').get();
  return snapshot.docs.map(snapshotData).sort((a, b) => a.version - b.version);
}

async function listConflicts(draftId, openOnly = false) {
  const query = openOnly ? col('conflicts').where('status', '==', 'open') : col('conflicts');
  const snapshot = await query.get();
  return snapshot.docs.map(snapshotData).filter((item) => (!draftId || item.draft_id === draftId) && (!openOnly || item.status === 'open')).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function toDraftDocument({ id, ownerId, report, version, meta, actor, timestamp, previous = {} }) {
  return {
    id, owner_user_id: ownerId, data: report, version,
    is_complete: meta.isComplete, trip_end_date: meta.tripEndDate, deadline_date: meta.deadlineDate,
    hidden: previous.hidden && actor.role !== 'admin' ? true : false,
    hidden_at: previous.hidden && actor.role !== 'admin' ? previous.hidden_at : null,
    restore_requested: previous.hidden && actor.role !== 'admin' ? previous.restore_requested : false,
    restored_at: actor.role === 'admin' && previous.hidden ? timestamp : previous.restored_at || null,
    updated_by_user_id: actor.id, created_at: previous.created_at || timestamp, updated_at: timestamp,
  };
}

function versionDocument(version, report, actor, timestamp) {
  return { version, data: report, actor_user_id: actor.id, actor_role: actor.role, created_at: timestamp };
}

function changedFields(before, after) {
  const keys = ['identityMode','employeeName','nip','position','taskNumber','purpose','village','district','tripStart','tripEnd','titleYear','reportDate','place','activities'];
  return keys.filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
}

function versionRef(id, version) { return ref('drafts', id).collection('versions').doc(versionId(version)); }

async function syncDraft({ id, ownerId, report, baseVersion, actor, meta }) {
  const draftRef = ref('drafts', id);
  const ownerRef = ref('users', ownerId);
  const openRef = ref('openConflicts', id);
  const timestamp = nowIso();
  const auditRef = col('audit').doc();
  return db.runTransaction(async (transaction) => {
    const [draftSnapshot, ownerSnapshot, openSnapshot] = await Promise.all([
      transaction.get(draftRef), transaction.get(ownerRef), transaction.get(openRef),
    ]);
    const existing = snapshotData(draftSnapshot);
    if (!existing) {
      if (baseVersion !== 0) return { kind: 'missing' };
      if (!ownerSnapshot.exists) return { kind: 'invalid_owner' };
      const document = toDraftDocument({ id, ownerId, report, version: 1, meta, actor, timestamp });
      transaction.set(draftRef, document);
      transaction.set(versionRef(id, 1), versionDocument(1, report, actor, timestamp));
      transaction.set(auditRef, asAudit(actor, 'draft.created', 'draft', id, ['report'], timestamp));
      return { kind: 'created', draft: document, version: 1 };
    }
    if (actor.role !== 'admin' && existing.owner_user_id !== actor.id) return { kind: 'not_found' };
    if (existing.hidden && actor.role !== 'admin') return { kind: 'hidden' };
    const unresolved = openSnapshot.exists ? openSnapshot.get('conflict_ids') || [] : [];
    if (unresolved.length || baseVersion !== existing.version) {
      const conflictId = makeId();
      const conflictRef = ref('conflicts', conflictId);
      transaction.set(conflictRef, {
        id: conflictId, draft_id: id, owner_user_id: existing.owner_user_id, base_version: baseVersion, server_version: existing.version,
        client_data: report, client_actor_user_id: actor.id, status: 'open',
        reconciled_from_id: null, created_at: timestamp,
      });
      transaction.set(openRef, { conflict_ids: [...new Set([...unresolved, conflictId])] });
      transaction.set(auditRef, asAudit(actor, 'draft.conflict_detected', 'draft', id, ['version'], timestamp));
      return { kind: 'conflict', conflictId, draft: existing, serverVersion: existing.version };
    }
    const nextVersion = existing.version + 1;
    const document = toDraftDocument({ id, ownerId: existing.owner_user_id, report, version: nextVersion, meta, actor, timestamp, previous: existing });
    transaction.set(draftRef, document);
    transaction.set(versionRef(id, nextVersion), versionDocument(nextVersion, report, actor, timestamp));
    transaction.set(auditRef, asAudit(actor, actor.role === 'admin' ? 'draft.edited_by_admin' : 'draft.edited_by_employee', 'draft', id, changedFields(existing.data, report), timestamp));
    return { kind: 'synced', draft: document, version: nextVersion, previous: existing.data };
  });
}

async function createReconcileConflict({ id, report, baseVersion, actor, previousConflictId }) {
  const reconcileKey = ref('reconcileKeys', crypto.createHash('sha256').update(previousConflictId).digest('hex'));
  const draftRef = ref('drafts', id);
  const openRef = ref('openConflicts', id);
  const timestamp = nowIso();
  const auditRef = col('audit').doc();
  return db.runTransaction(async (transaction) => {
    const [draftSnapshot, openSnapshot, keySnapshot] = await Promise.all([
      transaction.get(draftRef), transaction.get(openRef), transaction.get(reconcileKey),
    ]);
    const draft = snapshotData(draftSnapshot);
    if (!draft) return { kind: 'missing' };
    if (actor.role !== 'admin' && draft.owner_user_id !== actor.id) return { kind: 'not_found' };
    if (keySnapshot.exists) {
      const conflictSnapshot = await transaction.get(ref('conflicts', keySnapshot.get('conflict_id')));
      const prior = snapshotData(conflictSnapshot);
      if (prior?.status === 'open') return { kind: 'existing', conflictId: prior.id, serverVersion: prior.server_version, draft, localVersion: prior.client_data };
    }
    const conflictId = makeId();
    const conflictIds = openSnapshot.exists ? openSnapshot.get('conflict_ids') || [] : [];
    transaction.set(ref('conflicts', conflictId), {
      id: conflictId, draft_id: id, owner_user_id: draft.owner_user_id, base_version: Number(baseVersion) || 0, server_version: draft.version,
      client_data: report, client_actor_user_id: actor.id, status: 'open',
      reconciled_from_id: previousConflictId, created_at: timestamp,
    });
    transaction.set(openRef, { conflict_ids: [...new Set([...conflictIds, conflictId])] });
    transaction.set(reconcileKey, { conflict_id: conflictId });
    transaction.set(auditRef, asAudit(actor, 'draft.conflict_requeued', 'draft', id, ['version'], timestamp));
    return { kind: 'created', conflictId, serverVersion: draft.version, draft };
  });
}

async function resolveConflict({ id, conflictId, actor, strategy, report, meta }) {
  const draftRef = ref('drafts', id);
  const conflictRef = ref('conflicts', conflictId);
  const openRef = ref('openConflicts', id);
  const timestamp = nowIso();
  const auditRef = col('audit').doc();
  return db.runTransaction(async (transaction) => {
    const [draftSnapshot, conflictSnapshot, openSnapshot] = await Promise.all([
      transaction.get(draftRef), transaction.get(conflictRef), transaction.get(openRef),
    ]);
    const draft = snapshotData(draftSnapshot);
    const conflict = snapshotData(conflictSnapshot);
    if (!draft || (actor.role !== 'admin' && draft.owner_user_id !== actor.id)) return { kind: 'not_found' };
    if (!conflict || conflict.draft_id !== id || conflict.status !== 'open') return { kind: 'conflict_not_found' };
    if (conflict.server_version !== draft.version) return { kind: 'stale' };
    const reconcileKey = conflict.reconciled_from_id
      ? ref('reconcileKeys', crypto.createHash('sha256').update(conflict.reconciled_from_id).digest('hex'))
      : null;
    const reconcileKeySnapshot = reconcileKey ? await transaction.get(reconcileKey) : null;
    const openIds = openSnapshot.exists ? openSnapshot.get('conflict_ids') || [] : [];
    const remaining = openIds.filter((item) => item !== conflictId);
    const remainingRefs = remaining.map((item) => ref('conflicts', item));
    const remainingSnapshots = await Promise.all(remainingRefs.map((item) => transaction.get(item)));
    const nextVersion = strategy === 'server' ? draft.version : draft.version + 1;
    let updated = draft;
    if (strategy !== 'server') {
      const nextReport = report;
      updated = toDraftDocument({ id, ownerId: draft.owner_user_id, report: nextReport, version: nextVersion, meta, actor, timestamp, previous: draft });
      transaction.set(draftRef, updated);
      transaction.set(versionRef(id, nextVersion), versionDocument(nextVersion, nextReport, actor, timestamp));
    }
    const status = strategy === 'server' ? 'kept_server' : strategy === 'client' ? 'kept_client' : 'merged';
    transaction.update(conflictRef, { status, resolved_at: timestamp, resolved_by_user_id: actor.id });
    if (remaining.length) {
      for (let index = 0; index < remainingSnapshots.length; index += 1) {
        if (remainingSnapshots[index].exists && remainingSnapshots[index].get('status') === 'open') transaction.update(remainingRefs[index], { server_version: nextVersion });
      }
      transaction.set(openRef, { conflict_ids: remaining });
    } else transaction.delete(openRef);
    const fields = strategy === 'server' ? [] : changedFields(draft.data, report);
    transaction.set(auditRef, asAudit(actor, strategy === 'server' ? 'draft.conflict_kept_server' : strategy === 'client' ? 'draft.conflict_kept_client' : 'draft.conflict_merged', 'draft', id, fields, timestamp));
    if (reconcileKeySnapshot?.exists && reconcileKeySnapshot.get('conflict_id') === conflict.id) transaction.delete(reconcileKey);
    return { kind: 'resolved', draft: updated, version: nextVersion };
  });
}

async function updateDraft(id, updates) {
  const draftRef = ref('drafts', id);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(draftRef);
    if (!snapshot.exists) return null;
    const timestamp = nowIso();
    transaction.update(draftRef, { ...updates, updated_at: timestamp });
    return { id, ...snapshot.data(), ...updates, updated_at: timestamp };
  });
}

async function deleteDraft(id) {
  const draftRef = ref('drafts', id);
  const snapshot = await draftRef.get();
  if (!snapshot.exists) return false;
  const [versions, conflicts] = await Promise.all([
    draftRef.collection('versions').get(),
    col('conflicts').where('draft_id', '==', id).get(),
  ]);
  const reconcileKeys = conflicts.docs.map((item) => item.get('reconciled_from_id')).filter(Boolean).map((conflictId) => ref('reconcileKeys', crypto.createHash('sha256').update(conflictId).digest('hex')));
  const refs = [snapshot.ref, ...versions.docs.map((item) => item.ref), ...conflicts.docs.map((item) => item.ref), ...reconcileKeys];
  for (let offset = 0; offset < refs.length; offset += 450) {
    const batch = db.batch();
    for (const documentRef of refs.slice(offset, offset + 450)) batch.delete(documentRef);
    await batch.commit();
  }
  await ref('openConflicts', id).delete();
  return true;
}

async function listAudit(limit = 100, entityId = null) {
  if (!entityId) {
    const snapshot = await col('audit').orderBy('created_at', 'desc').limit(limit).get();
    return snapshot.docs.map(snapshotData);
  }
  const query = col('audit').where('entity_id', '==', entityId);
  const snapshot = await query.get();
  return snapshot.docs.map(snapshotData).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}

async function counts() {
  const [users, drafts, conflicts, holidays] = await Promise.all([
    col('users').count().get(), col('drafts').count().get(), col('conflicts').where('status', '==', 'open').count().get(), col('holidays').count().get(),
  ]);
  return { users: users.data().count, drafts: drafts.data().count, openConflicts: conflicts.data().count, holidays: holidays.data().count };
}

module.exports = {
  db, auth, collections, ensureHolidaySeed, audit, getUser, getUserByIdentity, getUserByEmail,
  createUser, updateUser, deleteUnverifiedUser, listUsers,
  removeLegacyPasswordHash, createSession, getSession, deleteSession, deleteSessionsForUser,
  listHolidays, saveHoliday, saveHolidays, deleteHoliday, getDraft, listDrafts, getDraftVersions,
  listConflicts, listIncompleteDrafts, syncDraft, createReconcileConflict, resolveConflict, updateDraft, deleteDraft, listAudit, counts,
  snapshotData, asAudit, versionId, nowIso, makeId,
};
