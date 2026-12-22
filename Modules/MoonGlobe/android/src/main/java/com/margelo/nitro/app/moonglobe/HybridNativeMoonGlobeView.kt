package com.margelo.nitro.app.moonglobe

import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeMoonGlobeView
private constructor(
  private val globe: MoonGlobeTextureView,
  override val nativeState: ViewState,
) : HybridNativeMoonGlobeViewSpec(), NativeView, ViewOperations by nativeState {
  override var tithi: Double = 14.0
    set(value) {
      field = value
      globe.setTithi(value)
    }

  override var ambient: Boolean = false
    set(value) {
      field = value
      globe.ambient = value
    }

  override var onSpinStart: Callback<() -> Unit>? = null

  override var onTap: Callback<() -> Unit>? = null

  init {
    nativeState.bind(this)
    globe.spinStartListener = { onSpinStart?.callAndForget() }
    globe.tapListener = { onTap?.callAndForget() }
  }

  companion object : HybridNativeMoonGlobeViewSpec.Companion {
    override fun constructor(): HybridNativeMoonGlobeView {
      val view = MoonGlobeTextureView(AndroidHost.context)
      return HybridNativeMoonGlobeView(view, ViewState(view))
    }
  }
}
