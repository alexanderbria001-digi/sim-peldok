import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { AuthBackToLogin, AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { useToast } from '../components/toast';
import { firebaseErrorMessage, useSession } from '../lib/session';

export default function ResetPasswordScreen() {
  const { oobCode } = useLocalSearchParams<{ oobCode?: string }>(); const { resetPassword } = useSession();
  const showToast = useToast();
  const [password, setPassword] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!String(oobCode || '').trim() || !password) { setMessage('Tautan reset dan kata sandi baru perlu tersedia sebelum disimpan.'); setError(true); return; }
    setBusy(true); setError(false);
    try { const result = await resetPassword(String(oobCode || ''), password); setMessage(result.message); showToast('Kata sandi berhasil diperbarui.'); }
    catch (reason) { const message = firebaseErrorMessage(reason); setMessage(message); setError(true); showToast(message, 'error'); }
    finally { setBusy(false); }
  };
  return <AuthFrame eyebrow="PEMULIHAN AKUN" title="Buat kata sandi baru" description="Kata sandi minimal 12 karakter.">
    {message ? <AuthMessage kind={error ? 'error' : 'success'}>{message}</AuthMessage> : null}
    <AuthField label="Kata sandi baru" placeholder="Minimal 12 karakter" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
    <AuthButton label={busy ? 'Menyimpan…' : 'Simpan kata sandi'} disabled={busy} onPress={() => void submit()} />
    <AuthBackToLogin />
  </AuthFrame>;
}
