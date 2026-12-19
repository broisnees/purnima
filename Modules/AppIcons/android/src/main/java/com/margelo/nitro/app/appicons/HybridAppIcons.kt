package com.margelo.nitro.app.appicons

import android.app.WallpaperManager
import android.content.Intent
import android.content.ComponentName
import android.os.Handler
import android.os.Looper
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost

class HybridAppIcons : HybridAppIconsSpec() {
  override fun currentIcon(): Promise<String> {
    val promise = Promise<String>()
    Handler(Looper.getMainLooper()).post {
      promise.resolve(runCatching { DayIcon.current(AndroidHost.activity.applicationContext) }.getOrDefault("Ink"))
    }
    return promise
  }

  override fun selectIcon(name: String): Promise<Boolean> {
    val promise = Promise<Boolean>()
    Handler(Looper.getMainLooper()).post {
      promise.resolve(runCatching { DayIcon.select(AndroidHost.activity.applicationContext, name) }.getOrDefault(false))
    }
    return promise
  }

  private val styles = listOf("Charcoal", "Paper", "Midnight", "Orbit", "Bloom", "Tide", "Moon")

  override fun wallpaperStyle(): Promise<String> {
    val promise = Promise<String>()
    Handler(Looper.getMainLooper()).post {
      promise.resolve(runCatching {
        val activity = AndroidHost.activity
        val current = WallpaperManager.getInstance(activity).wallpaperInfo?.component
        styles.firstOrNull { current == componentForWallpaper(it) }?.lowercase()
          ?: activity.getSharedPreferences("wallpaper", 0).getString("preview", "charcoal")
      }.getOrNull() ?: "charcoal")
    }
    return promise
  }

  private fun componentForWallpaper(style: String): ComponentName {
    val pkg = AndroidHost.activity.packageName
    return ComponentName(pkg, "$pkg.${style}Wallpaper")
  }

  override fun openWallpaper(name: String, runShortcut: Boolean): Promise<Boolean> {
    val promise = Promise<Boolean>()
    Handler(Looper.getMainLooper()).post {
      promise.resolve(runCatching {
        val activity = AndroidHost.activity
        val style = styles.first { it.lowercase() == name }
        val intent = Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
          .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, componentForWallpaper(style))
        activity.startActivity(intent)
        activity.getSharedPreferences("wallpaper", 0).edit().putString("preview", name).apply()
        true
      }.getOrDefault(false))
    }
    return promise
  }

  companion object : HybridAppIconsSpec.Companion {
    override fun constructor() = HybridAppIcons()
  }

  override fun setDayBadge(mode: String): Promise<Boolean> {
    val promise = Promise<Boolean>()
    Handler(Looper.getMainLooper()).post {
      promise.resolve(runCatching {
        require(mode == "off" || mode == "nepali" || mode == "latin")
        DayBadge.set(AndroidHost.activity.applicationContext, mode)
        true
      }.getOrDefault(false))
    }
    return promise
  }

  override fun dayBadgeMode(): Promise<String> {
    val promise = Promise<String>()
    promise.resolve(runCatching { DayBadge.mode(AndroidHost.activity.applicationContext) }.getOrDefault("off"))
    return promise
  }
}
