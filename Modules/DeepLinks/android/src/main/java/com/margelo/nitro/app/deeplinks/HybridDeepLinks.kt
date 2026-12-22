package com.margelo.nitro.app.deeplinks

import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.invoke

class HybridDeepLinks : HybridDeepLinksSpec() {
  override fun take(): String = OpenedLink.take()

  override fun setListener(listener: Callback<() -> Unit>?) {
    OpenedLink.listener = listener
  }

  companion object : HybridDeepLinksSpec.Companion {
    override fun constructor() = HybridDeepLinks()
  }
}

/** Holds the link an intent brought until JS asks for it. */
object OpenedLink {
  private var pending = ""
  internal var listener: Callback<() -> Unit>? = null

  /** Called by the activity with the intent that started it and with every later one. */
  fun receive(intent: Intent?) {
    if (intent?.action != Intent.ACTION_VIEW) return
    // Opened again from the recent apps, the intent still carries a link that was already answered.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val link = intent.dataString ?: return
    // A new theme or language rebuilds the activity with the same intent.
    intent.data = null
    synchronized(this) { pending = link }
    Handler(Looper.getMainLooper()).post { listener?.invoke() }
  }

  @Synchronized
  internal fun take(): String = pending.also { pending = "" }
}
