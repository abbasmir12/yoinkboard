package dev.crossboard.nativebridge

import android.app.Activity
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.widget.Toast

/**
 * Invisible activity. Android 10+ lets only the focused app read the clipboard, so we read it in
 * onWindowFocusChanged(true) (not onCreate, where focus isn't granted yet), hand it off, and finish.
 */
class ClipReaderActivity : Activity() {
  private var done = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    overridePendingTransition(0, 0)
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (!hasFocus || done) return
    done = true
    val source = intent.getStringExtra(EXTRA_SOURCE) ?: "tile"
    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    val clip = cm.primaryClip
    val text = clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()
    if (text.isNullOrEmpty()) {
      if (source == "tile") Toast.makeText(this, "Clipboard is empty", Toast.LENGTH_SHORT).show()
    } else if (!Bridge.isDuplicateText(text)) {
      val sensitive = Build.VERSION.SDK_INT >= 33 &&
        clip.description?.extras?.getBoolean(ClipDescription.EXTRA_IS_SENSITIVE) == true
      Bridge.deliver(Bundle().apply {
        putString("kind", "text")
        putString("text", text)
        putString("source", source)
        putBoolean("sensitive", sensitive)
        putDouble("capturedAt", System.currentTimeMillis().toDouble())
      })
      if (source == "tile") Toast.makeText(this, "Sending to laptop…", Toast.LENGTH_SHORT).show()
    }
    finish()
    overridePendingTransition(0, 0)
  }

  companion object {
    const val EXTRA_SOURCE = "dev.crossboard.SOURCE"
  }
}
