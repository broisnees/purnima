package com.margelo.nitro.app.appicons

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.os.Build
import java.time.LocalDate
import java.time.ZoneId

/**
 * Today's Bikram Sambat day as a status bar icon: a silent, ongoing notification whose small icon is
 * the day number drawn as a bitmap. It redraws at local midnight, when the phone starts, after an app
 * update, and when the clock or time zone changes, all without the app running.
 */
object DayBadge {
  private const val PREFS = "purnima.daybadge"
  private const val CHANNEL = "today"
  private const val ID = 0x7417
  const val ACTION_TICK = "app.purnima.calendar.DAY_BADGE_TICK"
  const val ACTION_OFF = "app.purnima.calendar.DAY_BADGE_OFF"

  private val MONTHS_NE = listOf("बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत")
  private val MONTHS_EN = listOf("Baishakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Asoj", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra")
  private val WEEKDAYS_NE = listOf("सोमबार", "मंगलबार", "बुधबार", "बिहीबार", "शुक्रबार", "शनिबार", "आइतबार")
  private val WEEKDAYS_EN = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")

  /** "off", "nepali" (Devanagari digits) or "latin". */
  fun mode(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("mode", "off") ?: "off"

  fun set(ctx: Context, mode: String) {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("mode", mode).apply()
    refresh(ctx)
  }

  fun refresh(ctx: Context) {
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    schedule(ctx)
    val mode = mode(ctx)
    if (mode == "off") {
      nm.cancel(ID)
      return
    }
    val today = LocalDate.now()
    val bs = bsDate(ctx, today) ?: run { nm.cancel(ID); return }
    val nepali = mode == "nepali"
    if (nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, if (nepali) "आजको मिति" else "Today's date", NotificationManager.IMPORTANCE_LOW).apply {
        setShowBadge(false)
        setSound(null, null)
        enableVibration(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      })
    }
    val day = if (nepali) devanagari(bs.third.toString()) else bs.third.toString()
    val year = if (nepali) devanagari(bs.first.toString()) else bs.first.toString()
    val month = (if (nepali) MONTHS_NE else MONTHS_EN)[bs.second]
    val weekday = (if (nepali) WEEKDAYS_NE else WEEKDAYS_EN)[today.dayOfWeek.value - 1]
    val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
      PendingIntent.getActivity(ctx, ID, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val notification = Notification.Builder(ctx, CHANNEL)
      .setSmallIcon(Icon.createWithBitmap(glyph(ctx, day)))
      .setContentTitle("$month $day, $year")
      .setContentText(weekday)
      .setOngoing(true)
      .setShowWhen(false)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_STATUS)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setColor(0xFF1B4ED8.toInt())
      .apply { if (open != null) setContentIntent(open) }
      .addAction(Notification.Action.Builder(null, if (nepali) "बन्द गर्नुहोस्" else "Turn off",
        PendingIntent.getBroadcast(ctx, ID + 1, Intent(ctx, DayBadgeReceiver::class.java).setAction(ACTION_OFF),
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)).build())
      .build()
    try {
      nm.notify(ID, notification)
    } catch (_: SecurityException) {
      // Notifications are off; nothing to draw.
    }
  }

  /**
   * The midnight tick, kept while the badge or the Today launcher icon needs it. Exact where the app may
   * set exact alarms (USE_EXACT_ALARM), so the icon turns over at midnight rather than whenever Doze
   * allows; DATE_CHANGED backs it up either way.
   */
  fun schedule(ctx: Context) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val tick = PendingIntent.getBroadcast(ctx, ID, Intent(ctx, DayBadgeReceiver::class.java).setAction(ACTION_TICK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    if (mode(ctx) == "off" && !DayIcon.active(ctx)) {
      am.cancel(tick)
      return
    }
    val midnight = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 1_000
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
      am.setExactAndAllowWhileIdle(AlarmManager.RTC, midnight, tick)
    } else {
      am.setAndAllowWhileIdle(AlarmManager.RTC, midnight, tick)
    }
  }

  /**
   * The day number alone, like the clock beside it, in Baloo 2 ExtraBold (bundled, OFL): its
   * numerals stay round and solid at 24 dp where the system's Devanagari digits turn into a thin
   * blur. White on transparent; the status bar tints it. The ink fills the icon's height, and two
   * digits narrow only as much as the width needs.
   */
  private fun glyph(ctx: Context, text: String): Bitmap {
    val size = 96
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
      color = Color.WHITE
      textAlign = Paint.Align.CENTER
      typeface = font(ctx)
      textSize = 100f
    }
    val bounds = Rect()
    paint.getTextBounds(text, 0, text.length, bounds)
    paint.textSize *= (size * 0.84f) / bounds.height()
    paint.getTextBounds(text, 0, text.length, bounds)
    if (bounds.width() > size * 0.98f) paint.textScaleX = (size * 0.98f) / bounds.width()
    paint.getTextBounds(text, 0, text.length, bounds)
    Canvas(bitmap).drawText(text, size / 2f, size / 2f - bounds.exactCenterY(), paint)
    return bitmap
  }

  private var cached: Typeface? = null

  private fun font(ctx: Context): Typeface = cached ?: runCatching {
    Typeface.Builder(ctx.assets, "fonts/Baloo2.ttf").setFontVariationSettings("'wght' 800").build()
  }.getOrNull().let { it ?: Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }.also { cached = it }

  private fun devanagari(s: String) = s.map { if (it in '0'..'9') '०' + (it - '0') else it }.joinToString("")

  /** "Tuesday, Poush 7, 2083" for screens drawn without JS (the moon screensaver); the weekday alone past the table. */
  fun dateLine(ctx: Context, date: LocalDate, nepali: Boolean): String {
    val weekday = (if (nepali) WEEKDAYS_NE else WEEKDAYS_EN)[date.dayOfWeek.value - 1]
    val (year, month, day) = bsDate(ctx, date) ?: return weekday
    val name = (if (nepali) MONTHS_NE else MONTHS_EN)[month]
    return if (nepali) "$weekday, $name ${devanagari("$day")}, ${devanagari("$year")}" else "$weekday, $name $day, $year"
  }

  /** (BS year, month 0-11, day) from the app's month table in res/raw/months. */
  internal fun bsDate(ctx: Context, date: LocalDate): Triple<Int, Int, Int>? {
    val res = ctx.resources.getIdentifier("months", "raw", ctx.packageName).takeIf { it != 0 } ?: return null
    val data = ctx.resources.openRawResource(res).bufferedReader().use { it.readLines() }
    var day = date.toEpochDay() - data[0].toLong()
    if (day >= 0) for ((index, digit) in data[1].withIndex()) {
      val length = 29 + digit.digitToInt()
      if (day < length) return Triple(1970 + index / 12, index % 12, day.toInt() + 1)
      day -= length
    }
    return null
  }
}

/**
 * Redraws the day badge and moves the Today launcher icon to the new day at midnight, on phone start,
 * after an app update, and on clock changes.
 */
class DayBadgeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == DayBadge.ACTION_OFF) {
      DayBadge.set(context, "off")
      return
    }
    runCatching { DayIcon.sync(context) }
    DayBadge.refresh(context)
  }
}
