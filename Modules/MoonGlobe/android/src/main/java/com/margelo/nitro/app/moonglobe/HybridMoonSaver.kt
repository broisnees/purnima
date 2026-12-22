package com.margelo.nitro.app.moonglobe

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost

/** Opens the app's MoonSaverActivity and keeps the choices it and MoonDream read. */
class HybridMoonSaver : HybridMoonSaverSpec() {
  override fun configure(orientation: String, clock: Boolean, nepali: Boolean) {
    AndroidHost.context.applicationContext.getSharedPreferences("purnima.moonsaver", Context.MODE_PRIVATE).edit()
      .putString("orientation", orientation).putBoolean("clock", clock).putBoolean("nepali", nepali).apply()
  }

  override fun start(date: String, tithi: String, elongation: Double) {
    Handler(Looper.getMainLooper()).post {
      runCatching {
        val activity = AndroidHost.activity
        activity.startActivity(Intent().setClassName(activity, "${activity.packageName}.MoonSaverActivity"))
      }
    }
  }

  override fun openSystemSettings(): Promise<Boolean> {
    val promise = Promise<Boolean>()
    Handler(Looper.getMainLooper()).post {
      promise.resolve(runCatching {
        AndroidHost.activity.startActivity(Intent(Settings.ACTION_DREAM_SETTINGS))
        true
      }.getOrDefault(false))
    }
    return promise
  }

  companion object : HybridMoonSaverSpec.Companion {
    override fun constructor() = HybridMoonSaver()
  }
}
