package com.margelo.nitro.app.appupdate

import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.util.concurrent.atomic.AtomicInteger

/**
 * Google Play In-App Updates. Play shows its own dialog; this only asks and reports. Off Play (a
 * sideloaded APK, an emulator without Play) nothing throws: a check comes back as `failed`.
 */
class HybridAppUpdate : HybridAppUpdateSpec() {
  private val ctx get() = AndroidHost.context.applicationContext
  private val manager: AppUpdateManager by lazy { AppUpdateManagerFactory.create(ctx) }

  private fun info() = runCatching {
    val pm = ctx.packageManager
    if (Build.VERSION.SDK_INT >= 33) pm.getPackageInfo(ctx.packageName, PackageManager.PackageInfoFlags.of(0))
    else @Suppress("DEPRECATION") pm.getPackageInfo(ctx.packageName, 0)
  }.getOrNull()

  override fun version(): String = info()?.versionName ?: ""

  override fun build(): String {
    val p = info() ?: return ""
    return if (Build.VERSION.SDK_INT >= 28) p.longVersionCode.toString() else @Suppress("DEPRECATION") p.versionCode.toString()
  }

  override fun check(): Promise<UpdateCheck> {
    val promise = Promise<UpdateCheck>()
    val none = UpdateCheck(false, 0.0, false, false, 0.0, -1.0, downloaded = false, failed = true)
    try {
      manager.appUpdateInfo
        .addOnSuccessListener { u ->
          val downloaded = u.installStatus() == InstallStatus.DOWNLOADED
          val available = u.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE ||
            u.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
          promise.resolve(UpdateCheck(
            available = available || downloaded,
            versionCode = u.availableVersionCode().toDouble(),
            immediate = u.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE),
            flexible = u.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE),
            priority = u.updatePriority().toDouble(),
            staleDays = (u.clientVersionStalenessDays() ?: -1).toDouble(),
            downloaded = downloaded,
            failed = false,
          ))
        }
        .addOnFailureListener { promise.resolve(none) }
    } catch (_: Throwable) {
      promise.resolve(none)
    }
    return promise
  }

  override fun start(immediate: Boolean): Promise<Boolean> {
    val promise = Promise<Boolean>()
    val activity = runCatching { AndroidHost.activity }.getOrNull()
    if (activity == null) {
      promise.resolve(false)
      return promise
    }
    val type = if (immediate) AppUpdateType.IMMEDIATE else AppUpdateType.FLEXIBLE
    activity.runOnUiThread {
      try {
        manager.appUpdateInfo.addOnSuccessListener { u ->
          val resumable = u.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
          if (!(u.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE || resumable) || !u.isUpdateTypeAllowed(type)) {
            promise.resolve(false)
            return@addOnSuccessListener
          }
          // Flexible: resolve when the download finishes, so JavaScript can offer the restart.
          var listener: InstallStateUpdatedListener? = null
          if (!immediate) {
            listener = InstallStateUpdatedListener { state ->
              when (state.installStatus()) {
                InstallStatus.DOWNLOADED -> { listener?.let(manager::unregisterListener); promise.resolve(true) }
                InstallStatus.FAILED, InstallStatus.CANCELED -> { listener?.let(manager::unregisterListener); promise.resolve(false) }
                else -> Unit
              }
            }
            manager.registerListener(listener)
          }
          var launcher: androidx.activity.result.ActivityResultLauncher<IntentSenderRequest>? = null
          val registered = activity.activityResultRegistry.register(
            "purnima_update_${seq.incrementAndGet()}",
            ActivityResultContracts.StartIntentSenderForResult(),
          ) { result ->
            launcher?.unregister()
            val ok = result.resultCode == android.app.Activity.RESULT_OK
            // Immediate installs restart the app on success; a refusal or failure lands here.
            if (immediate || !ok) {
              listener?.let(manager::unregisterListener)
              promise.resolve(ok)
            }
          }
          launcher = registered
          val started = runCatching {
            manager.startUpdateFlowForResult(u, registered, AppUpdateOptions.newBuilder(type).build())
          }.getOrDefault(false)
          if (!started) {
            registered.unregister()
            listener?.let(manager::unregisterListener)
            promise.resolve(false)
          }
        }.addOnFailureListener { promise.resolve(false) }
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
    return promise
  }

  override fun complete() {
    runCatching { manager.completeUpdate() }
  }

  companion object : HybridAppUpdateSpec.Companion {
    private val seq = AtomicInteger()
    override fun constructor() = HybridAppUpdate()
  }
}
