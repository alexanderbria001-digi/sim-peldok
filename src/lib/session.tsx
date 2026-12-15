import { applyActionCode, checkActionCode, confirmPasswordReset, createUserWithEmailAndPassword, onAuthStateChanged, reload, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile as updateFirebaseProfile, type User } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { cacheSessionUser, claimUnownedDrafts, clearCachedSessionUser, getCachedSessionUser, saveProfile, type SessionUser } from './local/sqlite';
import { createSelfAccount, firebaseErrorMessage, mapUser, readUserRecord, updateEmailVerified, updateUserProfile, type UserRegistration } from './cloud';
import { auth, db, emailActionUrl, firebaseConfigured } from './firebase';
import type { EmployeeProfile } from './report';

type AuthResult = { message: string };
type SessionContextValue = {
  user: SessionUser | null;
  ready: boolean;
  offline: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: UserRegistration) => Promise<AuthResult>;
  resendVerification: (identity: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  verifyEmail: (oobCode: string) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  resetPassword: (oobCode: string, password: string) => Promise<AuthResult>;
  updateProfile: (profile: EmployeeProfile) => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function withCode(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

async function readCurrentUser(firebaseUser: User) {
  await reload(firebaseUser);
  if (!firebaseUser.emailVerified) throw withCode('auth/email_not_verified', 'Verifikasi email terlebih dahulu.');
  let record = await readUserRecord(firebaseUser.uid);
  if (!record) throw new Error('Profil akun SIMPEL-DOK tidak ditemukan. Hubungi admin kantor.');
  const canActivateAfterVerification = record.role === 'employee' && !record.active && record.admin_disabled !== true;
  if (!record.email_verified_at || canActivateAfterVerification) {
    await firebaseUser.getIdToken(true);
    try {
      await updateEmailVerified(firebaseUser.uid, true);
      const refreshedRecord = await readUserRecord(firebaseUser.uid);
      if (!refreshedRecord) throw new Error('Profil akun SIMPEL-DOK tidak ditemukan. Hubungi admin kantor.');
      record = refreshedRecord;
    } catch (error) {
      const code = String((error as { code?: string })?.code ?? '');
      if (canActivateAfterVerification && (code === 'permission-denied' || code === 'firestore/permission-denied')) {
        const refreshedRecord = await readUserRecord(firebaseUser.uid);
        if (refreshedRecord?.active && refreshedRecord.email_verified_at) record = refreshedRecord;
        else throw withCode('auth/account-inactive', 'Akun sedang dinonaktifkan admin kantor. Hubungi admin jika Anda memerlukan akses kembali.');
      } else {
        throw error;
      }
    }
  }
  if (!record.active) throw withCode('auth/account-inactive', 'Akun sedang dinonaktifkan admin kantor. Hubungi admin jika Anda memerlukan akses kembali.');
  if (record.must_reset_password) {
    await updateDoc(doc(db, 'users', firebaseUser.uid), { must_reset_password: false, updated_at: new Date().toISOString() });
    record.must_reset_password = false;
  }
  return mapUser(firebaseUser.uid, record, true);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const database = useSQLiteContext();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);

  const adoptUser = useCallback(async (nextUser: SessionUser | null) => {
    if (nextUser) {
      await claimUnownedDrafts(database, nextUser.id);
      await cacheSessionUser(database, nextUser);
      setOffline(false);
      setUser(nextUser);
    } else {
      setUser(null);
      setOffline(false);
      try {
        await clearCachedSessionUser(database);
      } catch (error) {
        console.warn('Gagal membersihkan cache sesi lokal setelah keluar.', error);
      }
    }
  }, [database]);

  const refreshUser = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      await adoptUser(null);
      return;
    }
    try {
      await reload(current);
      const nextUser = await readCurrentUser(current);
      await adoptUser(nextUser);
    } catch (error) {
      const cached = await getCachedSessionUser(database);
      const code = String((error as { code?: string })?.code ?? '');
      if (code === 'auth/email_not_verified' || code === 'auth/account-inactive' || code === 'permission-denied') {
        await adoptUser(null);
      } else if (cached) {
        setUser(cached);
        await claimUnownedDrafts(database, cached.id);
        setOffline(true);
      } else {
        setUser(null);
        setOffline(true);
      }
    }
  }, [adoptUser, database]);

  useEffect(() => {
    if (!firebaseConfigured) {
      void getCachedSessionUser(database).then((cached) => {
        setUser(null);
        setOffline(Boolean(cached));
        setReady(true);
      });
      return undefined;
    }
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!firebaseUser) {
        void adoptUser(null).finally(() => setReady(true));
        return;
      }
      void readCurrentUser(firebaseUser)
        .then(adoptUser)
        .catch(async (error) => {
          const code = String((error as { code?: string })?.code ?? '');
          if (code === 'auth/email_not_verified' || code === 'auth/account-inactive' || code === 'permission-denied') {
            await adoptUser(null);
          } else {
            const cached = await getCachedSessionUser(database);
            setUser(cached);
            setOffline(true);
          }
        })
        .catch((error) => {
          setUser(null);
          setOffline(true);
          console.warn('Gagal memulihkan sesi SIMPEL-DOK.', error);
        })
        .finally(() => setReady(true));
    });
    return unsubscribe;
  }, [adoptUser, database]);

  const login = useCallback(async (email: string, password: string) => {
    if (!firebaseConfigured) throw new Error('Konfigurasi Firebase belum lengkap. Periksa environment lokal.');
    const credential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    try {
      const nextUser = await readCurrentUser(credential.user);
      await adoptUser(nextUser);
    } catch (error) {
      if (String((error as { code?: string })?.code ?? '') !== 'auth/email_not_verified') await signOut(auth);
      throw error;
    }
  }, [adoptUser]);

  const register = useCallback(async (input: UserRegistration) => {
    if (!firebaseConfigured) throw new Error('Konfigurasi Firebase belum lengkap. Periksa environment lokal.');
    const missingFields = [
      ['username', input.username], ['email', input.email], ['nama lengkap', input.name],
      ['NIP (isi - jika tidak ada)', input.nip], ['jabatan', input.position], ['kata sandi', input.password],
    ].filter(([, value]) => !String(value).trim()).map(([label]) => label);
    if (missingFields.length) throw new Error(`Semua isian wajib diisi. Lengkapi: ${missingFields.join(', ')}.`);
    if (input.password.length < 12) throw new Error('Kata sandi harus memiliki minimal 12 karakter.');
    const credential = await createUserWithEmailAndPassword(auth, input.email.trim().toLowerCase(), input.password);
    let profileSaved = false;
    try {
      await createSelfAccount(credential.user, input);
      profileSaved = true;
      if (emailActionUrl) await sendEmailVerification(credential.user, { url: emailActionUrl, handleCodeInApp: false });
      else await sendEmailVerification(credential.user);
    } catch (error) {
      if (!profileSaved) {
        try { await (await import('firebase/auth')).deleteUser(credential.user); } catch { /* Leave the created account available for support recovery if Firestore was unreachable. */ }
      }
      throw error;
    } finally {
      await signOut(auth);
    }
    return { message: 'Akun dibuat. Verifikasi email, lalu masuk. Akun akan aktif otomatis setelah email terverifikasi.' };
  }, []);

  const resendVerification = useCallback(async (identity: string) => {
    const current = auth.currentUser;
    if (!current || current.email?.toLowerCase() !== identity.trim().toLowerCase()) {
      throw withCode('auth/requires-recent-login', 'Masukkan email akun dan kata sandi untuk meminta verifikasi kembali.');
    }
    if (emailActionUrl) await sendEmailVerification(current, { url: emailActionUrl, handleCodeInApp: false });
    else await sendEmailVerification(current);
    return { message: 'Tautan verifikasi baru dikirim ke email pemulihan.' };
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const verifyEmail = useCallback(async (oobCode: string) => {
    if (!oobCode) throw new Error('Kode verifikasi tidak ditemukan pada tautan.');
    const action = await checkActionCode(auth, oobCode);
    await applyActionCode(auth, oobCode);
    const current = auth.currentUser;
    if (current && current.email?.toLowerCase() === action.data.email?.toLowerCase()) {
      await reload(current);
      if (current.emailVerified) {
        await current.getIdToken(true);
        try {
          await updateEmailVerified(current.uid, true);
        } catch (error) {
          const code = String((error as { code?: string })?.code ?? '');
          const record = await readUserRecord(current.uid).catch(() => null);
          if (!record?.active && (code === 'permission-denied' || code === 'firestore/permission-denied')) {
            return { message: 'Email berhasil diverifikasi, tetapi akun sedang dinonaktifkan admin kantor. Hubungi admin jika Anda memerlukan akses kembali.' };
          }
          throw error;
        }
      }
    }
    return { message: 'Email berhasil diverifikasi. Silakan masuk menggunakan email dan kata sandi Anda.' };
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const normalized = email.trim().toLowerCase();
    if (emailActionUrl) await sendPasswordResetEmail(auth, normalized, { url: emailActionUrl, handleCodeInApp: false });
    else await sendPasswordResetEmail(auth, normalized);
    return { message: 'Jika email tersebut terdaftar, tautan untuk mengatur ulang kata sandi sudah dikirim.' };
  }, []);

  const resetPassword = useCallback(async (oobCode: string, password: string) => {
    if (!oobCode) throw new Error('Kode reset tidak ditemukan pada tautan.');
    if (password.length < 12) throw new Error('Kata sandi harus memiliki minimal 12 karakter.');
    await confirmPasswordReset(auth, oobCode, password);
    return { message: 'Kata sandi berhasil diubah. Silakan masuk kembali.' };
  }, []);

  const updateProfile = useCallback(async (profile: EmployeeProfile) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Masuk kembali untuk memperbarui profil akun.');
    await updateUserProfile(current.uid, profile, user ?? mapUser(current.uid, {}, current.emailVerified));
    await updateFirebaseProfile(current, { displayName: profile.name.trim() });
    const record = await readUserRecord(current.uid);
    if (record) await adoptUser(mapUser(current.uid, record, current.emailVerified));
    await saveProfile(database, profile, { markDirty: false });
  }, [adoptUser, database, user]);

  const value = useMemo(() => ({
    user, ready, offline, login, register, resendVerification, logout, refreshUser,
    verifyEmail, requestPasswordReset, resetPassword, updateProfile,
  }), [user, ready, offline, login, register, resendVerification, logout, refreshUser, verifyEmail, requestPasswordReset, resetPassword, updateProfile]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession harus digunakan di dalam SessionProvider.');
  return context;
}

export { firebaseErrorMessage };
