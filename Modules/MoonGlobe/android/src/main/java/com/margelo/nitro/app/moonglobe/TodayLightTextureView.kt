package com.margelo.nitro.app.moonglobe

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES30
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.Choreographer
import android.view.TextureView
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.min
import kotlin.math.pow

/** What to draw. `scene` and `look` are the shader's numbers for them; `tint` is 0xRRGGBB. */
data class TodayStyle(val scene: Float, val look: Float, val tint: Int, val font: String, val first: String, val second: String)

/**
 * Today's number and the light behind it, drawn by one fragment shader on its own thread: at [SCALE] of the
 * screen's pixels, 30 times a second, and only while the window shows. With the phone's animations turned
 * off it draws one still frame. TodayLightView.swift has the same shader and timing.
 */
@SuppressLint("ViewConstructor")
class TodayLightTextureView(context: Context) : TextureView(context), TextureView.SurfaceTextureListener {
  /** On the main thread. */
  var turnListener: ((Boolean) -> Unit)? = null
  private var renderer: TodayLightRenderer? = null
  @Volatile private var style: TodayStyle? = null

  init {
    isOpaque = true
    surfaceTextureListener = this
  }

  fun show(next: TodayStyle) {
    style = next
    // Props arrive one at a time; the last of them carries the whole style.
    post { style?.let { renderer?.show(it) } }
  }

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
    val still = Build.VERSION.SDK_INT >= 26 && !ValueAnimator.areAnimatorsEnabled()
    renderer = TodayLightRenderer(context.applicationContext, surface, still) { second -> post { turnListener?.invoke(second) } }.also {
      style?.let(it::show)
      it.resize(width, height)
      it.run(windowVisibility == VISIBLE)
    }
  }

  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
    renderer?.resize(width, height)
  }

  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    // The render thread still draws to the surface, so it lets go of it itself.
    renderer?.release()
    renderer = null
    return false
  }

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    renderer?.run(visibility == VISIBLE)
  }
}

private const val SCALE = 0.7f

private class TodayLightRenderer(
  private val app: Context,
  private val texture: SurfaceTexture,
  private val still: Boolean,
  private val onTurn: (Boolean) -> Unit,
) : Choreographer.FrameCallback {
  private val thread = HandlerThread("Today light").apply { start() }
  private val handler = Handler(thread.looper)
  private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
  private var context: EGLContext = EGL14.EGL_NO_CONTEXT
  private var config: EGLConfig? = null
  private var surface: EGLSurface = EGL14.EGL_NO_SURFACE
  private var program = 0
  private var places = IntArray(0)
  private var width = 0
  private var height = 0
  private val bufferSize = IntArray(2)
  private var running = false
  private var seconds = 0.0
  private var last = 0L

  private var style: TodayStyle? = null
  /** The scene and look on screen; a new one waits for the light to dip. */
  private var scene = 0f
  private var look = 0f
  private var dip = 1f
  private val tint = FloatArray(3)
  private var drawnNumbers = ""
  private var turned = false

  fun show(next: TodayStyle) {
    handler.post {
      if (next == style) return@post
      val fresh = style == null
      style = next
      if (fresh || still) {
        scene = next.scene
        look = next.look
        for (i in 0..2) tint[i] = channel(next.tint, i)
      }
      if (still || !running) draw(0f)
    }
  }

  fun resize(w: Int, h: Int) {
    handler.post {
      width = (w * SCALE).toInt().coerceAtLeast(1)
      height = (h * SCALE).toInt().coerceAtLeast(1)
      texture.setDefaultBufferSize(width, height)
      if (attach() && (still || !running)) draw(0f)
    }
  }

  fun run(on: Boolean) {
    handler.post {
      if (on == running) return@post
      running = on
      last = 0L
      if (on && !still) Choreographer.getInstance().postFrameCallback(this)
      else Choreographer.getInstance().removeFrameCallback(this)
    }
  }

  fun release() {
    handler.post {
      running = false
      Choreographer.getInstance().removeFrameCallback(this)
      if (display != EGL14.EGL_NO_DISPLAY) {
        EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
        if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, surface)
        if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context)
      }
      texture.release()
      thread.quitSafely()
    }
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    // A pause (screen off, another app) never makes the light jump.
    val step = if (last == 0L) 0.0 else min((frameTimeNanos - last) / 1e9, 0.1)
    last = frameTimeNanos
    seconds += step
    draw(step.toFloat())
    Choreographer.getInstance().postFrameCallbackDelayed(this, FRAME_MS)
  }

  /** Makes the context once and the surface at the current size. */
  private fun attach(): Boolean {
    if (display == EGL14.EGL_NO_DISPLAY) {
      display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
      EGL14.eglInitialize(display, IntArray(1), 0, IntArray(1), 0)
      val found = arrayOfNulls<EGLConfig>(1)
      val wanted = intArrayOf(
        EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR, EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8,
        EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_NONE,
      )
      EGL14.eglChooseConfig(display, wanted, 0, found, 0, 1, IntArray(1), 0)
      config = found[0]
      context = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0)
    }
    if (surface != EGL14.EGL_NO_SURFACE) {
      EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      EGL14.eglDestroySurface(display, surface)
    }
    surface = EGL14.eglCreateWindowSurface(display, config, texture, intArrayOf(EGL14.EGL_NONE), 0)
    if (surface == EGL14.EGL_NO_SURFACE || !EGL14.eglMakeCurrent(display, surface, surface, context)) {
      Log.w("TodayLight", "No GL surface: ${EGL14.eglGetError()}")
      return false
    }
    if (program == 0) program = link()
    return program != 0
  }

  private fun link(): Int {
    val made = GLES30.glCreateProgram()
    for ((type, source) in listOf(GLES30.GL_VERTEX_SHADER to VERTEX, GLES30.GL_FRAGMENT_SHADER to FRAGMENT)) {
      val shader = GLES30.glCreateShader(type)
      GLES30.glShaderSource(shader, source)
      GLES30.glCompileShader(shader)
      val log = GLES30.glGetShaderInfoLog(shader)
      if (!log.isNullOrBlank()) Log.w("TodayLight", log)
      GLES30.glAttachShader(made, shader)
    }
    GLES30.glLinkProgram(made)
    val ok = IntArray(1)
    GLES30.glGetProgramiv(made, GLES30.GL_LINK_STATUS, ok, 0)
    if (ok[0] == 0) return 0
    GLES30.glUseProgram(made)
    places = arrayOf("size", "shape", "ring", "state", "color").map { GLES30.glGetUniformLocation(made, it) }.toIntArray()
    // One triangle that covers the screen.
    val corners = ByteBuffer.allocateDirect(24).order(ByteOrder.nativeOrder()).asFloatBuffer()
    corners.put(floatArrayOf(-1f, -1f, 3f, -1f, -1f, 3f)).position(0)
    val at = GLES30.glGetAttribLocation(made, "corner")
    GLES30.glEnableVertexAttribArray(at)
    GLES30.glVertexAttribPointer(at, 2, GLES30.GL_FLOAT, false, 0, corners)
    val id = IntArray(1)
    GLES30.glGenTextures(1, id, 0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, id[0])
    for (filter in intArrayOf(GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_TEXTURE_MAG_FILTER)) GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, filter, GLES30.GL_LINEAR)
    for (wrap in intArrayOf(GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_TEXTURE_WRAP_T)) GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, wrap, GLES30.GL_CLAMP_TO_EDGE)
    return made
  }

  private fun draw(step: Float) {
    val style = style ?: return
    if (program == 0 || surface == EGL14.EGL_NO_SURFACE) return
    val numbers = "${style.font}|${style.first}|${style.second}"
    if (numbers != drawnNumbers) {
      drawnNumbers = numbers
      val fields = TodayGlyphs.fields(app, style.font, style.first, style.second)
      GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RG16F, TodayGlyphs.SIZE, TodayGlyphs.SIZE, 0, GLES30.GL_RG, GLES30.GL_FLOAT, fields)
    }
    // Another scene or look comes in through the dark; a colour flows into the next one.
    if (scene != style.scene || look != style.look) {
      dip = (dip - step * 4).coerceAtLeast(0f)
      if (dip == 0f) {
        scene = style.scene
        look = style.look
      }
    } else {
      dip = (dip + step * 2).coerceAtMost(1f)
    }
    for (i in 0..2) tint[i] += (channel(style.tint, i) - tint[i]) * min(1f, step * 5)

    val now = TodayMoment.at(if (still) TodayMoment.STILL else seconds, width.toDouble(), height.toDouble(), style.second.isNotEmpty() && !still)
    if (now.turn > 0.5f != turned) {
      turned = !turned
      onTurn(turned)
    }
    // Coming back to the app, TextureView puts the buffer back to the view's full size without a word,
    // and the light filled only a corner. Fill the buffer there is, and ask for the small one again.
    EGL14.eglQuerySurface(display, surface, EGL14.EGL_WIDTH, bufferSize, 0)
    EGL14.eglQuerySurface(display, surface, EGL14.EGL_HEIGHT, bufferSize, 1)
    texture.setDefaultBufferSize(width, height)
    GLES30.glViewport(0, 0, bufferSize[0], bufferSize[1])
    GLES30.glUniform2f(places[0], bufferSize[0].toFloat(), bufferSize[1].toFloat())
    GLES30.glUniform4f(places[1], now.y, now.radius, now.closed, now.top)
    GLES30.glUniform4f(places[2], now.x, now.ringY, now.ringRadius, now.arrived * dip)
    GLES30.glUniform4f(places[3], (seconds % 3600).toFloat(), scene, look, now.light * dip)
    GLES30.glUniform4f(places[4], tint[0], tint[1], tint[2], now.turn)
    GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
    EGL14.eglSwapBuffers(display, surface)
  }

  private fun channel(rgb: Int, i: Int) = (rgb shr (16 - 8 * i) and 255) / 255f

  private companion object {
    /** A vsync less than 33 ms, so the next frame lands on 30 fps rather than 20. */
    const val FRAME_MS = 20L

    const val VERTEX = "attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }"

    const val FRAGMENT = """
precision highp float;
float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// Light around an edge `d` away: wide outside, short inside. `s` scales it, `q` is a place along the edge.
vec3 halo(float d, vec2 q, float s, float t, vec3 tint) {
  float charge = noise(vec3(q * 1.5, t * 0.32 + 9.0));
  float glow = d > 0.0 ? exp(-pow(d / (0.125 * s), 1.35)) : exp(-pow(-d / (0.060 * s), 1.7));
  return tint * (mix(0.42, 0.62, glow) * glow * (0.55 + 1.1 * charge * charge) + 0.09 * exp(-abs(d) / (0.26 * s)));
}
// Three electric threads that crawl along the edge, flicker and come and go.
vec3 threads(float d, vec2 q, float s, float f, float t, vec3 tint) {
  vec3 sum = vec3(0.0);
  if (abs(d) > 0.10 * s) return sum;
  for (int n = 0; n < 3; n++) {
    float i = float(n);
    float bend = (noise(vec3(q * f * (4.5 + 2.5 * i), t * (0.55 + 0.3 * i) + i * 17.0)) - 0.5) * 0.085
               + (noise(vec3(q * f * (17.0 + 8.0 * i), t * (2.2 + i) + i * 5.0)) - 0.5) * 0.020;
    float gap = abs(d - bend * s);
    float live = smoothstep(0.42, 0.80, noise(vec3(q * f * 2.2 + i * 9.0, t * 0.7 + i * 3.0)));
    float flicker = 0.75 + 0.25 * noise(vec3(i, 0.0, t * 14.0));
    sum += mix(tint, vec3(1.0), smoothstep(0.006, 0.0, gap) * 0.85) * pow(0.0018 / (gap + 0.0018), 1.25) * live * flicker * 1.15;
  }
  return sum;
}
float melt(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
// The light behind the date. 0 arc and ring, 1 strings, 2 aurora, 3 drops, 4 calm.
vec3 scenery(float scene, vec2 p, vec2 full, vec4 shape, vec4 ring, float t, vec3 tint) {
  float horizon = shape.w;
  if (scene < 0.5) {
    vec2 v = p - vec2(full.x * 0.5, shape.x);
    float len = max(length(v), 0.0001);
    // A place on the circle, so everything that runs along it joins up when the arc closes into a ring.
    vec2 q = v / len * shape.y + 40.0;
    float s = mix(1.0, 0.5, shape.z);
    float d = len - shape.y - (noise(vec3(q * 1.7, t * 0.16)) - 0.5) * 0.13 * s;
    return halo(d, q, s, t, tint) + threads(d, q, s, 1.0, t, tint);
  }
  if (scene < 1.5) {
    vec3 sum = vec3(0.0);
    float x = p.x / full.x;
    float swell = sin(x * 3.14159);
    for (int n = 0; n < 5; n++) {
      float i = float(n);
      float y = horizon + 0.05 + swell * ((noise(vec3(x * 2.6 + i * 0.35, t * 0.28 + i * 0.12, 3.0)) - 0.5) * (0.42 + 0.10 * sin(t * 0.3))
              + sin(x * (9.0 + i * 1.5) - t * (1.1 + i * 0.13) + i) * 0.030)
              + (noise(vec3(x * 34.0 + i * 7.0, t * 3.0, i)) - 0.5) * 0.016;
      float gap = abs(p.y - y);
      float live = 0.35 + 0.95 * smoothstep(0.35, 0.80, noise(vec3(x * 3.0 - t * 0.6, i * 5.0, t * 0.25)));
      sum += mix(tint, vec3(1.0), smoothstep(0.005, 0.0, gap) * 0.7) * pow(0.0017 / (gap + 0.0017), 1.15) * live + tint * exp(-gap / 0.07) * 0.075 * live;
    }
    return sum;
  }
  if (scene < 2.5) {
    vec3 sum = vec3(0.0);
    for (int n = 0; n < 3; n++) {
      float i = float(n);
      float x = p.x + (noise(vec3(p.x * 1.6 + i * 5.0, p.y * 0.5, t * 0.10 + i)) - 0.5) * 0.7;
      float foot = horizon + 0.26 + i * 0.13 + (noise(vec3(x * 1.8, t * 0.12, i * 4.0)) - 0.5) * 0.42;
      float up = foot - p.y;
      float rays = 0.25 + noise(vec3(x * 9.0, t * 0.35, i)) * 0.55 + noise(vec3(x * 34.0, t * 0.8, i)) * 0.35;
      float body = smoothstep(-0.05, 0.03, up) * exp(-max(up, 0.0) / (0.26 + 0.12 * i));
      vec3 hue = mix(tint, tint.brg * 0.8 + tint * 0.3, clamp(up * 1.5, 0.0, 0.8));
      sum += hue * body * rays * rays * 0.95;
    }
    return sum;
  }
  if (scene < 3.5) {
    float d = 9.0;
    for (int n = 0; n < 6; n++) {
      float i = float(n);
      vec2 at = vec2(full.x * 0.5 + full.x * 0.36 * sin(t * (0.13 + 0.021 * i) + i * 2.1), horizon + 0.22 + 0.24 * sin(t * (0.17 - 0.013 * i) + i * 1.7));
      d = melt(d, length(p - at) - (0.075 + 0.045 * sin(i * 2.4 + 1.0) + 0.012 * sin(t * 0.5 + i)), 0.17);
    }
    return halo(d, p * 1.4, 0.55, t, tint) + threads(d, p, 0.5, 1.0, t, tint);
  }
  float far = length((p - ring.xy) / vec2(1.0, 1.15));
  return tint * exp(-far * far * 5.0) * (0.10 + 0.05 * sin(t * 0.7));
}
vec3 today(vec2 px, vec2 size, vec4 shape, vec4 ring, vec4 state, vec4 color, vec2 glyphs, float beyond) {
  float t = state.x, scene = state.y, look = state.z, light = state.w, turn = color.w;
  float side = min(size.x, size.y);
  vec2 p = px / side;
  vec3 tint = color.rgb;
  vec3 night = vec3(0.043, 0.043, 0.047);
  vec3 col = night + scenery(scene, p, size / side, shape, ring, t, tint) * light;

  // The date: two distance fields melted into each other, so one number flows into the other.
  float stir = turn * (1.0 - turn) * 4.0;
  float d = mix(glyphs.x, glyphs.y, turn) * ring.z + beyond;
  if (d < 0.30) {
    vec2 q = p * 2.2 + 20.0;
    d += (noise(vec3(p * 9.0, t * 0.8)) - 0.5) * (0.055 * stir + 0.16 * (1.0 - ring.w)) - 0.006 * stir + 0.11 * (1.0 - ring.w);
    float ink = clamp(0.5 - d * side * 0.8, 0.0, 1.0);
    float rim = exp(-max(-d, 0.0) / 0.012);
    vec3 fill;
    if (look < 0.5) {
      // Clear: white, with a slow sheen passing over it.
      float sheen = exp(-pow((p.x + p.y * 0.6 - ring.x - ring.y * 0.6 - (fract(t * 0.09) * 2.6 - 1.3) * 0.6) / 0.07, 2.0));
      fill = mix(vec3(0.95, 0.95, 0.94), mix(tint, vec3(1.0), 0.35), sheen * 0.75);
      col += tint * exp(-max(d, 0.0) / 0.035) * (0.05 + 0.5 * stir) * ring.w;
    } else if (look < 1.5) {
      // Electric: a dark body, alive along its edge.
      fill = night * 1.3 + tint * (0.05 + 0.30 * rim);
      col += tint * exp(-max(d, 0.0) / 0.030) * 0.42 * ring.w;
    } else {
      // Molten: hot metal that flows, brightest where it wells up.
      float flow = noise(vec3(p * 6.0 + vec2(noise(vec3(p * 4.0, t * 0.25)) * 2.2, -t * 0.12), t * 0.22));
      fill = mix(tint * 0.92, vec3(1.0, 0.97, 0.94), smoothstep(0.22, 0.66, flow + rim * 0.10));
      col += tint * exp(-max(d, 0.0) / 0.045) * (0.40 + 0.35 * stir) * ring.w;
    }
    col = mix(col, fill, ink * smoothstep(0.0, 0.35, ring.w));
    if (look > 0.5) {
      float e = look < 1.5 ? d : d - 0.004;
      col += (tint * exp(-abs(e) / 0.0035) * (look < 1.5 ? 0.75 : 0.0) + threads(e, q, look < 1.5 ? 0.17 : 0.24, 1.5, t, tint) * (look < 1.5 ? 1.0 : 0.55 + stir)) * ring.w;
    }
  }
  return col + (hash(vec3(px, fract(t) * 91.0)) - 0.5) / 160.0;
}
uniform vec2 size;   // pixels
uniform vec4 shape;  // the circle's centre y, radius, how closed it is, and the open arc's top; in short sides
uniform vec4 ring;   // where the date sits: centre, radius, and how far it has come in
uniform vec4 state;  // seconds, scene, number look, brightness
uniform vec4 color;  // rgb, and how far the first number has become the second
uniform sampler2D glyph;
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 at = (px / min(size.x, size.y) - ring.xy) / ring.z;
  vec2 inside = clamp(at, -1.0, 1.0);
  gl_FragColor = vec4(today(px, size, shape, ring, state, color, texture2D(glyph, inside * 0.5 + 0.5).rg, length(at - inside) * ring.z), 1.0);
}
"""
  }
}

/** Where everything is at a moment, in short sides of the view. TodayScreen.tsx places its words with the same numbers. */
private class TodayMoment(
  val x: Float, val y: Float, val radius: Float, val closed: Float, val top: Float,
  val ringY: Float, val ringRadius: Float, val arrived: Float, val light: Float, val turn: Float,
) {
  companion object {
    /** The open arc and the first number, for a phone with animations off. */
    const val STILL = 4.0

    fun at(seconds: Double, width: Double, height: Double, melts: Boolean): TodayMoment {
      val side = min(width, height)
      val wide = width > height
      val ringRadius = height / side * (if (wide) 0.30 else 0.173)
      val ringY = height / side * (if (wide) 0.40 else 0.315)
      val arcRadius = width / side * 0.95
      val top = height / side * (if (wide) 0.76 else 0.558)
      // It starts as a spark behind the date, grows into the ring and opens into the arc. From then on it
      // closes and opens again every 36 seconds, and the number changes while it does.
      val grow = 1 - (1 - (seconds / 1.2).coerceIn(0.0, 1.0)).pow(3)
      val beat = (seconds - 3.8).mod(36.0)
      val closed = when {
        seconds < 1.2 -> 1.0
        seconds < 3.8 -> 1 - ease((seconds - 1.2) / 2.6)
        beat < 16 -> 0.0
        beat < 20 -> ease((beat - 16) / 4)
        beat < 32 -> 1.0
        else -> 1 - ease((beat - 32) / 4)
      }
      val turn = when {
        !melts || seconds < 3.8 || beat < 16.6 -> 0.0
        beat < 19.4 -> ease((beat - 16.6) / 2.8)
        beat < 32.6 -> 1.0
        else -> 1 - ease(((beat - 32.6) / 2.8).coerceAtMost(1.0))
      }
      val radius = 1 / (1 / arcRadius + (1 / ringRadius - 1 / arcRadius) * closed)
      val y = if (seconds < 1.2) ringY else top + (ringY - ringRadius - top) * closed + radius
      return TodayMoment(
        (width / side / 2).toFloat(), y.toFloat(), (radius * grow).coerceAtLeast(0.01).toFloat(), closed.toFloat(), top.toFloat(),
        ringY.toFloat(), ringRadius.toFloat(), ease(((seconds - 0.3) / 1.6).coerceIn(0.0, 1.0)).toFloat(),
        (seconds / 0.8).coerceIn(0.0, 1.0).toFloat(), turn.toFloat(),
      )
    }

    private fun ease(t: Double) = if (t < 0.5) 4 * t * t * t else 1 - (-2 * t + 2).pow(3) / 2
  }
}
