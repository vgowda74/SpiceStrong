package expo.modules.appupdate

import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SpiceStrongAppUpdateModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SpiceStrongAppUpdate")

    // Google Play decides whether this account/device can receive the release,
    // including staged rollouts. Never infer availability from a scraped page.
    AsyncFunction("getAvailableVersionCode") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.resolve(null)
      } else {
        try {
          AppUpdateManagerFactory.create(context).appUpdateInfo
            .addOnSuccessListener { info ->
              promise.resolve(if (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE)
                info.availableVersionCode().toString() else null)
            }
            .addOnFailureListener { promise.resolve(null) }
        } catch (_: Exception) {
          promise.resolve(null)
        }
      }
    }
  }
}
