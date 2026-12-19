package com.margelo.nitro.app.systembars

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowInsetsController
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

  companion object : HybridSystemBarsSpec.Companion {
    private var back: OnBackPressedCallback? = null

    override fun constructor() = HybridSystemBars()
  }
}

/** Back while a sheet is open: hands the press to JS, which closes the sheet. */
private class BackCallback(private val onBack: Callback<() -> Unit>) : OnBackPressedCallback(true) {
  override fun handleOnBackPressed() {
    onBack()
  }
}
