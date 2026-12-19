package com.margelo.nitro.app.location

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Location through the platform LocationManager, so it works on phones without Play services.
 * I ask for precise and approximate together (Android lets the person pick) and only when
 * JavaScript calls requestLocation (a tap on the weather row).
 */
class HybridLocation : HybridLocationSpec() {
  private val main = Handler(Looper.getMainLooper())
  private val ctx: Context
    get() = AndroidHost.context.applicationContext

  private fun has(p: String) = ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
  private fun precise(): Boolean = has(Manifest.permission.ACCESS_FINE_LOCATION)
  private fun granted(): Boolean = precise() || has(Manifest.permission.ACCESS_COARSE_LOCATION)

  override fun status(): LocationStatus = when {
    granted() -> LocationStatus.GRANTED
    asked(ctx) -> LocationStatus.DENIED
    else -> LocationStatus.UNDETERMINED
  }

  override fun requestLocation(): Promise<LocationFix> =
    Promise.async {
      if (!granted() && !askPermission()) return@async NONE
      fix() ?: NONE
    }

  /** Shows the system dialog. After a second refusal Android stops showing it, so I open app settings instead. */
  private suspend fun askPermission(): Boolean = suspendCancellableCoroutine { cont ->
    main.post {
      val activity = runCatching { AndroidHost.activity }.getOrNull()
      if (activity == null) {
        if (cont.isActive) cont.resume(false)
        return@post
      }
      val permission = Manifest.permission.ACCESS_COARSE_LOCATION
      if (asked(ctx) && !activity.shouldShowRequestPermissionRationale(permission)) {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.packageName))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { ctx.startActivity(intent) }
        if (cont.isActive) cont.resume(false)
        return@post
      }
      markAsked(ctx)
      val launcher = activity.activityResultRegistry.register(
        "purnima_location_${seq.incrementAndGet()}",
        ActivityResultContracts.RequestMultiplePermissions(),
      ) { result -> if (cont.isActive) cont.resume(result.values.any { it }) }
      launcher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
    }
  }

  /** A recent, tight last known fix (10 min, 150 m), else a fresh one (10 s at most), else any last known. */
  private suspend fun fix(): LocationFix? {
    val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
    val now = System.currentTimeMillis()
    val known = lm.getProviders(true).mapNotNull { p ->
      runCatching { lm.getLastKnownLocation(p) }.getOrNull()
    }.maxByOrNull { it.time }
    if (known != null && now - known.time < 10 * 60_000L && (!known.hasAccuracy() || known.accuracy <= 150f)) {
      return LocationFix(true, known.latitude, known.longitude)
    }
    // Fused blends GPS, Wi-Fi and cell; GPS alone when precise is allowed; the network fix last.
    val provider = when {
      Build.VERSION.SDK_INT >= 31 && lm.isProviderEnabled(LocationManager.FUSED_PROVIDER) -> LocationManager.FUSED_PROVIDER
      precise() && lm.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
      lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
      else -> null
    }
    val fresh = if (provider != null && Build.VERSION.SDK_INT >= 30) {
      withTimeoutOrNull(10_000L) {
        suspendCancellableCoroutine<android.location.Location?> { cont ->
          val cancel = CancellationSignal()
          cont.invokeOnCancellation { cancel.cancel() }
          val ok = runCatching {
            lm.getCurrentLocation(provider, cancel, executor) { loc -> if (cont.isActive) cont.resume(loc) }
          }.isSuccess
          if (!ok && cont.isActive) cont.resume(null)
        }
      }
    } else {
      null
    }
    val best = fresh ?: known ?: return null
    return LocationFix(true, best.latitude, best.longitude)
  }

  override fun placeName(lat: Double, lon: Double, lang: String): Promise<String> =
    Promise.async {
      if (!Geocoder.isPresent()) return@async ""
      val locale = if (lang == "ne") Locale.forLanguageTag("ne-NP") else Locale.ENGLISH
      val list = runCatching {
        @Suppress("DEPRECATION")
        Geocoder(ctx, locale).getFromLocation(lat, lon, 1)
      }.getOrNull()
      val a = list?.firstOrNull() ?: return@async ""
      a.locality ?: a.subAdminArea ?: a.adminArea ?: ""
    }

  companion object : HybridLocationSpec.Companion {
    private val NONE = LocationFix(false, 0.0, 0.0)
    private val seq = AtomicInteger(0)
    private val executor = Executors.newSingleThreadExecutor()

    private fun prefs(ctx: Context) = ctx.getSharedPreferences("purnima_location", Context.MODE_PRIVATE)
    private fun asked(ctx: Context) = prefs(ctx).getBoolean("asked", false)
    private fun markAsked(ctx: Context) = prefs(ctx).edit().putBoolean("asked", true).apply()

    override fun constructor() = HybridLocation()
  }
}
