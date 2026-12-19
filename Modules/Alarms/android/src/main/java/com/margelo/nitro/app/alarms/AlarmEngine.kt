package com.margelo.nitro.app.alarms

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

/**
 * Everything that has to keep working while JavaScript is not running: the reminder schedule,
 * arming the next alarm, posting notifications, Done and Snooze, and re-arming after a reboot.
 *
 * State lives in SharedPreferences so receivers can read it in a fresh process. Each reminder
 * keeps its upcoming fire times; only the earliest is armed with AlarmManager.
 */
internal object AlarmEngine {
  const val ACTION_FIRE = "app.purnima.calendar.alarms.FIRE"
  const val ACTION_DONE = "app.purnima.calendar.alarms.DONE"
  const val ACTION_SNOOZE = "app.purnima.calendar.alarms.SNOOZE"
  const val EXTRA_ID = "id"
  const val SNOOZE_MS = 10 * 60_000L
  private const val CHANNEL = "reminders"
  /** Alarm reminders: alarm volume, a looping alarm tone, kept apart so each has its own settings. */
  private const val ALARM_CHANNEL = "alarms"
  /** An unanswered alarm stops ringing after this long; the notification stays until then. */
  private const val ALARM_RING_MS = 5 * 60_000L
  private const val PREFS = "purnima_alarms"
  private const val EVENTS = "events"
  /** The time zone the stored times were computed in, so a zone change keeps their wall-clock time. */
  private const val ZONE = "zone"
  /** A reminder missed while the phone was off still alerts if it is at most this old. */
  private const val MISSED_WINDOW_MS = 12 * 3600_000L

  @Volatile var onEvent: (() -> Unit)? = null

  data class Reminder(val title: String, val body: String, val times: List<Long>, val alarm: Boolean = false)

  private fun prefs(ctx: Context): SharedPreferences =
    ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun key(id: String) = "r.$id"

  @Synchronized
  fun load(ctx: Context, id: String): Reminder? {
    val raw = prefs(ctx).getString(key(id), null) ?: return null
    return try {
      val o = JSONObject(raw)
      val arr = o.getJSONArray("ts")
      Reminder(o.getString("t"), o.optString("b"), List(arr.length()) { arr.getLong(it) }, o.optBoolean("a", false))
    } catch (_: Throwable) {
      null
    }
  }

  @Synchronized
  fun save(ctx: Context, id: String, r: Reminder) {
    val o = JSONObject().put("t", r.title).put("b", r.body).put("ts", JSONArray(r.times)).put("a", r.alarm)
    prefs(ctx).edit().putString(key(id), o.toString()).commit()
  }

  @Synchronized
  fun ids(ctx: Context): List<String> =
    prefs(ctx).all.keys.filter { it.startsWith("r.") }.map { it.substring(2) }

  @Synchronized
  fun remove(ctx: Context, id: String) {
    prefs(ctx).edit().remove(key(id)).commit()
    alarmManager(ctx).cancel(fireIntent(ctx, id))
  }

  fun set(ctx: Context, id: String, title: String, body: String, times: List<Long>, alarm: Boolean = false) {
    val now = System.currentTimeMillis()
    val upcoming = times.filter { it > now }.sorted().distinct()
    if (upcoming.isEmpty()) {
      remove(ctx, id)
      return
    }
    save(ctx, id, Reminder(title, body, upcoming, alarm))
    prefs(ctx).edit().putString(ZONE, TimeZone.getDefault().id).apply()
    arm(ctx, id, upcoming.first(), alarm)
  }

  /**
   * The phone moved to another time zone: a 9:00 reminder should still ring at 9:00 local time,
   * so every stored time keeps its wall-clock time in the new zone. The app recomputes the full
   * schedule when it next opens; this keeps it right until then.
   */
  @Synchronized
  fun shiftForZoneChange(ctx: Context) {
    val p = prefs(ctx)
    val zone = TimeZone.getDefault()
    val old = p.getString(ZONE, null)
    if (old != null && old != zone.id) {
      val was = TimeZone.getTimeZone(old)
      for (id in ids(ctx)) {
        val r = load(ctx, id) ?: continue
        save(ctx, id, r.copy(times = r.times.map { it + was.getOffset(it) - zone.getOffset(it) }.sorted()))
      }
    }
    p.edit().putString(ZONE, zone.id).commit()
  }

  // Events for JavaScript ----------------------------------------------------------------------

  @Synchronized
  fun addEvent(ctx: Context, type: String, id: String, at: Long) {
    val p = prefs(ctx)
    val arr = try { JSONArray(p.getString(EVENTS, "[]")) } catch (_: Throwable) { JSONArray() }
    arr.put(JSONObject().put("type", type).put("id", id).put("at", at))
    // Bounded: JavaScript drains on every launch, so this only grows while the app stays closed.
    while (arr.length() > 500) arr.remove(0)
    p.edit().putString(EVENTS, arr.toString()).commit()
    onEvent?.invoke()
  }

  @Synchronized
  fun drainEvents(ctx: Context): String {
    val p = prefs(ctx)
    val raw = p.getString(EVENTS, "[]") ?: "[]"
    p.edit().remove(EVENTS).commit()
    return raw
  }

  // Alarms -------------------------------------------------------------------------------------

  private fun alarmManager(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  fun canScheduleExact(ctx: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager(ctx).canScheduleExactAlarms()

  private fun reminderUri(id: String): Uri = Uri.parse("purnima://reminder/" + Uri.encode(id))

  private fun fireIntent(ctx: Context, id: String): PendingIntent {
    val intent = Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_FIRE).setData(reminderUri(id)).putExtra(EXTRA_ID, id)
    return PendingIntent.getBroadcast(ctx, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun arm(ctx: Context, id: String, at: Long, alarm: Boolean = false) {
    val am = alarmManager(ctx)
    val pi = fireIntent(ctx, id)
    try {
      // An alarm is armed as an alarm clock: the most exact kind, never delayed by Doze, and shown
      // as the next alarm in the status bar. Tapping that opens the app.
      if (alarm && canScheduleExact(ctx)) {
        val show = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
          PendingIntent.getActivity(ctx, 3, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        am.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), pi)
      } else if (canScheduleExact(ctx)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
      else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    } catch (_: SecurityException) {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }
  }

  /** Alarm went off: notify for everything due, then arm the next time. */
  fun fire(ctx: Context, id: String) {
    val r = load(ctx, id) ?: return
    val now = System.currentTimeMillis()
    val due = r.times.filter { it <= now + 2_000 }
    val rest = r.times.filter { it > now + 2_000 }
    if (due.isNotEmpty()) {
      notify(ctx, id, r.title, r.body, due.last(), r.alarm)
      addEvent(ctx, "fired", id, due.last())
    }
    // Keep the title even with no times left, so Snooze on the notification still knows it.
    save(ctx, id, r.copy(times = rest))
    if (rest.isNotEmpty()) arm(ctx, id, rest.first(), r.alarm)
  }

  /** After boot, an app update or a clock change: alert what was missed recently, re-arm the rest. */
  fun rearmAll(ctx: Context, alertMissed: Boolean = true) {
    val now = System.currentTimeMillis()
    for (id in ids(ctx)) {
      val r = load(ctx, id) ?: continue
      val missed = r.times.filter { it <= now }
      if (missed.isNotEmpty()) {
        // After a zone change a time can land just behind now; that is a shift, not a missed alert.
        if (alertMissed && now - missed.last() <= MISSED_WINDOW_MS) {
          notify(ctx, id, r.title, r.body, missed.last(), r.alarm)
          addEvent(ctx, "fired", id, missed.last())
        }
        val rest = r.times.filter { it > now }
        save(ctx, id, r.copy(times = rest))
        if (rest.isNotEmpty()) arm(ctx, id, rest.first(), r.alarm)
      } else if (r.times.isNotEmpty()) {
        arm(ctx, id, r.times.first(), r.alarm)
      }
    }
  }

  fun snooze(ctx: Context, id: String, title: String, body: String) {
    val at = System.currentTimeMillis() + SNOOZE_MS
    val r = load(ctx, id)
    val times = ((r?.times ?: emptyList()) + at).sorted()
    val alarm = r?.alarm == true
    save(ctx, id, Reminder(r?.title ?: title, r?.body ?: body, times, alarm))
    arm(ctx, id, times.first(), alarm)
    cancelNotification(ctx, id)
    addEvent(ctx, "snooze", id, at)
  }

  fun done(ctx: Context, id: String) {
    cancelNotification(ctx, id)
    addEvent(ctx, "done", id, System.currentTimeMillis())
  }

  // Notifications ------------------------------------------------------------------------------

  private fun notificationId(id: String) = id.hashCode()

  fun cancelNotification(ctx: Context, id: String) {
    (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(notificationId(id))
  }

  fun ensureChannel(ctx: Context) {
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL) != null) return
    val channel = NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Reminders you set in Purnima"
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 250, 150, 250)
      setSound(
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      lockscreenVisibility = Notification.VISIBILITY_PRIVATE
    }
    nm.createNotificationChannel(channel)
  }

  private fun ensureAlarmChannel(ctx: Context) {
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(ALARM_CHANNEL) != null) return
    val channel = NotificationChannel(ALARM_CHANNEL, "Alarms", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Reminders set to ring like an alarm"
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 600, 400, 600, 400, 600)
      setSound(
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    nm.createNotificationChannel(channel)
  }

  private fun actionIntent(ctx: Context, action: String, id: String, code: Int): PendingIntent {
    val intent = Intent(ctx, AlarmActionReceiver::class.java).setAction(action).setData(reminderUri(id)).putExtra(EXTRA_ID, id)
    return PendingIntent.getBroadcast(ctx, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun notify(ctx: Context, id: String, title: String, body: String, at: Long, alarm: Boolean = false) {
    ensureChannel(ctx)
    if (alarm) ensureAlarmChannel(ctx)
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra("purnima.reminder", id)
    }
    val content = launch?.let {
      PendingIntent.getActivity(ctx, notificationId(id), it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    // Routine alarms ("routine:<id>") show an alarm clock; one-off reminders show a bell.
    val routine = id.startsWith("routine:")
    val res = ctx.resources
    val icon = res.getIdentifier(if (routine) "ic_notification_alarm" else "ic_notification_reminder", "drawable", ctx.packageName)
      .takeIf { it != 0 }
      ?: res.getIdentifier("ic_notification", "drawable", ctx.packageName).takeIf { it != 0 }
      ?: android.R.drawable.ic_popup_reminder
    val builder = Notification.Builder(ctx, if (alarm) ALARM_CHANNEL else CHANNEL)
      .setSmallIcon(icon)
      .setContentTitle(title)
      .setWhen(at)
      .setShowWhen(true)
      .setCategory(if (alarm) Notification.CATEGORY_ALARM else Notification.CATEGORY_REMINDER)
      .setAutoCancel(true)
      .setColor(0xFF1B4ED8.toInt())
      .addAction(Notification.Action.Builder(null, label(ctx, "done", "Done"), actionIntent(ctx, ACTION_DONE, id, 1)).build())
      .addAction(Notification.Action.Builder(null, label(ctx, "snooze", "Snooze 10 min"), actionIntent(ctx, ACTION_SNOOZE, id, 2)).build())
    if (body.isNotEmpty()) builder.setContentText(body).setStyle(Notification.BigTextStyle().bigText(body))
    if (content != null) builder.setContentIntent(content)
    if (alarm) builder.setTimeoutAfter(ALARM_RING_MS)
    val notification = builder.build()
    // An alarm keeps sounding until Done, Snooze, a tap or a swipe.
    if (alarm) notification.flags = notification.flags or Notification.FLAG_INSISTENT
    try {
      nm.notify(notificationId(id), notification)
    } catch (_: SecurityException) {
      // Notifications not permitted: the event still reaches the app's list as overdue.
    }
  }

  fun setLabels(ctx: Context, done: String, snooze: String, channel: String) {
    prefs(ctx).edit().putString("label.done", done).putString("label.snooze", snooze).apply()
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    ensureChannel(ctx)
    nm.getNotificationChannel(CHANNEL)?.let { if (it.name != channel) { it.name = channel; nm.createNotificationChannel(it) } }
  }

  private fun label(ctx: Context, name: String, fallback: String): String =
    prefs(ctx).getString("label.$name", null) ?: fallback

  // Health ---------------------------------------------------------------------------------------

  fun notificationsEnabled(ctx: Context): Boolean =
    (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).areNotificationsEnabled()

  fun unrestricted(ctx: Context): Boolean =
    (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(ctx.packageName)
}
