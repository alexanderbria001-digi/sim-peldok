import { colors } from '../../lib/theme';
import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { AppText as Text } from '../../components/app-text';
import { useToast } from '../../components/toast';
import { useSQLiteContext } from 'expo-sqlite';
import { newReport } from '../../lib/report';
import { getProfile, saveDraft } from '../../lib/local/sqlite';
import { useSession } from '../../lib/session';

export default function NewReportScreen() {
  const database = useSQLiteContext();
  const router = useRouter();
  const { user } = useSession();
  const showToast = useToast();
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const profile = await getProfile(database);
        const draft = await saveDraft(database, newReport(profile), { ownerUserId: user?.id });
        if (active) {
          showToast('Draft laporan baru dibuat. Lengkapi isian wajib sebelum ekspor.', 'info');
          router.replace({ pathname: '/report/[id]', params: { id: draft.id, type: 'perjadin' } });
        }
      } catch (error) {
        if (active) {
          showToast(`Draft baru belum dapat dibuat. ${error instanceof Error ? error.message : 'Coba kembali.'}`, 'error');
          router.replace({ pathname: '/', params: { type: 'perjadin' } });
        }
      }
    })();
    return () => { active = false; };
  }, [database, router, showToast, user?.id]);
  return <View style={styles.page}><ActivityIndicator color={colors.accent} /><Text style={styles.text}>Menyiapkan laporan baru…</Text></View>;
}

const styles = StyleSheet.create({ page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }, text: { color: colors.muted, fontSize: 13 } });
