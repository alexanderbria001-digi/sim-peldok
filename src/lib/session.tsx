import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { ApiError, apiRequest } from './remote/api';
import { cacheSessionUser, claimUnownedDrafts, clearCachedSessionUser, getCachedSessionUser, type SessionUser } from './local/sqlite';

const TOKEN_KEY = 'simpel.session.v1';

async function readToken(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  const secureStore = await import('expo-secure-store');
  return secureStore.getItemAsync(TOKEN_KEY);
}

async function writeToken(token: string | null) {
  if (Platform.OS === 'web') return;
  const secureStore = await import('expo-secure-store');
  if (token) await secureStore.setItemAsync(TOKEN_KEY, token);
  else await secureStore.deleteItemAsync(TOKEN_KEY);
}

type AuthResult = { message: string; developmentLink?: string };
type LoginResult = { user: SessionUser; accessToken?: string };
type UserResult = { user: SessionUser };

type SessionContextValue = {
  user: SessionUser | null;
  token: string | null;
  ready: boolean;
  offline: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (input: { username: string; email: string; password: string; name: string; nip: string; position: string }) => Promise<AuthResult>;
  resendVerification: (identity: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  verifyEmail: (oobCode: string) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  resetPassword: (oobCode: string, password: string) => Promise<AuthResult>;
  updateProfile: (profile: { name: string; nip: string; position: string }) => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const database = useSQLiteContext();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);

  const adoptUser = useCallback(async (nextUser: SessionUser | null) => {
    setUser(nextUser);
    if (nextUser) {
      await claimUnownedDrafts(database, nextUser.id);
      await cacheSessionUser(database, nextUser);
      setOffline(false);
    } else {
      await clearCachedSessionUser(database);
      setOffline(false);
    }
  }, [database]);

  const refreshUser = useCallback(async () => {
    const storedToken = token ?? await readToken();
    if (storedToken && !token) setToken(storedToken);
    try {
      const result = await apiRequest<UserResult>('/api/auth/me', { token: storedToken });
      await adoptUser(result.user);
    } catch (error) {
      const cached = await getCachedSessionUser(database);
      if (error instanceof ApiError && error.status === 401) {
        await writeToken(null);
        setToken(null);
        await adoptUser(null);
      } else if (cached && (storedToken || Platform.OS === 'web')) {
        await claimUnownedDrafts(database, cached.id);
        setUser(cached);
        setOffline(true);
      } else {
        setUser(null);
        setOffline(error instanceof ApiError && error.code === 'network_error');
      }
    }
  }, [adoptUser, database, token]);

  useEffect(() => {
    const timer = setTimeout(() => { void refreshUser().finally(() => setReady(true)); }, 0);
    return () => clearTimeout(timer);
  }, [refreshUser]);

  const login = useCallback(async (username: string, password: string) => {
    const result = await apiRequest<LoginResult>('/api/auth/login', { method: 'POST', body: { username, password } });
    await writeToken(result.accessToken ?? null);
    setToken(result.accessToken ?? null);
    await adoptUser(result.user);
  }, [adoptUser]);

  const register = useCallback((input: { username: string; email: string; password: string; name: string; nip: string; position: string }) =>
    apiRequest<AuthResult>('/api/auth/register', { method: 'POST', body: input }), []);

  const resendVerification = useCallback((identity: string) =>
    apiRequest<AuthResult>('/api/auth/resend-verification', { method: 'POST', body: { identity } }), []);

  const logout = useCallback(async () => {
    try { await apiRequest('/api/auth/logout', { method: 'POST', token }); } catch { /* Local sign-out must work offline. */ }
    await writeToken(null);
    setToken(null);
    await adoptUser(null);
  }, [adoptUser, token]);

  const verifyEmail = useCallback((oobCode: string) =>
    apiRequest<AuthResult>('/api/auth/verify-email', { method: 'POST', body: { oobCode } }), []);

  const requestPasswordReset = useCallback((email: string) =>
    apiRequest<AuthResult>('/api/auth/forgot-password', { method: 'POST', body: { email } }), []);

  const resetPassword = useCallback((oobCode: string, password: string) =>
    apiRequest<AuthResult>('/api/auth/reset-password', { method: 'POST', body: { oobCode, password } }), []);

  const updateProfile = useCallback(async (profile: { name: string; nip: string; position: string }) => {
    const result = await apiRequest<UserResult>('/api/auth/profile', { method: 'POST', token, body: profile });
    await adoptUser(result.user);
  }, [adoptUser, token]);

  const value = useMemo(() => ({ user, token, ready, offline, login, register, resendVerification, logout, refreshUser, verifyEmail, requestPasswordReset, resetPassword, updateProfile }),
    [user, token, ready, offline, login, register, resendVerification, logout, refreshUser, verifyEmail, requestPasswordReset, resetPassword, updateProfile]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession harus digunakan di dalam SessionProvider.');
  return context;
}
