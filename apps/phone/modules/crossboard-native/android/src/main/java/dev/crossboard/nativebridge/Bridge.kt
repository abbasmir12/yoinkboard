package dev.crossboard.nativebridge

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.security.MessageDigest

/**
 * Hand-off point between native capture (tile, share, screenshots, power mode) and JS, which owns
 * the encrypted connection. Items queue here when JS isn't listening and are drained on attach.
 * Never logs item content.
 */
object Bridge {
  private const val MAX_PENDING = 10
  private val main = Handler(Looper.getMainLooper())
  private val pending = ArrayDeque<Bundle>()
  private var listener: ((Bundle) -> Unit)? = null
  private var lastTextHash: String? = null
  private var lastTextAt = 0L

  val isJsListening: Boolean get() = listener != null

  fun attach(l: (Bundle) -> Unit) = synchronized(this) { listener = l }
  fun detach() = synchronized(this) { listener = null }

  fun drain(): List<Bundle> = synchronized(this) { pending.toList().also { pending.clear() } }

  /** kind = "text" | "image"; source = "tile" | "share" | "screenshot" | "auto". */
  fun deliver(item: Bundle) {
    // Metadata only: kind, source, size. Never the text or bytes.
    Log.i("Crossboard", "deliver kind=${item.getString("kind")} source=${item.getString("source")} listening=${listener != null}")
    val l = synchronized(this) {
      listener ?: run {
        if (pending.size >= MAX_PENDING) pending.removeFirst()
        pending.addLast(item)
        null
      }
    }
    if (l != null) main.post { l(item) }
  }

  /** Same text twice within 3 s (tile + power mode, or double observer) is sent once. */
  fun isDuplicateText(text: String): Boolean = synchronized(this) {
    val h = MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
    val now = System.currentTimeMillis()
    val dup = h == lastTextHash && now - lastTextAt < 3000
    lastTextHash = h
    lastTextAt = now
    dup
  }

  /** If JS isn't running, bring the app up so it can drain the queue and send. */
  fun ensureAppRunning(ctx: Context) {
    if (isJsListening) return
    ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
      it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(it)
    }
  }
}
