package app.purnima.calendar

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.service.dreams.DreamService
import android.text.format.DateFormat
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.margelo.nitro.app.appicons.DayBadge
import com.margelo.nitro.app.moonglobe.MoonGlobeTextureView
import java.time.LocalDate
import java.time.LocalTime
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

/** What I chose in the app, kept where the system's screen saver can read it with the app closed. */
class MoonSaverOptions(ctx: Context) {
    private val prefs = ctx.getSharedPreferences("purnima.moonsaver", Context.MODE_PRIVATE)
    val clock = prefs.getBoolean("clock", true)
    val nepali = prefs.getBoolean("nepali", false)
    /** Auto follows the way the phone is held, even with rotation locked. */
    val orientation = when (prefs.getString("orientation", "auto")) {
        "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
        "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        else -> ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
    }
}

/** The moon full screen from inside the app. A tap or Back leaves; a drag turns the moon. */
class MoonSaverActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val options = MoonSaverOptions(this)
        requestedOrientation = options.orientation
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(MoonSaverView(this, options, touch = true) { finish() })
        hideBars()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideBars()
    }

    private fun hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let {
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                it.hide(WindowInsets.Type.systemBars())
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        }
    }
}

/** The same moon as Android's own screen saver, while the phone charges or sits in a dock. */
class MoonDream : DreamService() {
    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        val options = MoonSaverOptions(this)
        isInteractive = false
        isFullscreen = true
        // Since Android 11 a screen saver lives in an activity of the system's, which alone decides how it
        // turns. Before that the window's own request counts.
        val host = window.context as? Activity
        if (host != null) host.requestedOrientation = options.orientation
        else window.attributes = window.attributes.apply { screenOrientation = options.orientation }
        setContentView(MoonSaverView(this, options, touch = false) {})
    }
}

/**
 * Tonight's moon in front of the real sky, with the time, the Nepali date and the tithi. The text sits
 * under the moon in portrait and beside it in landscape. Everything stops when the window hides. The
 * sky drifts all the time and the rest shifts a few dp every minute, so nothing burns into an OLED
 * screen overnight.
 */
@SuppressLint("ViewConstructor")
class MoonSaverView(ctx: Context, private val options: MoonSaverOptions, touch: Boolean, onTap: () -> Unit) : FrameLayout(ctx) {
    private val density = resources.displayMetrics.density
    private val sky = SkyView(ctx)
    private val globe = MoonGlobeTextureView(ctx)
    private val scene = Scene(ctx, globe).apply { gravity = Gravity.CENTER }
    private val words = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
    private val time = label(78f, "sans-serif-light", 1f)
    private val date = label(20f, "sans-serif", 0.92f)
    private val tithi = label(17f, "sans-serif", 0.7f)
    private var running = false

    private val minute = object : Runnable {
        override fun run() {
            tell()
            val shift = 10 * density
            scene.animate().translationX((Random.nextFloat() * 2 - 1) * shift).translationY((Random.nextFloat() * 2 - 1) * shift).setDuration(6000)
            postDelayed(this, 60_000L - System.currentTimeMillis() % 60_000L + 50)
        }
    }

    init {
        setBackgroundColor(Color.BLACK)
        addView(sky, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        scene.addView(globe)
        if (options.clock) {
            for (line in listOf(time, date, tithi)) words.addView(line, LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT))
            scene.addView(words)
            scene.words = words
        }
        addView(scene, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        tell()
        globe.ambient = true
        if (touch) {
            globe.tapListener = onTap
            setOnClickListener { onTap() }
        } else {
            // The system wakes the phone on any touch; the globe must not take it first.
            globe.setOnTouchListener { _, _ -> false }
            globe.isEnabled = false
        }
        alpha = 0f
        animate().alpha(1f).setDuration(900)
    }

    private fun label(sp: Float, family: String, strength: Float) = TextView(context).apply {
        textSize = sp
        typeface = Typeface.create(family, Typeface.NORMAL)
        setTextColor(Color.argb((strength * 255).roundToInt(), 0xf2, 0xf4, 0xff))
        fontFeatureSettings = "tnum"
        includeFontPadding = false
        setPadding(0, (4 * density).roundToInt(), 0, (4 * density).roundToInt())
    }

    override fun onSizeChanged(w: Int, h: Int, oldW: Int, oldH: Int) {
        super.onSizeChanged(w, h, oldW, oldH)
        val wide = w > h
        val side = (if (!options.clock) min(w, h) * .6f else if (wide) min(h * .52f, w * .3f) else min(w * .5f, h * .3f)).roundToInt()
        // Children cannot change size inside this layout pass, so it goes to the next one.
        post {
            scene.orientation = if (wide) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            globe.layoutParams = LinearLayout.LayoutParams(side, side)
            words.gravity = if (wide) Gravity.START else Gravity.CENTER_HORIZONTAL
            words.layoutParams = LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
                if (wide) marginStart = (64 * density).roundToInt() else topMargin = (56 * density).roundToInt()
            }
        }
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        run(visibility == VISIBLE)
    }

    override fun onDetachedFromWindow() {
        run(false)
        super.onDetachedFromWindow()
    }

    private fun run(on: Boolean) {
        if (on == running) return
        running = on
        sky.run(on)
        removeCallbacks(minute)
        if (on) post(minute) else scene.animate().cancel()
    }

    private fun digits(text: String) = if (options.nepali) text.map { if (it in '0'..'9') '०' + (it - '0') else it }.joinToString("") else text

    /** Writes the current minute, date and phase. */
    private fun tell() {
        val now = LocalTime.now()
        val phase = MoonSky.phase(System.currentTimeMillis())
        globe.setElongation(phase.shadeAngle)
        scene.shine(phase)
        val hour = if (DateFormat.is24HourFormat(context)) now.hour else (now.hour + 11) % 12 + 1
        time.text = digits("%d:%02d".format(java.util.Locale.ROOT, hour, now.minute))
        date.text = DayBadge.dateLine(context, LocalDate.now(), options.nepali)
        val (name, _) = MoonSky.caption(phase, options.nepali)
        tithi.text = if (options.nepali) name else name.lowercase().replaceFirstChar { it.uppercase() }
    }

    /**
     * The moon and the text, over two soft washes: moonlight scattered around the lit side, and a shade
     * behind the text that keeps stars from reading as a decimal point.
     */
    private class Scene(ctx: Context, private val globe: View) : LinearLayout(ctx) {
        var words: View? = null
        private val glow = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
        private val shade = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
            shader = RadialGradient(0f, 0f, 1f, intArrayOf(0xb0000000.toInt(), 0x90000000.toInt(), 0), floatArrayOf(0f, .55f, 1f), Shader.TileMode.CLAMP)
        }
        private var lean = 0f

        fun shine(phase: MoonSky.Phase) {
            val lit = phase.lit.toFloat().coerceIn(0f, 1f)
            lean = sin(Math.toRadians(phase.shadeAngle)).toFloat() * .22f
            fun light(a: Float) = Color.argb((a * lit * 255).roundToInt(), 0xc4, 0xd2, 0xf0)
            glow.shader = RadialGradient(0f, 0f, 1f, intArrayOf(light(.34f), light(.30f), light(.11f), light(.03f), light(0f)), floatArrayOf(0f, .46f, .60f, .78f, 1f), Shader.TileMode.CLAMP)
            invalidate()
        }

        override fun dispatchDraw(canvas: Canvas) {
            words?.let { wash(canvas, it, it.width / 2f + 70 * resources.displayMetrics.density, it.height * .95f, 0f, shade) }
            wash(canvas, globe, globe.width * 1.05f, globe.width * 1.05f, globe.width * lean, glow)
            super.dispatchDraw(canvas)
        }

        /** A unit gradient stretched to rx by ry around the middle of [target]. */
        private fun wash(canvas: Canvas, target: View, rx: Float, ry: Float, dx: Float, paint: Paint) {
            if (target.width == 0) return
            canvas.save()
            canvas.translate(target.left + target.width / 2f + dx, target.top + target.height / 2f)
            canvas.scale(rx, ry)
            canvas.drawCircle(0f, 0f, 1f, paint)
            canvas.restore()
        }
    }

    /**
     * NASA's map of the real stars and Milky Way (scripts/assets/moon-lroc.txt), as one GPU bitmap that
     * drifts a pixel or so a second. Only its position changes, ten times a second, so nothing is drawn again.
     */
    private class SkyView(ctx: Context) : ImageView(ctx) {
        private val reach = 14 * resources.displayMetrics.density
        private val step = object : Runnable {
            override fun run() {
                val seconds = SystemClock.uptimeMillis() / 1000.0
                translationX = (reach * sin(seconds * 2 * PI / 190)).toFloat()
                translationY = (reach * sin(seconds * 2 * PI / 260)).toFloat()
                postDelayed(this, 100)
            }
        }

        init {
            scaleType = ScaleType.CENTER_CROP
            alpha = 0f
            thread(name = "Moon sky") {
                val bitmap = runCatching {
                    val config = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.HARDWARE }
                    ctx.assets.open("moon-sky.jpg").use { BitmapFactory.decodeStream(it, null, config) }
                }.getOrNull() ?: return@thread
                post {
                    setImageBitmap(bitmap)
                    animate().alpha(1f).setDuration(900)
                }
            }
        }

        override fun onSizeChanged(w: Int, h: Int, oldW: Int, oldH: Int) {
            super.onSizeChanged(w, h, oldW, oldH)
            // Just large enough that the drift never shows an edge.
            val cover = 1 + 2 * reach / min(w, h).coerceAtLeast(1)
            scaleX = cover
            scaleY = cover
        }

        fun run(value: Boolean) {
            removeCallbacks(step)
            if (value) step.run()
        }
    }
}
