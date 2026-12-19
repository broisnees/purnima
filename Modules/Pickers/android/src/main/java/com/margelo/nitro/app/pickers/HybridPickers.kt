package com.margelo.nitro.app.pickers

import android.app.Activity
import android.app.Dialog
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.format.DateFormat
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.NumberPicker
import android.widget.TextView
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost

/**
 * The time picker as wheels in a bottom sheet, like iOS: Cancel and Done on top, hour, minute and
 * (on a 12-hour phone) AM/PM wheels that wrap, a rounded band behind the chosen row and a tick of
 * haptics per step. Colours are the app's light and dark tokens.
 */
class HybridPickers : HybridPickersSpec() {
  override fun pickTime(hour: Double, minute: Double): Promise<Double> {
    val promise = Promise<Double>()
    Handler(Looper.getMainLooper()).post {
      val activity = runCatching { AndroidHost.activity }.getOrNull()
      if (activity == null) {
        promise.resolve(-1.0)
        return@post
      }
      var settled = false
      val settle = { value: Double -> if (!settled) { settled = true; promise.resolve(value) } }
      WheelSheet(activity, hour.toInt(), minute.toInt(), settle).show()
    }
    return promise
  }

  companion object : HybridPickersSpec.Companion {
    override fun constructor() = HybridPickers()
  }
}

private class WheelSheet(
  private val activity: Activity,
  hour: Int,
  minute: Int,
  private val settle: (Double) -> Unit,
) {
  private val dark = (activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
  // The app's theme tokens (src/ui/theme.ts): card, selected, foreground, secondary, primaryText.
  private val surface = Color.parseColor(if (dark) "#1a1b1b" else "#ffffff")
  private val band = Color.parseColor(if (dark) "#2c2c2c" else "#ececef")
  private val ink = Color.parseColor(if (dark) "#f5f5f5" else "#27272a")
  private val muted = Color.parseColor(if (dark) "#838383" else "#6f6f79")
  private val accent = Color.parseColor(if (dark) "#6b93f5" else "#1b4ed8")
  private val is24 = DateFormat.is24HourFormat(activity)
  private val dialog = Dialog(activity)

  private val hours = wheel(if (is24) 0 else 1, if (is24) 23 else 12, if (is24) hour else ((hour + 11) % 12) + 1, pad = is24)
  private val minutes = wheel(0, 59, minute, pad = true)
  private val ampm = if (is24) null else wheel(0, 1, if (hour >= 12) 1 else 0, pad = false, labels = arrayOf("AM", "PM"), wrap = false)

  private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, activity.resources.displayMetrics)

  private fun wheel(min: Int, max: Int, value: Int, pad: Boolean, labels: Array<String>? = null, wrap: Boolean = true): NumberPicker =
    NumberPicker(activity).apply {
      minValue = min
      maxValue = max
      this.value = value.coerceIn(min, max)
      wrapSelectorWheel = wrap
      descendantFocusability = NumberPicker.FOCUS_BLOCK_DESCENDANTS
      if (labels != null) displayedValues = labels
      else if (pad) setFormatter { String.format("%02d", it) }
      if (Build.VERSION.SDK_INT >= 29) {
        textColor = ink
        textSize = dp(23f)
        selectionDividerHeight = 0
      }
      setOnValueChangedListener { v, _, _ -> v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) }
    }

  private fun minutesAfterMidnight(): Int {
    val h = if (is24) hours.value else (hours.value % 12) + (if (ampm?.value == 1) 12 else 0)
    return h * 60 + minutes.value
  }

  fun show() {
    val root = LinearLayout(activity).apply {
      orientation = LinearLayout.VERTICAL
      background = GradientDrawable().apply {
        setColor(surface)
        val r = dp(24f)
        cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
      }
      setPadding(0, dp(8f).toInt(), 0, dp(20f).toInt())
    }

    // Grabber, then Cancel . title . Done, like an iOS sheet.
    root.addView(FrameLayout(activity).apply {
      addView(android.view.View(activity).apply {
        background = GradientDrawable().apply { setColor(band); cornerRadius = dp(2.5f) }
      }, FrameLayout.LayoutParams(dp(36f).toInt(), dp(5f).toInt(), Gravity.CENTER))
    }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(14f).toInt()))

    val bar = LinearLayout(activity).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(8f).toInt(), 0, dp(8f).toInt(), 0)
    }
    bar.addView(button("Cancel", muted, Typeface.NORMAL) { dialog.dismiss() })
    bar.addView(TextView(activity).apply {
      text = "Time"
      setTextColor(ink)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    bar.addView(button("Done", accent, Typeface.BOLD) {
      settle(minutesAfterMidnight().toDouble())
      dialog.dismiss()
    })
    root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52f).toInt()))

    // Wheels over a rounded band that marks the chosen row.
    val wheels = FrameLayout(activity)
    wheels.addView(android.view.View(activity).apply {
      background = GradientDrawable().apply { setColor(band); cornerRadius = dp(12f) }
    }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(44f).toInt(), Gravity.CENTER_VERTICAL).apply {
      leftMargin = dp(16f).toInt(); rightMargin = dp(16f).toInt()
    })
    val row = LinearLayout(activity).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
    }
    val wheelParams = { LinearLayout.LayoutParams(dp(84f).toInt(), dp(216f).toInt()) }
    row.addView(hours, wheelParams())
    row.addView(TextView(activity).apply {
      text = ":"
      setTextColor(ink)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 23f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    })
    row.addView(minutes, wheelParams())
    ampm?.let { row.addView(it, wheelParams()) }
    wheels.addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
    root.addView(wheels, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(216f).toInt()))

    dialog.setContentView(root)
    dialog.setOnDismissListener { settle(-1.0) }
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      setGravity(Gravity.BOTTOM)
      addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
      setDimAmount(0.32f)
      setWindowAnimations(android.R.style.Animation_InputMethod)
    }
    dialog.show()
  }

  private fun button(label: String, color: Int, style: Int, onClick: () -> Unit) =
    TextView(activity).apply {
      text = label
      setTextColor(color)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      typeface = Typeface.create(Typeface.DEFAULT, style)
      gravity = Gravity.CENTER
      minWidth = dp(72f).toInt()
      minHeight = dp(44f).toInt()
      setPadding(dp(12f).toInt(), 0, dp(12f).toInt(), 0)
      isClickable = true
      setOnClickListener { onClick() }
    }
}
