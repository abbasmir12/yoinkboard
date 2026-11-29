package dev.crossboard.nativebridge

import android.content.ContentUris
import android.content.Context
import android.database.ContentObserver
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.provider.MediaStore
import android.util.Log
import java.io.File

/**
 * Watches MediaStore for new screenshots (android-platform-truths.md):
 * - RELATIVE_PATH matches /screenshot/i (Infinix uses "Pictures/Screenshot/", singular)
 * - only rows with IS_PENDING = 0, added after the service started
 * - de-duplicated by _ID (observers fire several times per image)
 */
class ScreenshotObserver(private val ctx: Context, private val handler: Handler) : ContentObserver(handler) {
  private val startedAtSec = System.currentTimeMillis() / 1000 - 2
  private val seen = LinkedHashSet<Long>()

  private var polling = false
  private val poll = object : Runnable {
    override fun run() {
      if (!polling) return
      onChange(false, null)
      handler.postDelayed(this, POLL_MS)
    }
  }

  /**
   * Android 10+ may notify on the volume-specific URI (external_primary) instead of the "external"
   * alias, so listen on both. A cheap 3 s poll backs this up because OEM MediaProviders differ
   * (Infinix X670: the "external" observer alone never fired; DEVLOG 2026-11-29).
   */
  fun register() {
    val r = ctx.contentResolver
    r.registerContentObserver(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, this)
    r.registerContentObserver(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), true, this)
    polling = true
    handler.postDelayed(poll, POLL_MS)
  }

  fun unregister() {
    polling = false
    handler.removeCallbacks(poll)
    ctx.contentResolver.unregisterContentObserver(this)
  }

  override fun onChange(selfChange: Boolean, uri: Uri?) {
    if (uri != null) Log.i("Crossboard", "media change notified")
    try { scan() } catch (e: SecurityException) { Log.w("Crossboard", "screenshot scan: no media permission") } catch (e: Exception) { Log.w("Crossboard", "screenshot scan failed: ${e.javaClass.simpleName}") }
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
      var rows = 0
      while (c.moveToNext()) {
        rows++
        val id = c.getLong(0)
        if (id in seen) continue
        val mime = c.getString(2) ?: "image/png"
        val size = c.getLong(3)
        // SIZE can still be 0 right after IS_PENDING flips; don't mark it seen, retry on the next change/poll.
        if (size <= 0) { Log.i("Crossboard", "screenshot id=$id not ready (size 0)"); continue }
        seen.add(id)
        if (seen.size > 200) seen.remove(seen.first())
        if (size > (20L shl 20)) { Log.i("Crossboard", "screenshot id=$id too large"); continue }
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        val path = copy(uri, id)
        Log.i("Crossboard", "screenshot id=$id size=$size copied=${path != null}")
        if (path == null) continue
        Bridge.deliver(Bundle().apply {
          putString("kind", "image"); putString("path", path); putString("mime", mime); putString("source", "screenshot")
          putBoolean("sensitive", false); putDouble("capturedAt", System.currentTimeMillis().toDouble())
        })
      }
      if (rows > 0) Log.i("Crossboard", "scan rows=$rows")
    }
  }

  private fun copy(uri: Uri, id: Long): String? = try {
    val dir = File(ctx.cacheDir, "outbox").apply { mkdirs() }
    val f = File(dir, "shot-$id")
    ctx.contentResolver.openInputStream(uri)?.use { input -> f.outputStream().use { input.copyTo(it) } }
    if (f.length() > 0) f.absolutePath else null
  } catch (_: Exception) { null }

  companion object {
    private const val POLL_MS = 3000L
  }
}
