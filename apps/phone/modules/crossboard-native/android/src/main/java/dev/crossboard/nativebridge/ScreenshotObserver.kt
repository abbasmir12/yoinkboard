package dev.crossboard.nativebridge

import android.content.ContentUris
import android.content.Context
import android.database.ContentObserver
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.provider.MediaStore
import java.io.File

/**
 * Watches MediaStore for new screenshots (android-platform-truths.md):
 * - RELATIVE_PATH matches /screenshot/i (Infinix uses "Pictures/Screenshot/", singular)
 * - only rows with IS_PENDING = 0, added after the service started
 * - de-duplicated by _ID (observers fire several times per image)
 */
class ScreenshotObserver(private val ctx: Context, handler: Handler) : ContentObserver(handler) {
  private val startedAtSec = System.currentTimeMillis() / 1000 - 2
  private val seen = LinkedHashSet<Long>()

  fun register() = ctx.contentResolver.registerContentObserver(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, this)
  fun unregister() = ctx.contentResolver.unregisterContentObserver(this)

  override fun onChange(selfChange: Boolean, uri: Uri?) {
    try { scan() } catch (_: SecurityException) { /* READ_MEDIA_IMAGES revoked */ } catch (_: Exception) {}
  }

  private fun scan() {
    val projection = arrayOf(
      MediaStore.Images.Media._ID, MediaStore.Images.Media.RELATIVE_PATH,
      MediaStore.Images.Media.MIME_TYPE, MediaStore.Images.Media.SIZE,
    )
    val where = "${MediaStore.Images.Media.IS_PENDING} = 0 AND ${MediaStore.Images.Media.DATE_ADDED} >= ? AND LOWER(${MediaStore.Images.Media.RELATIVE_PATH}) LIKE '%screenshot%'"
    ctx.contentResolver.query(
      MediaStore.Images.Media.EXTERNAL_CONTENT_URI, projection, where, arrayOf(startedAtSec.toString()),
      "${MediaStore.Images.Media.DATE_ADDED} DESC",
    )?.use { c ->
      while (c.moveToNext()) {
        val id = c.getLong(0)
        if (!seen.add(id)) continue
        if (seen.size > 200) seen.remove(seen.first())
        val mime = c.getString(2) ?: "image/png"
        val size = c.getLong(3)
        if (size <= 0 || size > (20L shl 20)) continue
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        val path = copy(uri, id) ?: continue
        Bridge.deliver(Bundle().apply {
          putString("kind", "image"); putString("path", path); putString("mime", mime); putString("source", "screenshot")
          putBoolean("sensitive", false); putDouble("capturedAt", System.currentTimeMillis().toDouble())
        })
      }
    }
  }

  private fun copy(uri: Uri, id: Long): String? = try {
    val dir = File(ctx.cacheDir, "outbox").apply { mkdirs() }
    val f = File(dir, "shot-$id")
    ctx.contentResolver.openInputStream(uri)?.use { input -> f.outputStream().use { input.copyTo(it) } }
    if (f.length() > 0) f.absolutePath else null
  } catch (_: Exception) { null }
}
