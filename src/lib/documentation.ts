import type { ReportDraft } from './report';

export const maxDocumentationPhotos = 6;
export const documentationPhotoBudget = 750_000;

export const documentationLayout = {
  title: 'DOKUMENTASI PENGAWASAN',
  margin: 36,
  photoGap: 16,
  titleFontSize: 11,
  titleLineHeight: 15,
  titleGapLines: 3,
};

export function documentationPhotoBounds(photo: { width: number; height: number }, photosOnPage: number) {
  const paired = photosOnPage > 1;
  if (photo.height > photo.width) {
    return paired ? { width: 230, height: 300 } : { width: 320, height: 420 };
  }
  if (photo.width === photo.height) {
    return paired ? { width: 300, height: 300 } : { width: 420, height: 420 };
  }
  return paired ? { width: 500, height: 280 } : { width: 500, height: 350 };
}

export function getDocumentationPhotos(report: ReportDraft) {
  const photos = report.documentationPhotos ?? (report.documentationPhoto ? [report.documentationPhoto] : []);
  return photos.filter((photo) => photo?.base64 && photo.width > 0 && photo.height > 0);
}

export function documentationPhotoPages(report: ReportDraft) {
  const photos = getDocumentationPhotos(report);
  return Array.from({ length: Math.ceil(photos.length / 2) }, (_, index) => photos.slice(index * 2, index * 2 + 2));
}
