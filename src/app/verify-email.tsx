import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { AuthBackToLogin, AuthButton, AuthFrame, AuthMessage } from '../components/auth';
import { useToast } from '../components/toast';
import { firebaseErrorMessage, useSession } from '../lib/session';

export default function VerifyEmailScreen() {
  const params = useLocalSearchParams<{ oobCode?: string }>();
  const { verifyEmail } = useSession();
  const showToast = useToast();
  const [message, setMessage] = useState('Memverifikasi email…');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const verify = useCallback(async () => {
    if (!params.oobCode) { const message = 'Tautan verifikasi tidak lengkap. Buka tautan dari email SIMPEL-DOK.'; setMessage(message); setError(true); showToast(message, 'error'); return; }
    setBusy(true); setError(false);
    try { const result = await verifyEmail(String(params.oobCode)); setMessage(result.message); showToast('Email berhasil diverifikasi.'); }
    catch (reason) { const message = firebaseErrorMessage(reason); setMessage(message); setError(true); showToast(message, 'error'); }
    finally { setBusy(false); }
  }, [params.oobCode, showToast, verifyEmail]);
  useEffect(() => { const timer = setTimeout(() => { void verify(); }, 0); return () => clearTimeout(timer); }, [verify]);
  return <AuthFrame eyebrow="VERIFIKASI EMAIL" title="Verifikasi alamat email" description="Tautan verifikasi hanya dapat digunakan sekali.">
    <AuthMessage kind={error ? 'error' : 'success'}>{message}</AuthMessage>
    <AuthButton label={busy ? 'Memverifikasi…' : 'Coba verifikasi lagi'} disabled={busy || !params.oobCode} onPress={() => void verify()} secondary />
    <AuthBackToLogin />
  </AuthFrame>;
}
