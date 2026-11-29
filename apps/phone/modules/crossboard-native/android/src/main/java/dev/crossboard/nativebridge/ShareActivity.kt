package dev.crossboard.nativebridge

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import java.io.File

/** Share sheet target ("Send to laptop"). No clipboard read needed. */
class ShareActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    overridePendingTransition(0, 0)
    val ok = handle(intent)
    Toast.makeText(this, if (ok) "Sending to laptop…" else "Crossboard can send text and images only", Toast.LENGTH_SHORT).show()
    if (ok) Bridge.ensureAppRunning(this)
    finish()
    overridePendingTransition(0, 0)
  }

  private fun handle(i: Intent?): Boolean {
    if (i?.action != Intent.ACTION_SEND) return false
    val type = i.type ?: return false
    if (type.startsWith("text/")) {
      val text = i.getStringExtra(Intent.EXTRA_TEXT) ?: return false
      if (Bridge.isDuplicateText(text)) return true
      Bridge.deliver(Bundle().apply {
        putString("kind", "text"); putString("text", text); putString("source", "share")
        putBoolean("sensitive", false); putDouble("capturedAt", System.currentTimeMillis().toDouble())
      })
      return true
    }
    if (type.startsWith("image/")) {
      val uri: Uri = (if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else @Suppress("DEPRECATION") i.getParcelableExtra(Intent.EXTRA_STREAM)) ?: return false
      val mime = contentResolver.getType(uri) ?: type
      val path = copyToCache(uri) ?: return false
      Bridge.deliver(Bundle().apply {
        putString("kind", "image"); putString("path", path); putString("mime", mime); putString("source", "share")
        putBoolean("sensitive", false); putDouble("capturedAt", System.currentTimeMillis().toDouble())
      })
      return true
    }
    return false
  }

  private fun copyToCache(uri: Uri): String? = try {
    val dir = File(cacheDir, "outbox").apply { mkdirs() }
    val f = File(dir, "share-${System.currentTimeMillis()}")
    contentResolver.openInputStream(uri)?.use { input -> f.outputStream().use { input.copyTo(it) } }
    if (f.length() in 1..(20L shl 20)) f.absolutePath else { f.delete(); null }
  } catch (_: Exception) { null }
}
