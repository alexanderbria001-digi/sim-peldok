export type DocumentKind = 'perjadin' | 'sk' | 'st';

export type DocumentTypeInfo = {
  code: string;
  kind: DocumentKind;
  shortName: string;
  tabLabel: string;
  name: string;
  available: boolean;
  description: string;
};

export const documentTypes: DocumentTypeInfo[] = [
  {
    code: '01',
    kind: 'perjadin',
    shortName: 'Laporan Perjalanan Dinas',
    tabLabel: 'Perjadin',
    name: 'Laporan Perjalanan Dinas (Perjadin)',
    available: true,
    description: 'Susun laporan perjalanan dinas dengan format kantor, lalu unduh sebagai PDF, XLSX, atau Word.',
  },
  {
    code: '02',
    kind: 'st',
    shortName: 'Surat Tugas',
    tabLabel: 'Surat Tugas',
    name: 'Surat Tugas (ST)',
    available: false,
    description: 'Ruang kerja Surat Tugas sudah disiapkan. Formulir akan tersedia setelah format dokumennya ditetapkan.',
  },
  {
    code: '03',
    kind: 'sk',
    shortName: 'Surat Keputusan',
    tabLabel: 'Surat Keputusan',
    name: 'Surat Keputusan (SK)',
    available: false,
    description: 'Ruang kerja Surat Keputusan sudah disiapkan. Formulir akan tersedia setelah format dokumennya ditetapkan.',
  },
];

export function isDocumentKind(value: string | undefined): value is DocumentKind {
  return value === 'perjadin' || value === 'sk' || value === 'st';
}
