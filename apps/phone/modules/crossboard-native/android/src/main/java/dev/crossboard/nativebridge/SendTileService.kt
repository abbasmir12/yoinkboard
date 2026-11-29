package dev.crossboard.nativebridge

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** Quick Settings tile: copy anything, pull down the shade, tap "Send clipboard". */
class SendTileService : TileService() {
  override fun onStartListening() {
    qsTile?.apply { state = Tile.STATE_INACTIVE; label = "Send clipboard"; updateTile() }
  }

  @SuppressLint("StartActivityAndCollapseDeprecated")
  override fun onClick() {
    val i = Intent(this, ClipReaderActivity::class.java)
      .putExtra(ClipReaderActivity.EXTRA_SOURCE, "tile")
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (Build.VERSION.SDK_INT >= 34) {
      // API 34+: the Intent overload throws; a PendingIntent is required.
      val pi = PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      startActivityAndCollapse(pi)
    } else {
      @Suppress("DEPRECATION") startActivityAndCollapse(i)
    }
  }
}
