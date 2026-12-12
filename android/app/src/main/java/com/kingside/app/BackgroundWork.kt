package com.kingside.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.uimanager.ViewManager

private const val TASK = "KingsideBackgroundWork"
private const val TITLE = "title"
private const val PROGRESS_ID = 1
private const val FINISHED_ID = 2
private const val PROGRESS_CHANNEL = "progress"
private const val FINISHED_CHANNEL = "finished"

private fun notification(context: Context, channel: String, title: String): NotificationCompat.Builder {
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
        NotificationChannel(PROGRESS_CHANNEL, "Progress", NotificationManager.IMPORTANCE_LOW))
    manager.createNotificationChannel(
        NotificationChannel(FINISHED_CHANNEL, "Finished", NotificationManager.IMPORTANCE_DEFAULT))
  }
  val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
  return NotificationCompat.Builder(context, channel)
      .setSmallIcon(R.drawable.ic_stat_work)
      .setContentTitle(title)
      .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
}

private fun post(context: Context, id: Int, notification: Notification) {
  try {
    NotificationManagerCompat.from(context).notify(id, notification)
  } catch (e: SecurityException) {
    // Notifications were refused; the work itself carries on.
  }
}

/**
 * Keeps JS timers running while the app is in the background: React Native pauses them unless a
 * headless task is active. The task ends when JS says its work is done, which stops the service.
 */
class BackgroundWorkService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val title = intent?.getStringExtra(TITLE) ?: "Working"
    ServiceCompat.startForeground(
        this,
        PROGRESS_ID,
        notification(this, PROGRESS_CHANNEL, title).setOngoing(true).setProgress(0, 0, true).build(),
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    super.onStartCommand(intent, flags, startId)
    // A restarted process would have no work to resume
    return START_NOT_STICKY
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
      HeadlessJsTaskConfig(TASK, Arguments.createMap(), 0, true)

  // Android 15 limits how long a dataSync service may run, and crashes one that ignores this
  override fun onTimeout(startId: Int, fgsType: Int) {
    stopSelf()
  }
}

class BackgroundWorkModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private var title = ""

  override fun getName() = "BackgroundWork"

  // A reload takes the running work with it, and nothing would ever end the service
  override fun invalidate() {
    context.stopService(Intent(context, BackgroundWorkService::class.java))
    super.invalidate()
  }

  @ReactMethod
  fun start(title: String) {
    this.title = title
    try {
      ContextCompat.startForegroundService(
          context, Intent(context, BackgroundWorkService::class.java).putExtra(TITLE, title))
    } catch (e: IllegalStateException) {
      // Android refuses when the app is already in the background; the work then waits for it
      Log.w("BackgroundWork", "Could not start the service", e)
    }
  }

  @ReactMethod
  fun update(status: String, percent: Double) {
    val builder = notification(context, PROGRESS_CHANNEL, title)
        .setContentText(status)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setProgress(100, percent.toInt().coerceAtLeast(0), percent < 0)
    post(context, PROGRESS_ID, builder.build())
  }

  @ReactMethod
  fun finished(title: String) {
    post(context, FINISHED_ID, notification(context, FINISHED_CHANNEL, title)
        .setContentText("Finished. Tap to open Kingside.")
        .setAutoCancel(true)
        .build())
  }
}

class BackgroundWorkPackage : ReactPackage {
  @Deprecated("Legacy architecture")
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(BackgroundWorkModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}
