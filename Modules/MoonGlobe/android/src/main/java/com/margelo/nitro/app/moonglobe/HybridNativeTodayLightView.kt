package com.margelo.nitro.app.moonglobe

import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeTodayLightView
private constructor(
  private val light: TodayLightTextureView,
  override val nativeState: ViewState,
) : HybridNativeTodayLightViewSpec(), NativeView, ViewOperations by nativeState {
  override var scene = 0.0
    set(value) { field = value; push() }

  override var look = 0.0
    set(value) { field = value; push() }

  override var tint = 0.0
    set(value) { field = value; push() }

  override var font = ""
    set(value) { field = value; push() }

  override var first = ""
    set(value) { field = value; push() }

  override var second = ""
    set(value) { field = value; push() }

  override var onTurn: Callback<(Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    light.turnListener = { onTurn?.callAndForget(it) }
  }

  private fun push() {
    light.show(TodayStyle(scene.toFloat(), look.toFloat(), tint.toInt(), font, first, second))
  }

  companion object : HybridNativeTodayLightViewSpec.Companion {
    override fun constructor(): HybridNativeTodayLightView {
      val view = TodayLightTextureView(AndroidHost.context)
      return HybridNativeTodayLightView(view, ViewState(view))
    }
  }
}
