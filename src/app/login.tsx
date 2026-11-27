import { colors } from '../lib/theme';
import { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { ApiError } from '../lib/remote/api';
import { useSession } from '../lib/session';

export default function LoginScreen() {
  const { login, resendVerification } = useSession();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [resendNotice, setResendNotice] = useState('');
  const [developmentLink, setDevelopmentLink] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true); setError(''); setResendNotice(''); setDevelopmentLink(''); setNeedsVerification(false);
    try { await login(username.trim(), password); router.replace('/'); }
    catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Tidak dapat masuk. Coba lagi.');
      setNeedsVerification(reason instanceof ApiError && reason.code === 'email_not_verified');
    }
    finally { setBusy(false); }
  };

  const resend = async () => {
    setBusy(true); setResendNotice(''); setDevelopmentLink('');
    try {
      const result = await resendVerification(username.trim());
      setResendNotice(result.message); setDevelopmentLink(result.developmentLink || '');
    } catch (reason) { setResendNotice(reason instanceof ApiError ? reason.message : 'Tautan verifikasi belum berhasil dikirim.'); }
    finally { setBusy(false); }
  };

  return <AuthFrame eyebrow="RUANG KERJA PEGAWAI" title="Masuk ke SIMPEL" description="Gunakan username dan kata sandi akun kantor Anda.">
    {error ? <AuthMessage kind="error">{error}</AuthMessage> : null}
    {needsVerification ? <Pressable style={styles.resend} disabled={busy} onPress={() => void resend()}><Text style={styles.link}>{busy ? 'Mengirim tautan…' : 'Kirim ulang verifikasi email'}</Text></Pressable> : null}
    {resendNotice ? <AuthMessage kind="info">{resendNotice}</AuthMessage> : null}
    {developmentLink ? <Pressable style={styles.resend} onPress={() => router.push({ pathname: '/verify-email', params: { oobCode: new URL(developmentLink).searchParams.get('oobCode') || '' } })}><Text style={styles.link}>Buka verifikasi lokal</Text></Pressable> : null}
    <AuthField label="Username atau email" placeholder="Username kantor" value={username} onChangeText={setUsername} autoComplete="username" returnKeyType="next" />
    <AuthField label="Kata sandi" placeholder="Masukkan kata sandi" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={() => void submit()} />
    <Link href="/forgot-password" asChild><Pressable style={styles.linkRow}><Text style={styles.link}>Lupa kata sandi?</Text></Pressable></Link>
    <AuthButton label={busy ? 'Memeriksa akun…' : 'Masuk'} disabled={busy || !username.trim() || !password} onPress={() => void submit()} />
    <View style={styles.registerRow}><Text style={styles.registerText}>Belum punya akun? </Text><Link href="/register" asChild><Pressable><Text style={styles.link}>Daftar sendiri</Text></Pressable></Link></View>
  </AuthFrame>;
}

const styles = StyleSheet.create({ linkRow: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end', marginTop: -4 }, resend: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, link: { color: colors.blue, fontSize: 12, fontWeight: '500' }, registerRow: { minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 12 }, registerText: { color: colors.mutedSoft, fontSize: 12 } });
