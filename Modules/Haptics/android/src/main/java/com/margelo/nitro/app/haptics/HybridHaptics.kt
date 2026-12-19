package com.margelo.nitro.app.haptics

import android.os.Build
import android.view.HapticFeedbackConstants
import com.margelo.nitro.renderer.AndroidHost

class HybridHaptics : HybridHapticsSpec() {
  override fun play(kind: HapticKind) {
    val view = runCatching { AndroidHost.activity.window.decorView }.getOrNull() ?: return
    val constant = when (kind) {
      HapticKind.SELECTION -> if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_TICK else HapticFeedbackConstants.CLOCK_TICK
      HapticKind.LIGHT -> HapticFeedbackConstants.KEYBOARD_TAP
      HapticKind.MEDIUM -> HapticFeedbackConstants.LONG_PRESS
      HapticKind.SUCCESS -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.KEYBOARD_TAP
      HapticKind.WARNING -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
    }
    view.post { view.performHapticFeedback(constant) }
  }

  override fun platform(): String = "android"

  companion object : HybridHapticsSpec.Companion {
    override fun constructor() = HybridHaptics()
  }
}
