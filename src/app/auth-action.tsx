import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { Link, Redirect, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { AppText as Text } from '../components/app-text';
import { AuthFrame, AuthMessage } from '../components/auth';
import { colors } from '../lib/theme';

export default function FirebaseEmailActionScreen() {
  const params = useLocalSearchParams<{ mode?: string; oobCode?: string }>();
  const mode = String(params.mode ?? '');
  const oobCode = String(params.oobCode ?? '');
  if (oobCode && mode === 'verifyEmail') return <Redirect href={{ pathname: '/verify-email', params: { oobCode } }} />;
  if (oobCode && mode === 'resetPassword') return <Redirect href={{ pathname: '/reset-password', params: { oobCode } }} />;
  return <AuthFrame eyebrow="TAUTAN EMAIL" title="Tautan tidak dikenali" description="Buka tautan terbaru dari email SIMPEL-DOK atau minta admin mengirim ulang.">
    <AuthMessage kind="error">Tindakan email ini tidak memiliki kode atau jenis tindakan yang didukung.</AuthMessage>
    <Link href="/login" asChild><Pressable style={styles.back}><Text style={styles.text}>Kembali ke masuk</Text></Pressable></Link>
  </AuthFrame>;
}

const styles = StyleSheet.create({ back: { minHeight: 44, justifyContent: 'center', alignItems: 'center' }, text: { color: colors.blue, fontSize: 13, fontWeight: '500' } });
