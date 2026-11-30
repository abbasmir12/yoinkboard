package dev.crossboard.nativebridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder

/**
 * Foreground service that keeps the app (and its JS runtime, which owns the encrypted link) alive,
 * watches for screenshots, and runs power mode when enabled. Type connectedDevice: we hold a live
 * connection to the user's laptop.
 */
class SyncService : Service() {
  private var thread: HandlerThread? = null
  private var shots: ScreenshotObserver? = null
  private var power: PowerMode? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    startInForeground()
    val t = HandlerThread("crossboard-sync").apply { start() }
    thread = t
    applyConfig()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    applyConfig()
    return START_STICKY
  }

  override fun onDestroy() {
    shots?.unregister(); shots = null
    power?.stop(); power = null
    thread?.quitSafely(); thread = null
    instance = null
    super.onDestroy()
  }

  /** Re-reads the toggles; called on start and whenever JS changes a setting. */
  fun applyConfig() {
    val prefs = prefs(this)
    val wantShots = prefs.getBoolean(KEY_SCREENSHOTS, true) && Status.mediaGranted(this)
    if (wantShots && shots == null) shots = ScreenshotObserver(this, Handler(thread!!.looper)).also { it.register() }
    if (!wantShots) { shots?.unregister(); shots = null }

    val wantPower = prefs.getBoolean(KEY_POWER, false)
    if (wantPower) { power = power ?: PowerMode(this); power!!.start() } else { power?.stop(); power = null }
    updateNotification()
  }

  val powerRunning: Boolean get() = power?.isRunning == true
  val powerTriggers: Int get() = power?.triggers ?: 0
  val screenshotsRunning: Boolean get() = shots != null

  private fun startInForeground() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Background sync", NotificationManager.IMPORTANCE_MIN).apply {
        description = "Keeps Yoinkboard connected to your laptop"
        setShowBadge(false)
      })
    }
    val n = notification()
    if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    else startForeground(NOTIF_ID, n)
  }

  private fun updateNotification() {
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIF_ID, notification())
  }

  private fun notification(): Notification {
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
    }
    val parts = mutableListOf<String>()
    if (shots != null) parts += "screenshots"
    if (power?.isRunning == true) parts += "copied text"
    val text = if (parts.isEmpty()) "Connected to your laptop" else "Auto-sending ${parts.joinToString(" + ")}"
    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
    return b.setContentTitle("Yoinkboard")
      .setContentText(text)
      .setSmallIcon(android.R.drawable.ic_menu_upload)
      .setOngoing(true)
      .setContentIntent(open)
      .build()
  }

  companion object {
    private const val CHANNEL = "crossboard-sync"
    private const val NOTIF_ID = 4780
    const val KEY_SCREENSHOTS = "autoScreenshots"
    const val KEY_POWER = "powerMode"
    @Volatile var instance: SyncService? = null
      private set

    fun prefs(ctx: Context) = ctx.getSharedPreferences("crossboard.native", Context.MODE_PRIVATE)
  }
}
