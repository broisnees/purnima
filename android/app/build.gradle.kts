import java.util.Properties

plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("com.margelo.nitroui")
}

// The Play upload key lives outside the repo; android/keystore.properties (gitignored) points at it.
// Without it, release builds fall back to the debug key: fine on a test phone, refused by Play.
val uploadKey = rootProject.file("keystore.properties").takeIf { it.exists() }?.let { f -> Properties().apply { f.inputStream().use(::load) } }
if (uploadKey == null) logger.warn("android/keystore.properties is missing: release builds are signed with the debug key and Play will reject them.")

android {
  namespace = "app.purnima.calendar"
  compileSdk = 36
  ndkVersion = "29.0.14206865"
  defaultConfig {
    applicationId = "app.purnima.calendar"
    minSdk = 26
    targetSdk = 36
    // fastlane passes -PversionCode with the next number Play expects.
    versionCode = (findProperty("versionCode") as String?)?.toInt() ?: 1
    versionName = "1.0.0"
  }
  signingConfigs {
    getByName("debug") {
      storeFile = file("debug.keystore")
      storePassword = "android"
      keyAlias = "androiddebugkey"
      keyPassword = "android"
    }
    if (uploadKey != null) {
      create("upload") {
        storeFile = file(uploadKey.getProperty("storeFile"))
        storePassword = uploadKey.getProperty("storePassword")
        keyAlias = uploadKey.getProperty("keyAlias")
        keyPassword = uploadKey.getProperty("keyPassword")
      }
    }
  }
  buildTypes {
    getByName("debug") {
      signingConfig = signingConfigs.getByName("debug")
    }
    getByName("release") {
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
      signingConfig = signingConfigs.getByName(if (uploadKey != null) "upload" else "debug")
    }
  }
}

dependencies {
  val runtime = project(":runtime")
  implementation(runtime)
  implementation("androidx.core:core-splashscreen:1.2.0")
}
