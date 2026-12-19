package com.margelo.nitro.app.alarms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The armed alarm went off. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != AlarmEngine.ACTION_FIRE) return
    val id = intent.getStringExtra(AlarmEngine.EXTRA_ID) ?: return
    AlarmEngine.fire(context, id)
  }
}

/** Done and Snooze buttons on the notification. Handled here, so JavaScript does not need to start. */
class AlarmActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra(AlarmEngine.EXTRA_ID) ?: return
    when (intent.action) {
      AlarmEngine.ACTION_DONE -> AlarmEngine.done(context, id)
      AlarmEngine.ACTION_SNOOZE -> AlarmEngine.snooze(context, id, "", "")
    }
  }
}

/** Alarms do not survive a reboot or an app update, and clock changes move them: re-arm. */
class AlarmBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_TIMEZONE_CHANGED -> {
        AlarmEngine.shiftForZoneChange(context)
        AlarmEngine.rearmAll(context, alertMissed = false)
      }
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
      "android.intent.action.QUICKBOOT_POWERON",
      -> AlarmEngine.rearmAll(context)
    }
  }
}
