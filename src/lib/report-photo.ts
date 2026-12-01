import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { DocumentationPhoto } from './report';

const SIZES = [
  { maxWidth: 1400, maxHeight: 1000 },
  { maxWidth: 1050, maxHeight: 750 },
  { maxWidth: 800, maxHeight: 600 },
  { maxWidth: 640, maxHeight: 480 },
];
const QUALITY_LEVELS = [0.68, 0.52, 0.38, 0.26];

export async function prepareReportPhoto(uri: string, maxBase64Length: number): Promise<DocumentationPhoto> {
  for (const size of SIZES) {
    const context = ImageManipulator.manipulate(uri, size);
    try {
      const image = await context.renderAsync();
      try {
        for (const compress of QUALITY_LEVELS) {
          const result = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
          if (result.base64 && result.base64.length <= maxBase64Length) {
            return { base64: result.base64, width: result.width, height: result.height };
          }
        }
      } finally {
        image.release();
      }
    } finally {
      context.release();
    }
  }

  throw new Error('Ukuran foto masih terlalu besar setelah diperkecil. Pilih foto lain dengan ukuran lebih kecil.');
}

export function reportPhotoUri(photo: DocumentationPhoto): string {
  return `data:image/jpeg;base64,${photo.base64}`;
}
