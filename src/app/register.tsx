import { colors } from '../lib/theme';
import { useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { firebaseErrorMessage, useSession } from '../lib/session';

export default function RegisterScreen() {
  const { register } = useSession();
  const [fields, setFields] = useState({ username: '', email: '', name: '', nip: '-', position: '', password: '' });
  const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const update = (key: keyof typeof fields, value: string) => setFields((current) => ({ ...current, [key]: value }));
  const submit = async () => {
    setBusy(true); setMessage('');
    try {
      const result = await register(fields);
      setMessage(result.message);
    } catch (reason) { setMessage(firebaseErrorMessage(reason)); }
    finally { setBusy(false); }
  };
  return <AuthFrame eyebrow="PENDAFTARAN PEGAWAI" title="Buat akun SIMPEL" description="Email perlu diverifikasi dan akun menunggu aktivasi admin kantor.">
    {message ? <AuthMessage kind="info">{message}</AuthMessage> : null}
    <AuthField label="Username unik" placeholder="contoh: nama.pegawai" value={fields.username} onChangeText={(value) => update('username', value)} autoComplete="username" />
    <AuthField label="Email pemulihan" placeholder="nama@kantor.go.id" value={fields.email} onChangeText={(value) => update('email', value)} keyboardType="email-address" autoComplete="email" />
    <AuthField label="Nama lengkap" placeholder="Nama pegawai" value={fields.name} onChangeText={(value) => update('name', value)} autoComplete="name" />
    <AuthField label="NIP" placeholder="NIP atau -" value={fields.nip} onChangeText={(value) => update('nip', value)} />
    <AuthField label="Jabatan" placeholder="Jabatan pegawai" value={fields.position} onChangeText={(value) => update('position', value)} />
    <AuthField label="Kata sandi" placeholder="Minimal 12 karakter" value={fields.password} onChangeText={(value) => update('password', value)} secureTextEntry autoComplete="new-password" />
    <AuthButton label={busy ? 'Membuat akun…' : 'Daftar'} disabled={busy} onPress={() => void submit()} />
    <Link href="/login" asChild><Pressable style={styles.back}><Text style={styles.link}>Sudah punya akun? Masuk</Text></Pressable></Link>
  </AuthFrame>;
}

const styles = StyleSheet.create({ link: { color: colors.blue, fontSize: 12, fontWeight: '500' }, localLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: -7, marginBottom: 12 }, back: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingTop: 8 } });
