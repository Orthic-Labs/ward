// The RightPass Android app module (W2-05): CredentialProviderService, AutofillService and the activities they launch.
//
// Native input (git-ignored, produced by cargo-ndk, see ../README.md):
//   src/main/jniLibs/<abi>/librightpass_android_ffi.so
//
// Every version below resolves (gradle.lockfile, Gradle 8.11.1). Compiled and linted on 2026-12-22; not run on a device yet.
// `androidx.credentials:credentials` carries the `androidx.credentials.provider` package used here; 1.5.0 is the line the
// API names in the Kotlin sources were checked against (each source file marks the names it is least sure of).

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.orthiclabs.rightpass.android"
    compileSdk = 35
    // Mirrors the rightkit-android pin (its src/abi.rs and scripts/toolchain.versions).
    ndkVersion = "27.2.12479018"

    defaultConfig {
        applicationId = "com.orthiclabs.rightpass"
        // minSdk 28 is the floor of the rightkit-android module (a RightKit choice). Credential Manager needs Android 14
        // (API 34); the Autofill service covers 28 to 33 and the apps that have not adopted Credential Manager.
        minSdk = 28
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    sourceSets {
        getByName("main") {
            jniLibs.srcDir("src/main/jniLibs")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Signing: supplied by the release pipeline (W5-02), never committed. See ../README.md, "Signing".
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        // Release builds fail on lint errors; nothing is waived here.
        abortOnError = true
    }
}

kotlin {
    jvmToolchain(17)
}

// Every configuration locks its resolved dependencies (gradle.lockfile beside this file; regenerate with
// `gradle :app:dependencies --write-locks`, see ../README.md).
dependencyLocking {
    lockAllConfigurations()
}

dependencies {
    // The Rust bridge: JavaVM and Context capture, app paths, Keystore bridge. Included from the pinned crate's android/.
    implementation(project(":rightkit-android"))
    // CredentialProviderService, PendingIntentHandler, the entries, CallingAppInfo, GetCredentialResponse and friends.
    implementation("androidx.credentials:credentials:1.5.0")
    // FragmentActivity for BiometricPrompt, and AlertDialog for the account chooser.
    implementation("androidx.appcompat:appcompat:1.7.0")
    // The checks that need the real activity (src/androidTest). NOT RUN, and not in gradle.lockfile yet.
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("junit:junit:4.13.2")
}

// The release gates are RightKit's: no accessibility service in the manifest (gate A6,
// docs/pack-v2/08_Deterministic_Gates.md), and no release with the placeholder allowlist (../README.md,
// "Privileged-browser allowlist").
extra["rightkit.gates.manifest"] = file("src/main/AndroidManifest.xml")
extra["rightkit.gates.allowlist"] = file("src/main/assets/privileged_browsers.json")
apply(from = project(":rightkit-android").projectDir.resolve("release-gates.gradle.kts"))
