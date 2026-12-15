import { InteractivePressable as Pressable } from '../components/interactive-pressable';
import { AppText as Text } from '../components/app-text';
import { BrandLockup } from '../components/brand';
import { colors, pageBackground, shadows } from '../lib/theme';
import { documentTypes, type DocumentKind, type DocumentTypeInfo } from '../lib/document-types';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
const bubbles = [
  { size: 25, left: '10%', delay: 0, duration: 19000 },
  { size: 42, left: '31%', delay: 4500, duration: 23000 },
  { size: 31, left: '64%', delay: 2000, duration: 21000 },
  { size: 52, left: '84%', delay: 6500, duration: 24500 },
] as const;

function accentFor(_kind: DocumentKind) {
  return '#0E4C43';
}

function accentSoftFor(_kind: DocumentKind) {
  return '#E6F8F5';
}

export default function DocumentChooserScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const smallPhone = width < 400;
  const compact = width < 640;
  const heroImageMaxWidth = Math.min(smallPhone ? 96 : compact ? 124 : width < 900 ? 164 : width < 1120 ? 198 : 228, width * 0.32);
  const [heroCopyHeight, setHeroCopyHeight] = useState(0);
  const heroImageWidth = Math.min(heroImageMaxWidth, Math.max(68, heroCopyHeight * 1.9));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => { if (active) setReduceMotion(enabled); })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const selectDocument = (document: DocumentTypeInfo) => {
    router.push({ pathname: '/', params: { type: document.kind } });
  };

  return <View style={styles.page}>
    <View pointerEvents="none" style={styles.atmosphere}>
      <View style={styles.atmosphereBlue} />
      <View style={styles.atmosphereGreen} />
      {bubbles.map((bubble, index) => <RisingBubble
        key={bubble.left}
        {...bubble}
        index={index}
        screenHeight={height}
        reduceMotion={reduceMotion}
      />)}
    </View>
    <ScrollView contentContainerStyle={[styles.content, compact && styles.contentCompact, smallPhone && styles.contentSmallPhone]}>
      <View style={styles.brandRow}>
        <BrandLockup size={smallPhone ? 20 : 24} />
        <View style={styles.brandContext}>
          <Text style={styles.brandContextLabel}>RUANG KERJA DIGITAL</Text>
          <Text style={styles.brandContextText}>Penyusunan dokumen kantor</Text>
        </View>
        <View style={styles.accountMark}><Text style={styles.accountMarkText}>01—03</Text></View>
      </View>

      <View style={[styles.heroSection, compact && styles.heroSectionCompact]}>
        <View
          onLayout={(event) => {
            const nextHeight = event.nativeEvent.layout.height;
            setHeroCopyHeight((current) => Math.abs(current - nextHeight) < 1 ? current : nextHeight);
          }}
          style={[styles.heroCopy, { paddingRight: width < 1120 ? heroImageMaxWidth + 10 : 0 }]}
        >
          <Text style={styles.heroEyebrow}>SIMPEL-DOK / PILIH DOKUMEN</Text>
          <Text style={[styles.heroTitle, compact && styles.heroTitleCompact, smallPhone && styles.heroTitleSmallPhone]}>
            Dokumen dinas, <Text style={styles.heroTitleAccent}>lebih tertata.</Text>
          </Text>
          <Text style={[styles.heroDescription, compact && styles.heroDescriptionCompact]}>
            Pilih jenis dokumen untuk membuka ruang kerja dan draft yang sesuai.
          </Text>
        </View>
        <Image
          source={require('../../assets/images/bps-colleagues-welcoming-viewers.png')}
          accessibilityLabel="Ilustrasi dua pegawai BPS menyambut pengguna"
          resizeMode="contain"
          style={[styles.heroImage, { width: heroImageWidth, height: heroImageWidth * 0.86, top: compact ? -18 : -26 }]}
        />
      </View>

      <View style={[styles.documentGrid, compact && styles.documentGridCompact]}>
        {documentTypes.map((document, index) => <DocumentSlide
          key={document.kind}
          document={document}
          index={index}
          compact
          smallPhone={smallPhone}
          onSelect={() => selectDocument(document)}
        />)}
      </View>

      <View style={styles.pageFoot}>
        <View style={styles.pageFootMark} />
        <Text style={styles.pageFootText}>Laporan Perjadin siap digunakan. Surat Tugas dan Surat Keputusan akan menyusul.</Text>
      </View>
    </ScrollView>
  </View>;
}

function RisingBubble({ size, left, delay, duration, index, screenHeight, reduceMotion }: {
  size: number;
  left: string;
  delay: number;
  duration: number;
  index: number;
  screenHeight: number;
  reduceMotion: boolean;
}) {
  const [progress] = useState(() => new Animated.Value(0));
  const nativeDriver = Platform.OS !== 'web';

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(0);
      return undefined;
    }

    const animation = Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(progress, {
        toValue: 1,
        duration,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: nativeDriver,
      }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [delay, duration, nativeDriver, progress, reduceMotion]);

  const rise = Math.max(360, screenHeight + size * 2);
  const opacity = reduceMotion
    ? 0.13
    : progress.interpolate({ inputRange: [0, 0.18, 0.72, 1], outputRange: [0, 0.34, 0.22, 0] });
  const translateY = reduceMotion
    ? 0
    : progress.interpolate({ inputRange: [0, 1], outputRange: [0, -rise] });

  return <Animated.View
    pointerEvents="none"
    style={[
      styles.risingBubble,
      { width: size, height: size, left, bottom: reduceMotion ? `${10 + index * 13}%` : -size, opacity, transform: [{ translateY }] },
    ]}
  >
    <View style={[styles.risingBubbleHighlight, { width: Math.max(6, size * 0.24), height: Math.max(4, size * 0.14) }]} />
  </Animated.View>;
}

function DocumentSlide({ document, index, compact, smallPhone, onSelect }: {
  document: DocumentTypeInfo;
  index: number;
  compact: boolean;
  smallPhone: boolean;
  onSelect: () => void;
}) {
  const accent = accentFor(document.kind);
  const available = document.available;
  const visualWidth = compact ? Math.max(smallPhone ? 64 : 76, Math.min(smallPhone ? 88 : 112, Math.floor(280 * 0.38))) : undefined;
  return <View style={styles.gridCardWrap}>
    <View style={[styles.documentCard, compact && styles.documentCardCompact, smallPhone && styles.documentCardSmallPhone, Platform.OS === 'web' && styles.documentCardWeb]}>
      <View pointerEvents="none" style={[styles.cardLight, { backgroundColor: accentSoftFor(document.kind) }]} />
      <View style={[styles.cardMain, styles.gridCardMain, smallPhone && styles.cardMainSmallPhone]}>
        <View style={styles.cardTopLine}>
          <View style={[styles.documentNumber, { backgroundColor: accentSoftFor(document.kind), borderColor: accent }]}>
            <Text style={[styles.documentNumberText, { color: accent }]}>{String(index + 1).padStart(2, '0')}</Text>
          </View>
          <View style={[styles.status, smallPhone && styles.statusSmallPhone, available ? styles.statusReady : styles.statusPlanned]}>
            <View style={[styles.statusDot, available ? styles.statusDotReady : styles.statusDotPlanned]} />
            <Text style={[styles.statusText, smallPhone && styles.statusTextSmallPhone, available ? styles.statusTextReady : styles.statusTextPlanned]}>{available ? 'SIAP DIGUNAKAN' : 'SEGERA HADIR'}</Text>
          </View>
        </View>
        <Text style={[styles.documentTitle, styles.documentTitleGrid, smallPhone && styles.documentTitleSmallPhone]}>{document.name}</Text>
        <Text style={[styles.documentDescription, smallPhone && styles.documentDescriptionSmallPhone]}>{document.description}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Buka ruang kerja ${document.name}`}
          accessibilityHint="Membuka beranda khusus untuk jenis dokumen ini."
          onPress={onSelect}
          android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
          style={({ pressed }) => [styles.selectButton, smallPhone && styles.selectButtonSmallPhone, { backgroundColor: accent }, pressed && styles.selectButtonPressed]}
        >
          <Text style={[styles.selectButtonText, smallPhone && styles.selectButtonTextSmallPhone]}>Buka ruang kerja</Text>
          <Text style={styles.selectButtonArrow}>›</Text>
        </Pressable>
      </View>

      <View style={[styles.cardAside, compact && styles.cardAsideCompact, smallPhone && styles.cardAsideSmallPhone, { backgroundColor: accentSoftFor(document.kind) }]}>
        <View style={styles.asideCopy}>
          <Text style={styles.asideEyebrow}>{available ? 'FORMAT EKSPOR' : 'STATUS FORMULIR'}</Text>
          <Text style={styles.asideTitle}>{available ? 'Siap disusun' : 'Dalam persiapan'}</Text>
          <Text style={styles.asideDescription}>{available ? 'PDF · XLSX · Word' : 'Ruang kerja dapat dibuka'}</Text>
        </View>
        <DocumentVisual document={document} accent={accent} compact={compact} smallPhone={smallPhone} visualWidth={visualWidth} />
      </View>
    </View>
  </View>;
}

function DocumentVisual({ document, accent, compact, smallPhone, visualWidth }: { document: DocumentTypeInfo; accent: string; compact: boolean; smallPhone: boolean; visualWidth?: number }) {
  if (document.kind === 'perjadin') return <View style={[styles.tripVisual, compact && styles.tripVisualCompact, smallPhone && styles.tripVisualSmallPhone, visualWidth !== undefined && { width: visualWidth, flexShrink: 0 }]}>
    <Text style={[styles.visualEyebrow, styles.visualEyebrowCompact, smallPhone && styles.visualEyebrowSmallPhone]}>PERJALANAN DINAS</Text>
    <View style={styles.tripRoute}>
      <View style={[styles.tripNode, { backgroundColor: accent }]} />
      <View style={[styles.tripLine, { backgroundColor: accent }]} />
      <View style={[styles.tripNode, styles.tripNodeEnd, { backgroundColor: accent }]} />
    </View>
    <View style={styles.tripLabels}>
      <Text style={[styles.visualLabel, styles.visualLabelCompact, smallPhone && styles.visualLabelSmallPhone]}>Tujuan</Text>
      <Text style={[styles.visualLabel, styles.visualLabelCompact, styles.visualLabelRight, smallPhone && styles.visualLabelSmallPhone]}>Waktu</Text>
    </View>
  </View>;

  if (document.kind === 'st') return <View style={[styles.orderVisual, compact && styles.orderVisualCompact, smallPhone && styles.orderVisualSmallPhone, visualWidth !== undefined && { width: visualWidth }, { borderColor: accent }]}>
    <View style={[styles.orderVisualHeader, smallPhone && styles.orderVisualHeaderSmallPhone]}>
      <Text style={[styles.orderVisualCode, smallPhone && styles.orderVisualCodeSmallPhone, { color: accent }]}>ST</Text>
      <Text style={[styles.visualEyebrow, smallPhone && styles.visualEyebrowSmallPhone]}>SURAT TUGAS</Text>
    </View>
    <View style={styles.orderRule} />
    <View style={[styles.visualLine, { backgroundColor: accent }]} />
    <View style={[styles.visualLine, styles.visualLineMedium, { backgroundColor: accent }]} />
    <View style={[styles.visualLine, styles.visualLineShort, { backgroundColor: accent }]} />
  </View>;

  return <View style={[styles.decreeVisual, compact && styles.decreeVisualCompact, smallPhone && styles.decreeVisualSmallPhone, visualWidth !== undefined && { width: visualWidth }, { borderColor: accent }]}>
    <View style={[styles.decreeSeal, { borderColor: accent }]}><Text style={[styles.decreeSealText, { color: accent }]}>SK</Text></View>
    <Text style={[styles.visualEyebrow, smallPhone && styles.visualEyebrowSmallPhone, styles.decreeEyebrow]}>SURAT KEPUTUSAN</Text>
    <View style={[styles.visualLine, styles.decreeLine, { backgroundColor: accent }]} />
    <View style={[styles.visualLine, styles.visualLineShort, styles.decreeLine, { backgroundColor: accent }]} />
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#BCE7DF', ...pageBackground },
  atmosphere: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  atmosphereBlue: { position: 'absolute', width: 360, height: 360, top: -130, right: -70, borderRadius: 180, backgroundColor: '#2C9BC0', opacity: Platform.OS === 'web' ? 0.18 : 0.12 },
  atmosphereGreen: { position: 'absolute', width: 420, height: 420, bottom: -240, left: -110, borderRadius: 210, backgroundColor: '#06AA93', opacity: Platform.OS === 'web' ? 0.2 : 0.13 },
  risingBubble: { position: 'absolute', alignItems: 'flex-start', justifyContent: 'flex-start', borderWidth: 1, borderColor: 'rgba(255,255,255,0.76)', borderRadius: 999, backgroundColor: 'rgba(247,252,252,0.2)', shadowColor: '#60E4D6', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.38, shadowRadius: 9, elevation: 2 },
  risingBubbleHighlight: { marginTop: 5, marginLeft: 6, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.75)' },
  content: { width: '100%', maxWidth: 1080, alignSelf: 'center', paddingHorizontal: 28, paddingTop: 30, paddingBottom: 38 },
  contentCompact: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 30 },
  contentSmallPhone: { paddingHorizontal: 12, paddingTop: 15, paddingBottom: 26 },
  brandRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14, paddingBottom: 17, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.72)' },
  brandContext: { flex: 1, minWidth: 0, gap: 3 },
  brandContextLabel: { color: colors.blueDeep, fontSize: 10, lineHeight: 13, fontWeight: '700', letterSpacing: 1.15 },
  brandContextText: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  accountMark: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 11, borderWidth: 1, borderColor: 'rgba(255,255,255,0.92)', borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.55)' },
  accountMarkText: { color: colors.blueDeep, fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  heroSection: { width: '100%', position: 'relative', marginTop: 30, marginBottom: 24 },
  heroSectionCompact: { marginTop: 22, marginBottom: 18 },
  heroCopy: { width: '100%', maxWidth: 800, paddingHorizontal: 2 },
  heroImage: { position: 'absolute', right: 0, zIndex: 0, flexShrink: 0, alignSelf: 'center' },
  heroEyebrow: { color: colors.accent, fontSize: 11, fontWeight: '700', letterSpacing: 1.3 },
  heroTitle: { color: colors.ink, fontSize: 38, lineHeight: 46, fontWeight: '700', marginTop: 8, letterSpacing: -0.9 },
  heroTitleCompact: { fontSize: 31, lineHeight: 38 },
  heroTitleSmallPhone: { fontSize: 25, lineHeight: 31, letterSpacing: -0.4 },
  heroTitleAccent: { color: colors.blueDeep },
  heroDescription: { maxWidth: 620, color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 8 },
  heroDescriptionCompact: { fontSize: 14, lineHeight: 21 },
  sectionEyebrow: { color: colors.accent, fontSize: 10, fontWeight: '700', letterSpacing: 1.05 },
  sectionTitle: { color: colors.ink, fontSize: 21, lineHeight: 28, fontWeight: '700', marginTop: 3 },
  sectionHint: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  documentGrid: { position: 'relative', zIndex: 1, flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  documentGridCompact: { gap: 6 },
  gridCardWrap: { flex: 1, minWidth: 0 },
  documentCard: { minHeight: 0, flex: 1, flexDirection: 'row', position: 'relative', overflow: 'hidden', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.96)', borderRadius: 22, backgroundColor: 'rgba(247,252,252,0.72)', backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.84) 0%, rgba(247,252,252,0.62) 58%, rgba(229,248,245,0.46) 100%)', ...shadows.card },
  documentCardWeb: { backgroundColor: 'rgba(247,252,252,0.52)', backgroundImage: 'linear-gradient(145deg, rgba(255,255,255,0.78) 0%, rgba(247,252,252,0.52) 58%, rgba(229,248,245,0.32) 100%)', borderColor: 'rgba(255,255,255,0.94)', backdropFilter: 'blur(24px) saturate(175%)', boxShadow: '0 18px 42px rgba(14,76,67,0.15), inset 0 1px 0 rgba(255,255,255,0.98)' },
  documentCardCompact: { minHeight: 0, flexDirection: 'column' },
  documentCardSmallPhone: { borderRadius: 15 },
  cardLight: { position: 'absolute', width: 300, height: 300, top: -200, right: -110, borderRadius: 150, opacity: 0.42 },
  cardMain: { flex: 1, minWidth: 0, justifyContent: 'center', padding: 26 },
  cardMainSmallPhone: { padding: 8 },
  gridCardMain: { padding: 16 },
  cardTopLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  documentNumber: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderRadius: 15 },
  documentNumberText: { fontSize: 18, lineHeight: 22, fontWeight: '700' },
  status: { minHeight: 33, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, borderWidth: 1, borderRadius: 10 },
  statusSmallPhone: { minHeight: 0, gap: 3, paddingHorizontal: 4, paddingVertical: 3, borderRadius: 7 },
  statusReady: { borderColor: '#60E4D6', backgroundColor: '#E4F8F5' },
  statusPlanned: { borderColor: colors.warningSoft, backgroundColor: 'rgba(255,245,223,0.9)' },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusDotReady: { backgroundColor: '#06AA93' },
  statusDotPlanned: { backgroundColor: colors.warning },
  statusText: { fontSize: 9, fontWeight: '700', letterSpacing: 0.45 },
  statusTextSmallPhone: { fontSize: 6, letterSpacing: 0 },
  statusTextReady: { color: '#0E4C43' },
  statusTextPlanned: { color: colors.warning },
  cardCount: { marginLeft: 'auto', color: colors.mutedSoft, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  documentTitle: { color: '#0E2926', fontSize: 28, lineHeight: 35, fontWeight: '700', letterSpacing: -0.35 },
  documentTitleGrid: { fontSize: 19, lineHeight: 24 },
  documentTitleSmallPhone: { fontSize: 12, lineHeight: 15, letterSpacing: -0.2 },
  documentDescription: { maxWidth: 600, color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  documentDescriptionSmallPhone: { fontSize: 9, lineHeight: 12, marginTop: 4 },
  selectButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 11, alignSelf: 'flex-start', marginTop: 21, paddingHorizontal: 18, borderWidth: 1, borderColor: 'rgba(247,252,252,0.68)', borderRadius: 12, backgroundColor: '#0E4C43', ...shadows.button },
  selectButtonSmallPhone: { minHeight: 30, alignSelf: 'stretch', marginTop: 8, gap: 2, paddingHorizontal: 4, borderRadius: 8 },
  selectButtonPressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
  selectButtonText: { color: colors.surface, fontSize: 13, fontWeight: '700' },
  selectButtonTextSmallPhone: { fontSize: 8, lineHeight: 10, textAlign: 'center' },
  selectButtonArrow: { color: colors.surface, fontSize: 20, lineHeight: 23, marginTop: -2 },
  cardAside: { width: 248, flexDirection: 'column', justifyContent: 'space-between', padding: 20, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.92)', backgroundColor: '#E6F8F5' },
  cardAsideCompact: { width: '100%', minWidth: 0, minHeight: 108, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingHorizontal: 20, paddingVertical: 14, borderLeftWidth: 0, borderTopWidth: 1, borderTopColor: '#FFFFFF', backgroundColor: 'rgba(165,236,229,0.38)' },
  cardAsideSmallPhone: { minHeight: 76, flexDirection: 'column', alignItems: 'flex-start', gap: 7, paddingHorizontal: 7, paddingVertical: 7 },
  asideCopy: { flex: 1, minWidth: 0 },
  asideEyebrow: { color: '#0E4C43', fontSize: 9, fontWeight: '700', letterSpacing: 0.85 },
  asideTitle: { color: '#0E2926', fontSize: 16, lineHeight: 21, fontWeight: '700', marginTop: 6 },
  asideDescription: { color: '#315D57', fontSize: 11, lineHeight: 16, marginTop: 4 },
  tripVisual: { minHeight: 88, width: '100%', justifyContent: 'center', marginTop: 14, padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.86)', borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.5)' },
  tripVisualCompact: { width: 132, minHeight: 76, marginTop: 0, padding: 9, flexShrink: 0 },
  tripVisualSmallPhone: { width: 88, minHeight: 66, padding: 5 },
  visualEyebrow: { color: colors.muted, fontSize: 8, lineHeight: 11, fontWeight: '700', letterSpacing: 0.8 },
  visualEyebrowCompact: { fontSize: 7, lineHeight: 9, letterSpacing: 0.3 },
  visualEyebrowSmallPhone: { fontSize: 6, lineHeight: 8, letterSpacing: 0.15 },
  tripRoute: { height: 20, flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  tripNode: { width: 11, height: 11, zIndex: 1, borderWidth: 2, borderColor: colors.surface, borderRadius: 6 },
  tripNodeEnd: { marginLeft: -1 },
  tripLine: { height: 2, flex: 1, opacity: 0.58 },
  tripLabels: { flexDirection: 'row', justifyContent: 'space-between', gap: 5, marginTop: 3 },
  visualLabel: { color: colors.inkSoft, fontSize: 9, lineHeight: 13, fontWeight: '600' },
  visualLabelCompact: { fontSize: 7, lineHeight: 9 },
  visualLabelSmallPhone: { fontSize: 6, lineHeight: 8 },
  visualLabelRight: { textAlign: 'right' },
  orderVisual: { width: '100%', minHeight: 92, justifyContent: 'center', marginTop: 14, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.52)' },
  orderVisualCompact: { width: 132, minHeight: 76, marginTop: 0, paddingHorizontal: 9, paddingVertical: 7, flexShrink: 0 },
  orderVisualSmallPhone: { width: 88, minHeight: 66, paddingHorizontal: 5, paddingVertical: 5 },
  orderVisualHeaderSmallPhone: { gap: 4, marginBottom: 5 },
  orderVisualHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  orderVisualCode: { fontSize: 22, lineHeight: 27, fontWeight: '700' },
  orderVisualCodeSmallPhone: { fontSize: 16, lineHeight: 20 },
  orderRule: { height: 1, marginBottom: 9, backgroundColor: 'rgba(23,59,112,0.16)' },
  visualLine: { width: '88%', height: 3, marginBottom: 6, borderRadius: 2, opacity: 0.53 },
  visualLineMedium: { width: '68%' },
  visualLineShort: { width: '45%' },
  decreeVisual: { width: '100%', minHeight: 102, alignItems: 'center', justifyContent: 'center', marginTop: 14, padding: 11, borderWidth: 1, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.52)' },
  decreeVisualCompact: { width: 132, minHeight: 76, marginTop: 0, padding: 7, flexShrink: 0 },
  decreeVisualSmallPhone: { width: 88, minHeight: 66, padding: 4 },
  decreeSeal: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', marginBottom: 6, borderWidth: 1.5, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.72)' },
  decreeSealText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  decreeEyebrow: { textAlign: 'center' },
  decreeLine: { alignSelf: 'center', height: 2, marginTop: 6, marginBottom: 0 },
  carouselProgress: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 15, paddingHorizontal: 2 },
  carouselProgressBars: { flex: 1, flexDirection: 'row', gap: 5 },
  carouselProgressBar: { height: 4, flex: 1, borderRadius: 3, backgroundColor: 'rgba(247,252,252,0.3)' },
  carouselProgressBarActive: { backgroundColor: '#60E4D6' },
  carouselProgressText: { color: '#F7FCFC', fontSize: 10, fontWeight: '700', letterSpacing: 0.75 },
  pageFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 20, paddingHorizontal: 12 },
  pageFootMark: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  pageFootText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
});
