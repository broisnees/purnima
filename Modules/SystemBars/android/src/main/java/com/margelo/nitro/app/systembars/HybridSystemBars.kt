package com.margelo.nitro.app.systembars

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import androidx.activity.OnBackPressedCallback
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.invoke
import com.margelo.nitro.renderer.AndroidHost

class HybridSystemBars : HybridSystemBarsSpec() {
  override fun setIconStyle(style: String) {
    val lightIcons = style == "light"
    Handler(Looper.getMainLooper()).post {
      val window = runCatching { AndroidHost.activity.window }.getOrNull() ?: return@post
      if (Build.VERSION.SDK_INT >= 30) {
        val mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        // APPEARANCE_LIGHT_* means dark icons for a light bar.
        window.insetsController?.setSystemBarsAppearance(if (lightIcons) 0 else mask, mask)
      } else {
        @Suppress("DEPRECATION")
        val flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val decor = window.decorView
        @Suppress("DEPRECATION")
        decor.systemUiVisibility = if (lightIcons) decor.systemUiVisibility and flags.inv() else decor.systemUiVisibility or flags
      }
    }
  }

  override fun setBackHandler(handler: Callback<() -> Unit>?) {
    Handler(Looper.getMainLooper()).post {
      back?.remove()
      back = null
      val onBack = handler ?: return@post
      val activity = runCatching { AndroidHost.activity }.getOrNull() ?: return@post
      // Added last, so it runs before the navigation stack's own Back; removed when the sheet closes.
      val cb = BackCallback(onBack)
      activity.onBackPressedDispatcher.addCallback(cb)
      back = cb
    }
  }

  /** Android 14 and later enlarge headings less than body text, so it depends on the size. */
  override fun fontScale(size: Double): Double {
    val metrics = AndroidHost.context.resources.displayMetrics
    return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, size.toFloat(), metrics) / (size * metrics.density)
  }

  override fun setImmersive(on: Boolean, awake: Boolean) {
    Handler(Looper.getMainLooper()).post {
      val window = runCatching { AndroidHost.activity.window }.getOrNull() ?: return@post
      if (on && awake) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      // Without this the screen gets a black band beside the camera once the bars are gone.
      if (Build.VERSION.SDK_INT >= 28) {
        window.attributes = window.attributes.apply {
          if (on) {
            cutout = cutout ?: layoutInDisplayCutoutMode
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
          } else {
            cutout?.let { layoutInDisplayCutoutMode = it }
            cutout = null
          }
        }
      }
      if (Build.VERSION.SDK_INT >= 30) {
        window.insetsController?.let {
          if (on) {
            it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            it.hide(WindowInsets.Type.systemBars())
          } else {
            it.show(WindowInsets.Type.systemBars())
          }
        }
      } else {
        val decor = window.decorView
        @Suppress("DEPRECATION")
        val flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        @Suppress("DEPRECATION")
        decor.systemUiVisibility = if (on) decor.systemUiVisibility or flags else decor.systemUiVisibility and flags.inv()
      }
    }
  }

  companion object : HybridSystemBarsSpec.Companion {
    private var back: OnBackPressedCallback? = null
    /** The window's own cutout mode, kept while the bars are hidden. */
    private var cutout: Int? = null

    override fun constructor() = HybridSystemBars()
  }
}

/** Back while a sheet is open: hands the press to JS, which closes the sheet. */
private class BackCallback(private val onBack: Callback<() -> Unit>) : OnBackPressedCallback(true) {
  override fun handleOnBackPressed() {
    onBack()
  }
}
