import java.util.Properties

plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("com.margelo.nitroui")
}

// CI supplies the same properties as the local, ignored signing file.
val uploadKey = System.getenv("ANDROID_UPLOAD_STORE")?.let { path ->
  Properties().apply {
    setProperty("storeFile", path)
    for ((property, variable) in mapOf("storePassword" to "STORE_PASSWORD", "keyAlias" to "KEY_ALIAS", "keyPassword" to "KEY_PASSWORD")) {
      setProperty(property, requireNotNull(System.getenv(variable)?.takeIf { it.isNotBlank() }) { "Missing $variable" })
    }
  }
} ?: rootProject.file("keystore.properties").takeIf { it.exists() }?.let { f ->
  Properties().apply { f.inputStream().use(::load) }
}
val checkSigning = tasks.register("checkReleaseSigning") {
  doLast { check(uploadKey != null) { "Restore android/keystore.properties before building a release" } }
}
tasks.matching { it.name == "preReleaseBuild" }.configureEach { dependsOn(checkSigning) }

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
    versionName = providers.gradleProperty("versionName").getOrElse("1.0.0")
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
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
      signingConfig = signingConfigs.findByName("upload")
    }
  }
}

dependencies {
  val runtime = project(":runtime")
  testImplementation("junit:junit:4.13.2")
  androidTestImplementation("androidx.test:runner:1.6.2")
  androidTestImplementation("androidx.test.ext:junit:1.2.1")
  implementation(runtime)
  implementation("androidx.core:core-splashscreen:1.2.0")
}
