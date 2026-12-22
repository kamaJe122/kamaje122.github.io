plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// GitHub Actions 用 KM_VERSION_CODE 帶入 run_number；本機建置預設 1
val kmVersionCode = (System.getenv("KM_VERSION_CODE") ?: "1").toInt()

android {
    namespace = "com.kamaje122.kmvolume"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.kamaje122.kmvolume"
        minSdk = 31
        targetSdk = 36
        versionCode = kmVersionCode
        versionName = "1.0.$kmVersionCode"
        // 程式內更新讀的固定網址（每次 main 建置後由 CI 覆寫）
        buildConfigField(
            "String",
            "UPDATE_URL",
            "\"https://github.com/kamaJe122/kamaje122.github.io/releases/download/km-volume-latest/latest.json\"",
        )
    }

    // 固定的側載用簽章：每次建置簽章相同，才能直接覆蓋更新
    signingConfigs {
        create("sideload") {
            storeFile = file("km-sideload.keystore")
            storePassword = "android"
            keyAlias = "kmvolume"
            keyPassword = "android"
        }
    }

    buildTypes {
        debug { signingConfig = signingConfigs.getByName("sideload") }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("sideload")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    testOptions { unitTests.isIncludeAndroidResources = true }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.material3)

    debugImplementation(libs.androidx.compose.ui.test.manifest)
    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.androidx.compose.ui.test)
}
