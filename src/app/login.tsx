import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors } from '../lib/theme';
import { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { useToast } from '../components/toast';
import { firebaseErrorMessage, useSession } from '../lib/session';

export default function LoginScreen() {
  const { login, resendVerification } = useSession();
  const router = useRouter();
  const showToast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [resendNotice, setResendNotice] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(''); setResendNotice(''); setNeedsVerification(false);
    if (!email.trim() || !password) {
      setError('Isi email dan kata sandi untuk masuk.');
      return;
    }
    setBusy(true);
    try { await login(email.trim(), password); showToast('Berhasil masuk ke SIMPEL-DOK.'); router.replace('/documents'); }
    catch (reason) {
      const message = firebaseErrorMessage(reason);
      setError(message);
      showToast(message, 'error');
      setNeedsVerification((reason as { code?: string })?.code === 'auth/email_not_verified');
    }
    finally { setBusy(false); }
  };

  const resend = async () => {
    setBusy(true); setResendNotice('');
    try {
      const result = await resendVerification(email.trim());
      setResendNotice('');
      showToast(result.message);
    } catch (reason) { const message = firebaseErrorMessage(reason); setResendNotice(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  };

  return <AuthFrame eyebrow="RUANG KERJA PEGAWAI" title="Masuk ke SIMPEL-DOK" description="Gunakan email terdaftar dan kata sandi akun kantor Anda.">
    {error ? <AuthMessage kind="error">{error}</AuthMessage> : null}
    {needsVerification ? <Pressable style={styles.resend} disabled={busy} onPress={() => void resend()}><Text style={styles.link}>{busy ? 'Mengirim tautan…' : 'Kirim ulang verifikasi email'}</Text></Pressable> : null}
    {resendNotice ? <AuthMessage kind="info">{resendNotice}</AuthMessage> : null}
    <AuthField label="Email" placeholder="Contoh: nama@gmail.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" returnKeyType="next" />
    <AuthField label="Kata sandi" placeholder="Masukkan kata sandi" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={() => void submit()} />
    <Link href="/forgot-password" asChild><Pressable style={styles.linkRow}><Text style={styles.link}>Lupa kata sandi?</Text></Pressable></Link>
    <AuthButton label={busy ? 'Memeriksa akun…' : 'Masuk'} disabled={busy} onPress={() => void submit()} />
    <View style={styles.registerRow}><Text style={styles.registerText}>Belum punya akun? </Text><Link href="/register" asChild><Pressable><Text style={styles.link}>Daftar sendiri</Text></Pressable></Link></View>
  </AuthFrame>;
}

const styles = StyleSheet.create({ linkRow: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end', marginTop: -4 }, resend: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, link: { color: colors.blue, fontSize: 12, fontWeight: '500' }, registerRow: { minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 12 }, registerText: { color: colors.mutedSoft, fontSize: 12 } });
