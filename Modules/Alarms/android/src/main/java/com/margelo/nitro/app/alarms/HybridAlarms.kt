package com.margelo.nitro.app.alarms

import android.Manifest
import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.invoke
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

class HybridAlarms : HybridAlarmsSpec() {
  private val main = Handler(Looper.getMainLooper())
  private val ctx: Context
    get() = AndroidHost.context.applicationContext

  override fun setReminder(id: String, title: String, body: String, times: DoubleArray, alarm: Boolean) {
    AlarmEngine.set(ctx, id, title, body, times.map { it.toLong() }, alarm)
  }

  override fun cancelReminder(id: String) {
    AlarmEngine.remove(ctx, id)
    AlarmEngine.cancelNotification(ctx, id)
  }

  override fun retainOnly(ids: Array<String>) {
    val keep = ids.toHashSet()
    for (id in AlarmEngine.ids(ctx)) if (id !in keep) AlarmEngine.remove(ctx, id)
  }

  override fun drainEvents(): String = AlarmEngine.drainEvents(ctx)

  override fun health(): AlarmHealth =
    AlarmHealth(
      notifications = AlarmEngine.notificationsEnabled(ctx),
      exact = AlarmEngine.canScheduleExact(ctx),
      unrestricted = AlarmEngine.unrestricted(ctx),
    )

  override fun requestNotifications(): Promise<Boolean> =
    Promise.async {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
      ) {
        if (!AlarmEngine.notificationsEnabled(ctx)) openNotificationSettings()
        return@async AlarmEngine.notificationsEnabled(ctx)
      }
      suspendCancellableCoroutine { cont ->
        main.post {
          val activity = runCatching { AndroidHost.activity }.getOrNull()
          if (activity == null) {
            if (cont.isActive) cont.resume(false)
            return@post
          }
          // After a second refusal Android stops showing the dialog: send the user to settings.
          if (!activity.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) && asked(ctx)) {
            openNotificationSettings()
            if (cont.isActive) cont.resume(false)
            return@post
          }
          markAsked(ctx)
          var launcher: androidx.activity.result.ActivityResultLauncher<String>? = null
          val registered = activity.activityResultRegistry.register(
            "purnima_notif_${seq.incrementAndGet()}",
            ActivityResultContracts.RequestPermission(),
          ) { granted ->
            // One launcher per request: unregister it, or the registry keeps every callback alive.
            launcher?.unregister()
            if (cont.isActive) cont.resume(granted)
          }
          launcher = registered
          registered.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
      }
    }

  private fun openNotificationSettings() {
    val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
      .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { ctx.startActivity(intent) }
  }

  override fun openExactAlarmSettings() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + ctx.packageName))
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { ctx.startActivity(intent) }
  }

  override fun requestBatteryExemption() {
    val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.packageName))
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val ok = runCatching { ctx.startActivity(direct) }.isSuccess
    if (!ok) {
      runCatching {
        ctx.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
  }

  override fun setListener(listener: Callback<() -> Unit>?) {
    AlarmEngine.onEvent = listener?.let { cb -> { main.post { cb() } } }
    current = listener
    ensureLifecycle(ctx)
  }

  override fun setLabels(done: String, snooze: String, channel: String) {
    AlarmEngine.setLabels(ctx, done, snooze, channel)
  }

  override fun test(title: String, body: String, delayMs: Double) {
    AlarmEngine.set(ctx, TEST_ID, title, body, listOf(System.currentTimeMillis() + delayMs.toLong()))
  }

  companion object : HybridAlarmsSpec.Companion {
    private const val TEST_ID = "__test__"
    private val seq = AtomicInteger()
    @Volatile private var current: Callback<() -> Unit>? = null
    @Volatile private var lifecycleRegistered = false

    override fun constructor() = HybridAlarms()

    private fun asked(ctx: Context) =
      ctx.getSharedPreferences("purnima_perms", Context.MODE_PRIVATE).getBoolean("notif_asked", false)

    private fun markAsked(ctx: Context) =
      ctx.getSharedPreferences("purnima_perms", Context.MODE_PRIVATE).edit().putBoolean("notif_asked", true).apply()

    /** Tells JavaScript when the app returns to the foreground, so it re-reads events and health. */
    private fun ensureLifecycle(ctx: Context) {
      if (lifecycleRegistered) return
      val app = ctx as? Application ?: return
      lifecycleRegistered = true
      AlarmEngine.ensureChannel(ctx)
      app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
        override fun onActivityResumed(activity: Activity) { current?.invoke() }
        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
        override fun onActivityStarted(activity: Activity) {}
        override fun onActivityPaused(activity: Activity) {}
        override fun onActivityStopped(activity: Activity) {}
        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
        override fun onActivityDestroyed(activity: Activity) {}
      })
    }
  }
}
