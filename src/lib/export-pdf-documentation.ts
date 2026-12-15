import { PDFDocument, PageSizes, StandardFonts } from 'pdf-lib/cjs';
import { documentationLayout } from './documentation';
import type { DocumentationPhoto } from './report';

export async function getPdfPageCount(reportBase64: string): Promise<number> {
  const pdf = await PDFDocument.load(reportBase64, { updateMetadata: false });
  return pdf.getPageCount();
}

export async function appendDocumentationPages(reportBase64: string, photoPages: DocumentationPhoto[][]): Promise<string> {
  const pdf = await PDFDocument.load(reportBase64, { updateMetadata: false });
  const titleFont = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { margin, photoWidth, singlePhotoHeight, pairedPhotoHeight, photoGap, title, titleFontSize, titleLineHeight, titleGapLines } = documentationLayout;

  for (const photos of photoPages) {
    const page = pdf.addPage(PageSizes.A4);
    const { width, height } = page.getSize();
    const pageTop = height - margin;
    page.drawText(title, {
      x: (width - titleFont.widthOfTextAtSize(title, titleFontSize)) / 2,
      y: pageTop - titleFontSize,
      font: titleFont,
      size: titleFontSize,
    });

    const maxHeight = photos.length === 1 ? singlePhotoHeight : pairedPhotoHeight;
    let photoTop = pageTop - titleLineHeight * (1 + titleGapLines);
    for (const photo of photos) {
      const image = await pdf.embedJpg(photo.base64);
      const size = image.scaleToFit(photoWidth, maxHeight);
      page.drawImage(image, {
        x: (width - size.width) / 2,
        y: photoTop - size.height,
        ...size,
      });
      photoTop -= size.height + photoGap;
    }
  }

  return pdf.saveAsBase64();
}
