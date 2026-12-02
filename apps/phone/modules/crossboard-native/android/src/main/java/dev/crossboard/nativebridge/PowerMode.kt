package dev.crossboard.nativebridge

import android.Manifest
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings

/**
 * Power mode (opt-in, docs/DECISIONS.md ADR-013). Android 10+ never tells a background app that the
 * clipboard changed, but ClipboardService logs "Denying clipboard access to <our package>" every
 * time it skips our registered listener. With READ_LOGS (granted once via adb) we watch for that one
 * line, then start the invisible ClipReaderActivity, which may read the clipboard while focused.
 * Starting an activity from the background needs "Display over other apps".
 *
 * Privacy: we read only ClipboardService lines, match one fixed string, and never store, forward
 * or log any log content.
 */
class PowerMode(private val ctx: Context) {
  private var thread: Thread? = null
  @Volatile private var process: Process? = null
  @Volatile private var running = false
  private val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
  // Never invoked in the background; it exists so ClipboardService checks (and logs) our access.
  private val noop = ClipboardManager.OnPrimaryClipChangedListener { }

  @Volatile var triggers = 0
    private set

  val isRunning: Boolean get() = running

  fun start(): Boolean {
    if (running) return true
    if (!Status.readLogsGranted(ctx)) return false
    running = true
    cm.addPrimaryClipChangedListener(noop)
    thread = Thread({ watch() }, "crossboard-logwatch").apply { isDaemon = true; start() }
    return true
  }

  fun stop() {
    running = false
    cm.removePrimaryClipChangedListener(noop)
    process?.destroy()
    process = null
    thread = null
  }

  private fun watch() {
    val needle = "Denying clipboard access to ${ctx.packageName}"
    while (running) {
      try {
        // -T 1: start from now (no history); only ClipboardService, everything else silenced.
        val p = ProcessBuilder("logcat", "-T", "1", "-v", "brief", "ClipboardService:*", "*:S")
          .redirectErrorStream(true).start()
        process = p
        p.inputStream.bufferedReader().useLines { lines ->
          for (line in lines) {
            if (!running) break
            if (line.contains(needle)) {
              triggers++
              launchReader()
            }
          }
        }
      } catch (_: Exception) {
        // logcat died or was denied; retry after a pause unless stopped.
      }
      if (running) Thread.sleep(2000)
    }
  }

  private fun launchReader() {
    val i = Intent(ctx, ClipReaderActivity::class.java)
      .putExtra(ClipReaderActivity.EXTRA_SOURCE, "auto")
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION or Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS)
    try { ctx.startActivity(i) } catch (_: Exception) { /* background start blocked: overlay permission missing */ }
  }
}

object Status {
  fun readLogsGranted(ctx: Context) =
    ctx.checkSelfPermission(Manifest.permission.READ_LOGS) == PackageManager.PERMISSION_GRANTED

  fun overlayGranted(ctx: Context) = Settings.canDrawOverlays(ctx)

  fun mediaGranted(ctx: Context) =
    ctx.checkSelfPermission(Manifest.permission.READ_MEDIA_IMAGES) == PackageManager.PERMISSION_GRANTED
}
