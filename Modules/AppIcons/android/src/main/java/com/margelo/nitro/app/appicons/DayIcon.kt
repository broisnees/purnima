package com.margelo.nitro.app.appicons

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import java.time.LocalDate

/**
 * Launcher icon switching, including the "Today" icon: one activity-alias per Bikram Sambat day
 * (IconDay1 to IconDay32), of which only today's is enabled while Today is the chosen icon. The choice
 * lives in SharedPreferences so DayBadgeReceiver can move to the next day's alias at midnight without
 * the app running. Exactly one launcher alias is enabled at any time: the new one is enabled before the
 * old ones are disabled, and nothing is touched when the right alias is already the only one on, since
 * some launchers drop a home screen shortcut whenever its alias goes away.
 *
 * Android closes a task when the alias it was launched through is disabled, so a switch never runs
 * while the app is on screen: the choice is saved at once and the aliases change when the app goes
 * to the background (or at the next midnight tick, boot or update).
 */
object DayIcon {
  private const val PREFS = "purnima.dayicon"
  const val TODAY = "Today"

  /** The fixed choices, in picker order. Ink is the manifest's default. */
  val fixed = listOf("Ink", "Porcelain", "Midnight", "Orbit", "Cobalt", "Vermilion", "Shell", "Dawn", "Lagoon")

  /**
   * Today's looks, each with Nepali digits or, with an "L" added, English ones: "" Round (the original
   * set), "S" Classic serif, "M" Clean, then the colours "N" Night, "C" Crimson, "B" Blue, "G" Forest,
   * "Y" Marigold and "P" Full moon. The picker names one as "Today" or "Today:<style>".
   * scripts/day-looks.py draws them.
   */
  val styles = listOf("", "S", "M", "N", "C", "B", "G", "Y", "P").flatMap { listOf(it, it + "L") }
  private val aliases = (fixed + styles.flatMap { st -> (1..32).map { "Day$st$it" } }).toSet()

  private fun style(ctx: Context): String =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("style", "")?.takeIf { it in styles } ?: ""

  /** Whether Today is the chosen icon. */
  fun active(ctx: Context): Boolean = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("on", false)

  /** The chosen icon's name as the picker knows it: a fixed choice, "Today" or "Today:<style>". */
  fun current(ctx: Context): String {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("choice", null)?.let { return it }
    val on = enabled(ctx).firstOrNull() ?: "Ink"
    if (!on.startsWith("Day")) return on
    val st = style(ctx)
    return if (st.isEmpty()) TODAY else "$TODAY:$st"
  }

  /** Switches the launcher icon to a fixed choice or to Today. False when the name is unknown. */
  fun select(ctx: Context, name: String): Boolean {
    val today = name == TODAY || name.startsWith("$TODAY:")
    val st = if (name.startsWith("$TODAY:")) name.substringAfter(':') else ""
    if (today && st !in styles) return false
    if (!today && name !in fixed) return false
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", today).putString("choice", name)
      .apply { if (today) putString("style", st) }.commit()
    if (today && DayBadge.bsDate(ctx, LocalDate.now()) == null) return false
    sync(ctx)
    DayBadge.schedule(ctx)
    return true
  }

  /** Puts the saved choice on the launcher: now when the app is in the background, else once it is. */
  fun sync(ctx: Context) {
    val alias = if (active(ctx)) {
      val day = DayBadge.bsDate(ctx, LocalDate.now())?.third ?: return
      "Day${style(ctx)}$day"
    } else {
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("choice", null)?.takeIf { it in fixed } ?: return
    }
    whenHidden(ctx) { show(ctx, alias) }
  }

  private var pending: (() -> Unit)? = null
  private var hooked = false

  private fun foreground(ctx: Context): Boolean {
    val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val me = am.runningAppProcesses?.firstOrNull { it.pid == android.os.Process.myPid() } ?: return false
    return me.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }

  /** Runs `action` now if no screen of the app is showing, else when the app's activity stops. */
  private fun whenHidden(ctx: Context, action: () -> Unit) {
    if (!foreground(ctx)) {
      action()
      return
    }
    pending = action
    val app = ctx.applicationContext as? Application ?: return
    if (hooked) return
    hooked = true
    app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
      override fun onActivityStopped(activity: Activity) {
        if (activity.isChangingConfigurations) return
        val run = pending ?: return
        pending = null
        runCatching(run)
      }
      override fun onActivityCreated(activity: Activity, state: Bundle?) {}
      override fun onActivityStarted(activity: Activity) {}
      override fun onActivityResumed(activity: Activity) {}
      override fun onActivityPaused(activity: Activity) {}
      override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
      override fun onActivityDestroyed(activity: Activity) {}
    })
  }

  /** Moves the Today icon to today's alias. Does nothing when Today is not chosen or the day is unchanged. */
  fun refresh(ctx: Context): Boolean {
    if (!active(ctx)) return false
    sync(ctx)
    return true
  }

  private fun show(ctx: Context, name: String) {
    val pm = ctx.packageManager
    val on = enabled(ctx)
    if (name !in on) {
      pm.setComponentEnabledSetting(component(ctx, name), PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP)
    }
    for (other in on) if (other != name) {
      pm.setComponentEnabledSetting(component(ctx, other), PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
        PackageManager.DONT_KILL_APP)
    }
  }

  private fun component(ctx: Context, name: String) = ComponentName(ctx.packageName, "${ctx.packageName}.Icon$name")

  /** The launcher aliases that are on. One query: asking about each of the hundreds of aliases takes far longer. */
  private fun enabled(ctx: Context): List<String> {
    val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(ctx.packageName)
    val prefix = "${ctx.packageName}.Icon"
    return ctx.packageManager.queryIntentActivities(launcher, 0).map { it.activityInfo.name.removePrefix(prefix) }.filter { it in aliases }
  }
}
