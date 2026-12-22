package com.margelo.nitro.app.pinch

import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.widget.ScrollView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidGesture
import com.margelo.nitro.renderer.GestureHost
import com.margelo.nitro.renderer.GestureRecognizerState
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.hypot

class HybridPinchGestureRecognizer : HybridPinchGestureRecognizerSpec(), AndroidGesture {
  override var onPinch: Callback<(HybridPinchGestureRecognizerSpec, HybridViewSpec) -> Unit>? = null
  override var isEnabled = true
  override var numberOfTouches = 0.0
    private set
  override var state = GestureRecognizerState.POSSIBLE
    private set
  override var scale = 1.0
    private set
  override var velocity = 0.0
    private set
  override var focusX = 0.0
    private set
  override var focusY = 0.0
    private set
  override var downX = 0.0
    private set
  override var downY = 0.0
    private set

  private var view: View? = null
  /** The fingers' distance when they came down, then when the pinch began. */
  private var span = 0f
  private var lastTime = 0L

  private val running get() = state == GestureRecognizerState.BEGAN || state == GestureRecognizerState.CHANGED

  private fun emit(next: GestureRecognizerState, owner: HybridViewSpec) {
    state = next
    onPinch?.callOnUI(this, owner)
  }

  override fun onTouch(host: ViewState, event: MotionEvent) {
    if (!isEnabled) return cancel(host.owner)
    view = host.view
    numberOfTouches = event.pointerCount.toDouble()
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        state = GestureRecognizerState.POSSIBLE
        val density = host.view.resources.displayMetrics.density
        downX = event.x / density.toDouble()
        downY = event.y / density.toDouble()
      }
      MotionEvent.ACTION_POINTER_DOWN -> if (event.pointerCount == 2) {
        span = spanOf(event)
        // From the second finger on, the scroll view must not take the touch.
        host.view.parent?.requestDisallowInterceptTouchEvent(true)
      }
      MotionEvent.ACTION_MOVE -> if (event.pointerCount >= 2 && span > 0f) {
        val now = spanOf(event)
        val density = host.view.resources.displayMetrics.density
        focusX = (event.getX(0) + event.getX(1)) / 2.0 / density
        focusY = (event.getY(0) + event.getY(1)) / 2.0 / density
        if (running) {
          val next = (now / span).toDouble()
          val seconds = (event.eventTime - lastTime) / 1000.0
          if (seconds > 0) velocity = 0.6 * (next - scale) / seconds + 0.4 * velocity
          scale = next
          lastTime = event.eventTime
          emit(GestureRecognizerState.CHANGED, host.owner)
        } else if (state == GestureRecognizerState.POSSIBLE && abs(now - span) > ViewConfiguration.get(host.view.context).scaledTouchSlop) {
          // Measured from here, so the view does not jump by the slop.
          span = now
          scale = 1.0
          velocity = 0.0
          lastTime = event.eventTime
          cancelBelow(host.view, event)
          emit(GestureRecognizerState.BEGAN, host.owner)
        }
      }
      MotionEvent.ACTION_POINTER_UP -> if (event.pointerCount == 2) {
        span = 0f
        if (running) emit(GestureRecognizerState.ENDED, host.owner)
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> cancel(host.owner)
    }
  }

  private fun spanOf(event: MotionEvent) = hypot(event.getX(0) - event.getX(1), event.getY(0) - event.getY(1))

  /** A finger that rests on a day while pinching is neither a tap nor a long press on it. */
  private fun cancelBelow(view: View, event: MotionEvent) {
    val end = MotionEvent.obtain(event).apply { action = MotionEvent.ACTION_CANCEL }
    fun visit(group: ViewGroup) {
      for (i in 0 until group.childCount) {
        val child = group.getChildAt(i)
        (child as? GestureHost)?.observeTouch?.invoke(end)
        if (child is ViewGroup) visit(child)
      }
    }
    view.cancelPendingInputEvents()
    if (view is ViewGroup) visit(view)
    end.recycle()
  }

  override fun scrollBy(y: Double): Double {
    var parent = view?.parent
    while (parent != null && parent !is ScrollView) parent = parent.parent
    val scroll = parent as? ScrollView ?: return 0.0
    val density = scroll.resources.displayMetrics.density
    val from = scroll.scrollY
    val content = scroll.getChildAt(0)?.height ?: 0
    scroll.scrollTo(0, (from + y * density).toInt().coerceIn(0, (content - scroll.height).coerceAtLeast(0)))
    return (scroll.scrollY - from) / density.toDouble()
  }

  override fun cancel(view: HybridViewSpec) {
    if (running) emit(GestureRecognizerState.CANCELLED, view) else state = GestureRecognizerState.FAILED
    span = 0f
    numberOfTouches = 0.0
  }

  override fun dispose() {
    onPinch = null
    isEnabled = false
    view = null
    super.dispose()
  }

  companion object : HybridPinchGestureRecognizerSpec.Companion {
    override fun constructor() = HybridPinchGestureRecognizer()
  }
}
