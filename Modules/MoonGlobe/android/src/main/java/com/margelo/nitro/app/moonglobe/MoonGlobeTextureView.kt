package com.margelo.nitro.app.moonglobe

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.SurfaceTexture
import android.view.Choreographer
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.TextureView
import android.view.VelocityTracker
import android.view.ViewConfiguration
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.round
import kotlin.math.sin

/**
 * Hosts the GL moon and owns its motion: finger drag, momentum, double tap reset and the light animation.
 * All motion runs on Choreographer frames, and only while something moves. When still, nothing is scheduled.
 *
 * [ambient] is the screensaver: the globe also sways by itself, the way libration rocks the real moon, at
 * 30 frames a second and only while its window shows. After a finger lets go it drifts home.
 */
@SuppressLint("ViewConstructor")
class MoonGlobeTextureView(context: Context) :
  TextureView(context), TextureView.SurfaceTextureListener, Choreographer.FrameCallback {

  var spinStartListener: (() -> Unit)? = null
  var tapListener: (() -> Unit)? = null

  private var renderer: MoonGlobeRenderer? = null

  var ambient = false
    set(value) {
      field = value
      if (value) scheduleFrame() else pushState()
    }
  private var swaySeconds = 0.0
  private var swayNanos = 0L
  private var untouchedSeconds = 0.0

  // Rotation state in radians. Yaw turns the globe on its own axis, pitch tilts it toward me.
  private var yaw = 0.0
  private var pitch = 0.0
  private var yawVelocity = 0.0
  private var pitchVelocity = 0.0

  // Sun elongation in degrees, animated toward its target.
  private var elongation = elongationFor(14.0)
  private var lightFrom = elongation
  private var lightTo = elongation
  private var lightStartNanos = 0L
  private var lightAnimating = false

  // Double tap reset animation.
  private var resetting = false
  private var resetStartNanos = 0L
  private var resetFromYaw = 0.0
  private var resetFromPitch = 0.0
  private var resetToYaw = 0.0

  private var dragging = false
  private var spinStarted = false
  private var lastX = 0f
  private var lastY = 0f
  private var downX = 0f
  private var downY = 0f
  private var velocityTracker: VelocityTracker? = null
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private var lastFrameNanos = 0L
  private var frameScheduled = false

  private val doubleTap =
    GestureDetector(
      context,
      object : GestureDetector.SimpleOnGestureListener() {
        override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
          tapListener?.invoke()
          return true
        }

        override fun onDoubleTap(e: MotionEvent): Boolean {
          startReset()
          return true
        }
      },
    )

  init {
    isOpaque = false
    surfaceTextureListener = this
  }

  fun setTithi(tithi: Double) {
    // Props can arrive off the UI thread, and Choreographer is per thread: hop to the UI thread first.
    if (android.os.Looper.myLooper() != android.os.Looper.getMainLooper()) {
      post { setTithi(tithi) }
      return
    }
    setElongation(elongationFor(tithi))
  }

  /** The sun's angle in degrees: 0 new, 180 full. UI thread only. */
  fun setElongation(target: Double) {
    // Turn the light the short way round, so 29 to 0 is a small step and not a full lap.
    var delta = (target - elongation) % 360.0
    if (delta > 180.0) delta -= 360.0
    if (delta < -180.0) delta += 360.0
    if (abs(delta) < 1e-6) return
    if (renderer == null) {
      elongation = elongation + delta
      lightTo = elongation
      return
    }
    lightFrom = elongation
    lightTo = elongation + delta
    lightStartNanos = System.nanoTime()
    lightAnimating = true
    scheduleFrame()
  }

  // MARK: Surface

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
    val r = MoonGlobeRenderer(context.applicationContext, surface, width, height)
    renderer = r
    r.start()
    pushState()
    if (ambient) scheduleFrame()
  }

  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
    renderer?.resize(width, height)
    pushState()
  }

  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    stopFrames()
    renderer?.release()
    renderer = null
    return true
  }

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}

  override fun onDetachedFromWindow() {
    stopFrames()
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (!ambient) return
    if (visibility == VISIBLE) scheduleFrame() else stopFrames()
  }

  // MARK: Touch

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    // The drag handling runs first: a second tap's ACTION_DOWN stops any motion, and only then may the
    // double tap detector start the reset, so the reset is not cancelled by the very touch that asked for it.
    val handled = handleTouch(event)
    doubleTap.onTouchEvent(event)
    return handled
  }

  private fun handleTouch(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        // A touch catches a spinning globe, like a finger on a flung scroll view.
        yawVelocity = 0.0
        pitchVelocity = 0.0
        resetting = false
        untouchedSeconds = 0.0
        dragging = false
        spinStarted = false
        downX = event.x
        downY = event.y
        lastX = event.x
        lastY = event.y
        velocityTracker?.recycle()
        velocityTracker = VelocityTracker.obtain().also { it.addMovement(event) }
        // The globe owns the gesture from the first touch, so a surrounding sheet never reads it as a dismiss.
        parent?.requestDisallowInterceptTouchEvent(true)
        return true
      }
      MotionEvent.ACTION_MOVE -> {
        velocityTracker?.addMovement(event)
        if (!dragging && hypot(event.x - downX, event.y - downY) > touchSlop) {
          dragging = true
          lastX = event.x
          lastY = event.y
          if (!spinStarted) {
            spinStarted = true
            spinStartListener?.invoke()
          }
        }
        if (dragging) {
          val radius = radiusPx()
          yaw += (event.x - lastX) / radius
          pitch = clampPitch(pitch + (event.y - lastY) / radius)
          lastX = event.x
          lastY = event.y
          pushState()
        }
        return true
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        val tracker = velocityTracker
        if (dragging && tracker != null && event.actionMasked == MotionEvent.ACTION_UP) {
          tracker.addMovement(event)
          tracker.computeCurrentVelocity(1000)
          val radius = radiusPx()
          yawVelocity = (tracker.xVelocity / radius).toDouble()
          pitchVelocity = (tracker.yVelocity / radius).toDouble()
          if (abs(yawVelocity) > MIN_VELOCITY || abs(pitchVelocity) > MIN_VELOCITY) scheduleFrame()
        }
        tracker?.recycle()
        velocityTracker = null
        dragging = false
        parent?.requestDisallowInterceptTouchEvent(false)
        return true
      }
    }
    return true
  }

  private fun startReset() {
    yawVelocity = 0.0
    pitchVelocity = 0.0
    resetFromYaw = yaw
    resetFromPitch = pitch
    // The nearest whole turn shows the near side again without unwinding every lap I spun.
    resetToYaw = round(yaw / (2 * PI)) * 2 * PI
    resetStartNanos = System.nanoTime()
    resetting = true
    scheduleFrame()
  }

  // MARK: Frames

  private fun scheduleFrame() {
    if (frameScheduled) return
    frameScheduled = true
    lastFrameNanos = 0L
    swayNanos = 0L
    Choreographer.getInstance().postFrameCallback(this)
  }

  private fun stopFrames() {
    if (!frameScheduled) return
    frameScheduled = false
    Choreographer.getInstance().removeFrameCallback(this)
  }

  override fun doFrame(frameTimeNanos: Long) {
    frameScheduled = false
    val dt = if (lastFrameNanos == 0L) 1.0 / 60.0 else min((frameTimeNanos - lastFrameNanos) / 1e9, 0.05)
    lastFrameNanos = frameTimeNanos
    val now = System.nanoTime()
    var moving = false

    if (lightAnimating) {
      val t = ((now - lightStartNanos) / 1e9 / LIGHT_DURATION).coerceIn(0.0, 1.0)
      elongation = lightFrom + (lightTo - lightFrom) * easeInOutCubic(t)
      if (t >= 1.0) {
        lightAnimating = false
        elongation = ((lightTo % 360.0) + 360.0) % 360.0
      } else {
        moving = true
      }
    }

    if (resetting) {
      val t = ((now - resetStartNanos) / 1e9 / RESET_DURATION).coerceIn(0.0, 1.0)
      val k = easeOutCubic(t)
      yaw = resetFromYaw + (resetToYaw - resetFromYaw) * k
      pitch = resetFromPitch * (1 - k)
      if (t >= 1.0) {
        resetting = false
        yaw = 0.0
        pitch = 0.0
      } else {
        moving = true
      }
    } else if (!dragging && (yawVelocity != 0.0 || pitchVelocity != 0.0)) {
      yaw += yawVelocity * dt
      val nextPitch = pitch + pitchVelocity * dt
      pitch = clampPitch(nextPitch)
      if (pitch != nextPitch) pitchVelocity = 0.0
      // Exponential friction, the same curve as a flung iOS scroll view (0.998 per millisecond).
      val decay = exp(-FRICTION * dt)
      yawVelocity *= decay
      pitchVelocity *= decay
      if (abs(yawVelocity) < MIN_VELOCITY) yawVelocity = 0.0
      if (abs(pitchVelocity) < MIN_VELOCITY) pitchVelocity = 0.0
      moving = yawVelocity != 0.0 || pitchVelocity != 0.0
    }

    if (ambient) {
      if (swayNanos != 0L) {
        val passed = min((frameTimeNanos - swayNanos) / 1e9, 0.1)
        swaySeconds += passed
        untouchedSeconds = if (dragging || moving) 0.0 else untouchedSeconds + passed
      }
      swayNanos = frameTimeNanos
      if (untouchedSeconds > HOME_AFTER && !resetting && (yaw != 0.0 || pitch != 0.0)) startReset()
    }

    pushState()
    if (frameScheduled) return
    if (moving) {
      frameScheduled = true
      Choreographer.getInstance().postFrameCallback(this)
    } else if (ambient && renderer != null && windowVisibility == VISIBLE) {
      frameScheduled = true
      Choreographer.getInstance().postFrameCallbackDelayed(this, AMBIENT_FRAME_MS)
    }
  }

  private fun pushState() {
    val swayYaw = if (ambient) SWAY_YAW * sin(swaySeconds * 2 * PI / 70) else 0.0
    val swayPitch = if (ambient) SWAY_PITCH * sin(swaySeconds * 2 * PI / 97) else 0.0
    renderer?.requestRender(
      yaw.toFloat(), pitch.toFloat(), Math.toRadians(elongation).toFloat(), swayYaw.toFloat(), swayPitch.toFloat(),
    )
  }

  private fun radiusPx(): Float = (min(width, height) / 2f).coerceAtLeast(1f)

  private fun clampPitch(value: Double) = value.coerceIn(-MAX_PITCH, MAX_PITCH)

  companion object {
    private const val LIGHT_DURATION = 0.35
    private const val RESET_DURATION = 0.6
    private const val FRICTION = 2.0
    private const val MIN_VELOCITY = 0.02
    /** Seconds without a touch before the screensaver's moon turns its near side back. */
    private const val HOME_AFTER = 5.0
    /** A vsync less than 33 ms, so the next frame lands on 30 fps rather than 20. */
    private const val AMBIENT_FRAME_MS = 20L
    /** About twice the real libration (8 and 7 degrees), enough to see the globe is round. */
    private val SWAY_YAW = Math.toRadians(16.0)
    private val SWAY_PITCH = Math.toRadians(6.0)
    private val MAX_PITCH = Math.toRadians(60.0)

    fun elongationFor(tithi: Double) = (tithi + 1.0) * 12.0

    private fun easeInOutCubic(t: Double) =
      if (t < 0.5) 4 * t * t * t else 1 - Math.pow(-2 * t + 2, 3.0) / 2

    private fun easeOutCubic(t: Double) = 1 - Math.pow(1 - t, 3.0)
  }
}
