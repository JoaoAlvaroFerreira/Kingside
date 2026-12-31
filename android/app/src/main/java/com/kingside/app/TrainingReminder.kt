package com.kingside.app

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.TimePickerDialog
import android.content.BroadcastReceiver
import android.content.Context
import android.content.DialogInterface
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.text.format.DateFormat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.util.Calendar

private const val ACTION_REMIND = "com.kingside.app.TRAINING_REMINDER"
private const val CHANNEL = "training_reminder"
private const val NOTIFICATION_ID = 3
private const val PREFS = "training_reminder"

/**
 * One inexact alarm, re-armed for the next day each time it fires. JS decides the first time;
 * it is kept in preferences because alarms do not survive a reboot.
 */
private object Reminder {
  fun schedule(context: Context, at: Long, hour: Int, minute: Int) {
    prefs(context).edit().putLong("at", at).putInt("hour", hour).putInt("minute", minute).apply()
    alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(context))
  }

  fun cancel(context: Context) {
    prefs(context).edit().clear().apply()
    alarms(context).cancel(intent(context))
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
  }

  fun restore(context: Context) {
    val stored = prefs(context)
    val at = stored.getLong("at", 0)
    if (at == 0L) return
    val hour = stored.getInt("hour", 19)
    val minute = stored.getInt("minute", 0)
    schedule(context, if (at > System.currentTimeMillis()) at else next(hour, minute), hour, minute)
  }

  fun fire(context: Context) {
    val stored = prefs(context)
    if (stored.getLong("at", 0) == 0L) return
    val hour = stored.getInt("hour", 19)
    val minute = stored.getInt("minute", 0)
    schedule(context, next(hour, minute), hour, minute)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(
          NotificationChannel(CHANNEL, "Training reminder", NotificationManager.IMPORTANCE_DEFAULT))
    }
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val notification = NotificationCompat.Builder(context, CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_work)
        .setContentTitle("Time to train")
        .setContentText("You have lines due for review.")
        .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
        .setAutoCancel(true)
        .build()
    try {
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
    } catch (e: SecurityException) {
      // Notifications were turned off after the reminder was enabled
    }
  }

  private fun next(hour: Int, minute: Int): Long {
    val time = Calendar.getInstance()
    time.set(Calendar.HOUR_OF_DAY, hour)
    time.set(Calendar.MINUTE, minute)
    time.set(Calendar.SECOND, 0)
    time.set(Calendar.MILLISECOND, 0)
    if (time.timeInMillis <= System.currentTimeMillis()) time.add(Calendar.DAY_OF_MONTH, 1)
    return time.timeInMillis
  }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun alarms(context: Context) = context.getSystemService(AlarmManager::class.java)

  private fun intent(context: Context): PendingIntent = PendingIntent.getBroadcast(
      context, 0,
      Intent(context, TrainingReminderReceiver::class.java).setAction(ACTION_REMIND),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}

class TrainingReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_REMIND -> Reminder.fire(context)
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> Reminder.restore(context)
    }
  }
}

class TrainingReminderModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName() = "TrainingReminder"

  @ReactMethod
  fun schedule(at: Double, hour: Double, minute: Double) {
    Reminder.schedule(context, at.toLong(), hour.toInt(), minute.toInt())
  }

  @ReactMethod
  fun cancel() {
    Reminder.cancel(context)
  }

  /** Resolves to the chosen hour and minute, or null if the dialog was dismissed. */
  @ReactMethod
  fun pickTime(hour: Double, minute: Double, dark: Boolean, promise: Promise) {
    val activity = context.currentActivity ?: return promise.resolve(null)
    activity.runOnUiThread {
      var picked: Pair<Int, Int>? = null
      val dialog = TimePickerDialog(
          activity,
          if (dark) R.style.TimePickerDark else R.style.TimePickerLight,
          { _, h, m -> picked = Pair(h, m) },
          hour.toInt(), minute.toInt(), DateFormat.is24HourFormat(activity))
      dialog.setOnDismissListener {
        promise.resolve(picked?.let { (h, m) ->
          Arguments.createMap().apply { putInt("hour", h); putInt("minute", m) }
        })
      }
      dialog.show()
      // The dialog's buttons take the app theme's black otherwise, unreadable on the dark one
      for (button in listOf(DialogInterface.BUTTON_POSITIVE, DialogInterface.BUTTON_NEGATIVE)) {
        dialog.getButton(button)?.setTextColor(Color.parseColor(if (dark) "#F2B544" else "#875700"))
      }
    }
  }
}

class TrainingReminderPackage : ReactPackage {
  @Deprecated("Legacy architecture")
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(TrainingReminderModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}
