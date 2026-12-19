package app.purnima.calendar

import android.graphics.*
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.wallpaper.WallpaperService
import android.view.SurfaceHolder
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.*

/**
 * Tonight's real moon in deep space. The phase comes from a small ephemeris (MoonSky), the disc is
 * shaded like the in-app MoonGlobe and cached as a bitmap, re-rendered off the main thread only when
 * the phase moves by more than half a degree. Stars twinkle for a few seconds after the screen turns
 * on or the home screen pans, then the engine idles with no frames at all until something changes.
 */
class MoonWallpaper : WallpaperService() {
    override fun onCreateEngine(): Engine = MoonEngine()

    inner class MoonEngine : Engine() {
        private val handler = Handler(Looper.getMainLooper())
        private val worker = Executors.newSingleThreadExecutor()
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
        private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
            textAlign = Paint.Align.CENTER
            color = Color.WHITE
        }

        private var width = 0
        private var height = 0
        private var offset = .5f
        private var background: Shader? = null
        private var haze: List<Shader> = emptyList()

        private var moon: Bitmap? = null
        /** Shade angle and size the cached moon was rendered for; NaN until the first render. */
        private var moonAngle = Double.NaN
        private var moonSize = 0
        private var rendering = false
        private var phase = MoonSky.phase(System.currentTimeMillis())

        private var framePending = false
        private var lastFrame = 0L
        private var twinkleStart = 0L
        private var twinkleUntil = 0L
        private var lastPan = 0L
        private val epoch = SystemClock.uptimeMillis()

        private val frame = Runnable { framePending = false; draw() }
        private val checkPhase = Runnable { refreshPhase() }

        override fun onCreate(surfaceHolder: SurfaceHolder) {
            super.onCreate(surfaceHolder)
            setOffsetNotificationsEnabled(true)
        }

        override fun onVisibilityChanged(visible: Boolean) {
            if (visible) {
                refreshPhase()
                twinkle()
            } else stop()
        }

        override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, w: Int, h: Int) {
            width = w
            height = h
            buildShaders()
            refreshPhase()
            requestFrame()
        }

        override fun onOffsetsChanged(xOffset: Float, yOffset: Float, xStep: Float, yStep: Float, xPixels: Int, yPixels: Int) {
            if (xOffset == offset) return
            offset = xOffset
            lastPan = SystemClock.uptimeMillis()
            twinkle()
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder) {
            stop()
            super.onSurfaceDestroyed(holder)
        }

        override fun onDestroy() {
            stop()
            worker.shutdownNow()
            moon = null
            super.onDestroy()
        }

        private fun stop() {
            handler.removeCallbacks(frame)
            handler.removeCallbacks(checkPhase)
            framePending = false
            twinkleUntil = 0
        }

        /** Starts (or extends) a short burst of twinkling. */
        private fun twinkle() {
            val now = SystemClock.uptimeMillis()
            if (now >= twinkleUntil) twinkleStart = now
            twinkleUntil = now + TWINKLE_MS
            requestFrame()
        }

        /** Recomputes the phase now, re-renders the moon if it moved, and checks again in 20 minutes. */
        private fun refreshPhase() {
            handler.removeCallbacks(checkPhase)
            if (!isVisible || width == 0) return
            phase = MoonSky.phase(System.currentTimeMillis())
            val size = (width * MoonSky.MOON_SIZE).roundToInt()
            val angle = phase.shadeAngle
            val stale = moonAngle.isNaN() || size != moonSize ||
                abs(((angle - moonAngle + 540) % 360) - 180) > .5
            if (stale && !rendering) {
                rendering = true
                worker.execute {
                    val bitmap = runCatching { renderMoon(size, angle) }.getOrNull()
                    handler.post {
                        rendering = false
                        if (bitmap != null) {
                            moon = bitmap
                            moonAngle = angle
                            moonSize = size
                        }
                        requestFrame()
                    }
                }
            }
            requestFrame()
            handler.postDelayed(checkPhase, PHASE_CHECK_MS)
        }

        private fun renderMoon(size: Int, angle: Double): Bitmap {
            // The colour map is decoded for each render and dropped right after: renders are hours apart.
            val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
            val map = assets.open("moon-lroc.jpg").use { BitmapFactory.decodeStream(it, null, options) }!!
            val pixels = IntArray(map.width * map.height)
            map.getPixels(pixels, 0, map.width, 0, 0, map.width, map.height)
            val argb = MoonSky.shade(pixels, map.width, map.height, size, angle)
            map.recycle()
            return Bitmap.createBitmap(argb, size, size, Bitmap.Config.ARGB_8888)
        }

        private fun buildShaders() {
            if (width == 0) return
            background = LinearGradient(0f, 0f, 0f, height.toFloat(), 0xff05060a.toInt(), Color.BLACK, Shader.TileMode.CLAMP)
            // The haze lives in sky coordinates; the canvas pans under it.
            val skyW = width * MoonSky.SKY_WIDTH
            haze = (0..7).map { i ->
                val (x, y) = MoonSky.bandPoint(i / 7f)
                RadialGradient(x * skyW, y * height, width * .42f,
                    intArrayOf(0x078a98bc, 0x038a98bc, 0x008a98bc), floatArrayOf(0f, .5f, 1f), Shader.TileMode.CLAMP)
            }
        }

        private fun requestFrame() {
            if (!isVisible || framePending || width == 0) return
            framePending = true
            val now = SystemClock.uptimeMillis()
            // Pans run at up to 30 fps; twinkling alone needs only 20.
            val interval = if (now - lastPan < 250) MIN_FRAME_MS else TWINKLE_FRAME_MS
            handler.postDelayed(frame, max(0L, lastFrame + interval - now))
        }

        private fun draw() {
            if (!isVisible) return
            val holder = surfaceHolder
            if (!holder.surface.isValid) return
            val canvas = runCatching { holder.lockHardwareCanvas() }.getOrNull() ?: holder.lockCanvas() ?: return
            val now = SystemClock.uptimeMillis()
            try {
                // Twinkle eases in over 1.5 s and out over the last 2 s of the burst, so it never pops.
                val amount = if (now >= twinkleUntil) 0f else {
                    val a = min((now - twinkleStart) / 1500f, (twinkleUntil - now) / 2000f).coerceIn(0f, 1f)
                    a * a * (3 - 2 * a)
                }
                render(canvas, (now - epoch) / 1000f, amount)
            } finally {
                holder.unlockCanvasAndPost(canvas)
            }
            lastFrame = now
            if (now < twinkleUntil) requestFrame()
        }

        private fun render(canvas: Canvas, seconds: Float, twinkleAmount: Float) = with(canvas) {
            val w = width.toFloat()
            val h = height.toFloat()
            val dp = w / 400f
            // Stars leave their alpha on the shared paint; every shader and bitmap draw needs it opaque.
            paint.color = Color.BLACK
            paint.shader = background
            drawPaint(paint)

            // Sky: haze and stars pan across the pages.
            val skyW = w * MoonSky.SKY_WIDTH
            save()
            translate(-(skyW - w) * offset, 0f)
            for (s in haze) { paint.shader = s; drawPaint(paint) }
            paint.shader = null
            for (star in MoonSky.stars) {
                val a = star.alpha * MoonSky.twinkle(star, seconds, twinkleAmount)
                paint.color = (star.color and 0xffffff) or ((a * 255).toInt() shl 24)
                drawCircle(star.x * skyW, star.y * h, star.radius * dp, paint)
            }
            restore()

            // The moon drifts less than the stars, so it reads as the fixed point of the scene.
            val cx = w / 2 + (.5f - offset) * MoonSky.MOON_DRIFT * w
            val cy = h * MoonSky.MOON_Y
            val r = w * MoonSky.MOON_SIZE / 2
            paint.color = Color.WHITE
            val glow = (.05f * phase.lit.toFloat().pow(1.5f) * 255).toInt()
            if (glow > 0) {
                paint.shader = RadialGradient(cx, cy, r * 1.7f,
                    intArrayOf(glow shl 24 or 0xdfe6ff, glow / 3 shl 24 or 0xdfe6ff, 0x00dfe6ff),
                    floatArrayOf(.55f, .7f, 1f), Shader.TileMode.CLAMP)
                drawCircle(cx, cy, r * 1.7f, paint)
                paint.shader = null
            }
            moon?.let { drawBitmap(it, cx - it.width / 2f, cy - it.height / 2f, paint) }

            // Caption: low contrast, small, well under the disc.
            val nepali = Locale.getDefault().language == "ne"
            val (name, lit) = MoonSky.caption(phase, nepali)
            text.textSize = 13.5f * dp
            text.letterSpacing = if (nepali) 0f else .22f
            text.alpha = 112
            val top = cy + r + 44 * dp
            drawText(name, cx, top, text)
            text.textSize = 11.5f * dp
            text.letterSpacing = .06f
            text.alpha = 66
            drawText(lit, cx, top + 21 * dp, text)
        }
    }

    companion object {
        private const val TWINKLE_MS = 9000L
        /** 20 fps while twinkling, 30 fps cap for pans. */
        private const val TWINKLE_FRAME_MS = 50L
        private const val MIN_FRAME_MS = 33L
        private const val PHASE_CHECK_MS = 20 * 60 * 1000L
    }
}
