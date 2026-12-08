# অধ্যায় 23: Testing, accessibility, performance ও release

## 🎯 শেখার লক্ষ্য

- Unit, repository, ViewModel, Room DAO, Flow, WorkManager ও Compose UI test-এর একটা সম্পূর্ণ কৌশল বানাতে
- Fake dependency, test dispatcher, virtual time দিয়ে deterministic test লিখতে
- Compose semantics, TalkBack, content label, touch target, contrast ও font scale ঠিক করতে
- Keyboard/switch access, reduced motion, RTL ও বাংলা text shaping বিবেচনা করতে
- Startup, jank, memory profile করতে; baseline profile ও app size কমাতে
- Logging, crash report, privacy/PII ও নিরাপদ release signing করতে
- Build variant, target SDK, Play release, staged rollout ও rollback সামলাতে

## 📋 পূর্বশর্ত

- আগের সব অধ্যায় — এটা "ship করার আগে" অধ্যায়

## 🧪 অংশ ১: Testing

### Test pyramid

```mermaid
flowchart TB
  E2E["UI / end-to-end<br/>(কম, ধীর, device)"]
  INT["Integration<br/>(Room DAO, WorkManager, Navigation)"]
  UNIT["Unit<br/>(অনেক, দ্রুত, JVM)<br/>ViewModel, repository, mapper, merge"]
  E2E --> INT --> UNIT
```

| স্তর | কোথায় চলে | কী test | উদাহরণ (এই বইয়ে) |
|---|---|---|---|
| Unit | `src/test` — JVM | Pure logic, ViewModel, repository (fake দিয়ে) | `StudyMathTest`, `SearchViewModelTest`, `MergeNoteTest` |
| Integration | JVM (Robolectric) বা device | Room DAO, migration, WorkManager, DataStore | `NoteDaoTest`, `MigrationTest`, `SyncWorkerTest` |
| UI | `src/androidTest` বা Robolectric | Compose screen, navigation | `NavigationTest`, নিচের উদাহরণ |
| Screenshot | JVM (Compose Preview Screenshot Testing / Roborazzi / Paparazzi) | চেহারা অপ্রত্যাশিতভাবে বদলায়নি | Preview থেকে |

### Deterministic test-এর নিয়ম

1. **Fake, mock না** — interface-এর ছোট in-memory implementation (অধ্যায় ৩)। Mock library দরকার হলে শুধু যাচাই করতে "এটা ডাকা হয়েছে কি"।
2. **সময় নিয়ন্ত্রণ** — `Clock` inject, coroutine-এ `runTest` + virtual time, Compose-এ `mainClock`
3. **Dispatcher inject** — `StandardTestDispatcher(testScheduler)` (অধ্যায় ২০)
4. **Random/UUID inject** যেখানে ফলাফল যাচাই করবে
5. **Shared state নেই** — প্রতি test নতুন fake, in-memory DB
6. **Network নেই** — MockWebServer বা fake API

```kotlin
// সব test-এ পুনর্ব্যবহারযোগ্য
class FakeClock(var now: Long = 1_767_225_600_000) : Clock {
    override fun millis() = now
    fun advance(ms: Long) { now += ms }
}
```

### ViewModel + Flow test (সারাংশ)

```kotlin
@Test fun `pin toggle repository-তে যায় এবং UI আপডেট হয়`() = runTest {
    val repo = FakeNoteRepository(listOf(note(1, "Kotlin", pinned = false)))
    val vm = NotesViewModel(repo, SavedStateHandle())
    vm.uiState.test {
        assertEquals(NotesUiState.Loading, awaitItem())
        assertFalse((awaitItem() as NotesUiState.Content).notes.single().pinned)
        vm.onPinToggle(NoteId(1))
        assertTrue((awaitItem() as NotesUiState.Content).notes.single().pinned)
    }
}
```

### Compose UI test

```kotlin
class NotesScreenTest {
    @get:Rule val rule = createComposeRule()

    @Test fun emptyState_showsCta_andAddClick() {
        var added = false
        rule.setContent {
            StudyNotesTheme(dynamicColor = false) {
                NotesScreen(notes = emptyList(), onNoteClick = {}, onPinToggle = {}, onAddClick = { added = true })
            }
        }
        rule.onNodeWithText("এখনো কোনো নোট নেই").assertIsDisplayed()
        rule.onNodeWithText("নতুন নোট").performClick()
        assertTrue(added)
    }

    @Test fun pinButton_hasAccessibleLabel_andToggleRole() {
        rule.setContent { NoteCard(note(1, "Kotlin"), onClick = {}, onPinToggle = {}) }
        rule.onNodeWithContentDescription("pin করো")
            .assertHasClickAction()
            .assert(isToggleable())                       // IconToggleButton toggle semantics দেয়
    }

    @Test fun longTitle_doesNotPushPinOffScreen_atLargeFont() {
        rule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(density = 2f, fontScale = 2f)) {
                NoteCard(note(1, "খুব খুব খুব লম্বা একটা শিরোনাম যেটা কখনো এক লাইনে ধরবে না"), {}, {})
            }
        }
        rule.onNodeWithContentDescription("pin করো").assertIsDisplayed()
    }
}
```

Finder: `onNodeWithText`, `onNodeWithContentDescription`, `onNodeWithTag` (শেষ উপায় — `Modifier.testTag`)। Semantics দিয়ে খুঁজলে test-ই accessibility যাচাই করে।

### কোন test কোথায় (চেকলিস্ট)

| জিনিস | Test |
|---|---|
| Mapper, merge, validation, formatter | Pure unit |
| Repository | Fake DAO/API বা in-memory Room + MockWebServer |
| ViewModel | Fake repository + `runTest` + Turbine |
| Room DAO | In-memory DB |
| Migration | `MigrationTestHelper` |
| WorkManager | `TestListenableWorkerBuilder`, `TestDriver` |
| Compose screen | `createComposeRule` + semantics |
| Navigation | `TestNavHostController` |
| Process death | `StateRestorationTester` (Compose) + হাতে `adb shell am kill` |

```kotlin
@Test fun draftSurvivesRecreation() {
    val tester = StateRestorationTester(rule)
    tester.setContent { DraftEditor(onSave = {}) }
    rule.onNodeWithText("শিরোনাম").performTextInput("Kotlin")
    tester.emulateSavedInstanceStateRestore()
    rule.onNodeWithText("Kotlin").assertIsDisplayed()
}
```

CI: প্রতি PR-এ `./gradlew testDebugUnitTest lintDebug` ও (সম্ভব হলে) Gradle Managed Device-এ `connectedDebugAndroidTest`।

## ♿ অংশ ২: Accessibility

### Semantics — screen reader কী শোনে

| সমস্যা | সমাধান |
|---|---|
| Icon-only বাটন | `contentDescription = "মুছে ফেলো"` |
| সাজসজ্জার ছবি | `contentDescription = null` |
| Card-এর ভেতরে ৫টা আলাদা focus | `Modifier.semantics(mergeDescendants = true) {}` |
| Custom toggle | `Modifier.toggleable(value, role = Role.Switch, onValueChange)` |
| State বোঝানো | `stateDescription = "চালু"` |
| শিরোনাম | `Modifier.semantics { heading() }` — TalkBack-এ heading ধরে লাফানো যায় |
| Gesture-only কাজ | `customActions` (অধ্যায় ১১) |
| লোড হলে ঘোষণা | `Modifier.semantics { liveRegion = LiveRegionMode.Polite }` |
| Traversal ক্রম ভুল | `isTraversalGroup`, `traversalIndex` |

### Touch target

ন্যূনতম **48×48dp**। Material component নিজে দেয়; নিজের clickable-এ:

```kotlin
Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp).clickable { }
// বা ছোট icon দেখিয়েও বড় এলাকা: Modifier.minimumInteractiveComponentSize()
```

### Contrast

- সাধারণ লেখা: কমপক্ষে **4.5:1**; বড় লেখা (18sp+ বা 14sp bold): **3:1**
- Theme-এর `onXxx` রং ব্যবহার করলে প্রায় নিশ্চিত
- রং-ই একমাত্র তথ্য-বাহক না — priority-তে রঙের সাথে লেখা ("জরুরি"), অধ্যায় ৭-এ যেমন

### Font scale ও display size

- Text-এ `sp`, layout-এ `dp`
- Fixed height না; `heightIn(min = ...)`
- 200% font-এ preview: `@Preview(fontScale = 2f)`; Android 14+ এ nonlinear font scaling
- লম্বা লেখা wrap বা ellipsis — কিন্তু গুরুত্বপূর্ণ তথ্য কাটবে না

### Keyboard ও switch access

- Chromebook/tablet-এ keyboard — Tab দিয়ে সব interactive element-এ যাওয়া যায়? Focus দেখা যায়?
- `Modifier.focusable()`, `onKeyEvent { }` (যেমন Ctrl+N নতুন note)
- Switch Access (Settings → Accessibility) চালু করে পুরো flow চালাও — gesture-only কিছু আটকায় কি না

### Reduced motion

অধ্যায় ১১ — animator scale 0 হলে animation বাদ, তথ্য animation ছাড়াও বোঝা যায়।

### RTL ও বাংলা

- `start`/`end` ব্যবহার করো, `left`/`right` না — RTL ভাষায় (আরবি, উর্দু) layout উল্টাবে; directional icon `Icons.AutoMirrored`
- বাংলা **complex script**: যুক্তাক্ষর (ক্ষ = ক + ্ + ষ), কার-চিহ্ন — Android-এর text engine (HarfBuzz) shaping করে, কিন্তু:
  - `String.length` বা `take(n)` যুক্তাক্ষরের মাঝখানে কাটতে পারে → ভাঙা অক্ষর। দেখানোর জন্য কাটতে `BreakIterator.getCharacterInstance()` দিয়ে grapheme সীমায় কাটো
  - Custom font-এ বাংলা glyph ও shaping table আছে কি না যাচাই (Hind Siliguri, Noto Sans Bengali)
  - Line height বাংলায় একটু বেশি লাগে (উপর-নিচের কার) — `lineHeight` বাড়াও
  - বাংলা সংখ্যা: `NumberFormat.getInstance(Locale("bn", "BD"))` → ১২৩
  - Search-এ Unicode normalization (`Normalizer.normalize(s, NFC)`) — একই শব্দ দুইভাবে encode হতে পারে

```kotlin
fun String.takeGraphemes(n: Int): String {
    val it = BreakIterator.getCharacterInstance(Locale("bn")).apply { setText(this@takeGraphemes) }
    var end = 0
    repeat(n) { val next = it.next(); if (next == BreakIterator.DONE) return this; end = next }
    return substring(0, end)
}
// "ক্ষমা".take(2) == "ক্" ❌ — হসন্তে কাটা। takeGraphemes কখনো কার-চিহ্ন বা হসন্তের মাঝখানে কাটে না।
// (ICU/Unicode version নতুন হলে পুরো যুক্তাক্ষর "ক্ষ" একটা cluster ধরা হয় — device-এ test করো)
```

### Accessibility test

- **Accessibility Scanner** app (Play Store) — screen scan করে সমস্যা দেখায়
- Compose test-এ: `rule.enableAccessibilityChecks()` (নতুন compose ui-test-এ) — প্রতিটা action-এ ATF check
- হাতে: TalkBack দিয়ে চোখ বন্ধ করে একটা note তৈরি, pin, delete করো

## ⚡ অংশ ৩: Performance

### মাপো আগে, তারপর ঠিক করো

| সমস্যা | টুল |
|---|---|
| Startup ধীর | Macrobenchmark `StartupBenchmark`; Logcat-এ `Displayed` সময় |
| Jank | Macrobenchmark `FrameTimingMetric`; Profiler; Perfetto trace; Layout Inspector recomposition count |
| Memory leak | LeakCanary (debug); Memory Profiler heap dump |
| App size | APK Analyzer (Build → Analyze APK) |
| Production-এ | Play Console Android vitals |

> Debug build দিয়ে performance মাপবে না — debug-এ Compose অনেক ধীর। `release` বা `benchmark` build-এ মাপো।

### Startup

- `Application.onCreate`-এ ভারী init না — lazy বা App Startup library
- প্রথম screen-এর data DB থেকে (offline-first) — network-এর অপেক্ষা না
- Splash: `androidx.core:core-splashscreen`; `setKeepOnScreenCondition` শুধু অল্প সময়ের জন্য

### Baseline profile

App install-এর সময় গুরুত্বপূর্ণ code path আগেই compile (AOT) — startup ও প্রথম scroll ৩০%-এর মতো দ্রুত হতে পারে।

```kotlin
// :baselineprofile module (Android Studio template: "Baseline Profile Generator")
@RunWith(AndroidJUnit4::class)
class BaselineProfileGenerator {
    @get:Rule val rule = BaselineProfileRule()

    @Test fun generate() = rule.collect(packageName = "com.example.studynotes") {
        pressHome()
        startActivityAndWait()
        device.findObject(By.text("নতুন নোট"))?.click()
        device.pressBack()
        device.findObject(By.scrollable(true))?.fling(Direction.DOWN)
    }
}
```

`./gradlew :app:generateBaselineProfile` → `baseline-prof.txt` app-এ যায়; Play Store-এ cloud profile-এর আগেই কাজ করে।

### Jank (Compose)

অধ্যায় ৮-১১-এর নিয়ম মনে করো:
- Lazy list-এ `key`, `contentType`
- State দেরিতে পড়ো (lambda modifier)
- `derivedStateOf` ঘন ঘন বদলানো state-এ
- Composition-এ ভারী হিসাব না — `remember(key)` বা ViewModel
- ছবি: Coil দিয়ে সঠিক size-এ decode

### Memory

- ViewModel/singleton-এ Activity/Context/View reference না
- Listener/receiver/callback unregister (`DisposableEffect`, `awaitClose`)
- Bitmap বড় হলে downsample
- LeakCanary debug build-এ যোগ করলেই leak notification দেয়

### App size

```kotlin
android {
    buildTypes {
        release {
            isMinifyEnabled = true          // R8: অব্যবহৃত code বাদ, obfuscate
            isShrinkResources = true        // অব্যবহৃত resource বাদ
        }
    }
}
```

- Play-তে **App Bundle (AAB)** — প্রতিটা device শুধু নিজের density/ABI/ভাষার অংশ পায়
- ছবি: vector বা WebP
- বড় dependency যাচাই (`./gradlew :app:dependencies`); `material-icons-extended` বিশাল — R8 কাটে, কিন্তু build ধীর

## 🚀 অংশ ৪: Release

### Logging ও crash report

```kotlin
// Debug-এ Logcat; release-এ শুধু গুরুত্বপূর্ণ জিনিস crash reporter-এ
object AppLog {
    fun d(tag: String, msg: () -> String) { if (BuildConfig.DEBUG) Log.d(tag, msg()) }
    fun e(tag: String, t: Throwable, msg: String) {
        Log.e(tag, msg, t)
        crashReporter.recordNonFatal(t, mapOf("where" to msg))     // PII ছাড়া
    }
}
```

**Privacy/PII নিয়ম:**
- Log/crash report-এ কখনো: password, token, note-এর লেখা, ইমেইল, ফোন, নাম, location, device-এর অনন্য ID (প্রয়োজন ছাড়া)
- User ID লাগলে app-এর নিজস্ব random ID
- Analytics-এর জন্য user-এর সম্মতি; Play Console-এ **Data safety** ফর্ম সঠিকভাবে পূরণ
- R8 obfuscation-এর পর crash stack পড়তে `mapping.txt` upload (Play Console নিজে নেয় AAB-এর সাথে)

### Secure signing

```mermaid
flowchart LR
  DEV[তোমার upload key] -->|AAB sign| PLAY[Google Play]
  PLAY -->|app signing key দিয়ে re-sign| USER[User-এর device]
```

- **Play App Signing** ব্যবহার করো — আসল signing key Google রাখে; তোমার কাছে শুধু **upload key**। Upload key হারালে Play support দিয়ে reset করা যায়; signing key হারালে app আর update করা যেত না।
- Keystore ও password **কখনো git-এ না**:

```kotlin
// app/build.gradle.kts
android {
    signingConfigs {
        create("release") {
            storeFile = file(System.getenv("UPLOAD_KEYSTORE_PATH") ?: "missing.jks")
            storePassword = System.getenv("UPLOAD_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("UPLOAD_KEY_ALIAS")
            keyPassword = System.getenv("UPLOAD_KEY_PASSWORD")
        }
    }
    buildTypes { release { signingConfig = signingConfigs.getByName("release") } }
}
```

CI-তে secret হিসেবে; local-এ `~/.gradle/gradle.properties` (repo-র বাইরে)।

### Build variant ও target SDK

- `debug` (`.debug` suffix, logging, StrictMode, LeakCanary) / `release` (minify, signing)
- Staging/prod API: flavor বা `buildConfigField("String", "API_BASE_URL", "\"https://...\"")`
- **targetSdk:** Google Play প্রতি বছর নতুন app ও update-এর জন্য ন্যূনতম targetSdk বাড়ায় (সাধারণত সর্বশেষ Android-এর এক version পিছিয়ে, বছরের মাঝামাঝি deadline)। targetSdk বাড়ানোর আগে সেই version-এর **behavior changes** পেজ ধরে app test করো — এই বইয়ের অধ্যায় ১৪, ২১, ২২-এর API-level টেবিল দেখো।

### Version

```kotlin
defaultConfig {
    versionCode = 12          // প্রতি upload-এ বাড়াতেই হবে
    versionName = "1.3.0"     // user দেখে
}
```

### Play release track

```mermaid
flowchart LR
  I[Internal testing<br/>১০০ জন পর্যন্ত, মিনিটে] --> C[Closed testing<br/>নির্দিষ্ট tester]
  C --> O[Open testing<br/>যে কেউ যোগ দিতে পারে]
  O --> P[Production]
  P --> S["Staged rollout<br/>1% → 5% → 20% → 50% → 100%"]
```

নতুন personal developer account-এ production-এর আগে নির্দিষ্ট সংখ্যক tester নিয়ে closed testing বাধ্যতামূলক — বর্তমান নিয়ম Play Console-এ দেখো।

### Staged rollout ও rollback

- Production-এ ছোট % দিয়ে শুরু; **Android vitals** (crash rate, ANR rate) ও review দেখো
- সমস্যা দেখলে **Halt rollout** — নতুন user আর পায় না
- **Rollback বলে কিছু নেই** সত্যিকারে: যারা ইতিমধ্যে নতুন version পেয়েছে তাদের downgrade হয় না। সমাধান: পুরোনো code নিয়ে **বেশি versionCode** দিয়ে নতুন release ("roll forward")
- তাই: DB migration ফেরানো যায় না — নতুন version-এর migration পুরোনো code বুঝবে না। Migration সাবধানে, এবং বড় feature **remote config flag** দিয়ে বন্ধ করার ব্যবস্থা রাখো
- Server API: পুরোনো app version অনেকদিন চলবে — backward compatible রাখো

### Release চেকলিস্ট

- [ ] সব unit/integration/UI test সবুজ, lint-এ error নেই
- [ ] Release build বাস্তব device-এ চালানো (R8 কিছু ভেঙেছে কি না — reflection/serialization rule)
- [ ] Migration test সব পুরোনো version থেকে
- [ ] TalkBack, 200% font, dark mode, landscape, tablet/foldable
- [ ] Airplane mode, process death, slow network
- [ ] Baseline profile আপডেট
- [ ] Log-এ PII নেই; Data safety ফর্ম মিলছে
- [ ] versionCode বেড়েছে; release notes (বাংলা + ইংরেজি)
- [ ] Internal track → staged rollout plan

## ❓ কেন

- Test = প্রতিটা পরিবর্তনে আত্মবিশ্বাস; refactor ভয়হীন
- Accessibility = লাখো ব্যবহারকারী; অনেক দেশে আইনি বাধ্যবাধকতা; সবার জন্য ভালো UX
- Performance = rating, retention, Play visibility
- নিরাপদ release = signing key হারানো বা PII ফাঁস — দুটোই অপূরণীয়

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| `Thread.sleep` test-এ | ধীর, flaky | Virtual time |
| Real network test-এ | Flaky, ধীর | MockWebServer/fake |
| `testTag` দিয়েই সব খোঁজা | Accessibility যাচাই হয় না | Text/contentDescription |
| Icon বাটনে label নেই | TalkBack: "unlabeled button" | `contentDescription` |
| `left/right` padding | RTL-এ ভুল | `start/end` |
| বাংলা `take(n)` | ভাঙা যুক্তাক্ষর | Grapheme cut |
| Debug build-এ performance মাপা | ভুল সিদ্ধান্ত | Release/benchmark build |
| Keystore git-এ | Key চুরি | Env/secret store |
| Release log-এ note-এর লেখা | Privacy লঙ্ঘন | PII নিয়ম |
| ১০০% rollout সরাসরি | সবাই bug পায় | Staged rollout |
| Rollback-এর ওপর ভরসা | Downgrade হয় না | Roll forward + feature flag |

## 🏋️ অনুশীলন

1. **সহজ:** StudyNotes-এর প্রতিটা icon বাটনের `contentDescription` যাচাই করো; Accessibility Scanner চালাও এবং সব সমস্যা ঠিক করো।
2. **মাঝারি:** `NotesScreen`, `NoteEditorScreen`, `SearchScreen`-এর জন্য Compose UI test — empty, content, error অবস্থা।
3. **মাঝারি:** `takeGraphemes` দিয়ে note preview-তে প্রথম ৬০ অক্ষর দেখাও; test-এ যুক্তাক্ষর-যুক্ত string দাও।
4. **কঠিন:** Macrobenchmark module যোগ করে cold startup মাপো, baseline profile যোগ করে আবার মাপো; সংখ্যা লিখে রাখো।
5. **কঠিন:** Upload key দিয়ে signed AAB বানাও (env variable থেকে password), Play Console-এ internal testing track-এ upload করো।

```quiz
Production-এ খারাপ release-এর পর user-দের আগের version-এ ফেরানোর সঠিক উপায় কী?
- Play Console-এ "rollback" বাটন চাপলে সবাই পুরোনো version পায়
+ Rollout halt করো, তারপর পুরোনো code বেশি versionCode দিয়ে নতুন release হিসেবে পাঠাও (roll forward)
- User-দের uninstall করতে বলো
> Android-এ downgrade হয় না। নতুন versionCode-ই একমাত্র পথ, তাই DB migration ও feature flag আগেই সাবধানে পরিকল্পনা করো।
```

## ✅ Checkpoint

- [ ] প্রতিটা স্তরের জন্য সঠিক test ধরন বাছতে ও deterministic রাখতে পারো
- [ ] Semantics, touch target, contrast, font scale যাচাই করতে পারো
- [ ] RTL ও বাংলা text-এর ফাঁদ জানো
- [ ] Startup/jank/memory/size মাপতে ও baseline profile যোগ করতে পারো
- [ ] PII-মুক্ত logging ও নিরাপদ signing setup করতে পারো
- [ ] Play track, staged rollout ও "roll forward" বোঝাতে পারো

## 📚 Official references

- [Fundamentals of testing Android apps](https://developer.android.com/training/testing/fundamentals)
- [Testing your Compose layout](https://developer.android.com/develop/ui/compose/testing)
- [Compose preview screenshot testing](https://developer.android.com/studio/preview/compose-screenshot-testing)
- [Accessibility in Compose](https://developer.android.com/develop/ui/compose/accessibility)
- [Accessibility testing](https://developer.android.com/guide/topics/ui/accessibility/testing)
- [Support RTL / localization](https://developer.android.com/guide/topics/resources/localization)
- [App performance guide](https://developer.android.com/topic/performance/overview)
- [Baseline profiles](https://developer.android.com/topic/performance/baselineprofiles/overview) · [Macrobenchmark](https://developer.android.com/topic/performance/benchmarking/macrobenchmark-overview)
- [Shrink, obfuscate, and optimize (R8)](https://developer.android.com/build/shrink-code)
- [Sign your app](https://developer.android.com/studio/publish/app-signing)
- [Target API level requirements](https://developer.android.com/google/play/requirements/target-sdk)
- [Release with confidence (staged rollouts)](https://support.google.com/googleplay/android-developer/answer/6346149)
- [Data safety section](https://support.google.com/googleplay/android-developer/answer/10787469)
