package app.purnima.calendar

import kotlin.math.*

/**
 * The pure maths behind the Moon wallpaper: a low-precision ephemeris for tonight's phase, the moon
 * shading (the same model as MoonGlobeRenderer) and the star field. No Android types here, so I can
 * render a preview of the exact same moon and sky on the JVM.
 */
object MoonSky {
    /** Moon centre as a fraction of screen height, and its diameter as a fraction of screen width. */
    const val MOON_Y = .42f
    const val MOON_SIZE = .62f
    /** The sky is this much wider than the screen so home-screen pages can pan across it. */
    const val SKY_WIDTH = 1.12f
    /** How far the moon itself drifts across all pages, as a fraction of screen width. */
    const val MOON_DRIFT = .04f

    /**
     * [elongation]: Moon minus Sun ecliptic longitude, 0-360 (0 new, 180 full), which sets the tithi.
     * [angle]: true Sun-Moon angle in degrees, 0-180, latitude included, which sets the shading.
     * [lit]: illuminated fraction of the disc, 0-1.
     */
    class Phase(val elongation: Double, val angle: Double, val lit: Double) {
        val waxing get() = elongation < 180
        /** Tithi 0-29: 0-14 Shukla Pratipada to Purnima, 15-29 Krishna Pratipada to Aunsi. */
        val tithi get() = floor(elongation / 12).toInt() % 30
        /** Light direction angle for the shader: waxing lit on the right, waning on the left. */
        val shadeAngle get() = if (waxing) angle else 360 - angle
    }

    private const val D2R = PI / 180
    private fun norm(deg: Double) = ((deg % 360) + 360) % 360

    // [D, M, M', F, coefficient in 1e-6 degrees]: Meeus table 47.A, the larger longitude terms.
    private val LON = arrayOf(
        intArrayOf(0, 0, 1, 0, 6288774), intArrayOf(2, 0, -1, 0, 1274027), intArrayOf(2, 0, 0, 0, 658314),
        intArrayOf(0, 0, 2, 0, 213618), intArrayOf(0, 1, 0, 0, -185116), intArrayOf(0, 0, 0, 2, -114332),
        intArrayOf(2, 0, -2, 0, 58793), intArrayOf(2, -1, -1, 0, 57066), intArrayOf(2, 0, 1, 0, 53322),
        intArrayOf(2, -1, 0, 0, 45758), intArrayOf(0, 1, -1, 0, -40923), intArrayOf(1, 0, 0, 0, -34720),
        intArrayOf(0, 1, 1, 0, -30383), intArrayOf(2, 0, 0, -2, 15327), intArrayOf(0, 0, 1, 2, -12528),
        intArrayOf(0, 0, 1, -2, 10980), intArrayOf(4, 0, -1, 0, 10675), intArrayOf(0, 0, 3, 0, 10034),
        intArrayOf(4, 0, -2, 0, 8548), intArrayOf(2, 1, -1, 0, -7888), intArrayOf(2, 1, 0, 0, -6766),
        intArrayOf(1, 0, -1, 0, -5163), intArrayOf(1, 1, 0, 0, 4987), intArrayOf(2, -1, 1, 0, 4036),
        intArrayOf(2, 0, 2, 0, 3994), intArrayOf(4, 0, 0, 0, 3861), intArrayOf(2, 0, -3, 0, 3665),
        intArrayOf(0, 1, -2, 0, -2689), intArrayOf(2, 0, -1, 2, -2602), intArrayOf(2, -1, -2, 0, 2390),
    )

    // Same layout, Meeus table 47.B, the larger latitude terms.
    private val LAT = arrayOf(
        intArrayOf(0, 0, 0, 1, 5128122), intArrayOf(0, 0, 1, 1, 280602), intArrayOf(0, 0, 1, -1, 277693),
        intArrayOf(2, 0, 0, -1, 173237), intArrayOf(2, 0, -1, 1, 55413), intArrayOf(2, 0, -1, -1, 46271),
        intArrayOf(2, 0, 0, 1, 32573), intArrayOf(0, 0, 2, 1, 17198), intArrayOf(2, 0, 1, -1, 9266),
        intArrayOf(0, 0, 2, -1, 8822), intArrayOf(2, -1, 0, -1, 8216), intArrayOf(2, 0, -2, -1, 4324),
    )

    /** The phase at a UTC instant. Good to a few hundredths of a degree, far inside the 0.5 degree redraw step. */
    fun phase(utcMs: Long): Phase {
        // Terrestrial time: delta T is about 69 s this decade.
        val jde = utcMs / 86400000.0 + 2440587.5 + 69 / 86400.0
        val t = (jde - 2451545) / 36525

        // Sun, Meeus chapter 25 (low precision), with aberration.
        val l0 = 280.46646 + 36000.76983 * t + .0003032 * t * t
        val ms = (357.52911 + 35999.05029 * t - .0001537 * t * t) * D2R
        val c = (1.914602 - .004817 * t) * sin(ms) + (.019993 - .000101 * t) * sin(2 * ms) + .000289 * sin(3 * ms)
        val sun = norm(l0 + c - .00569)

        // Moon, Meeus chapter 47 with the largest terms.
        val lp = 218.3164477 + 481267.88123421 * t - .0015786 * t * t
        val d = (297.8501921 + 445267.1114034 * t) * D2R
        val m = (357.5291092 + 35999.0502909 * t) * D2R
        val mp = (134.9633964 + 477198.8675055 * t) * D2R
        val f = (93.2720950 + 483202.0175233 * t) * D2R
        val e = 1 - .002516 * t
        fun sum(table: Array<IntArray>, trig: (Double) -> Double): Double = table.sumOf { (a, b, cc, dd, k) ->
            k * e.pow(abs(b)) * trig(a * d + b * m + cc * mp + dd * f)
        }
        val a1 = (119.75 + 131.849 * t) * D2R
        val a2 = (53.09 + 479264.290 * t) * D2R
        val a3 = (313.45 + 481266.484 * t) * D2R
        val sl = sum(LON, ::sin) + 3958 * sin(a1) + 1962 * sin(lp * D2R - f) + 318 * sin(a2)
        val sb = sum(LAT, ::sin) - 2235 * sin(lp * D2R) + 382 * sin(a3)
        val moon = norm(lp + sl / 1e6)
        val beta = sb / 1e6 * D2R

        val elongation = norm(moon - sun)
        val angle = acos(cos(beta) * cos(elongation * D2R)) / D2R
        return Phase(elongation, angle, (1 - cos(angle * D2R)) / 2)
    }

    private val TITHI_EN = arrayOf("Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi",
        "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi", "Purnima")
    private val TITHI_NE = arrayOf("प्रतिपदा", "द्वितीया", "तृतीया", "चतुर्थी", "पञ्चमी", "षष्ठी", "सप्तमी",
        "अष्टमी", "नवमी", "दशमी", "एकादशी", "द्वादशी", "त्रयोदशी", "चतुर्दशी", "पूर्णिमा")

    /** The caption under the moon: the tithi name, then how much of the disc is lit. */
    fun caption(phase: Phase, nepali: Boolean): Pair<String, String> {
        val name = when {
            phase.tithi == 29 -> if (nepali) "औंसी" else "Aunsi"
            nepali -> TITHI_NE[phase.tithi % 15]
            else -> TITHI_EN[phase.tithi % 15]
        }
        val percent = (phase.lit * 100).roundToInt().toString()
        return if (nepali) name to "${percent.map { '०' + (it - '0') }.joinToString("")}% उज्यालो"
        else name.uppercase() to "$percent% lit"
    }

    // sRGB to linear light, once.
    private val LINEAR = FloatArray(256) {
        val c = it / 255f
        if (c <= .04045f) c / 12.92f else ((c + .055f) / 1.055f).pow(2.4f)
    }

    private fun srgb(linear: Float): Int {
        val c = linear.coerceIn(0f, 1f)
        val s = if (c <= .0031308f) c * 12.92f else 1.055f * c.pow(1 / 2.4f) - .055f
        return (s * 255 + .5f).toInt()
    }

    /**
     * Renders the moon disc into a [size] x [size] ARGB array (straight alpha) from the equirectangular
     * colour [map]. Longitude 0 faces the viewer, north is up, as in MoonGlobeRenderer. The edge pixels
     * use 2x2 coverage for a clean limb; the shading is sampled once at the covered centroid.
     */
    fun shade(map: IntArray, mapW: Int, mapH: Int, size: Int, shadeAngleDeg: Double): IntArray {
        val out = IntArray(size * size)
        val radius = size / 2f - 1
        val centre = size / 2f
        val el = (shadeAngleDeg * D2R).toFloat()
        val lx = sin(el)
        val lz = -cos(el)
        // Earthshine follows Earth's phase seen from the moon: brightest at new moon, gone at full.
        val earthshine = .16f * (1 + cos(el)) / 2
        val sub = floatArrayOf(.25f, .75f)
        for (py in 0 until size) for (px in 0 until size) {
            var covered = 0
            var sx = 0f
            var sy = 0f
            for (oy in sub) for (ox in sub) {
                val x = (px + ox - centre) / radius
                val y = (centre - py - oy) / radius
                if (x * x + y * y <= 1f) { covered++; sx += x; sy += y }
            }
            if (covered == 0) continue
            var x = sx / covered
            var y = sy / covered
            val r2 = x * x + y * y
            if (r2 > .9999f) { val k = .99995f / sqrt(r2); x *= k; y *= k }
            val z = sqrt(max(0f, 1 - x * x - y * y))

            // Bilinear sample of the map in linear light.
            val u = ((atan2(x, z) / (2 * PI.toFloat()) + .5f) * mapW - .5f + mapW) % mapW
            val v = ((.5f - asin(y.coerceIn(-1f, 1f)) / PI.toFloat()) * mapH - .5f).coerceIn(0f, mapH - 1f)
            val u0 = u.toInt() % mapW
            val v0 = v.toInt()
            val u1 = (u0 + 1) % mapW
            val v1 = min(v0 + 1, mapH - 1)
            val fu = u - floor(u)
            val fv = v - v0
            var r = 0f; var g = 0f; var b = 0f
            fun tap(i: Int, w: Float) {
                val p = map[i]
                r += LINEAR[(p shr 16) and 255] * w
                g += LINEAR[(p shr 8) and 255] * w
                b += LINEAR[p and 255] * w
            }
            tap(v0 * mapW + u0, (1 - fu) * (1 - fv)); tap(v0 * mapW + u1, fu * (1 - fv))
            tap(v1 * mapW + u0, (1 - fu) * fv); tap(v1 * mapW + u1, fu * fv)
            val lum = .2126f * r + .7152f * g + .0722f * b
            r = lum + (r - lum) * .15f; g = lum + (g - lum) * .15f; b = lum + (b - lum) * .15f

            val mu0 = x * lx + z * lz
            val mu = max(z, 1e-3f)
            // Lommel-Seeliger with a little Lambert: flat bright full moon, soft terminator.
            val lit = if (mu0 > 0) .75f * 2 * mu0 / (mu0 + mu) + .25f * mu0 else 0f
            val t = (mu0 / .1f).coerceIn(0f, 1f)
            val night = 1 - t * t * (3 - 2 * t)
            val earth = earthshine * night * (1 + .6f * (1 - mu).pow(3))
            val sun = 1.9f * lit
            val alpha = covered * 255 / 4
            out[py * size + px] = (alpha shl 24) or (srgb(r * (sun + .86f * earth)) shl 16) or
                (srgb(g * (sun + .92f * earth)) shl 8) or srgb(b * (sun + earth))
        }
        return out
    }

    /** One star: position as a fraction of the sky (x) and screen (y), radius in dp, alpha 0-1, colour. */
    class Star(val x: Float, val y: Float, val radius: Float, val alpha: Float, val color: Int,
               val twinkle: Boolean, val period: Float, val offset: Float)

    /** The milky haze: a faint band from upper left to lower right, as points along it. */
    fun bandPoint(t: Float): Pair<Float, Float> = (-.05f + 1.1f * t) to (.08f + .62f * t + .05f * sin(t * 5f))

    /** A deterministic field of [count] stars, a third of them crowding the haze band. */
    val stars: List<Star> by lazy {
        val rnd = java.util.Random(1729)
        var twinklers = 0
        List(380) { i ->
            val (x, y) = if (i % 3 == 0) {
                val (bx, by) = bandPoint(rnd.nextFloat())
                (bx + rnd.nextGaussian().toFloat() * .06f) to (by + rnd.nextGaussian().toFloat() * .05f)
            } else rnd.nextFloat() to rnd.nextFloat()
            val bright = rnd.nextFloat().pow(3.4f)
            val tint = rnd.nextFloat()
            val color = when {
                tint < .16f -> 0xc8d6ff
                tint < .26f -> 0xffe4c8
                else -> 0xf2f4ff
            }
            val twinkle = bright > .3f && twinklers < 14 && rnd.nextFloat() < .7f
            if (twinkle) twinklers++
            Star(x.coerceIn(0f, 1f), y.coerceIn(0f, 1f), .45f + 1.15f * bright, .16f + .74f * bright, color,
                twinkle, 2.6f + rnd.nextFloat() * 4f, rnd.nextFloat() * 6.283f)
        }
    }

    /** Twinkle factor for a star at time [seconds], 1 when [amount] is 0. */
    fun twinkle(star: Star, seconds: Float, amount: Float): Float {
        if (!star.twinkle || amount <= 0f) return 1f
        val s = sin(seconds * 6.283f / star.period + star.offset) * .6f +
            sin(seconds * 6.283f / (star.period * .37f) + star.offset * 2) * .4f
        return 1f - amount * .55f * (.5f + .5f * s)
    }
}
