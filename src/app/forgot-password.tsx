import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors } from '../lib/theme';
import { useState } from 'react';
import { Link } from 'expo-router';

import { AppText as Text } from '../components/app-text';
import { AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { useToast } from '../components/toast';
import { firebaseErrorMessage, useSession } from '../lib/session';

export default function ForgotPasswordScreen() {
  const { requestPasswordReset } = useSession();
  const showToast = useToast();
  const [email, setEmail] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!email.trim()) { setMessage('Masukkan email pemulihan terlebih dahulu.'); setError(true); return; }
    setBusy(true); setError(false);
    try { const result = await requestPasswordReset(email); setMessage(result.message); showToast('Permintaan reset kata sandi berhasil dikirim.'); }
    catch (reason) { const message = firebaseErrorMessage(reason); setMessage(message); setError(true); showToast(message, 'error'); }
    finally { setBusy(false); }
  };
  return <AuthFrame eyebrow="PEMULIHAN AKUN" title="Atur ulang kata sandi" description="Tautan reset hanya dikirim ke email pemulihan yang sudah diverifikasi.">
    {message ? <AuthMessage kind={error ? 'error' : 'success'}>{message}</AuthMessage> : null}
    <AuthField label="Email pemulihan" placeholder="nama@kantor.go.id" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" />
    <AuthButton label={busy ? 'Mengirim…' : 'Kirim tautan reset'} disabled={busy} onPress={() => void submit()} />
    <Link href="/login" asChild><Pressable style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingTop: 8 }}><Text style={{ color: colors.accent, fontSize: 12, fontWeight: '500' }}>← Kembali ke masuk</Text></Pressable></Link>
  </AuthFrame>;
}
