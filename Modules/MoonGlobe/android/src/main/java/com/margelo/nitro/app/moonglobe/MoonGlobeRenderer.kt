package com.margelo.nitro.app.moonglobe

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES30
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Log
import java.lang.ref.SoftReference
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.ShortBuffer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Draws the moon with GLES 3 on its own thread into a TextureView's surface.
 * It renders only when asked: each request draws one frame, and requests that arrive while a frame is
 * pending collapse into it. With no requests the thread sleeps in its Looper.
 */
internal class MoonGlobeRenderer(
  private val context: Context,
  private val surfaceTexture: SurfaceTexture,
  @Volatile private var width: Int,
  @Volatile private var height: Int,
) {
  private val thread = HandlerThread("MoonGlobe GL").apply { start() }
  private val handler = Handler(thread.looper)

  private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
  private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
  private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE

  private var program = 0
  private var texture = 0
  private var hdTexture = 0
  private var slopeTexture = 0
  private var vbo = 0
  private var ibo = 0
  private var indexCount = 0
  private var uRotation = 0
  private var uLight = 0
  private var uEarthshine = 0
  private var uScale = 0
  private var uDetail = 0
  private val rotation = FloatArray(9)
  // `adb shell setprop log.tag.MoonGlobe DEBUG` logs the time of each frame, swap included.
  private val timing = Log.isLoggable(TAG, Log.DEBUG)

  @Volatile private var yaw = 0f
  @Volatile private var pitch = 0f
  @Volatile private var swayYaw = 0f
  @Volatile private var swayPitch = 0f
  @Volatile private var elongation = 0f
  @Volatile private var pending = false
  @Volatile private var released = false

  private val renderFrame = Runnable {
    pending = false
    draw()
  }

  fun start() {
    handler.post {
      try {
        setUp()
      } catch (error: Throwable) {
        Log.e(TAG, "GL setup failed", error)
        tearDown()
      }
    }
  }

  fun resize(width: Int, height: Int) {
    this.width = width
    this.height = height
  }

  /** The sway turns the ground under a sun that stays put, as libration does, so the phase never changes with it. */
  fun requestRender(yaw: Float, pitch: Float, elongation: Float, swayYaw: Float = 0f, swayPitch: Float = 0f) {
    this.swayYaw = swayYaw
    this.swayPitch = swayPitch
    this.yaw = yaw
    this.pitch = pitch
    this.elongation = elongation
    if (pending || released) return
    pending = true
    handler.post(renderFrame)
  }

  fun release() {
    released = true
    handler.removeCallbacks(renderFrame)
    // The SurfaceTexture is released after this returns, so the GL objects go first.
    val done = CountDownLatch(1)
    handler.post {
      tearDown()
      done.countDown()
    }
    done.await(1, TimeUnit.SECONDS)
    thread.quitSafely()
  }

  // MARK: Setup

  private fun setUp() {
    display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    val version = IntArray(2)
    check(EGL14.eglInitialize(display, version, 0, version, 1)) { "eglInitialize failed" }
    val config = chooseConfig(4) ?: chooseConfig(0) ?: error("No GLES 3 config")
    eglContext =
      EGL14.eglCreateContext(
        display, config, EGL14.EGL_NO_CONTEXT,
        intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0,
      )
    check(eglContext != EGL14.EGL_NO_CONTEXT) { "eglCreateContext failed" }
    eglSurface =
      EGL14.eglCreateWindowSurface(display, config, surfaceTexture, intArrayOf(EGL14.EGL_NONE), 0)
    check(eglSurface != EGL14.EGL_NO_SURFACE) { "eglCreateWindowSurface failed" }
    check(EGL14.eglMakeCurrent(display, eglSurface, eglSurface, eglContext)) { "eglMakeCurrent failed" }

    program = buildProgram()
    uRotation = GLES30.glGetUniformLocation(program, "uRotation")
    uLight = GLES30.glGetUniformLocation(program, "uLight")
    uEarthshine = GLES30.glGetUniformLocation(program, "uEarthshine")
    uScale = GLES30.glGetUniformLocation(program, "uScale")
    uDetail = GLES30.glGetUniformLocation(program, "uDetail")
    GLES30.glUseProgram(program)
    GLES30.glUniform1i(GLES30.glGetUniformLocation(program, "uTexture"), 0)
    GLES30.glUniform1i(GLES30.glGetUniformLocation(program, "uHd"), 1)
    GLES30.glUniform1i(GLES30.glGetUniformLocation(program, "uSlope"), 2)
    buildSphere(128, 96)
    texture = loadTexture()

    GLES30.glEnable(GLES30.GL_DEPTH_TEST)
    GLES30.glDepthFunc(GLES30.GL_LESS)
    GLES30.glClearColor(0f, 0f, 0f, 0f)
    // The view asks for the first frame right after start(). A small moon whose maps are still decoded gets
    // them before it, so that frame is the only one. Otherwise the small map shows first, and the detail
    // follows once it is decoded, which takes up to a few hundred ms.
    if (sampleFor(min(width, height)) == 4 && isKept("moon-hd.jpg") && isKept("moon-slope-x.jpg")) loadDetail()
    else handler.post {
      loadDetail()
      draw()
    }
  }

  private fun chooseConfig(samples: Int): EGLConfig? {
    val attributes =
      mutableListOf(
        EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR,
        EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
        EGL14.EGL_RED_SIZE, 8,
        EGL14.EGL_GREEN_SIZE, 8,
        EGL14.EGL_BLUE_SIZE, 8,
        EGL14.EGL_ALPHA_SIZE, 8,
        EGL14.EGL_DEPTH_SIZE, 16,
      )
    if (samples > 0) attributes += listOf(EGL14.EGL_SAMPLE_BUFFERS, 1, EGL14.EGL_SAMPLES, samples)
    attributes += EGL14.EGL_NONE
    val configs = arrayOfNulls<EGLConfig>(1)
    val count = IntArray(1)
    val ok = EGL14.eglChooseConfig(display, attributes.toIntArray(), 0, configs, 0, 1, count, 0)
    return if (ok && count[0] > 0) configs[0] else null
  }

  private fun buildProgram(): Int {
    val vertex = compile(GLES30.GL_VERTEX_SHADER, VERTEX_SHADER)
    val fragment = compile(GLES30.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
    val id = GLES30.glCreateProgram()
    GLES30.glAttachShader(id, vertex)
    GLES30.glAttachShader(id, fragment)
    GLES30.glBindAttribLocation(id, 0, "aPosition")
    GLES30.glBindAttribLocation(id, 1, "aUv")
    GLES30.glLinkProgram(id)
    val status = IntArray(1)
    GLES30.glGetProgramiv(id, GLES30.GL_LINK_STATUS, status, 0)
    check(status[0] != 0) { "Link failed: ${GLES30.glGetProgramInfoLog(id)}" }
    GLES30.glDeleteShader(vertex)
    GLES30.glDeleteShader(fragment)
    return id
  }

  private fun compile(type: Int, source: String): Int {
    val id = GLES30.glCreateShader(type)
    GLES30.glShaderSource(id, source)
    GLES30.glCompileShader(id)
    val status = IntArray(1)
    GLES30.glGetShaderiv(id, GLES30.GL_COMPILE_STATUS, status, 0)
    check(status[0] != 0) { "Compile failed: ${GLES30.glGetShaderInfoLog(id)}" }
    return id
  }

  /**
   * A UV sphere with duplicated seam vertices. Longitude 0 sits at the texture's centre and faces +z,
   * east is +x, so the near side faces the camera with no rotation.
   */
  private fun buildSphere(segments: Int, rings: Int) {
    val vertices = FloatBuffer.allocate((segments + 1) * (rings + 1) * 5)
    for (ring in 0..rings) {
      val v = ring.toFloat() / rings
      val lat = (0.5 - v) * Math.PI
      for (segment in 0..segments) {
        val u = segment.toFloat() / segments
        val lon = (u - 0.5) * 2 * Math.PI
        vertices.put((cos(lat) * sin(lon)).toFloat())
        vertices.put(sin(lat).toFloat())
        vertices.put((cos(lat) * cos(lon)).toFloat())
        vertices.put(u)
        vertices.put(v)
      }
    }
    val indices = ShortBuffer.allocate(segments * rings * 6)
    val stride = segments + 1
    for (ring in 0 until rings) {
      for (segment in 0 until segments) {
        val a = (ring * stride + segment).toShort()
        val b = (ring * stride + segment + 1).toShort()
        val c = ((ring + 1) * stride + segment).toShort()
        val d = ((ring + 1) * stride + segment + 1).toShort()
        indices.put(a).put(c).put(b)
        indices.put(b).put(c).put(d)
      }
    }
    indexCount = indices.position()

    val buffers = IntArray(2)
    GLES30.glGenBuffers(2, buffers, 0)
    vbo = buffers[0]
    ibo = buffers[1]
    val vertexBytes = direct(vertices.capacity() * 4)
    vertexBytes.asFloatBuffer().put(vertices.array())
    GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, vbo)
    GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, vertexBytes.capacity(), vertexBytes, GLES30.GL_STATIC_DRAW)
    val indexBytes = direct(indexCount * 2)
    indexBytes.asShortBuffer().put(indices.array(), 0, indexCount)
    GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, ibo)
    GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, indexBytes.capacity(), indexBytes, GLES30.GL_STATIC_DRAW)
  }

  private fun loadTexture(): Int {
    val map = kept("moon-lroc") {
      val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
      val bitmap =
        context.assets.open("moon-lroc.jpg").use { BitmapFactory.decodeStream(it, null, options) }
          ?: error("moon-lroc.jpg did not decode")
      // ARGB_8888 stores bytes as R, G, B, A in memory, which is GL_RGBA order.
      val pixels = direct(bitmap.byteCount)
      bitmap.copyPixelsToBuffer(pixels)
      Pixels(bitmap.width, bitmap.height, pixels).also { bitmap.recycle() }
    }
    val ids = IntArray(1)
    GLES30.glGenTextures(1, ids, 0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, ids[0])
    GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1)
    // An sRGB texture makes sampling and mipmapping happen in linear light.
    GLES30.glTexImage2D(
      GLES30.GL_TEXTURE_2D, 0, GLES30.GL_SRGB8_ALPHA8, map.width, map.height, 0,
      GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, map.bytes.duplicate().rewind(),
    )
    GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR_MIPMAP_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_REPEAT)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
    // Anisotropy keeps craters crisp where the surface turns away near the limb.
    sharpenLimb()
    return ids[0]
  }

  private fun sharpenLimb() {
    val extensions = GLES30.glGetString(GLES30.GL_EXTENSIONS) ?: ""
    if (extensions.contains("GL_EXT_texture_filter_anisotropic")) {
      GLES30.glTexParameterf(GLES30.GL_TEXTURE_2D, TEXTURE_MAX_ANISOTROPY_EXT, 4f)
    }
  }

  /**
   * The LROC mosaic's brightness and the LOLA laser altimeter's slopes, 4096 x 2048 on a big moon, half
   * that on a middling one and a quarter on one inside a list, where the extra texels could not be seen.
   * Grey maps go up as one or two bytes per texel: 33, 8 or 2 MB of GPU memory with mipmaps.
   * If anything fails the globe stays on the small map.
   */
  private fun loadDetail() {
    if (released || eglSurface == EGL14.EGL_NO_SURFACE) return
    try {
      val sample = sampleFor(min(width, height))
      hdTexture = greyTexture(sample, "moon-hd.jpg")
      slopeTexture = greyTexture(sample, "moon-slope-x.jpg", "moon-slope-y.jpg")
    } catch (error: Throwable) {
      Log.e(TAG, "Detail maps failed", error)
      if (hdTexture != 0) GLES30.glDeleteTextures(1, intArrayOf(hdTexture), 0)
      hdTexture = 0
    }
  }

  private fun sampleFor(side: Int) = if (side >= HD_FROM_PX) 1 else if (side >= HALF_FROM_PX) 2 else 4

  /** One grey JPEG per channel as an R8 or RG8 texture. */
  private fun greyTexture(sample: Int, vararg names: String): Int {
    val channels = names.size
    // A list tears its moon down each time it scrolls away, so the small set stays decoded for the next one.
    val map = if (sample >= 4) kept(names[0]) { greyPixels(sample, names) } else greyPixels(sample, names)
    val ids = IntArray(1)
    GLES30.glGenTextures(1, ids, 0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, ids[0])
    GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1)
    GLES30.glTexImage2D(
      GLES30.GL_TEXTURE_2D, 0, if (channels == 1) GLES30.GL_R8 else GLES30.GL_RG8, map.width, map.height, 0,
      if (channels == 1) GLES30.GL_RED else GLES30.GL_RG, GLES30.GL_UNSIGNED_BYTE, map.bytes.duplicate().rewind(),
    )
    GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR_MIPMAP_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_REPEAT)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
    sharpenLimb()
    return ids[0]
  }

  /** Packs one grey JPEG per channel side by side, a band of rows at a time. */
  private fun greyPixels(sample: Int, names: Array<out String>): Pixels {
    val channels = names.size
    var pixels: ByteBuffer? = null
    var w = 0
    var h = 0
    for ((channel, name) in names.withIndex()) {
      val options = BitmapFactory.Options().apply { inSampleSize = sample }
      val bitmap =
        context.assets.open(name).use { BitmapFactory.decodeStream(it, null, options) }
          ?: error("$name did not decode")
      w = bitmap.width
      h = bitmap.height
      val out = pixels ?: direct(w * h * channels).also { pixels = it }
      val rows = 32
      val band = IntArray(w * rows)
      val line = ByteArray(w * rows * channels)
      for (y in 0 until h step rows) {
        val count = min(rows, h - y) * w
        bitmap.getPixels(band, 0, w, 0, y, w, count / w)
        out.position(y * w * channels)
        if (channel > 0) {
          out.get(line, 0, count * channels)
          out.position(y * w * channels)
        }
        var at = channel
        for (i in 0 until count) {
          line[at] = band[i].toByte()
          at += channels
        }
        out.put(line, 0, count * channels)
      }
      bitmap.recycle()
    }
    return Pixels(w, h, pixels!!)
  }

  // MARK: Draw

  private fun draw() {
    if (released || eglSurface == EGL14.EGL_NO_SURFACE) return
    val start = SystemClock.elapsedRealtimeNanos()
    val w = width
    val h = height
    val side = min(w, h)
    GLES30.glViewport((w - side) / 2, (h - side) / 2, side, side)
    GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT or GLES30.GL_DEPTH_BUFFER_BIT)

    turn(yaw, pitch)
    // The sun is fixed to the moon, not the screen: turning the globe by hand turns its lit side with it.
    val lx = sin(elongation)
    val lz = -cos(elongation)
    val sunX = rotation[0] * lx + rotation[6] * lz
    val sunY = rotation[1] * lx + rotation[7] * lz
    val sunZ = rotation[2] * lx + rotation[8] * lz
    turn(yaw + swayYaw, pitch + swayPitch)

    GLES30.glUseProgram(program)
    GLES30.glUniformMatrix3fv(uRotation, 1, false, rotation, 0)
    GLES30.glUniform3f(uLight, sunX, sunY, sunZ)
    // Earthshine follows Earth's phase seen from the moon: brightest at new moon, gone at full.
    GLES30.glUniform1f(uEarthshine, 0.16f * (1f + cos(elongation)) / 2f)
    // A hair under 1 keeps the antialiased limb inside the viewport.
    GLES30.glUniform1f(uScale, 0.99f)
    GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture)
    val detail = hdTexture != 0 && slopeTexture != 0
    GLES30.glUniform1f(uDetail, if (detail) 1f else 0f)
    GLES30.glActiveTexture(GLES30.GL_TEXTURE1)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, if (detail) hdTexture else texture)
    GLES30.glActiveTexture(GLES30.GL_TEXTURE2)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, if (detail) slopeTexture else texture)
    GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, vbo)
    GLES30.glEnableVertexAttribArray(0)
    GLES30.glVertexAttribPointer(0, 3, GLES30.GL_FLOAT, false, 20, 0)
    GLES30.glEnableVertexAttribArray(1)
    GLES30.glVertexAttribPointer(1, 2, GLES30.GL_FLOAT, false, 20, 12)
    GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, ibo)
    GLES30.glDrawElements(GLES30.GL_TRIANGLES, indexCount, GLES30.GL_UNSIGNED_SHORT, 0)
    EGL14.eglSwapBuffers(display, eglSurface)
    if (timing) {
      Log.d(TAG, "frame %.2f ms".format((SystemClock.elapsedRealtimeNanos() - start) / 1e6))
    }
  }

  /** Rotation = Rx(pitch) * Ry(yaw), column major. Yaw spins the moon on its axis, pitch tilts that axis. */
  private fun turn(yaw: Float, pitch: Float) {
    val cy = cos(yaw)
    val sy = sin(yaw)
    val cp = cos(pitch)
    val sp = sin(pitch)
    rotation[0] = cy; rotation[1] = sp * sy; rotation[2] = -cp * sy
    rotation[3] = 0f; rotation[4] = cp; rotation[5] = sp
    rotation[6] = sy; rotation[7] = -sp * cy; rotation[8] = cp * cy
  }

  private fun tearDown() {
    if (display == EGL14.EGL_NO_DISPLAY) return
    if (eglContext != EGL14.EGL_NO_CONTEXT && eglSurface != EGL14.EGL_NO_SURFACE) {
      EGL14.eglMakeCurrent(display, eglSurface, eglSurface, eglContext)
      if (program != 0) GLES30.glDeleteProgram(program)
      if (texture != 0) GLES30.glDeleteTextures(1, intArrayOf(texture), 0)
      if (hdTexture != 0) GLES30.glDeleteTextures(1, intArrayOf(hdTexture), 0)
      if (slopeTexture != 0) GLES30.glDeleteTextures(1, intArrayOf(slopeTexture), 0)
      if (vbo != 0) GLES30.glDeleteBuffers(2, intArrayOf(vbo, ibo), 0)
    }
    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
    if (eglSurface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, eglSurface)
    if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, eglContext)
    EGL14.eglReleaseThread()
    EGL14.eglTerminate(display)
    eglSurface = EGL14.EGL_NO_SURFACE
    eglContext = EGL14.EGL_NO_CONTEXT
    display = EGL14.EGL_NO_DISPLAY
  }

  companion object {
    private const val TAG = "MoonGlobe"
    private const val TEXTURE_MAX_ANISOTROPY_EXT = 0x84FE
    /** From this many pixels across, half the 4K map would stretch: 2048 / pi texels cross the near side. */
    private const val HD_FROM_PX = 650
    /** Below this the quarter map is about a texel to a pixel. */
    private const val HALF_FROM_PX = 400

    private class Pixels(val width: Int, val height: Int, val bytes: ByteBuffer)

    /** Decoded small maps shared by every globe: 5 MB in all, and the system may take it back. */
    private val keptMaps = HashMap<String, SoftReference<Pixels>>()

    private fun kept(name: String, decode: () -> Pixels): Pixels = synchronized(keptMaps) {
      keptMaps[name]?.get() ?: decode().also { keptMaps[name] = SoftReference(it) }
    }

    private fun isKept(name: String) = synchronized(keptMaps) { keptMaps[name]?.get() != null }

    private fun direct(bytes: Int): ByteBuffer = ByteBuffer.allocateDirect(bytes).order(ByteOrder.nativeOrder())

    private const val VERTEX_SHADER = """#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aUv;
uniform mat3 uRotation;
uniform float uScale;
out vec3 vNormal;
out vec3 vEast;
out vec2 vUv;
void main() {
  vec3 p = uRotation * aPosition;
  vNormal = p;
  // East along the surface; its length falls to zero at the poles, where the fragment shader guards it.
  vEast = uRotation * vec3(aPosition.z, 0.0, -aPosition.x);
  vUv = aUv;
  // Orthographic, camera on +z: nearer points get smaller depth.
  gl_Position = vec4(p.xy * uScale, -p.z * 0.5, 1.0);
}
"""

    private const val FRAGMENT_SHADER = """#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vEast;
in vec2 vUv;
uniform sampler2D uTexture;
uniform sampler2D uHd;
uniform sampler2D uSlope;
uniform vec3 uLight;
uniform float uEarthshine;
uniform float uDetail;
out vec4 outColor;

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec3 sphere = normalize(vNormal);
  vec3 n = sphere;
  vec3 map = texture(uTexture, vUv).rgb;
  float luminance = dot(map, vec3(0.2126, 0.7152, 0.0722));
  vec3 albedo = mix(vec3(luminance), map, 0.15);
  if (uDetail > 0.5) {
    // Brightness from the 4K mosaic (sRGB encoded), the faint colour from the small map.
    float grey = pow(texture(uHd, vUv).r, 2.2);
    albedo *= grey / max(luminance, 0.01);
    // Measured slopes east and north, stored as 0.5 + slope * 0.8, tilt the ground. 1.5 is my one
    // exaggeration: at this size the true relief reads flatter than it does through a telescope.
    vec2 slope = (texture(uSlope, vUv).rg - 0.5) * (1.5 / 0.8);
    vec3 east = vEast / max(length(vEast), 0.02);
    vec3 north = cross(sphere, east);
    n = normalize(sphere - slope.x * east - slope.y * north);
  }
  float mu0 = dot(n, uLight);
  float mu = max(dot(n, vec3(0.0, 0.0, 1.0)), 0.05);
  // Lommel-Seeliger with a little Lambert: flat bright full moon, crisp terminator.
  float lit = mu0 > 0.0 ? 0.75 * 2.0 * mu0 / (mu0 + mu) + 0.25 * mu0 : 0.0;
  // Slopes facing the sun stay dark once the sun is well below the real horizon; peaks just past it glow.
  float sun = dot(sphere, uLight);
  lit *= smoothstep(-0.05, 0.04, sun);
  float night = 1.0 - smoothstep(0.0, 0.1, sun);
  // The ashen glow is Earth's light: a little cooler than sunlight, with a faint lift at the limb.
  vec3 earth = vec3(0.86, 0.92, 1.0) * uEarthshine * night * (1.0 + 0.6 * pow(1.0 - max(sphere.z, 0.0), 3.0));
  // The rim fades over its last pixel, premultiplied, so it is smooth even where the GPU has no multisampling.
  float rim = length(vNormal.xy);
  float cover = clamp((1.0 - rim) / max(fwidth(rim), 1e-5), 0.0, 1.0);
  outColor = vec4(toSrgb(albedo * (1.9 * lit) + albedo * earth) * cover, cover);
}
"""
  }
}
