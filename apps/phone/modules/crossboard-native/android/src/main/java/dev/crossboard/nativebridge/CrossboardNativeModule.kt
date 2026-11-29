package dev.crossboard.nativebridge

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CrossboardNativeModule : Module() {
  private val ctx: Context get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("CrossboardNative")
    Events("onItem")

    OnStartObserving("onItem") { Bridge.attach { sendEvent("onItem", it) } }
    OnStopObserving("onItem") { Bridge.detach() }

    /** Items captured while JS wasn't listening. */
    Function("drain") { Bridge.drain() }

    AsyncFunction("startService") {
      val i = Intent(ctx, SyncService::class.java)
      if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
      true
    }
    AsyncFunction("stopService") { ctx.stopService(Intent(ctx, SyncService::class.java)); true }

    Function("setOption") { key: String, value: Boolean ->
      require(key == SyncService.KEY_SCREENSHOTS || key == SyncService.KEY_POWER) { "unknown option" }
      SyncService.prefs(ctx).edit().putBoolean(key, value).apply()
      SyncService.instance?.applyConfig()
      true
    }

    Function("status") {
      val s = SyncService.instance
      val p = SyncService.prefs(ctx)
      mapOf(
        "serviceRunning" to (s != null),
        "autoScreenshots" to p.getBoolean(SyncService.KEY_SCREENSHOTS, true),
        "screenshotsRunning" to (s?.screenshotsRunning == true),
        "powerMode" to p.getBoolean(SyncService.KEY_POWER, false),
        "powerRunning" to (s?.powerRunning == true),
        "powerTriggers" to (s?.powerTriggers ?: 0),
        "readLogs" to Status.readLogsGranted(ctx),
        "overlay" to Status.overlayGranted(ctx),
        "media" to Status.mediaGranted(ctx),
        "packageName" to ctx.packageName,
      )
    }

    Function("openOverlaySettings") {
      ctx.startActivity(
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${ctx.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
      true
    }

    /** Deletes a file this module copied into cache/outbox, once JS has sent it. */
    Function("discard") { path: String ->
      val f = java.io.File(path)
      val outbox = java.io.File(ctx.cacheDir, "outbox").canonicalPath
      if (f.canonicalPath.startsWith(outbox)) f.delete() else false
    }
  }
}
