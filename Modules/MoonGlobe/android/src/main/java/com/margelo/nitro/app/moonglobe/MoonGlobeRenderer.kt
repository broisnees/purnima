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
  private var vbo = 0
  private var ibo = 0
  private var indexCount = 0
  private var uRotation = 0
  private var uLight = 0
  private var uEarthshine = 0
  private var uScale = 0
  private val rotation = FloatArray(9)
  // `adb shell setprop log.tag.MoonGlobe DEBUG` logs the time of each frame, swap included.
  private val timing = Log.isLoggable(TAG, Log.DEBUG)

  @Volatile private var yaw = 0f
  @Volatile private var pitch = 0f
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

  fun requestRender(yaw: Float, pitch: Float, elongation: Float) {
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
    buildSphere(64, 48)
    texture = loadTexture()

    GLES30.glEnable(GLES30.GL_DEPTH_TEST)
    GLES30.glDepthFunc(GLES30.GL_LESS)
    GLES30.glClearColor(0f, 0f, 0f, 0f)
    draw()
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
    val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
    val bitmap =
      context.assets.open("moon-lroc.jpg").use { BitmapFactory.decodeStream(it, null, options) }
        ?: error("moon-lroc.jpg did not decode")
    // ARGB_8888 stores bytes as R, G, B, A in memory, which is GL_RGBA order.
    val pixels = direct(bitmap.byteCount)
    bitmap.copyPixelsToBuffer(pixels)
    pixels.position(0)
    val ids = IntArray(1)
    GLES30.glGenTextures(1, ids, 0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, ids[0])
    GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1)
    // An sRGB texture makes sampling and mipmapping happen in linear light.
    GLES30.glTexImage2D(
      GLES30.GL_TEXTURE_2D, 0, GLES30.GL_SRGB8_ALPHA8, bitmap.width, bitmap.height, 0,
      GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, pixels,
    )
    bitmap.recycle()
    GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR_MIPMAP_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_REPEAT)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
    // Anisotropy keeps craters crisp where the surface turns away near the limb.
    val extensions = GLES30.glGetString(GLES30.GL_EXTENSIONS) ?: ""
    if (extensions.contains("GL_EXT_texture_filter_anisotropic")) {
      GLES30.glTexParameterf(GLES30.GL_TEXTURE_2D, TEXTURE_MAX_ANISOTROPY_EXT, 4f)
    }
    return ids[0]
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

    // Rotation = Rx(pitch) * Ry(yaw), column major. Yaw spins the moon on its axis, pitch tilts that axis.
    val cy = cos(yaw)
    val sy = sin(yaw)
    val cp = cos(pitch)
    val sp = sin(pitch)
    rotation[0] = cy; rotation[1] = sp * sy; rotation[2] = -cp * sy
    rotation[3] = 0f; rotation[4] = cp; rotation[5] = sp
    rotation[6] = sy; rotation[7] = -sp * cy; rotation[8] = cp * cy

    GLES30.glUseProgram(program)
    GLES30.glUniformMatrix3fv(uRotation, 1, false, rotation, 0)
    // The sun is fixed to the moon, not the screen: turning the globe turns its lit side with it.
    val lx = sin(elongation)
    val lz = -cos(elongation)
    GLES30.glUniform3f(
      uLight,
      rotation[0] * lx + rotation[6] * lz,
      rotation[1] * lx + rotation[7] * lz,
      rotation[2] * lx + rotation[8] * lz,
    )
    // Earthshine follows Earth's phase seen from the moon: brightest at new moon, gone at full.
    GLES30.glUniform1f(uEarthshine, 0.16f * (1f + cos(elongation)) / 2f)
    // A hair under 1 keeps the antialiased limb inside the viewport.
    GLES30.glUniform1f(uScale, 0.99f)
    GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture)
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

  private fun tearDown() {
    if (display == EGL14.EGL_NO_DISPLAY) return
    if (eglContext != EGL14.EGL_NO_CONTEXT && eglSurface != EGL14.EGL_NO_SURFACE) {
      EGL14.eglMakeCurrent(display, eglSurface, eglSurface, eglContext)
      if (program != 0) GLES30.glDeleteProgram(program)
      if (texture != 0) GLES30.glDeleteTextures(1, intArrayOf(texture), 0)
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


    private fun direct(bytes: Int): ByteBuffer = ByteBuffer.allocateDirect(bytes).order(ByteOrder.nativeOrder())

    private const val VERTEX_SHADER = """#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aUv;
uniform mat3 uRotation;
uniform float uScale;
out vec3 vNormal;
out vec2 vUv;
void main() {
  vec3 p = uRotation * aPosition;
  vNormal = p;
  vUv = aUv;
  // Orthographic, camera on +z: nearer points get smaller depth.
  gl_Position = vec4(p.xy * uScale, -p.z * 0.5, 1.0);
}
"""

    private const val FRAGMENT_SHADER = """#version 300 es
precision highp float;
in vec3 vNormal;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec3 uLight;
uniform float uEarthshine;
out vec4 outColor;

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 map = texture(uTexture, vUv).rgb;
  float luminance = dot(map, vec3(0.2126, 0.7152, 0.0722));
  vec3 albedo = mix(vec3(luminance), map, 0.15);
  float mu0 = dot(n, uLight);
  float mu = max(n.z, 1e-3);
  // Lommel-Seeliger with a little Lambert: flat bright full moon, soft terminator.
  float lit = mu0 > 0.0 ? 0.75 * 2.0 * mu0 / (mu0 + mu) + 0.25 * mu0 : 0.0;
  float night = 1.0 - smoothstep(0.0, 0.1, mu0);
  // The ashen glow is Earth's light: a little cooler than sunlight, with a faint lift at the limb.
  vec3 earth = vec3(0.86, 0.92, 1.0) * uEarthshine * night * (1.0 + 0.6 * pow(1.0 - mu, 3.0));
  outColor = vec4(toSrgb(albedo * (1.9 * lit) + albedo * earth), 1.0);
}
"""
  }
}
