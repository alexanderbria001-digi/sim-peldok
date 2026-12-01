import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

type SimpelDownloadsModule = {
  saveAsync(filename: string, mimeType: string, base64: string): Promise<void>;
};

export async function saveAndroidExport(filename: string, mimeType: string, base64: string): Promise<void> {
  const downloads = requireOptionalNativeModule<SimpelDownloadsModule>('SimpelDownloads');
  if (!downloads) {
    throw new Error('Gunakan APK SIMPEL-DOK terbaru untuk menyimpan laporan ke folder Download.');
  }

  if (Number(Platform.Version) < 29) {
    const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
    if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Izinkan akses penyimpanan SIMPEL-DOK di pengaturan Android untuk menyimpan laporan ke folder Download.');
    }
  }

  await downloads.saveAsync(filename, mimeType, base64);
}
