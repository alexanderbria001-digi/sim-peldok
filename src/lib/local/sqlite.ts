import type { SQLiteDatabase } from 'expo-sqlite';
import { blankProfile, isComplete, type EmployeeProfile, type ReportDraft } from '../report';
import type { CalendarEntry } from '../calendar';

type QueryCache = Map<string, Promise<unknown>>;
const draftQueryCaches = new WeakMap<SQLiteDatabase, QueryCache>();
const calendarQueryCaches = new WeakMap<SQLiteDatabase, QueryCache>();

function getQueryCache(database: SQLiteDatabase, caches: WeakMap<SQLiteDatabase, QueryCache>) {
  let cache = caches.get(database);
  if (!cache) {
    cache = new Map();
    caches.set(database, cache);
  }
  return cache;
}

async function readCached<T>(cache: QueryCache, key: string, read: () => Promise<T>): Promise<T> {
  const existing = cache.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const pending = read();
  cache.set(key, pending);
  try {
    return await pending;
  } catch (error) {
    if (cache.get(key) === pending) cache.delete(key);
    throw error;
  }
}

function invalidateDraftQueryCache(database: SQLiteDatabase) {
  draftQueryCaches.delete(database);
}

function invalidateCalendarQueryCache(database: SQLiteDatabase) {
  calendarQueryCaches.delete(database);
}

export async function initializeDatabase(database: SQLiteDatabase) {
  await database.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY NOT NULL,
      owner_user_id TEXT,
      updated_at TEXT NOT NULL,
      trip_end TEXT NOT NULL DEFAULT '',
      is_complete INTEGER NOT NULL DEFAULT 0,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS local_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL,
      sync_state TEXT NOT NULL DEFAULT 'clean'
    );
    CREATE TABLE IF NOT EXISTS local_auth (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_meta (
      draft_id TEXT PRIMARY KEY NOT NULL,
      owner_user_id TEXT,
      remote_version INTEGER NOT NULL DEFAULT 0,
      sync_state TEXT NOT NULL DEFAULT 'dirty',
      hidden INTEGER NOT NULL DEFAULT 0,
      restore_requested INTEGER NOT NULL DEFAULT 0,
      last_synced_at TEXT
    );
    CREATE TABLE IF NOT EXISTS local_conflicts (
      conflict_id TEXT PRIMARY KEY NOT NULL,
      draft_id TEXT NOT NULL,
      server_version INTEGER NOT NULL,
      server_data TEXT NOT NULL,
      local_data TEXT NOT NULL,
      owner_user_id TEXT,
      created_at TEXT NOT NULL,
      local_merge_pending INTEGER NOT NULL DEFAULT 0,
      export_enabled INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS calendar_entries (
      id TEXT PRIMARY KEY NOT NULL,
      owner_user_id TEXT,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL DEFAULT 'dirty',
      data TEXT NOT NULL
    );
  `);
  const columns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(drafts)');
  if (!columns.some((column) => column.name === 'owner_user_id')) await database.execAsync('ALTER TABLE drafts ADD COLUMN owner_user_id TEXT');
  const profileColumns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(local_profile)');
  if (!profileColumns.some((column) => column.name === 'sync_state')) await database.execAsync("ALTER TABLE local_profile ADD COLUMN sync_state TEXT NOT NULL DEFAULT 'clean'");
  const conflictColumns = await database.getAllAsync<{ name: string }>('PRAGMA table_info(local_conflicts)');
  if (!conflictColumns.some((column) => column.name === 'local_merge_pending')) await database.execAsync('ALTER TABLE local_conflicts ADD COLUMN local_merge_pending INTEGER NOT NULL DEFAULT 0');
  if (!conflictColumns.some((column) => column.name === 'export_enabled')) await database.execAsync('ALTER TABLE local_conflicts ADD COLUMN export_enabled INTEGER NOT NULL DEFAULT 0');
}

export async function getDrafts(database: SQLiteDatabase, ownerUserId?: string): Promise<ReportDraft[]> {
  const cache = getQueryCache(database, draftQueryCaches);
  const key = ownerUserId ?? '__all__';
  return readCached(cache, key, async () => {
    const rows = ownerUserId
      ? await database.getAllAsync<{ data: string }>('SELECT data FROM drafts WHERE owner_user_id=? ORDER BY updated_at DESC', ownerUserId)
      : await database.getAllAsync<{ data: string }>('SELECT data FROM drafts ORDER BY updated_at DESC');
    return rows.map((row) => JSON.parse(row.data) as ReportDraft);
  });
}

export async function getDraft(database: SQLiteDatabase, id: string, ownerUserId?: string): Promise<ReportDraft | null> {
  const row = ownerUserId
    ? await database.getFirstAsync<{ data: string }>('SELECT data FROM drafts WHERE id=? AND owner_user_id=?', id, ownerUserId)
    : await database.getFirstAsync<{ data: string }>('SELECT data FROM drafts WHERE id = ?', id);
  return row ? JSON.parse(row.data) as ReportDraft : null;
}

export async function saveDraft(database: SQLiteDatabase, draft: ReportDraft, options: { markDirty?: boolean; ownerUserId?: string | null } = {}) {
  const updated = { ...draft, updatedAt: new Date().toISOString() };
  await database.runAsync(
    `INSERT INTO drafts (id, owner_user_id, updated_at, trip_end, is_complete, data) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET owner_user_id=COALESCE(excluded.owner_user_id,drafts.owner_user_id),updated_at=excluded.updated_at,trip_end=excluded.trip_end,is_complete=excluded.is_complete,data=excluded.data`,
    updated.id,
    options.ownerUserId ?? null,
    updated.updatedAt,
    updated.tripEnd,
    isComplete(updated) ? 1 : 0,
    JSON.stringify(updated),
  );
  invalidateDraftQueryCache(database);
  if (options.markDirty !== false) {
    await database.runAsync(`INSERT INTO sync_meta (draft_id, sync_state) VALUES (?, 'dirty')
      ON CONFLICT(draft_id) DO UPDATE SET sync_state=CASE WHEN sync_meta.sync_state='conflict' THEN 'conflict' ELSE 'dirty' END`, updated.id);
  }
  return updated;
}

export async function removeDraft(database: SQLiteDatabase, id: string) {
  await database.runAsync('DELETE FROM drafts WHERE id = ?', id);
  invalidateDraftQueryCache(database);
  await database.runAsync('DELETE FROM sync_meta WHERE draft_id = ?', id);
  await database.runAsync('DELETE FROM local_conflicts WHERE draft_id = ?', id);
}

export async function getCalendarEntries(database: SQLiteDatabase, ownerUserId?: string): Promise<CalendarEntry[]> {
  const cache = getQueryCache(database, calendarQueryCaches);
  const key = ownerUserId ?? '__all__';
  return readCached(cache, key, async () => {
    const rows = ownerUserId
      ? await database.getAllAsync<{ data: string }>('SELECT data FROM calendar_entries WHERE owner_user_id=? ORDER BY updated_at DESC', ownerUserId)
      : await database.getAllAsync<{ data: string }>('SELECT data FROM calendar_entries ORDER BY updated_at DESC');
    return rows.map((row) => JSON.parse(row.data) as CalendarEntry);
  });
}

export async function saveCalendarEntry(database: SQLiteDatabase, entry: CalendarEntry, options: { markDirty?: boolean } = {}) {
  const updated = options.markDirty === false ? entry : { ...entry, updatedAt: new Date().toISOString() };
  await database.runAsync(`INSERT INTO calendar_entries (id,owner_user_id,updated_at,sync_state,data) VALUES (?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET owner_user_id=excluded.owner_user_id,updated_at=excluded.updated_at,
    sync_state=excluded.sync_state,data=excluded.data`, updated.id, updated.ownerUserId, updated.updatedAt,
  options.markDirty === false ? 'clean' : 'dirty', JSON.stringify(updated));
  invalidateCalendarQueryCache(database);
  return updated;
}

export async function setCalendarEntrySyncState(database: SQLiteDatabase, id: string, syncState: 'dirty' | 'clean') {
  await database.runAsync('UPDATE calendar_entries SET sync_state=? WHERE id=?', syncState, id);
}

export async function getProfile(database: SQLiteDatabase): Promise<EmployeeProfile> {
  const row = await database.getFirstAsync<{ data: string }>('SELECT data FROM local_profile WHERE id = 1');
  return row ? JSON.parse(row.data) as EmployeeProfile : blankProfile;
}

export async function saveProfile(database: SQLiteDatabase, profile: EmployeeProfile, options: { markDirty?: boolean } = {}) {
  await database.runAsync(`INSERT INTO local_profile (id,data,sync_state) VALUES (1,?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data,sync_state=excluded.sync_state`, JSON.stringify(profile), options.markDirty === false ? 'clean' : 'dirty');
}

export async function isProfileDirty(database: SQLiteDatabase) {
  const row = await database.getFirstAsync<{ sync_state: string }>('SELECT sync_state FROM local_profile WHERE id=1');
  return row?.sync_state === 'dirty';
}

export async function setProfileSyncState(database: SQLiteDatabase, syncState: 'dirty' | 'clean') {
  await database.runAsync('UPDATE local_profile SET sync_state=? WHERE id=1', syncState);
}

export type SessionUser = {
  id: string;
  username: string;
  email: string;
  name: string;
  nip: string;
  position: string;
  role: 'employee' | 'admin';
  emailVerified: boolean;
  active: boolean;
  mustResetPassword: boolean;
};

export type SyncMeta = {
  draftId: string;
  ownerUserId: string | null;
  remoteVersion: number;
  syncState: 'dirty' | 'clean' | 'conflict' | 'hidden';
  hidden: boolean;
  restoreRequested: boolean;
  lastSyncedAt: string | null;
};

export async function cacheSessionUser(database: SQLiteDatabase, user: SessionUser) {
  await database.runAsync('INSERT OR REPLACE INTO local_auth (id,data) VALUES (1,?)', JSON.stringify(user));
  await saveProfile(database, { name: user.name, nip: user.nip, position: user.position }, { markDirty: false });
}

export async function getCachedSessionUser(database: SQLiteDatabase): Promise<SessionUser | null> {
  const row = await database.getFirstAsync<{ data: string }>('SELECT data FROM local_auth WHERE id=1');
  return row ? JSON.parse(row.data) as SessionUser : null;
}

export async function clearCachedSessionUser(database: SQLiteDatabase) {
  await database.runAsync('DELETE FROM local_auth WHERE id=1');
}

export async function claimUnownedDrafts(database: SQLiteDatabase, userId: string) {
  await database.runAsync('UPDATE drafts SET owner_user_id=? WHERE owner_user_id IS NULL', userId);
  await database.runAsync('UPDATE sync_meta SET owner_user_id=? WHERE owner_user_id IS NULL', userId);
  invalidateDraftQueryCache(database);
}

export async function getSyncMetas(database: SQLiteDatabase): Promise<Record<string, SyncMeta>> {
  const rows = await database.getAllAsync<{ draft_id: string; owner_user_id: string | null; remote_version: number; sync_state: SyncMeta['syncState']; hidden: number; restore_requested: number; last_synced_at: string | null }>('SELECT * FROM sync_meta');
  return Object.fromEntries(rows.map((row) => [row.draft_id, {
    draftId: row.draft_id,
    ownerUserId: row.owner_user_id,
    remoteVersion: row.remote_version,
    syncState: row.sync_state,
    hidden: Boolean(row.hidden),
    restoreRequested: Boolean(row.restore_requested),
    lastSyncedAt: row.last_synced_at,
  }]));
}

export async function getSyncMeta(database: SQLiteDatabase, draftId: string): Promise<SyncMeta | null> {
  const row = await database.getFirstAsync<{ draft_id: string; owner_user_id: string | null; remote_version: number; sync_state: SyncMeta['syncState']; hidden: number; restore_requested: number; last_synced_at: string | null }>('SELECT * FROM sync_meta WHERE draft_id=?', draftId);
  return row ? {
    draftId: row.draft_id, ownerUserId: row.owner_user_id, remoteVersion: row.remote_version,
    syncState: row.sync_state, hidden: Boolean(row.hidden), restoreRequested: Boolean(row.restore_requested), lastSyncedAt: row.last_synced_at,
  } : null;
}

export async function setSyncMeta(database: SQLiteDatabase, meta: SyncMeta) {
  await database.runAsync(`INSERT INTO sync_meta (draft_id,owner_user_id,remote_version,sync_state,hidden,restore_requested,last_synced_at)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(draft_id) DO UPDATE SET owner_user_id=excluded.owner_user_id,remote_version=excluded.remote_version,
    sync_state=excluded.sync_state,hidden=excluded.hidden,restore_requested=excluded.restore_requested,last_synced_at=excluded.last_synced_at`,
  meta.draftId, meta.ownerUserId, meta.remoteVersion, meta.syncState, meta.hidden ? 1 : 0, meta.restoreRequested ? 1 : 0, meta.lastSyncedAt);
}

export type LocalConflict = {
  conflictId: string;
  draftId: string;
  serverVersion: number;
  serverData: ReportDraft;
  localData: ReportDraft;
  ownerUserId: string | null;
  createdAt: string;
  localMergePending?: boolean;
  exportEnabled?: boolean;
};

export async function saveLocalConflict(database: SQLiteDatabase, conflict: LocalConflict) {
  await database.runAsync(`INSERT INTO local_conflicts (conflict_id,draft_id,server_version,server_data,local_data,owner_user_id,created_at,local_merge_pending,export_enabled)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(conflict_id) DO UPDATE SET server_version=excluded.server_version,server_data=excluded.server_data,
    local_data=excluded.local_data,owner_user_id=excluded.owner_user_id,created_at=excluded.created_at,local_merge_pending=excluded.local_merge_pending,export_enabled=excluded.export_enabled`,
  conflict.conflictId, conflict.draftId, conflict.serverVersion, JSON.stringify(conflict.serverData), JSON.stringify(conflict.localData), conflict.ownerUserId, conflict.createdAt, conflict.localMergePending ? 1 : 0, conflict.exportEnabled ? 1 : 0);
  await setSyncMeta(database, { draftId: conflict.draftId, ownerUserId: conflict.ownerUserId, remoteVersion: conflict.serverVersion, syncState: 'conflict', hidden: false, restoreRequested: false, lastSyncedAt: null });
}

export async function getLocalConflicts(database: SQLiteDatabase, ownerUserId?: string): Promise<LocalConflict[]> {
  const rows = ownerUserId
    ? await database.getAllAsync<{ conflict_id: string; draft_id: string; server_version: number; server_data: string; local_data: string; owner_user_id: string | null; created_at: string; local_merge_pending: number; export_enabled: number }>('SELECT * FROM local_conflicts WHERE owner_user_id=? ORDER BY created_at DESC', ownerUserId)
    : await database.getAllAsync<{ conflict_id: string; draft_id: string; server_version: number; server_data: string; local_data: string; owner_user_id: string | null; created_at: string; local_merge_pending: number; export_enabled: number }>('SELECT * FROM local_conflicts ORDER BY created_at DESC');
  return rows.map((row) => ({ conflictId: row.conflict_id, draftId: row.draft_id, serverVersion: row.server_version, serverData: JSON.parse(row.server_data), localData: JSON.parse(row.local_data), ownerUserId: row.owner_user_id, createdAt: row.created_at, localMergePending: Boolean(row.local_merge_pending), exportEnabled: Boolean(row.export_enabled) }));
}

export async function removeLocalConflict(database: SQLiteDatabase, conflictId: string) {
  await database.runAsync('DELETE FROM local_conflicts WHERE conflict_id=?', conflictId);
}
