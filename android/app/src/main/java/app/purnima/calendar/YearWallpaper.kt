package app.purnima.calendar

import android.graphics.*
import android.os.Handler
import android.os.Looper
import android.service.wallpaper.WallpaperService
import android.view.SurfaceHolder
import java.time.LocalDate
import kotlin.math.*

/** A soft light source in the background mesh: centre and radius in canvas units (1000 wide), colour, strength 0-1. */
class Glow(val x: Float, val y: Float, val r: Float, val color: Int, val alpha: Float)

/**
 * Each style is a dark or light base, a mesh of soft glows (the look of stock iOS and Pixel wallpapers),
 * the dot ink and today's accent. Charcoal and Paper stay monochrome.
 */
enum class Style(val base: Int, val ink: Int, val accent: Int, val light: Boolean, val glows: List<Glow>) {
    Charcoal(0x050505, 0xf2f2f2, 0xffffff, false, listOf(
        Glow(320f, -900f, 1100f, 0x2a2a2c, .9f), Glow(-420f, 900f, 1000f, 0x161618, .9f))),
    Paper(0xf3f1ec, 0x1a1a19, 0x000000, true, listOf(
        Glow(-300f, -900f, 1200f, 0xffffff, 1f), Glow(420f, 950f, 1000f, 0xe3ded3, .9f))),
    Midnight(0x03050d, 0xe6eeff, 0xffc46b, false, listOf(
        Glow(-320f, -760f, 1150f, 0x1d3f9a, .85f), Glow(420f, 640f, 1050f, 0x3b1f80, .8f),
        Glow(520f, -180f, 700f, 0x0d5a78, .55f))),
    Orbit(0x110913, 0xffe6d4, 0xff7a50, false, listOf(
        Glow(-420f, 760f, 1150f, 0x7d2550, .85f), Glow(420f, 980f, 900f, 0xd9572c, .6f),
        Glow(320f, -760f, 1050f, 0x2c1a55, .85f))),
    Bloom(0x020f0e, 0xb0f3dd, 0xf4ff86, false, listOf(
        Glow(-320f, -680f, 1100f, 0x0f6656, .85f), Glow(440f, 320f, 950f, 0x1d7d5c, .6f),
        Glow(-240f, 960f, 950f, 0x272c72, .75f))),
    Tide(0x0d0a1a, 0xddd4ff, 0xffa3d2, false, listOf(
        Glow(-360f, -560f, 1100f, 0x4c369a, .85f), Glow(460f, 760f, 950f, 0xb04a8f, .6f),
        Glow(420f, -860f, 850f, 0x1d4c8f, .7f)));

    fun point(i: Int, year: Int): PointF = when (this) {
        Charcoal, Paper, Midnight -> {
            val date = LocalDate.ofYearDay(year, i + 1)
            val m = date.monthValue - 1
            val d = date.dayOfMonth - 1
            PointF((m % 3 - 1) * 262f + (d % 7 - 3) * 30f,
                (m / 3) * 205f + (d / 7) * 30f - 330f)
        }
        Tide -> {
            val x = i % 19 - 9f
            val y = i / 19 - 9.5f
            PointF(x * 38, y * 38 + 56 * sin(x * .34f + y * .14f))
        }
        Orbit -> {
            var j = i
            var capacity = 17
            while (j >= capacity) {
                j -= capacity
                capacity += 6
            }
            val angle = (2 * PI * j / capacity).toFloat()
            PointF(5.9f * capacity * sin(angle), -5.9f * capacity * cos(angle))
        }
        Bloom -> {
            val angle = i * 2.39996323f
            val radius = 20 * sqrt(i.toFloat())
            PointF(radius * cos(angle), radius * sin(angle))
        }
    }
}

class CharcoalWallpaper : YearWallpaper(Style.Charcoal)
class PaperWallpaper : YearWallpaper(Style.Paper)
class MidnightWallpaper : YearWallpaper(Style.Midnight)
class OrbitWallpaper : YearWallpaper(Style.Orbit)
class BloomWallpaper : YearWallpaper(Style.Bloom)
class TideWallpaper : YearWallpaper(Style.Tide)

abstract class YearWallpaper(private val style: Style) : WallpaperService() {
    override fun onCreateEngine(): Engine = YearEngine()

    inner class YearEngine : Engine() {
        private val handler = Handler(Looper.getMainLooper())
        private var lastDate: LocalDate? = null
        private val checkDate = Runnable { refresh(false) }

        private fun refresh(force: Boolean) {
            handler.removeCallbacks(checkDate)
            if (!surfaceHolder.surface.isValid) return
            val date = LocalDate.now()
            if (force || date != lastDate) {
                val canvas = surfaceHolder.lockCanvas()
                if (canvas != null) {
                    try {
                        render(canvas, date)
                        lastDate = date
                    } finally {
                        surfaceHolder.unlockCanvasAndPost(canvas)
                    }
                }
            }
            if (isVisible) handler.postDelayed(checkDate, 60000 - System.currentTimeMillis() % 60000)
        }

        override fun onVisibilityChanged(visible: Boolean) {
            if (visible) refresh(true) else handler.removeCallbacks(checkDate)
        }

        override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
            refresh(true)
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder) {
            handler.removeCallbacks(checkDate)
            super.onSurfaceDestroyed(holder)
        }

        override fun onDestroy() {
            handler.removeCallbacks(checkDate)
            super.onDestroy()
        }
    }

    private fun render(canvas: Canvas, date: LocalDate) = with(canvas) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
        drawColor(style.base or Color.BLACK)
        val scale = min(width / 1000f, height / 1600f)
        save()
        translate(width * .5f, height * .537f)
        scale(scale, scale)
        for (g in style.glows) {
            val c = g.color or Color.BLACK
            paint.shader = RadialGradient(g.x, g.y, g.r,
                intArrayOf(withAlpha(c, g.alpha), withAlpha(c, g.alpha * .45f), withAlpha(c, 0f)),
                floatArrayOf(0f, .45f, 1f), Shader.TileMode.CLAMP)
            drawPaint(paint)
        }
        paint.shader = null
        val ink = style.ink or Color.BLACK
        val accent = style.accent or Color.BLACK
        var todayAt: PointF? = null
        for (i in 0 until date.lengthOfYear()) {
            val p = style.point(i, date.year)
            when {
                i == date.dayOfYear - 1 -> todayAt = p
                i < date.dayOfYear -> { paint.color = ink; paint.alpha = 235; drawCircle(p.x, p.y, 8f, paint) }
                else -> { paint.color = ink; paint.alpha = if (style.light) 34 else 40; drawCircle(p.x, p.y, 7f, paint) }
            }
        }
        todayAt?.let { p ->
            // Today: a soft halo, a solid dot and a thin ring.
            paint.shader = RadialGradient(p.x, p.y, 54f, intArrayOf(withAlpha(accent, .55f), withAlpha(accent, 0f)),
                null, Shader.TileMode.CLAMP)
            drawCircle(p.x, p.y, 54f, paint)
            paint.shader = null
            paint.color = accent
            drawCircle(p.x, p.y, 9f, paint)
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 3f
            drawCircle(p.x, p.y, 16f, paint)
            paint.style = Paint.Style.FILL
        }
        restore()
        // Fine grain over everything, in screen pixels, so the large soft gradients never band.
        paint.shader = BitmapShader(grain(style.light), Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
        drawPaint(paint)
    }

    private fun withAlpha(color: Int, a: Float) = (color and 0xffffff) or ((a.coerceIn(0f, 1f) * 255).toInt() shl 24)

    companion object {
        private val grains = arrayOfNulls<Bitmap>(2)

        /** A 256 px tile of faint noise, made once per process: white specks on dark styles, black on Paper. */
        fun grain(light: Boolean): Bitmap = grains[if (light) 1 else 0] ?: run {
            val rnd = java.util.Random(7)
            val size = 256
            val px = IntArray(size * size) {
                val a = rnd.nextInt(if (light) 14 else 11)
                (a shl 24) or (if (light) 0x000000 else 0xffffff)
            }
            Bitmap.createBitmap(px, size, size, Bitmap.Config.ARGB_8888).also { grains[if (light) 1 else 0] = it }
        }
    }
}
