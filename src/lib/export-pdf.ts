import type { ReportDraft } from './report';

export async function downloadPdfInBrowser(_report: ReportDraft): Promise<void> {
  throw new Error('Unduhan PDF untuk browser tidak tersedia.');
}
