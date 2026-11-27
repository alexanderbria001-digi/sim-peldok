import type { SQLiteDatabase } from 'expo-sqlite';
import { ApiError, apiRequest } from './remote/api';
import { getDrafts, getLocalConflicts, getProfile, getSyncMetas, isProfileDirty, removeDraft, removeLocalConflict, saveDraft, saveLocalConflict, setProfileSyncState, setSyncMeta, type LocalConflict, type SessionUser, type SyncMeta } from './local/sqlite';
import type { ReportDraft } from './report';

type RemoteDraft = {
  id: string;
  ownerUserId: string;
  data: ReportDraft;
  version: number;
  isComplete: boolean;
  hidden: boolean;
  restoreRequested: boolean;
};

type SyncResponse = { draft: RemoteDraft; version: number; synced: boolean };

function cleanMeta(draftId: string, ownerUserId: string | null, version: number, hidden = false, restoreRequested = false): SyncMeta {
  return { draftId, ownerUserId, remoteVersion: version, syncState: hidden ? 'hidden' : 'clean', hidden, restoreRequested, lastSyncedAt: new Date().toISOString() };
}

async function pushDraft(database: SQLiteDatabase, report: ReportDraft, ownerUserId: string, baseVersion: number, token: string | null) {
  try {
    const result = await apiRequest<SyncResponse>('/api/drafts/sync', {
      method: 'POST', token, body: { id: report.id, report, ownerUserId, baseVersion },
    });
    await saveDraft(database, result.draft.data, { markDirty: false, ownerUserId: result.draft.ownerUserId });
    await setSyncMeta(database, cleanMeta(report.id, result.draft.ownerUserId, result.version, result.draft.hidden, result.draft.restoreRequested));
    return 'synced' as const;
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'version_conflict') throw error;
    const remote = error.details.draft as RemoteDraft | undefined;
    const local = error.details.localVersion as ReportDraft | undefined;
    const conflictId = typeof error.details.conflictId === 'string' ? error.details.conflictId : '';
    const serverVersion = Number(error.details.serverVersion);
    if (remote?.data && local && conflictId) {
      await saveLocalConflict(database, {
        conflictId, draftId: report.id, serverVersion, serverData: remote.data, localData: local,
        ownerUserId: remote.ownerUserId || ownerUserId, createdAt: new Date().toISOString(),
      });
      return 'conflict' as const;
    }
    throw error;
  }
}

export async function synchronizeDrafts(database: SQLiteDatabase, user: SessionUser, token: string | null) {
  if (await isProfileDirty(database)) {
    const profile = await getProfile(database);
    if (profile.name.trim()) {
      await apiRequest('/api/auth/profile', { method: 'POST', token, body: profile });
      await setProfileSyncState(database, 'clean');
    }
  }
  const { drafts: remoteDrafts } = await apiRequest<{ drafts: RemoteDraft[] }>('/api/drafts', { token });
  const metas = await getSyncMetas(database);
  const localDrafts = await getDrafts(database, user.role === 'admin' ? undefined : user.id);
  const localById = new Map(localDrafts.map((draft) => [draft.id, draft]));
  const remoteById = new Map(remoteDrafts.map((draft) => [draft.id, draft]));
  let synced = 0;

  for (const remote of remoteDrafts) {
    const local = localById.get(remote.id);
    const meta = metas[remote.id];
    if (local && meta?.syncState === 'conflict') continue;
    if (local && meta?.syncState === 'dirty') {
      const result = await pushDraft(database, local, remote.ownerUserId, meta.remoteVersion, token);
      if (result === 'synced') synced += 1;
      continue;
    }
    await saveDraft(database, remote.data, { markDirty: false, ownerUserId: remote.ownerUserId });
    await setSyncMeta(database, cleanMeta(remote.id, remote.ownerUserId, remote.version, remote.hidden, remote.restoreRequested));
    if (!local || meta?.remoteVersion !== remote.version) synced += 1;
  }

  const refreshedMetas = await getSyncMetas(database);
  const refreshedDrafts = await getDrafts(database, user.role === 'admin' ? undefined : user.id);
  for (const local of refreshedDrafts) {
    const meta = refreshedMetas[local.id];
    if (meta?.syncState === 'conflict' || meta?.syncState === 'hidden') continue;
    if (remoteById.has(local.id)) continue;
    if (meta && meta.remoteVersion > 0) {
      await removeDraft(database, local.id);
      await database.runAsync('DELETE FROM sync_meta WHERE draft_id=?', local.id);
      continue;
    }
    if (meta?.syncState !== 'dirty' && meta?.syncState !== undefined) continue;
    const ownerUserId = meta?.ownerUserId || user.id;
    const result = await pushDraft(database, local, ownerUserId, meta?.remoteVersion || 0, token);
    if (result === 'synced') synced += 1;
  }

  const { drafts: hiddenDrafts } = await apiRequest<{ drafts: { id: string; restoreRequested: boolean }[] }>('/api/drafts/hidden', { token });
  const hiddenIds = new Set(hiddenDrafts.map((draft) => draft.id));
  const currentMetas = await getSyncMetas(database);
  for (const hidden of hiddenDrafts) {
    const meta = currentMetas[hidden.id];
    await setSyncMeta(database, { draftId: hidden.id, ownerUserId: user.id, remoteVersion: meta?.remoteVersion || 0, syncState: 'hidden', hidden: true, restoreRequested: hidden.restoreRequested, lastSyncedAt: new Date().toISOString() });
  }
  for (const [id, meta] of Object.entries(currentMetas)) {
    if (meta.ownerUserId === user.id && meta.hidden && !hiddenIds.has(id) && meta.syncState === 'hidden') {
      await setSyncMeta(database, { ...meta, hidden: false, restoreRequested: false, syncState: 'dirty' });
    }
  }

  const { conflicts: remoteConflicts } = await apiRequest<{ conflicts: { id: string; draftId: string; ownerUserId: string; serverVersion: number; serverData: ReportDraft; localVersion: ReportDraft; createdAt: string }[] }>('/api/conflicts', { token });
  const remoteConflictIds = new Set(remoteConflicts.map((conflict) => conflict.id));
  const cachedConflicts = await getLocalConflicts(database, user.role === 'admin' ? undefined : user.id);
  for (const conflict of cachedConflicts) {
    if (remoteConflictIds.has(conflict.conflictId)) continue;
    const currentRemote = remoteById.get(conflict.draftId);
    if (conflict.localMergePending && currentRemote) {
      const queued = await apiRequest<{ conflictId: string; serverVersion: number; draft: RemoteDraft }>('/api/drafts/' + encodeURIComponent(conflict.draftId) + '/reconcile', {
        method: 'POST', token, body: { previousConflictId: conflict.conflictId, baseVersion: conflict.serverVersion, report: conflict.localData },
      });
      await saveLocalConflict(database, {
        conflictId: queued.conflictId, draftId: conflict.draftId, serverVersion: queued.serverVersion,
        serverData: queued.draft.data, localData: conflict.localData, ownerUserId: conflict.ownerUserId,
        createdAt: new Date().toISOString(), localMergePending: true,
      });
      await removeLocalConflict(database, conflict.conflictId);
      continue;
    }
    if (currentRemote) {
      await saveDraft(database, currentRemote.data, { markDirty: false, ownerUserId: currentRemote.ownerUserId });
      await setSyncMeta(database, cleanMeta(conflict.draftId, currentRemote.ownerUserId, currentRemote.version, currentRemote.hidden, currentRemote.restoreRequested));
    }
    await removeLocalConflict(database, conflict.conflictId);
  }
  for (const conflict of remoteConflicts) {
    const saved = cachedConflicts.find((item) => item.conflictId === conflict.id);
    await saveLocalConflict(database, {
      conflictId: conflict.id, draftId: conflict.draftId, serverVersion: conflict.serverVersion,
      serverData: conflict.serverData, localData: saved?.localData ?? conflict.localVersion,
      ownerUserId: conflict.ownerUserId, createdAt: conflict.createdAt, localMergePending: saved?.localMergePending,
    });
  }
  return { synced, conflicts: (await getLocalConflicts(database, user.role === 'admin' ? undefined : user.id)).length };
}

export async function resolveDraftConflict(database: SQLiteDatabase, conflict: LocalConflict, token: string | null, strategy: 'server' | 'client' | 'merged', report?: ReportDraft) {
  const result = await apiRequest<SyncResponse>(`/api/drafts/${encodeURIComponent(conflict.draftId)}/resolve`, {
    method: 'POST', token, body: { conflictId: conflict.conflictId, strategy, ...(strategy === 'merged' && report ? { report } : {}) },
  });
  await saveDraft(database, result.draft.data, { markDirty: false, ownerUserId: result.draft.ownerUserId || conflict.ownerUserId });
  await setSyncMeta(database, cleanMeta(conflict.draftId, result.draft.ownerUserId || conflict.ownerUserId, result.version));
  await removeLocalConflict(database, conflict.conflictId);
}

export async function restoreRequestedDraft(token: string | null, id: string) {
  return apiRequest<{ message: string }>(`/api/drafts/${encodeURIComponent(id)}/request-restore`, { method: 'POST', token, body: {} });
}

export async function getDraftConflict(database: SQLiteDatabase, conflictId: string, ownerUserId?: string) {
  return (await getLocalConflicts(database, ownerUserId)).find((conflict) => conflict.conflictId === conflictId) || null;
}

