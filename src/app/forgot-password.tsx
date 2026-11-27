import { colors } from '../lib/theme';
import { useState } from 'react';
import { Link } from 'expo-router';
import { Pressable } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { ApiError } from '../lib/remote/api';
import { useSession } from '../lib/session';

export default function ForgotPasswordScreen() {
  const { requestPasswordReset } = useSession();
  const [email, setEmail] = useState(''); const [message, setMessage] = useState(''); const [developmentLink, setDevelopmentLink] = useState(''); const [error, setError] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setError(false); setDevelopmentLink('');
    try { const result = await requestPasswordReset(email); setMessage(result.message); setDevelopmentLink(result.developmentLink || ''); }
    catch (reason) { setMessage(reason instanceof ApiError ? reason.message : 'Permintaan belum berhasil.'); setError(true); }
    finally { setBusy(false); }
  };
  return <AuthFrame eyebrow="PEMULIHAN AKUN" title="Atur ulang kata sandi" description="Tautan reset hanya dikirim ke email pemulihan yang sudah diverifikasi.">
    {message ? <AuthMessage kind={error ? 'error' : 'success'}>{message}</AuthMessage> : null}
    {developmentLink ? <><AuthMessage kind="info">Mode lokal: tautan reset siap dibuka.</AuthMessage><Link href={{ pathname: '/reset-password', params: { oobCode: new URL(developmentLink).searchParams.get('oobCode') || '' } }} asChild><Pressable style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: -7, marginBottom: 12 }}><Text style={{ color: colors.accent, fontWeight: '500', fontSize: 12 }}>Atur kata sandi lokal</Text></Pressable></Link></> : null}
    <AuthField label="Email pemulihan" placeholder="nama@kantor.go.id" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" />
    <AuthButton label={busy ? 'Mengirim…' : 'Kirim tautan reset'} disabled={busy || !email.trim()} onPress={() => void submit()} />
    <Link href="/login" asChild><Pressable style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingTop: 8 }}><Text style={{ color: colors.accent, fontSize: 12, fontWeight: '500' }}>← Kembali ke masuk</Text></Pressable></Link>
  </AuthFrame>;
}
