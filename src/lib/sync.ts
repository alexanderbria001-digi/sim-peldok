import type { SQLiteDatabase } from 'expo-sqlite';
import { listCloudConflicts, listCloudDrafts, pushCloudDraft, requestDraftRestore, resolveCloudConflict, updateUserProfile, type RemoteDraft } from './cloud';
import { getDrafts, getLocalConflicts, getProfile, getSyncMetas, isProfileDirty, removeDraft, removeLocalConflict, saveDraft, saveLocalConflict, setProfileSyncState, setSyncMeta, type LocalConflict, type SessionUser, type SyncMeta } from './local/sqlite';
import type { ReportDraft } from './report';

function cleanMeta(draft: RemoteDraft): SyncMeta {
  return {
    draftId: draft.id, ownerUserId: draft.ownerUserId, remoteVersion: draft.version,
    syncState: draft.hidden ? 'hidden' : 'clean', hidden: draft.hidden, restoreRequested: draft.restoreRequested,
    lastSyncedAt: new Date().toISOString(),
  };
}

async function pushDraft(database: SQLiteDatabase, report: ReportDraft, ownerUserId: string, baseVersion: number, user: SessionUser) {
  const result = await pushCloudDraft(report, ownerUserId, baseVersion, user);
  if (result.kind === 'conflict') {
    await saveLocalConflict(database, {
      conflictId: result.conflictId!, draftId: report.id, serverVersion: result.serverVersion!,
      serverData: result.draft.data, localData: report, ownerUserId: result.draft.ownerUserId,
      createdAt: new Date().toISOString(),
    });
    return 'conflict' as const;
  }
  await saveDraft(database, result.draft.data, { markDirty: false, ownerUserId: result.draft.ownerUserId });
  await setSyncMeta(database, cleanMeta(result.draft));
  return 'synced' as const;
}

export async function synchronizeDrafts(database: SQLiteDatabase, user: SessionUser) {
  if (await isProfileDirty(database)) {
    const profile = await getProfile(database);
    if (profile.name.trim()) {
      await updateUserProfile(user.id, profile, user);
      await setProfileSyncState(database, 'clean');
    }
  }

  const remoteDrafts = await listCloudDrafts(user);
  const remoteById = new Map(remoteDrafts.map((draft) => [draft.id, draft]));
  const metas = await getSyncMetas(database);
  const localDrafts = await getDrafts(database, user.role === 'admin' ? undefined : user.id);
  const localById = new Map(localDrafts.map((draft) => [draft.id, draft]));
  let synced = 0;

  for (const remote of remoteDrafts) {
    const local = localById.get(remote.id);
    const meta = metas[remote.id];
    if (local && meta?.syncState === 'conflict') continue;
    if (local && meta?.syncState === 'dirty') {
      const result = await pushDraft(database, local, remote.ownerUserId, meta.remoteVersion, user);
      if (result === 'synced') synced += 1;
      continue;
    }
    await saveDraft(database, remote.data, { markDirty: false, ownerUserId: remote.ownerUserId });
    await setSyncMeta(database, cleanMeta(remote));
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
      continue;
    }
    if (meta?.syncState !== 'dirty' && meta?.syncState !== undefined) continue;
    const ownerUserId = meta?.ownerUserId || user.id;
    const result = await pushDraft(database, local, ownerUserId, meta?.remoteVersion || 0, user);
    if (result === 'synced') synced += 1;
  }

  const remoteConflicts = await listCloudConflicts(user);
  const remoteConflictIds = new Set(remoteConflicts.map((conflict) => conflict.conflictId));
  const cachedConflicts = await getLocalConflicts(database, user.role === 'admin' ? undefined : user.id);
  for (const cached of cachedConflicts) {
    const remote = remoteConflicts.find((item) => item.conflictId === cached.conflictId);
    if (cached.localMergePending && remote) {
      const resolution = await resolveCloudConflict({ ...cached, serverVersion: remote.serverVersion, serverData: remote.serverData }, user, 'merged', cached.localData);
      if (resolution.kind === 'stale') {
        await saveLocalConflict(database, { ...cached, serverVersion: resolution.draft.version, serverData: resolution.draft.data, localMergePending: false, createdAt: new Date().toISOString() });
      } else {
        await saveDraft(database, resolution.draft.data, { markDirty: false, ownerUserId: resolution.draft.ownerUserId });
        await setSyncMeta(database, cleanMeta(resolution.draft));
        await removeLocalConflict(database, cached.conflictId);
      }
      continue;
    }
    if (remoteConflictIds.has(cached.conflictId)) continue;
    const currentRemote = remoteById.get(cached.draftId);
    if (currentRemote) {
      await saveDraft(database, currentRemote.data, { markDirty: false, ownerUserId: currentRemote.ownerUserId });
      await setSyncMeta(database, cleanMeta(currentRemote));
    }
    await removeLocalConflict(database, cached.conflictId);
  }
  for (const conflict of remoteConflicts) {
    const saved = cachedConflicts.find((item) => item.conflictId === conflict.conflictId);
    await saveLocalConflict(database, {
      conflictId: conflict.conflictId, draftId: conflict.draftId, serverVersion: conflict.serverVersion,
      serverData: conflict.serverData, localData: saved?.localData ?? conflict.localVersion,
      ownerUserId: conflict.ownerUserId, createdAt: conflict.createdAt, localMergePending: saved?.localMergePending,
    });
  }
  return { synced, conflicts: (await getLocalConflicts(database, user.role === 'admin' ? undefined : user.id)).length };
}

export async function resolveDraftConflict(database: SQLiteDatabase, conflict: LocalConflict, user: SessionUser, strategy: 'server' | 'client' | 'merged', report?: ReportDraft) {
  const result = await resolveCloudConflict(conflict, user, strategy, report);
  if (result.kind === 'stale') {
    await saveLocalConflict(database, { ...conflict, serverVersion: result.draft.version, serverData: result.draft.data, localMergePending: strategy === 'merged', createdAt: new Date().toISOString() });
    throw new Error('Versi bersama berubah lagi. Periksa kedua versi sebelum memilih kembali.');
  }
  await saveDraft(database, result.draft.data, { markDirty: false, ownerUserId: result.draft.ownerUserId || conflict.ownerUserId });
  await setSyncMeta(database, cleanMeta(result.draft));
  await removeLocalConflict(database, conflict.conflictId);
}

export async function restoreRequestedDraft(user: SessionUser, id: string) {
  return requestDraftRestore(id, user);
}

export async function getDraftConflict(database: SQLiteDatabase, conflictId: string, ownerUserId?: string) {
  return (await getLocalConflicts(database, ownerUserId)).find((conflict) => conflict.conflictId === conflictId) || null;
}
