import { colors } from '../lib/theme';
import { useState } from 'react';
import { Link, useLocalSearchParams } from 'expo-router';
import { Pressable } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { ApiError } from '../lib/remote/api';
import { useSession } from '../lib/session';

export default function ResetPasswordScreen() {
  const { oobCode } = useLocalSearchParams<{ oobCode?: string }>(); const { resetPassword } = useSession();
  const [password, setPassword] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setError(false);
    try { const result = await resetPassword(String(oobCode || ''), password); setMessage(result.message); }
    catch (reason) { setMessage(reason instanceof ApiError ? reason.message : 'Kata sandi belum berhasil diubah.'); setError(true); }
    finally { setBusy(false); }
  };
  return <AuthFrame eyebrow="PEMULIHAN AKUN" title="Buat kata sandi baru" description="Kata sandi minimal 12 karakter.">
    {message ? <AuthMessage kind={error ? 'error' : 'success'}>{message}</AuthMessage> : null}
    <AuthField label="Kata sandi baru" placeholder="Minimal 12 karakter" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
    <AuthButton label={busy ? 'Menyimpan…' : 'Simpan kata sandi'} disabled={busy || !password || !oobCode} onPress={() => void submit()} />
    <Link href="/login" asChild><Pressable style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingTop: 8 }}><Text style={{ color: colors.accent, fontSize: 12, fontWeight: '500' }}>← Kembali ke masuk</Text></Pressable></Link>
  </AuthFrame>;
}
