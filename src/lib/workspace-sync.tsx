import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useToast } from '../components/toast';
import { firebaseErrorMessage } from './cloud';
import { useSession } from './session';
import { synchronizeCalendarEntries, synchronizeDrafts } from './sync';

type SyncNotice = { message: string; tone: 'success' | 'info' | 'error' };
type WorkspaceSync = {
  synchronize: (options?: { silent?: boolean }) => Promise<SyncNotice>;
  syncing: boolean;
  startupSettled: boolean;
  revision: number;
  statusMessage: string;
};

const WorkspaceSyncContext = createContext<WorkspaceSync | null>(null);

export function WorkspaceSyncProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  return <AccountSync key={user?.id ?? 'signed-out'}>{children}</AccountSync>;
}

function AccountSync({ children }: { children: ReactNode }) {
  const database = useSQLiteContext();
  const { user, ready, offline } = useSession();
  const showToast = useToast();
  const started = useRef(false);
  const pending = useRef<Promise<SyncNotice> | null>(null);
  const [manualSyncing, setManualSyncing] = useState(false);
  const [startupSettled, setStartupSettled] = useState(false);
  const syncing = manualSyncing || Boolean(ready && user && !offline && !startupSettled);
  const [revision, setRevision] = useState(0);
  const [statusMessage, setStatusMessage] = useState('Menampilkan data perangkat');

  const runSync = useCallback(() => {
    if (pending.current) return pending.current;
    if (!user) return Promise.resolve<SyncNotice>({ message: 'Masuk untuk menyinkronkan data.', tone: 'info' });
    const run = async (): Promise<SyncNotice> => {
      try {
        const { conflicts } = await synchronizeDrafts(database, user);
        await synchronizeCalendarEntries(database, user);
        const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        setStatusMessage(conflicts ? `${conflicts} konflik perlu ditinjau` : `Sinkron terakhir pukul ${time}`);
        return conflicts
          ? { message: `Sinkronisasi selesai. ${conflicts} konflik perlu ditinjau.`, tone: 'info' }
          : { message: 'Draft dan kalender berhasil disinkronkan.', tone: 'success' };
      } catch (error) {
        setStatusMessage('Sinkronisasi belum selesai');
        return { message: firebaseErrorMessage(error), tone: 'error' };
      } finally {
        pending.current = null;
        setRevision((value) => value + 1);
      }
    };
    pending.current = run();
    return pending.current;
  }, [database, user]);

  useEffect(() => {
    if (!ready || !user || started.current) return;
    started.current = true;
    const startup = offline ? Promise.resolve() : runSync();
    void startup.then(() => setStartupSettled(true));
  }, [ready, user, offline, runSync]);

  const synchronize = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    setManualSyncing(true);
    try {
      const notice = await runSync();
      if (!silent) showToast(notice.message, notice.tone);
      return notice;
    } finally {
      setManualSyncing(false);
    }
  }, [runSync, showToast]);

  return <WorkspaceSyncContext.Provider value={{ synchronize, syncing, revision, startupSettled, statusMessage }}>
    {children}
  </WorkspaceSyncContext.Provider>;
}

export function useWorkspaceSync() {
  const value = useContext(WorkspaceSyncContext);
  if (!value) throw new Error('WorkspaceSyncProvider belum tersedia.');
  return value;
}

export function useWorkspaceFocusEffect(readLocal: (revision: number) => void | (() => void)) {
  const { revision } = useWorkspaceSync();
  useFocusEffect(useCallback(() => readLocal(revision), [readLocal, revision]));
}
