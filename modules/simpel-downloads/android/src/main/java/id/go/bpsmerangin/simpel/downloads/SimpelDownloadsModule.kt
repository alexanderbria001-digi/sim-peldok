package id.go.bpsmerangin.simpel.downloads

import android.annotation.TargetApi
import android.content.ContentValues
import android.content.Context
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException

class SimpelDownloadsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SimpelDownloads")

    AsyncFunction("saveAsync") { filename: String, mimeType: String, base64: String ->
      val context = appContext.reactContext?.applicationContext
        ?: throw IOException("Penyimpanan perangkat tidak tersedia.")
      val safeFilename = downloadFilename(filename, mimeType)
      val bytes = Base64.decode(base64, Base64.DEFAULT)
      if (bytes.isEmpty()) throw IOException("Dokumen kosong.")

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        saveToMediaStore(context, safeFilename, mimeType, bytes)
      } else {
        saveToLegacyDownloads(context, safeFilename, mimeType, bytes)
      }
    }
  }

  @TargetApi(Build.VERSION_CODES.Q)
  private fun saveToMediaStore(context: Context, filename: String, mimeType: String, bytes: ByteArray) {
    val resolver = context.contentResolver
    val downloads = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val metadata = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
      put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
      put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val uri = resolver.insert(downloads, metadata)
      ?: throw IOException("Folder Download tidak dapat dibuka.")

    try {
      val output = resolver.openOutputStream(uri, "w")
        ?: throw IOException("File tidak dapat ditulis.")
      output.use { it.write(bytes) }
      val published = resolver.update(uri, ContentValues().apply {
        put(MediaStore.MediaColumns.IS_PENDING, 0)
      }, null, null)
      if (published != 1) throw IOException("File tidak dapat ditampilkan di folder Download.")
    } catch (error: Exception) {
      runCatching { resolver.delete(uri, null, null) }
      throw error
    }
  }

  @Suppress("DEPRECATION")
  private fun saveToLegacyDownloads(context: Context, filename: String, mimeType: String, bytes: ByteArray) {
    val downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
    if (!downloads.isDirectory) {
      downloads.mkdirs()
      if (!downloads.isDirectory) throw IOException("Folder Download tidak dapat dibuka.")
    }

    val stem = filename.substringBeforeLast('.')
    val extension = filename.substringAfterLast('.')
    var file = File(downloads, filename)
    var suffix = 1
    while (!file.createNewFile()) {
      file = File(downloads, "$stem (${suffix++}).$extension")
    }

    try {
      file.outputStream().use { it.write(bytes) }
    } catch (error: Exception) {
      runCatching { file.delete() }
      throw error
    }

    runCatching { MediaScannerConnection.scanFile(context, arrayOf(file.absolutePath), arrayOf(mimeType), null) }
  }

  private fun downloadFilename(filename: String, mimeType: String): String {
    val extension = when (mimeType) {
      "application/pdf" -> "pdf"
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" -> "docx"
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" -> "xlsx"
      else -> throw IOException("Jenis dokumen tidak didukung.")
    }
    val stem = filename.removeSuffix(".$extension")
      .replace(Regex("[^A-Za-z0-9._ -]"), "_")
      .take(200)
      .trim(' ', '.')
      .ifEmpty { "Laporan" }
    return "$stem.$extension"
  }
}
