package com.margelo.nitro.app.moonglobe

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.sqrt

/**
 * The two numbers as distance fields: each texel holds how far it is from the number's edge, negative
 * inside, in half sides of the box. Two fields can be blended, which is how one number melts into the other.
 */
internal object TodayGlyphs {
  const val SIZE = 256
  private const val DRAWN = SIZE * 2
  private const val FAR = 1e9f

  fun fields(context: Context, font: String, first: String, second: String): FloatBuffer {
    val face = typeface(context, font)
    val a = field(face, first)
    val b = if (second.isEmpty()) a else field(face, second)
    val out = ByteBuffer.allocateDirect(SIZE * SIZE * 8).order(ByteOrder.nativeOrder()).asFloatBuffer()
    for (i in a.indices) out.put(a[i]).put(b[i])
    out.position(0)
    return out
  }

  private fun typeface(context: Context, font: String): Typeface {
    val id = if (font.isEmpty()) 0 else context.resources.getIdentifier(font, "font", context.packageName)
    return runCatching { context.resources.getFont(id) }.getOrDefault(Typeface.DEFAULT_BOLD)
  }

  private fun field(face: Typeface, text: String): FloatArray {
    val bitmap = Bitmap.createBitmap(DRAWN, DRAWN, Bitmap.Config.ALPHA_8)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      typeface = face
      textSize = DRAWN * 0.64f
    }
    val box = Rect()
    paint.getTextBounds(text, 0, text.length, box)
    // Two wide digits, or a tall face, shrink to stay inside the ring.
    val fit = minOf(1f, DRAWN * 0.74f / box.width().coerceAtLeast(1), DRAWN * 0.52f / box.height().coerceAtLeast(1))
    paint.textSize *= fit
    paint.getTextBounds(text, 0, text.length, box)
    Canvas(bitmap).drawText(text, DRAWN / 2f - box.exactCenterX(), DRAWN * 0.54f - box.exactCenterY(), paint)
    val alpha = ByteBuffer.allocate(bitmap.rowBytes * DRAWN)
    bitmap.copyPixelsToBuffer(alpha)
    val out = FloatArray(DRAWN * DRAWN)
    val into = FloatArray(DRAWN * DRAWN)
    for (y in 0 until DRAWN) for (x in 0 until DRAWN) {
      val on = (alpha.get(y * bitmap.rowBytes + x).toInt() and 255) > 127
      out[y * DRAWN + x] = if (on) 0f else FAR
      into[y * DRAWN + x] = if (on) FAR else 0f
    }
    bitmap.recycle()
    spread(out)
    spread(into)
    // Each texel averages four drawn pixels, which smooths the steps out of the edge.
    return FloatArray(SIZE * SIZE) { n ->
      val at = n / SIZE * 2 * DRAWN + n % SIZE * 2
      var sum = 0f
      for (k in intArrayOf(at, at + 1, at + DRAWN, at + DRAWN + 1)) sum += sqrt(out[k]) - sqrt(into[k])
      sum / 4 / (DRAWN / 2)
    }
  }

  /** The exact squared distance to the nearest zero, rows then columns (Felzenszwalb and Huttenlocher). */
  private fun spread(field: FloatArray) {
    val line = FloatArray(DRAWN)
    val seat = IntArray(DRAWN)
    val edge = FloatArray(DRAWN + 1)
    fun pass(start: Int, step: Int) {
      for (i in 0 until DRAWN) line[i] = field[start + i * step]
      var k = 0
      seat[0] = 0
      edge[0] = -Float.MAX_VALUE
      edge[1] = Float.MAX_VALUE
      for (q in 1 until DRAWN) {
        var meet: Float
        while (true) {
          val v = seat[k]
          meet = ((line[q] + q * q) - (line[v] + v * v)) / (2 * q - 2 * v)
          if (meet > edge[k] || k == 0) break
          k--
        }
        if (meet > edge[k]) k++
        seat[k] = q
        edge[k] = if (k == 0) -Float.MAX_VALUE else meet
        edge[k + 1] = Float.MAX_VALUE
      }
      k = 0
      for (q in 0 until DRAWN) {
        while (edge[k + 1] < q) k++
        field[start + q * step] = (q - seat[k]).let { it * it } + line[seat[k]]
      }
    }
    for (x in 0 until DRAWN) pass(x, DRAWN)
    for (y in 0 until DRAWN) pass(y * DRAWN, 1)
  }
}
