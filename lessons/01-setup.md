# অধ্যায় 1: Android development-এর মানচিত্র ও setup

## 🎯 শেখার লক্ষ্য

এই অধ্যায় শেষে তুমি পারবে:

- Android Studio, SDK, emulator ও বাস্তব phone setup করতে
- একটা নতুন Compose project তৈরি করে চালাতে
- Project-এর প্রতিটা ফোল্ডার ও Gradle file কী কাজ করে বলতে
- Logcat-এ log দেখতে ও debugger দিয়ে breakpoint-এ থামাতে
- Android app-এর **UI → event → state → data** flow ব্যাখ্যা করতে

## 📋 পূর্বশর্ত

- কম্পিউটার চালানো, ফাইল/ফোল্ডার বোঝা
- কমপক্ষে 8 GB RAM (16 GB হলে emulator আরামে চলে), ~20 GB খালি জায়গা
- Programming জানা লাগবে না — Kotlin পরের অধ্যায় থেকে শুরু

## 💡 মূল ধারণা

### Android app আসলে কী?

একটা Android app হলো একটা **APK/AAB** package — ভেতরে compiled code (DEX), resources (ছবি, string, layout), আর একটা **manifest** যেটা system-কে বলে "আমার app-এ কী কী component আছে, কী permission লাগবে"।

Phone-এ app চালালে Android system:

1. একটা নতুন **Linux process** তৈরি করে
2. ভেতরে **ART (Android Runtime)** তোমার code চালায়
3. Manifest দেখে launcher **Activity** শুরু করে
4. Activity তার UI (আমাদের ক্ষেত্রে Compose) screen-এ আঁকে

### টুলগুলো কে কী করে

| টুল | কাজ |
|---|---|
| **Android Studio** | IDE — code লেখা, build, run, debug, profile |
| **Android SDK** | Platform library (`android.jar`), build-tools, platform-tools (`adb`) |
| **Gradle + AGP** | Build system; AGP (Android Gradle Plugin) Android-specific build শেখায় |
| **Emulator** | কম্পিউটারে virtual Android device |
| **adb** | কম্পিউটার ↔ device যোগাযোগ (install, log, shell) |
| **Kotlin compiler** | `.kt` → bytecode → DEX |

### Android app-এর data flow

এই বইয়ের সবচেয়ে গুরুত্বপূর্ণ ছবি এটা — প্রতিটা অধ্যায়ে আমরা এর কোনো না কোনো অংশে কাজ করব:

```mermaid
flowchart LR
  U[UI<br/>Compose screen] -- event<br/>বাটনে ক্লিক --> VM[State holder<br/>ViewModel]
  VM -- নতুন state --> U
  VM -- data চাই --> R[Repository]
  R --> DB[(Room DB)]
  R --> API[(Network API)]
  DB -- Flow --> R
```

- **UI** শুধু state দেখায় এবং user-এর কাজকে **event** হিসেবে উপরে পাঠায়
- **State holder** event নিয়ে সিদ্ধান্ত নেয়, নতুন state বানায়
- **Data layer** জানে data কোথা থেকে আসবে

## ❓ কেন এভাবে setup করব

- Android Studio-র official template সবসময় আপডেটেড Gradle, Kotlin ও Compose config দেয় — হাতে লিখলে ভুল হয়।
- Emulator দ্রুত test-এর জন্য; কিন্তু camera, NFC, Bluetooth, battery behavior-এর জন্য **বাস্তব device লাগবেই**।
- শুরু থেকে debugger ব্যবহার শিখলে `println` দিয়ে অন্ধকারে খোঁজা কমে যায়।

## ⚖️ কখন কোনটা

| পরিস্থিতি | ব্যবহার করো | এড়াও |
|---|---|---|
| UI দ্রুত দেখা | Compose **Preview** | প্রতিবার পুরো app run |
| Logic-এর ভুল খোঁজা | **Debugger** + breakpoint | অসংখ্য `Log.d` |
| Hardware feature | **বাস্তব phone** | শুধু emulator |
| বিভিন্ন screen size | Emulator (tablet/foldable profile) | শুধু নিজের phone |

## 🛠️ ধাপে ধাপে উদাহরণ

### ধাপ ১: Android Studio install

1. [developer.android.com/studio](https://developer.android.com/studio) থেকে latest **stable** Android Studio নামাও।
2. Setup wizard-এ "Standard" বেছে নাও — SDK, platform-tools, emulator image নিজে থেকে আসবে।
3. **Settings → Languages & Frameworks → Android SDK**-এ দেখো latest stable API level install আছে কি না।

### ধাপ ২: Emulator বানানো

**Device Manager → Create Virtual Device** → একটা Pixel phone → latest stable system image (x86_64 বা Apple Silicon হলে arm64) → Finish।

### ধাপ ৩: বাস্তব phone যোগ করা

1. Phone-এ **Settings → About phone → Build number**-এ ৭ বার tap → Developer options চালু
2. **Developer options → USB debugging** (বা Wireless debugging) চালু
3. USB দিয়ে যুক্ত করে phone-এ "Allow USB debugging" মেনে নাও
4. Terminal-এ যাচাই:

```bash
adb devices
# List of devices attached
# R58N12ABCDE    device
```

### ধাপ ৪: নতুন project

**File → New → New Project → Empty Activity** (এটাই Compose template)।

- Name: `StudyNotes`
- Package name: `com.example.studynotes`
- Minimum SDK: template যা প্রস্তাব করে (সাধারণত API 24+), Android Studio দেখায় কত % device cover হবে
- Build configuration language: **Kotlin DSL (`build.gradle.kts`)**

### ধাপ ৫: Project structure বোঝা

```text
StudyNotes/
├── settings.gradle.kts        ← কোন module আছে, plugin/repo কোথা থেকে
├── build.gradle.kts           ← root: plugin declare (apply false)
├── gradle/
│   └── libs.versions.toml     ← version catalog: সব version এক জায়গায়
├── gradle.properties          ← JVM/Gradle flag
└── app/
    ├── build.gradle.kts       ← app module: SDK, dependency, build type
    └── src/
        ├── main/
        │   ├── AndroidManifest.xml
        │   ├── java/com/example/studynotes/   ← Kotlin source (ফোল্ডারের নাম java হলেও)
        │   │   ├── MainActivity.kt
        │   │   └── ui/theme/  (Color.kt, Theme.kt, Type.kt)
        │   └── res/
        │       ├── values/strings.xml
        │       ├── drawable/
        │       └── mipmap-*/  ← launcher icon
        ├── test/              ← JVM unit test (দ্রুত, device লাগে না)
        └── androidTest/       ← instrumented test (device/emulator-এ চলে)
```

### ধাপ ৬: Version catalog

`gradle/libs.versions.toml` — template যা দেয় সেটাই রাখো। নিচের version-গুলো **উদাহরণ**; নতুন library যোগ করার দিন release page দেখে latest stable বসাবে:

```toml
[versions]
agp = "8.7.3"            # Android Gradle Plugin — উদাহরণ
kotlin = "2.1.0"         # Kotlin — উদাহরণ
composeBom = "2024.12.01" # Compose BOM — উদাহরণ
activityCompose = "1.9.3"

[libraries]
androidx-compose-bom = { group = "androidx.compose", name = "compose-bom", version.ref = "composeBom" }
androidx-ui = { group = "androidx.compose.ui", name = "ui" }
androidx-ui-tooling = { group = "androidx.compose.ui", name = "ui-tooling" }
androidx-ui-tooling-preview = { group = "androidx.compose.ui", name = "ui-tooling-preview" }
androidx-material3 = { group = "androidx.compose.material3", name = "material3" }
androidx-activity-compose = { group = "androidx.activity", name = "activity-compose", version.ref = "activityCompose" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
kotlin-compose = { id = "org.jetbrains.kotlin.plugin.compose", version.ref = "kotlin" }
```

> **BOM কী?** Compose-এর অনেক library (ui, material3, foundation...) আছে। BOM (Bill of Materials) একটা version দিলে সবগুলোর compatible version নিজে ঠিক করে দেয়। তাই উপরে `ui`, `material3`-এ version নেই।

### ধাপ ৭: App module-এর `build.gradle.kts`

```kotlin
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose) // Kotlin 2.0+ এ Compose compiler এই plugin-এ
}

android {
    namespace = "com.example.studynotes"
    compileSdk = 35 // কোন SDK-র API দিয়ে compile হবে — latest stable রাখো

    defaultConfig {
        applicationId = "com.example.studynotes" // Play Store-এ app-এর স্থায়ী পরিচয়
        minSdk = 24        // এর নিচের Android-এ install হবে না
        targetSdk = 35     // কোন version-এর behavior মেনে চলবে
        versionCode = 1    // প্রতিটা release-এ বাড়াতে হবে (integer)
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true // R8: code ছোট ও obfuscate
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    buildFeatures { compose = true }
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.ui.tooling.preview)
    debugImplementation(libs.androidx.ui.tooling) // Preview শুধু debug build-এ
}
```

**`compileSdk` বনাম `targetSdk` বনাম `minSdk`:**

| নাম | মানে |
|---|---|
| `minSdk` | সবচেয়ে পুরোনো Android যেখানে app চলবে |
| `compileSdk` | Compile-এর সময় কোন API দেখা যাবে |
| `targetSdk` | তুমি কোন version-এর নতুন behavior/restriction মেনে নিয়েছ। Google Play নিয়মিত minimum target বাড়ায় |

### ধাপ ৮: Build variants

`buildTypes` (debug/release) × `productFlavors` (যেমন free/paid) = **build variant**। শুরুতে শুধু debug ও release।

```kotlin
android {
    buildTypes {
        debug {
            applicationIdSuffix = ".debug" // debug ও release পাশাপাশি install করা যাবে
        }
    }
    flavorDimensions += "tier"
    productFlavors {
        create("free") { dimension = "tier" }
        create("pro") { dimension = "tier"; applicationIdSuffix = ".pro" }
    }
}
```

Android Studio-র **Build Variants** panel থেকে `freeDebug`, `proRelease` ইত্যাদি বেছে নেওয়া যায়।

### ধাপ ৯: Manifest

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:label="@string/app_name"
        android:icon="@mipmap/ic_launcher"
        android:theme="@style/Theme.StudyNotes">
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
```

`MAIN` + `LAUNCHER` intent-filter মানে: "launcher-এ icon দেখাও, tap করলে এই Activity খোলো"। যার intent-filter আছে তার `exported="true"` দিতেই হবে (API 31+)।

### ধাপ ১০: প্রথম screen

`MainActivity.kt` এমন করে দাও:

```kotlin
package com.example.studynotes

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview

private const val TAG = "StudyNotes"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Log.d(TAG, "onCreate: savedInstanceState=${savedInstanceState != null}")
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                Scaffold(modifier = Modifier.fillMaxSize()) { innerPadding ->
                    Greeting(name = "শিক্ষার্থী", modifier = Modifier.padding(innerPadding))
                }
            }
        }
    }
}

@Composable
fun Greeting(name: String, modifier: Modifier = Modifier) {
    Text(text = "স্বাগতম, $name! আজ কী পড়বে?", modifier = modifier)
}

@Preview(showBackground = true)
@Composable
fun GreetingPreview() {
    MaterialTheme { Greeting("Preview") }
}
```

▶️ Run (Shift+F10) চাপো — emulator বা phone-এ লেখা দেখা যাবে।

### ধাপ ১১: Logcat ও debugger

- **Logcat** window-এ filter দাও: `tag:StudyNotes` — তোমার `Log.d` দেখা যাবে।
- `Log.d(TAG, ...)` লাইনের বাঁ দিকে click করে **breakpoint** দাও, তারপর 🐞 **Debug** চাপো। App থেমে যাবে; Variables panel-এ `savedInstanceState` দেখো।
- Phone ঘোরাও (rotation) — Logcat-এ দেখবে `onCreate` আবার call হয়েছে এবং `savedInstanceState=true`। এটা **configuration change**; অধ্যায় ৮ ও ১৪-এ বিস্তারিত।

## 🔍 Code walkthrough

| লাইন | কী হচ্ছে |
|---|---|
| `class MainActivity : ComponentActivity()` | Activity হলো app-এর entry point; `ComponentActivity` Compose ও lifecycle support দেয় |
| `onCreate(savedInstanceState)` | System Activity বানানোর পর প্রথম callback; rotation-এর পরেও আবার আসে |
| `enableEdgeToEdge()` | Status/navigation bar-এর পেছন পর্যন্ত UI আঁকা; `innerPadding` দিয়ে content নিরাপদে রাখি |
| `setContent { ... }` | এখান থেকে Compose UI শুরু; XML layout লাগে না |
| `MaterialTheme` | রং, font, shape দেয় |
| `Scaffold` | Top bar, FAB, snackbar-এর জন্য standard কাঠামো; system bar-এর padding দেয় |
| `@Preview` | Studio-তে app না চালিয়েই UI দেখা |

Lifecycle flow:

```mermaid
sequenceDiagram
  participant User
  participant Launcher
  participant System as Android System
  participant A as MainActivity
  User->>Launcher: icon-এ tap
  Launcher->>System: MAIN/LAUNCHER intent
  System->>System: process তৈরি (যদি না থাকে)
  System->>A: onCreate()
  A->>A: setContent { Greeting() }
  System->>A: onStart(), onResume()
  Note over A: screen-এ দেখা যাচ্ছে
```

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| Gradle sync না করা | Red import, "Unresolved reference" | 🐘 **Sync Project with Gradle Files** |
| BOM ছাড়া Compose library-তে আলাদা version | অদ্ভুত runtime crash | BOM ব্যবহার করো, library-তে version দিও না |
| `exported` না দেওয়া | API 31+ এ install fail | intent-filter থাকলে `android:exported` দাও |
| Emulator খুব ধীর | Hardware acceleration বন্ধ | BIOS-এ virtualization চালু; Apple Silicon-এ arm64 image |
| `adb devices`-এ `unauthorized` | Phone-এ prompt মানোনি | Cable খুলে আবার লাগাও, prompt Allow |
| Logcat-এ কিছু নেই | ভুল device/process select | Logcat-এর ওপরে সঠিক device ও `package:mine` filter |
| `applicationId` পরে বদলানো | Play Store-এ নতুন app হয়ে যায় | প্রথমেই ঠিক নাম দাও |

## 🏋️ অনুশীলন

1. **সহজ:** `Greeting`-এ দ্বিতীয় একটা `Text` যোগ করো "আজকের লক্ষ্য: ৩০ মিনিট"। *প্রত্যাশিত:* দুটো লাইন — কিন্তু একটার ওপর আরেকটা পড়ে যাবে! (কারণ layout দিইনি; অধ্যায় ৭-এ `Column` শিখব।)
2. **মাঝারি:** `strings.xml`-এ `<string name="welcome">স্বাগতম, %1$s!</string>` যোগ করে Compose-এ `stringResource(R.string.welcome, name)` দিয়ে দেখাও। *প্রত্যাশিত:* একই লেখা, কিন্তু এখন অনুবাদযোগ্য।
3. **মাঝারি:** `debug` build type-এ `applicationIdSuffix = ".debug"` দিয়ে debug ও release দুটোই install করো। *প্রত্যাশিত:* phone-এ দুটো আলাদা icon।
4. **কঠিন:** `onStart`, `onResume`, `onPause`, `onStop`, `onDestroy` override করে প্রতিটায় `Log.d` দাও। App খোলো, Home চাপো, আবার খোলো, rotate করো। *প্রত্যাশিত:* Logcat-এ lifecycle-এর ক্রম লিখে রাখো — অধ্যায় ১৪-এ মিলিয়ে দেখবে।

```quiz
Phone rotate করলে কী হয়?
- কিছুই হয় না, শুধু screen ঘোরে
+ Activity destroy হয়ে নতুন করে তৈরি হয় (configuration change)
- পুরো app process নতুন করে শুরু হয়
> Rotation একটা configuration change। Default-এ Activity নতুন করে তৈরি হয়, কিন্তু process একই থাকে। তাই state কোথায় রাখব সেটা জরুরি প্রশ্ন।
```

## ✅ Checkpoint

পরের অধ্যায়ে যাওয়ার আগে তুমি পারবে:

- [ ] Emulator ও বাস্তব phone-এ app চালাতে
- [ ] `minSdk`, `compileSdk`, `targetSdk`-এর পার্থক্য বলতে
- [ ] Version catalog ও BOM কেন দরকার ব্যাখ্যা করতে
- [ ] Logcat filter ও breakpoint ব্যবহার করতে
- [ ] UI → event → state → data flow আঁকতে

## 📚 Official references

- [Install Android Studio](https://developer.android.com/studio/install)
- [Create and manage virtual devices](https://developer.android.com/studio/run/managing-avds)
- [Run apps on a hardware device](https://developer.android.com/studio/run/device)
- [Projects overview](https://developer.android.com/studio/projects)
- [Configure your build](https://developer.android.com/build)
- [Version catalogs](https://developer.android.com/build/migrate-to-catalogs)
- [Compose BOM](https://developer.android.com/develop/ui/compose/bom)
- [App manifest overview](https://developer.android.com/guide/topics/manifest/manifest-intro)
- [Logcat](https://developer.android.com/studio/debug/logcat) · [Debug your app](https://developer.android.com/studio/debug)
- [Guide to app architecture](https://developer.android.com/topic/architecture)
