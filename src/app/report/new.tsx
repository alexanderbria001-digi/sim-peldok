import { colors } from '../../lib/theme';
import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { AppText as Text } from '../../components/app-text';
import { useSQLiteContext } from 'expo-sqlite';
import { newReport } from '../../lib/report';
import { getProfile, saveDraft } from '../../lib/local/sqlite';
import { useSession } from '../../lib/session';

export default function NewReportScreen() {
  const database = useSQLiteContext();
  const router = useRouter();
  const { user } = useSession();
  useEffect(() => {
    let active = true;
    void (async () => {
      const profile = await getProfile(database);
      const draft = await saveDraft(database, newReport(profile), { ownerUserId: user?.id });
      if (active) router.replace(`/report/${draft.id}`);
    })();
    return () => { active = false; };
  }, [database, router, user?.id]);
  return <View style={styles.page}><ActivityIndicator color={colors.accent} /><Text style={styles.text}>Menyiapkan laporan baru…</Text></View>;
}

const styles = StyleSheet.create({ page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }, text: { color: colors.muted, fontSize: 13 } });
