import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { colors } from '../lib/theme';
import { useState } from 'react';
import { Link } from 'expo-router';
import { StyleSheet } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AuthButton, AuthField, AuthFrame, AuthMessage } from '../components/auth';
import { useToast } from '../components/toast';
import { firebaseErrorMessage, useSession } from '../lib/session';

export default function RegisterScreen() {
  const { register } = useSession();
  const showToast = useToast();
  const [fields, setFields] = useState({ username: '', email: '', name: '', nip: '', position: '', password: '' });
  const [message, setMessage] = useState(''); const [messageKind, setMessageKind] = useState<'error' | 'success'>('error'); const [busy, setBusy] = useState(false);
  const update = (key: keyof typeof fields, value: string) => { setFields((current) => ({ ...current, [key]: value })); setMessage(''); };
  const submit = async () => {
    setMessage('');
    const requiredFields: [keyof typeof fields, string][] = [
      ['username', 'Username unik'], ['email', 'Email pemulihan'], ['name', 'Nama lengkap'],
      ['nip', 'NIP (isi - jika tidak ada)'], ['position', 'Jabatan'], ['password', 'Kata sandi'],
    ];
    const missing = requiredFields.filter(([key]) => !fields[key].trim()).map(([, label]) => label);
    if (missing.length) {
      setMessageKind('error');
      const message = `Semua isian wajib diisi. Lengkapi: ${missing.join(', ')}.`;
      setMessage(message);
      showToast(message, 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await register(fields);
      setMessageKind('success');
      setMessage(result.message);
      showToast('Pendaftaran berhasil. Verifikasi email sebelum masuk.');
    } catch (reason) { const message = firebaseErrorMessage(reason); setMessageKind('error'); setMessage(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  };
  return <AuthFrame eyebrow="PENDAFTARAN PEGAWAI" title="Buat akun SIMPEL-DOK" description="Semua kolom wajib diisi. Isi - pada NIP jika tidak tersedia. Email perlu diverifikasi dan akun menunggu aktivasi admin kantor.">
    {message ? <AuthMessage kind={messageKind}>{message}</AuthMessage> : null}
    <AuthField label="Username unik" requiredIndicator placeholder="contoh: nama.pegawai" value={fields.username} onChangeText={(value) => update('username', value)} autoComplete="username" />
    <AuthField label="Email pemulihan" requiredIndicator placeholder="nama@kantor.go.id" value={fields.email} onChangeText={(value) => update('email', value)} keyboardType="email-address" autoComplete="email" />
    <AuthField label="Nama lengkap" requiredIndicator placeholder="Nama pegawai" value={fields.name} onChangeText={(value) => update('name', value)} autoComplete="name" />
    <AuthField label="NIP" requiredIndicator placeholder="NIP atau -" value={fields.nip} onChangeText={(value) => update('nip', value)} />
    <AuthField label="Jabatan" requiredIndicator placeholder="Jabatan pegawai" value={fields.position} onChangeText={(value) => update('position', value)} />
    <AuthField label="Kata sandi" requiredIndicator placeholder="Minimal 12 karakter" value={fields.password} onChangeText={(value) => update('password', value)} secureTextEntry autoComplete="new-password" />
    <AuthButton label={busy ? 'Membuat akun…' : 'Daftar'} disabled={busy} onPress={() => void submit()} />
    <Link href="/login" asChild><Pressable style={styles.back}><Text style={styles.link}>Sudah punya akun? Masuk</Text></Pressable></Link>
  </AuthFrame>;
}

const styles = StyleSheet.create({ link: { color: colors.blue, fontSize: 12, fontWeight: '500' }, localLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: -7, marginBottom: 12 }, back: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingTop: 8 } });
