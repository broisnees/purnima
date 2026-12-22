package app.purnima.calendar

import android.content.Intent
import android.os.Bundle
import com.margelo.nitro.app.deeplinks.OpenedLink
import com.margelo.nitroui.runtime.NitroActivity

class MainActivity : NitroActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    OpenedLink.receive(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    OpenedLink.receive(intent)
  }
}
