# অধ্যায় 24: Capstone এবং তারপর Compose Multiplatform

## 🎯 শেখার লক্ষ্য

**অংশ ক — Capstone:**
- পুরো বইয়ের সব অংশ জোড়া দিয়ে একটা offline-first **StudyNotes** app সম্পূর্ণ করতে
- Architecture diagram, README, test ও release প্রস্তুতি সহ ship-যোগ্য অবস্থায় আনতে

**অংশ খ — Kotlin Multiplatform:**
- KMP-র source set (`commonMain`/`androidMain`/`iosMain`) ও `expect`/`actual` বুঝতে
- Shared domain/data/UI বনাম platform-specific API-র সীমা টানতে
- Dependency compatibility, iOS/Xcode/Swift interop ও native build বুঝতে
- Compose Multiplatform-এ UI, resources, navigation ও platform idiom মানতে
- Android app থেকে ধাপে ধাপে KMP-তে migrate করতে, এবং Android/iOS test লিখতে

## 📋 পূর্বশর্ত

- অধ্যায় ১–২৩। অংশ খ-এর জন্য iOS build: macOS + Xcode।
- ⚠️ KMP/Compose Multiplatform দ্রুত বদলাচ্ছে। লেখার দিনে [Kotlin Multiplatform docs](https://kotlinlang.org/docs/multiplatform.html), [Compose Multiplatform releases](https://github.com/JetBrains/compose-multiplatform/releases) দেখে কোন অংশ **Stable**, **Beta**, **Alpha** যাচাই করো।

---

# অংশ ক: Capstone — StudyNotes

## Feature তালিকা

| Feature | অধ্যায় |
|---|---|
| Note list, editor, detail — Material 3, dark, adaptive | ৬–৯, ১১ |
| Search (debounce, cancel, state) | ১২ |
| Type-safe navigation, bottom bar, deep link | ১৩ |
| ViewModel + Hilt | ১৫ |
| Retrofit API, error model | ১৬ |
| Room + migration | ১৭ |
| Offline-first sync, outbox, conflict merge | ১৮ |
| DataStore settings, export/import | ১৯ |
| WorkManager sync (one-time + periodic) | ২১ |
| **একটা device feature**: camera (ছবি attach) বা NFC (subject tag) বা print/share | ২২ |
| Accessibility, test, performance, release | ২৩ |

## Architecture

```mermaid
flowchart TB
  subgraph app[":app"]
    MA[MainActivity<br/>@AndroidEntryPoint] --> NH[StudyNavHost]
  end
  subgraph feature["feature modules"]
    FN[":feature:notes<br/>List, Detail, Editor"]
    FS[":feature:search"]
    FSET[":feature:settings<br/>Backup, theme"]
  end
  subgraph core["core modules"]
    CM[":core:model<br/>Note, AppError, Outcome"]
    CD[":core:data<br/>Repositories, SyncEngine"]
    CDB[":core:database<br/>Room"]
    CN[":core:network<br/>Retrofit"]
    CDS[":core:datastore"]
    CUI[":core:designsystem<br/>Theme, components"]
    CT[":core:testing<br/>Fakes, rules"]
  end
  NH --> FN & FS & FSET
  FN & FS & FSET --> CD & CUI
  CD --> CDB & CN & CDS & CM
  SW[SyncWorker] --> CD
```

> **Module ভাগ ঐচ্ছিক।** ছোট app এক `:app` module-এ package দিয়ে ভাগ করেই শুরু করো। Module দরকার হয় যখন build ধীর হয়, team বড় হয়, বা KMP-তে shared code আলাদা করতে হয় (অংশ খ)। Package নাম শুরু থেকেই উপরের মতো রাখলে পরে ভাগ সহজ।

## ধাপে ধাপে পরিকল্পনা

| সপ্তাহ | কাজ | Done মানে |
|---|---|---|
| ১ | Model, Room (v1), fake API, NotesList + Editor (local only) | Note তৈরি/সম্পাদনা/মুছা offline-এ; DAO test |
| ২ | Navigation, Detail, Search, Settings (DataStore) | Navigation test; search ViewModel test |
| ৩ | Retrofit + MockWebServer, outbox, SyncEngine, SyncWorker | Airplane mode চেকলিস্ট (অধ্যায় ১৮) পাস |
| ৪ | Conflict merge, Room v2 migration (attachment column), device feature | Migration test; merge truth-table test |
| ৫ | Accessibility pass, baseline profile, release build, README | Scanner-এ শূন্য সমস্যা; signed AAB; internal track |

## Device feature: ছবি attach (উদাহরণ)

```kotlin
// Room v2: attachment table
@Entity(
    tableName = "attachments",
    foreignKeys = [ForeignKey(entity = NoteEntity::class, parentColumns = ["id"], childColumns = ["note_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("note_id")],
)
data class AttachmentEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    @ColumnInfo(name = "note_id") val noteId: Long,
    @ColumnInfo(name = "local_path") val localPath: String,        // filesDir-এর ভেতরে
    @ColumnInfo(name = "remote_url") val remoteUrl: String? = null,
    @ColumnInfo(name = "sync_status") val syncStatus: SyncStatus = SyncStatus.PENDING,
)

val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE IF NOT EXISTS attachments (
              id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
              note_id INTEGER NOT NULL,
              local_path TEXT NOT NULL,
              remote_url TEXT,
              sync_status TEXT NOT NULL,
              FOREIGN KEY(note_id) REFERENCES notes(id) ON DELETE CASCADE
            )""".trimIndent())
        db.execSQL("CREATE INDEX IF NOT EXISTS index_attachments_note_id ON attachments(note_id)")
    }
}
```

Flow: Camera Intent/CameraX → app-private file → attachment row (PENDING) → `UploadWorker` (foreground, progress) → `remote_url` + SYNCED। Note delete হলে CASCADE + file মুছে ফেলা।

## README কাঠামো

```markdown
# StudyNotes — offline-first পড়াশোনার নোট

## Screenshots
(light, dark, tablet)

## Features
- …

## Architecture
(উপরের diagram) — UDF, single source of truth (Room), outbox sync

## Tech
Kotlin, Compose, Material 3, Navigation (type-safe), Hilt, Room, DataStore,
Retrofit + kotlinx.serialization, WorkManager, CameraX

## Build
./gradlew assembleDebug
API_BASE_URL in local.properties

## Test
./gradlew testDebugUnitTest
./gradlew connectedDebugAndroidTest

## Decisions
- Conflict: three-way merge, একই field-এ দুটো সংস্করণ রাখা হয় — কেন
- Destructive migration নেই — কেন
```

## Capstone চেকলিস্ট

- [ ] Offline-এ সব কাজ চলে; online হলে sync, duplicate নেই
- [ ] Process death-এ editor-এর লেখা টেকে
- [ ] Rotation/foldable-এ state টেকে, list-detail layout বদলায়
- [ ] Deep link `/note/{id}` validation সহ কাজ করে
- [ ] TalkBack দিয়ে সম্পূর্ণ flow; 200% font
- [ ] Unit + DAO + migration + ViewModel + Compose UI + WorkManager test
- [ ] Release build R8 সহ চলে; baseline profile; signed AAB
- [ ] Log-এ PII নেই; backup rules-এ token বাদ

---

# অংশ খ: Kotlin Multiplatform ও Compose Multiplatform

> Android app solid হওয়ার **পরেই** এই ধাপ। KMP মানে Android শেখা বাদ দেওয়া না — বরং Android-এর ভালো architecture-ই KMP-তে সহজে ভাগ করা যায়।

## 💡 মূল ধারণা

### KMP কী

একই Kotlin code একাধিক platform-এ compile হয়: Android-এ JVM bytecode, iOS-এ native binary (Kotlin/Native), desktop-এ JVM, web-এ JS/Wasm।

```mermaid
flowchart TB
  C[commonMain<br/>বিশুদ্ধ Kotlin: model, logic, repository interface, ViewModel] --> A[androidMain<br/>Android API]
  C --> I[iosMain<br/>iOS API: Foundation, UIKit]
  C --> D[jvmMain / desktopMain]
  A --> AA[Android app]
  I --> IA[iOS app<br/>Xcode, Swift]
```

| Source set | কী থাকে | কী ব্যবহার করা যায় |
|---|---|---|
| `commonMain` | Shared code | শুধু Kotlin stdlib ও **multiplatform** library |
| `androidMain` | Android-specific implementation | Android SDK, Jetpack |
| `iosMain` | iOS-specific implementation | Apple framework (Kotlin থেকে Objective-C interop দিয়ে) |
| `commonTest` | সব platform-এ চলা test | `kotlin.test` |

### `expect` / `actual`

Common code-এ "এটা লাগবে" ঘোষণা, প্রতিটা platform-এ বাস্তবায়ন:

```kotlin
// commonMain
expect fun platformName(): String

// androidMain
actual fun platformName(): String = "Android ${android.os.Build.VERSION.SDK_INT}"

// iosMain
import platform.UIKit.UIDevice
actual fun platformName(): String = UIDevice.currentDevice.systemName + " " + UIDevice.currentDevice.systemVersion
```

বেশিরভাগ ক্ষেত্রে `expect/actual`-এর চেয়ে **interface + DI** পরিষ্কার (অধ্যায় ৩-এর মতো):

```kotlin
// commonMain
interface ImagePicker { suspend fun pick(): ByteArray? }

// androidMain — ActivityResult দিয়ে; iosMain — PHPickerViewController দিয়ে
// DI (Koin/Metro/manual) দিয়ে platform implementation পাঠাও
```

## কী share করব, কী করব না

| Layer | Share? | কেন |
|---|---|---|
| Domain model (`Note`, `AppError`, `Outcome`) | ✅ সহজ | বিশুদ্ধ Kotlin |
| Business logic (merge, validation, formatter) | ✅ | বিশুদ্ধ Kotlin — সবচেয়ে বেশি লাভ |
| Repository + sync engine | ✅ | Multiplatform library দিয়ে (নিচে) |
| ViewModel / state holder | ✅ সম্ভব | `androidx.lifecycle:lifecycle-viewmodel` এখন multiplatform |
| UI | ✅ Compose Multiplatform দিয়ে, বা ❌ native UI (SwiftUI) রেখে | দলের দক্ষতা ও platform idiom অনুযায়ী |
| Camera, NFC, BLE, notification, WorkManager | ❌ platform-specific, interface-এর পেছনে | Platform API সম্পূর্ণ আলাদা |
| Permission flow | ❌ (বা থার্ড-পার্টি wrapper) | Platform UX আলাদা |

**Boundary নিয়ম:** common code **interface চায়**, platform **implementation দেয়**। Common code কখনো `Context` বা `UIViewController` জানবে না।

## Android library → multiplatform বিকল্প

| এই বইয়ে | KMP-তে | অবস্থা (release-এর দিন যাচাই করো) |
|---|---|---|
| Coroutines, Flow | একই (`kotlinx.coroutines`) | Stable |
| kotlinx.serialization | একই | Stable |
| Retrofit + OkHttp | **Ktor client** (Android-এ OkHttp engine, iOS-এ Darwin engine) | Stable |
| Room | **Room KMP** (Android, iOS, JVM) — `BundledSQLiteDriver` | Room 2.7+ থেকে KMP support |
| DataStore | DataStore KMP (`datastore-preferences-core`) | KMP support আছে |
| ViewModel, Lifecycle | AndroidX lifecycle KMP | KMP support আছে |
| Navigation Compose | Compose Multiplatform navigation (JetBrains fork) / Navigation 3 | যাচাই করো |
| Hilt | ❌ Android-only → Koin, Metro, kotlin-inject, বা manual DI | — |
| WorkManager | ❌ → Android-এ WorkManager, iOS-এ `BGTaskScheduler`, common-এ interface | — |
| `java.time.Instant` | `kotlinx.datetime` / `kotlin.time.Instant` | — |
| `UUID.randomUUID()` | `kotlin.uuid.Uuid` | Kotlin 2.0.20+ (experimental API — যাচাই করো) |
| JUnit, Turbine | `kotlin.test`, Turbine (KMP) | — |

**Dependency compatibility:** `commonMain`-এ শুধু সেই library যোগ করা যায় যার KMP artifact আছে এবং তোমার সব target (androidTarget, iosArm64, iosSimulatorArm64...) support করে। [klibs.io](https://klibs.io) এ খোঁজো। Kotlin version-এর সাথে library-র compatibility (বিশেষত Compose compiler, KSP) মেলাতে হয়।

## 🛠️ ধাপে ধাপে উদাহরণ: StudyNotes-এর shared module

### ধাপ ১: Project

Android Studio-তে **Kotlin Multiplatform plugin** বা [kmp.jetbrains.com](https://kmp.jetbrains.com) wizard দিয়ে Android + iOS (shared UI বা native UI) project তৈরি করো।

```text
StudyNotesKmp/
├── shared/                         ← KMP module
│   └── src/
│       ├── commonMain/kotlin/
│       ├── commonTest/kotlin/
│       ├── androidMain/kotlin/
│       └── iosMain/kotlin/
├── composeApp/                     ← Compose Multiplatform UI (shared UI বেছে নিলে)
├── androidApp/  (বা composeApp-এর androidMain)
└── iosApp/                         ← Xcode project (Swift entry point)
```

### ধাপ ২: Gradle

```kotlin
// shared/build.gradle.kts (version গুলো catalog থেকে, release page দেখে)
plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.library)       // AGP-র নতুন KMP library plugin-ও আছে — যাচাই করো
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.room)
}

kotlin {
    androidTarget()
    listOf(iosArm64(), iosSimulatorArm64()).forEach { target ->
        target.binaries.framework {
            baseName = "Shared"                 // Swift-এ `import Shared`
            isStatic = true
        }
    }

    sourceSets {
        commonMain.dependencies {
            implementation(libs.kotlinx.coroutines.core)
            implementation(libs.kotlinx.serialization.json)
            implementation(libs.kotlinx.datetime)
            implementation(libs.ktor.client.core)
            implementation(libs.ktor.client.content.negotiation)
            implementation(libs.ktor.serialization.kotlinx.json)
            implementation(libs.androidx.room.runtime)
            implementation(libs.androidx.sqlite.bundled)
            implementation(libs.androidx.lifecycle.viewmodel)
        }
        androidMain.dependencies { implementation(libs.ktor.client.okhttp) }
        iosMain.dependencies { implementation(libs.ktor.client.darwin) }
        commonTest.dependencies {
            implementation(kotlin("test"))
            implementation(libs.kotlinx.coroutines.test)
        }
    }
}

dependencies {
    add("kspAndroid", libs.androidx.room.compiler)
    add("kspIosArm64", libs.androidx.room.compiler)
    add("kspIosSimulatorArm64", libs.androidx.room.compiler)
}
room { schemaDirectory("$projectDir/schemas") }
```

### ধাপ ৩: commonMain — model ও logic (প্রায় হুবহু Android থেকে)

```kotlin
// commonMain/kotlin/com/example/studynotes/core/model/Note.kt
@JvmInline value class NoteId(val value: Long)   // common-এ @JvmInline চলে (JVM-এ প্রভাব, বাকিতে উপেক্ষা)

data class Note(
    val id: NoteId,
    val title: String,
    val body: String = "",
    val pinned: Boolean = false,
    val updatedAt: Instant,                      // kotlinx.datetime / kotlin.time
)

// অধ্যায় ৪-এর Outcome, AppError — অপরিবর্তিত
// অধ্যায় ১৮-এর mergeNote — শুধু Entity-র বদলে common model নিয়ে
```

### ধাপ ৪: Network — Ktor

```kotlin
// commonMain
class NoteApi(private val client: HttpClient, private val baseUrl: String) {
    suspend fun getNotes(cursor: String?): NotesPageDto =
        client.get("$baseUrl/v1/notes") {
            cursor?.let { parameter("cursor", it) }
            parameter("limit", 50)
        }.body()

    suspend fun create(key: String, body: CreateNoteRequest): NoteDto =
        client.post("$baseUrl/v1/notes") {
            header("Idempotency-Key", key)
            contentType(ContentType.Application.Json)
            setBody(body)
        }.body()
}

fun createHttpClient(engine: HttpClientEngine, tokens: TokenProvider) = HttpClient(engine) {
    install(ContentNegotiation) { json(Json { ignoreUnknownKeys = true }) }
    install(HttpTimeout) { connectTimeoutMillis = 10_000; requestTimeoutMillis = 30_000 }
    expectSuccess = true                              // non-2xx → ResponseException
    defaultRequest { tokens.current()?.let { bearerAuth(it) } }
}

// safeApiCall-এর KMP সংস্করণ
suspend fun <T> safeApiCall(block: suspend () -> T): Outcome<T> = try {
    Outcome.Success(block())
} catch (e: CancellationException) { throw e
} catch (e: ResponseException) { Outcome.Failure(e.response.status.value.toAppError())
} catch (e: HttpRequestTimeoutException) { Outcome.Failure(AppError.Timeout)
} catch (e: SerializationException) { Outcome.Failure(AppError.MalformedResponse)
} catch (e: IOException) { Outcome.Failure(AppError.Network) }     // kotlinx.io.IOException
```

```kotlin
// androidMain
fun androidHttpClient(tokens: TokenProvider) = createHttpClient(OkHttp.create(), tokens)
// iosMain
fun iosHttpClient(tokens: TokenProvider) = createHttpClient(Darwin.create(), tokens)
```

### ধাপ ৫: Room KMP

```kotlin
// commonMain — Entity, DAO অধ্যায় ১৭-এর মতোই
@Database(entities = [NoteEntity::class, OutboxEntity::class], version = 1)
@ConstructedBy(NoteDatabaseConstructor::class)
abstract class NoteDatabase : RoomDatabase() {
    abstract fun noteDao(): NoteDao
    abstract fun outboxDao(): OutboxDao
}

@Suppress("NO_ACTUAL_FOR_EXPECT")
expect object NoteDatabaseConstructor : RoomDatabaseConstructor<NoteDatabase>   // Room KSP নিজে actual বানায়

fun buildDatabase(builder: RoomDatabase.Builder<NoteDatabase>): NoteDatabase =
    builder.setDriver(BundledSQLiteDriver()).setQueryCoroutineContext(Dispatchers.IO).build()
```

```kotlin
// androidMain
fun databaseBuilder(context: Context) =
    Room.databaseBuilder<NoteDatabase>(context, context.getDatabasePath("notes.db").absolutePath)

// iosMain
@OptIn(ExperimentalForeignApi::class)
fun databaseBuilder(): RoomDatabase.Builder<NoteDatabase> {
    val dir = NSFileManager.defaultManager.URLForDirectory(NSDocumentDirectory, NSUserDomainMask, null, true, null)!!.path!!
    return Room.databaseBuilder<NoteDatabase>("$dir/notes.db")
}
```

(`Dispatchers.IO` iOS-এ `kotlinx.coroutines` থেকে পাওয়া যায়; আগের version-এ `Dispatchers.Default` লাগত — যাচাই করো।)

### ধাপ ৬: Platform boundary — background sync

```kotlin
// commonMain
interface SyncScheduler { fun requestSync(); fun schedulePeriodic() }

class SyncEngine(/* NoteDao, OutboxDao, NoteApi — সব common */) {
    suspend fun push(): Boolean { /* অধ্যায় ১৮ — অপরিবর্তিত logic */ }
    suspend fun pull(): Boolean { /* ... */ }
}
```

```kotlin
// androidMain — অধ্যায় ২১-এর WorkManager; Worker শুধু SyncEngine ডাকে
class WorkManagerSyncScheduler(private val wm: WorkManager) : SyncScheduler { /* ... */ }
```

```kotlin
// iosMain — BGTaskScheduler (Info.plist-এ identifier declare করতে হয়)
class IosSyncScheduler(private val engine: SyncEngine, private val scope: CoroutineScope) : SyncScheduler {
    override fun requestSync() { scope.launch { engine.push(); engine.pull() } }   // app সামনে থাকাকালীন
    override fun schedulePeriodic() {
        val request = BGAppRefreshTaskRequest("com.example.studynotes.sync")
        request.earliestBeginDate = NSDate.dateWithTimeIntervalSinceNow(6.0 * 3600)
        BGTaskScheduler.sharedScheduler.submitTaskRequest(request, null)
    }
}
```

iOS background execution Android-এর চেয়ে অনেক সীমিত — system নিজে সিদ্ধান্ত নেয় কখন (এবং আদৌ) চালাবে। Offline-first design (local DB source of truth) এই অনিশ্চয়তা সহ্য করে — এটাই বড় লাভ।

### ধাপ ৭: Shared ViewModel

```kotlin
// commonMain — androidx.lifecycle KMP
class NotesViewModel(private val repo: NoteRepository) : ViewModel() {
    private val query = MutableStateFlow("")
    val uiState: StateFlow<NotesUiState> = combine(repo.observeNotes(), query) { notes, q ->
        val f = if (q.isBlank()) notes else notes.filter { it.title.contains(q, ignoreCase = true) }
        if (f.isEmpty()) NotesUiState.Empty else NotesUiState.Content(f)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NotesUiState.Loading)

    fun onQueryChange(q: String) { query.value = q }
}
```

`SavedStateHandle`-ও KMP-তে আছে; তবে iOS-এ process death-এর ধারণা আলাদা।

## Compose Multiplatform UI

Jetpack Compose-এর JetBrains-এর multiplatform সংস্করণ — একই API (`Column`, `LazyColumn`, `MaterialTheme`...), iOS-এ Skia দিয়ে আঁকে।

```kotlin
// composeApp/commonMain
@Composable
fun App(viewModel: NotesViewModel = viewModel { NotesViewModel(appGraph.noteRepository) }) {
    StudyNotesTheme {
        val state by viewModel.uiState.collectAsStateWithLifecycle()
        NotesScreen(state = state, onQueryChange = viewModel::onQueryChange, /* ... */)
    }
}
```

অধ্যায় ৬–১১-এর composable-গুলো প্রায় অপরিবর্তিত `commonMain`-এ যায় — যতক্ষণ Android-only API (যেমন `LocalContext`, `painterResource(R.drawable...)`, `BackHandler`-এর পুরোনো রূপ) ব্যবহার না করে।

### Resources

```kotlin
// composeApp/src/commonMain/composeResources/
//   drawable/ic_student.xml
//   values/strings.xml
//   values-bn/strings.xml
//   font/hind_siliguri_regular.ttf

import studynotes.composeapp.generated.resources.*
Text(stringResource(Res.string.welcome_title, name))
Image(painterResource(Res.drawable.ic_student), contentDescription = null)
val font = FontFamily(Font(Res.font.hind_siliguri_regular))
```

iOS-এ বাংলা font bundle করে দাও — system fallback-এর ওপর নির্ভর করলে shaping/চেহারা ভিন্ন হতে পারে।

### Navigation

Compose Multiplatform-এর navigation library (Jetpack Navigation-এর JetBrains port) type-safe route সহ — অধ্যায় ১৩-এর `NavHost { composable<NotesList> {} }` প্রায় অপরিবর্তিত। Deep link ও iOS-এর swipe-back gesture support library version-এর ওপর নির্ভর করে — যাচাই করো।

### Platform idiom

Shared UI মানে "সব platform-এ হুবহু এক" না:

| বিষয় | Android | iOS |
|---|---|---|
| Back | System back gesture/বাটন | Edge swipe, top-left back |
| Navigation bar | Bottom NavigationBar | Tab bar — দেখতে কাছাকাছি, iOS ব্যবহারকারী Material চিনবে না এমন না, কিন্তু আচরণ মেলাও |
| Typography | Material 3 | San Francisco প্রত্যাশিত — অন্তত সংখ্যা/ইংরেজির জন্য |
| Haptics, scroll physics | Android | iOS bounce |
| Share/camera/permission | Intent, ActivityResult | `UIActivityViewController`, PHPicker |

উপায়:
- Platform-ভিত্তিক `expect`/interface দিয়ে ছোট পার্থক্য (`PlatformBackHandler`, `rememberShareLauncher`)
- প্রয়োজনে এক screen native: Compose-এ `UIKitView` / `UIKitViewController`, বা SwiftUI-তে Compose `ComposeUIViewController` embed
- বিকল্প পথ: UI native (Android-এ Jetpack Compose, iOS-এ SwiftUI), শুধু logic/data share — অনেক দল এভাবেই শুরু করে

## iOS / Xcode / Swift interop

```swift
// iosApp/iOSApp.swift — shared UI হলে
import SwiftUI
import ComposeApp

@main
struct iOSApp: App {
    var body: some Scene {
        WindowGroup {
            ComposeView().ignoresSafeArea()
        }
    }
}

struct ComposeView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UIViewController { MainViewControllerKt.MainViewController() }
    func updateUIViewController(_ vc: UIViewController, context: Context) {}
}
```

```kotlin
// composeApp/iosMain
fun MainViewController() = ComposeUIViewController { App() }
```

Native UI (SwiftUI) থেকে shared code ব্যবহার করলে interop-এর বিষয়:

| Kotlin | Swift-এ দেখায় | নোট |
|---|---|---|
| `suspend fun` | `async` function (Swift concurrency) বা completion handler | Kotlin 2.x-এ উন্নত; **SKIE** plugin আরও স্বাভাবিক করে |
| `Flow<T>` | সরাসরি সুবিধাজনক না | SKIE বা KMP-NativeCoroutines দিয়ে `AsyncSequence` |
| `sealed class` | Class hierarchy; Swift `switch` exhaustive না | SKIE sealed → Swift enum |
| Generic | সীমিত (Objective-C bridge) | Interface সরল রাখো |
| Default argument | হারায় | Overload বা builder |
| Exception | Swift-এ ধরা যায় না যদি না `@Throws` | Public API-তে `@Throws` বা Outcome ফেরত |

Swift export (Objective-C bridge ছাড়া সরাসরি Swift) JetBrains-এর কাজ চলছে — status যাচাই করো।

### Native build

- iOS framework build শুধু **macOS**-এ (Xcode লাগে)
- প্রথম build ধীর (Kotlin/Native compiler); Gradle configuration cache ও `kotlin.native.cacheKind` সাহায্য করে
- Xcode build phase-এ Gradle task (`embedAndSignAppleFrameworkForXcode`) — wizard নিজে বসায়
- Simulator (`iosSimulatorArm64`) ও device (`iosArm64`) আলাদা target
- Crash report-এ Kotlin stack পড়তে dSYM upload (Crashlytics KMP support / CrashKiOS)

## 🔄 Android app থেকে KMP migration — ধাপ

```mermaid
flowchart LR
  S0[Android app<br/>সব :app-এ] --> S1[১. Android-only API<br/>interface-এর পেছনে]
  S1 --> S2[২. Java-only library বদলাও<br/>java.time→kotlinx.datetime<br/>Retrofit→Ktor, Hilt→Koin/manual]
  S2 --> S3[৩. :shared module<br/>model + logic commonMain-এ<br/>Android app এটা ব্যবহার করে]
  S3 --> S4[৪. Data layer commonMain-এ<br/>Room KMP, DataStore KMP]
  S4 --> S5[৫. iOS app: native UI<br/>বা Compose Multiplatform]
  S5 --> S6[৬. ঐচ্ছিক: ViewModel ও UI share]
```

প্রতিটা ধাপের পরে Android app release-যোগ্য থাকবে — "big bang" rewrite না।

ধাপ ১-এর উদাহরণ:

```kotlin
// আগে — repository সরাসরি Android API
class SettingsRepository(private val context: Context) {
    fun isOnline() = context.getSystemService(ConnectivityManager::class.java).activeNetwork != null
}

// পরে — interface; common code জানে না কীভাবে
interface ConnectivityMonitor { val isOnline: Flow<Boolean> }
class AndroidConnectivityMonitor(context: Context) : ConnectivityMonitor { /* অধ্যায় ২২ */ }
// iosMain: NWPathMonitor দিয়ে IosConnectivityMonitor
```

Platform-specific storage/hardware:
- **Storage:** DB ও DataStore KMP দিয়ে share; file path platform দেয় (Android `filesDir`, iOS `NSDocumentDirectory`); secure token — Android Keystore/EncryptedFile, iOS Keychain — interface-এর পেছনে
- **Hardware:** Camera/NFC/BLE — interface (`suspend fun capturePhoto(): ImageRef?`), platform implementation; common code শুধু ফলাফল নেয়

## 🧪 Test

```kotlin
// commonTest — Android ও iOS দুই জায়গায় চলে
class MergeNoteTest {
    @Test fun differentFieldsBothKept() {
        val m = mergeNote(base = note(title = "A", body = "x"), local = note(title = "A2", body = "x"), remote = note(title = "A", body = "y"))
        assertEquals("A2", m.title)
        assertEquals("y", m.body)
    }
}

class NotesViewModelTest {
    @BeforeTest fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @AfterTest fun tearDown() = Dispatchers.resetMain()

    @Test fun filters() = runTest {
        val vm = NotesViewModel(FakeNoteRepository(listOf(note(title = "Kotlin"), note(title = "Swift"))))
        backgroundScope.launch { vm.uiState.collect {} }
        vm.onQueryChange("kot")
        assertEquals(listOf("Kotlin"), (vm.uiState.value as NotesUiState.Content).notes.map { it.title })
    }
}
```

```bash
./gradlew :shared:allTests                         # সব target
./gradlew :shared:testDebugUnitTest                # Android (JVM)
./gradlew :shared:iosSimulatorArm64Test            # iOS simulator — macOS-এ
```

- Room DAO test: common-এ in-memory DB (`Room.inMemoryDatabaseBuilder`) + `BundledSQLiteDriver`
- Ktor: `MockEngine` — MockWebServer-এর KMP বিকল্প
- Compose Multiplatform UI test: `runComposeUiTest { }` (common) — API status যাচাই করো
- Platform implementation (camera, BGTask) — প্রতিটা platform-এর নিজস্ব test (Android instrumented, iOS XCTest)

## ⚖️ KMP কখন / কখন না

| করো | এড়াও/পরে |
|---|---|
| Android ও iOS দুটোই লাগবে, logic জটিল (sync, validation) | শুধু Android app — অতিরিক্ত জটিলতা |
| দল Kotlin-এ দক্ষ | দলে কেউ iOS build/release বোঝে না |
| ধাপে ধাপে, প্রথমে logic | একবারে পুরো app rewrite |
| Offline-first data layer share | Platform-গভীর app (camera-কেন্দ্রিক, widget-কেন্দ্রিক) |

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| `commonMain`-এ Android-only library | Compile error iOS-এ | KMP artifact যাচাই (klibs.io) |
| `expect/actual` সবখানে | জটিল, test কঠিন | Interface + DI |
| `java.*` API common-এ | iOS-এ নেই | `kotlinx.*` বিকল্প |
| iOS-এ background sync নিশ্চিত ভাবা | কাজ হয় না | Offline-first + foreground sync |
| Shared UI-তে iOS idiom উপেক্ষা | iOS user বিরক্ত | Platform-ভিত্তিক ছোট পার্থক্য |
| Public API-তে exception | Swift-এ crash | `@Throws` বা Outcome |
| Flow সরাসরি Swift-এ | ব্যবহার কঠিন | SKIE / wrapper |
| Version না মিলিয়ে Kotlin upgrade | Compose/KSP/library ভাঙে | Compatibility table দেখে একসাথে |

## 🏋️ অনুশীলন

1. **সহজ:** StudyNotes-এর `core/model` ও `mergeNote` একটা `:shared` KMP module-এ সরাও; Android app তা ব্যবহার করুক; `commonTest` চালাও।
2. **মাঝারি:** Retrofit-এর পাশাপাশি Ktor `NoteApi` লেখো, `MockEngine` দিয়ে অধ্যায় ১৬-এর test-গুলো common-এ চালাও।
3. **মাঝারি:** Room KMP দিয়ে DAO common-এ সরাও; in-memory test Android ও iOS simulator দুটোতে।
4. **কঠিন:** iOS app (SwiftUI) বানাও যা shared `NotesViewModel` থেকে list দেখায় (SKIE দিয়ে Flow → AsyncSequence)।
5. **কঠিন:** NotesList screen Compose Multiplatform-এ সরাও; iOS-এ back swipe ও বাংলা font ঠিক আছে কি না দেখো; একটা screen native SwiftUI রেখে দুটো মিশিয়ে দেখো।

```quiz
KMP-তে `commonMain` থেকে camera ব্যবহার করার সবচেয়ে পরিষ্কার উপায় কোনটা?
- commonMain-এ সরাসরি CameraX import
+ commonMain-এ interface (যেমন `suspend fun capturePhoto()`), প্রতিটা platform-এ implementation, DI দিয়ে পাঠানো
- Camera feature বাদ দেওয়া
> Common code শুধু চুক্তি জানে; Android-এ CameraX/Intent, iOS-এ AVFoundation/UIImagePicker দিয়ে implementation।
```

## ✅ Checkpoint (পুরো বইয়ের)

- [ ] একটা সম্পূর্ণ offline-first Android app architecture, test ও release সহ বানাতে পারো
- [ ] প্রতিটা সিদ্ধান্তের (state কোথায়, কোন dispatcher, কোন storage, কোন background API) যুক্তি দিতে পারো
- [ ] KMP source set, `expect/actual`, interface boundary ব্যাখ্যা করতে পারো
- [ ] কী share হবে, কী platform-specific — সীমা টানতে পারো
- [ ] Android-only library-র KMP বিকল্প জানো এবং compatibility যাচাই করতে পারো
- [ ] Compose Multiplatform-এ resource, navigation ও platform idiom সামলাতে পারো
- [ ] ধাপে ধাপে migration পরিকল্পনা ও common/platform test লিখতে পারো

🎉 **অভিনন্দন!** তুমি শূন্য থেকে production-minded Android developer হওয়ার পুরো পথ পেরিয়েছ। এখন নিজের একটা app বানাও, Play Store-এ ছাড়ো, এবং শেখাটা অন্যদের সাথে ভাগ করো।

## 📚 Official references

- [Now in Android (reference app)](https://github.com/android/nowinandroid)
- [Modularization guide](https://developer.android.com/topic/modularization)
- [Kotlin Multiplatform overview](https://kotlinlang.org/docs/multiplatform.html)
- [KMP on Android developers](https://developer.android.com/kotlin/multiplatform)
- [Basics of Kotlin Multiplatform (course)](https://developer.android.com/courses/pathways/kotlin-multiplatform)
- [Expected and actual declarations](https://kotlinlang.org/docs/multiplatform/multiplatform-expect-actual.html)
- [Room for KMP](https://developer.android.com/kotlin/multiplatform/room) · [DataStore for KMP](https://developer.android.com/kotlin/multiplatform/datastore) · [ViewModel for KMP](https://developer.android.com/kotlin/multiplatform/viewmodel)
- [Ktor client](https://ktor.io/docs/client-create-new-application.html)
- [Compose Multiplatform](https://www.jetbrains.com/compose-multiplatform/) · [Resources](https://kotlinlang.org/docs/multiplatform/compose-multiplatform-resources.html) · [Navigation](https://kotlinlang.org/docs/multiplatform/compose-navigation-routing.html)
- [iOS integration / Swift interop](https://kotlinlang.org/docs/native-objc-interop.html) · [SKIE](https://skie.touchlab.co/)
- [KMP library search (klibs.io)](https://klibs.io)
- [KMP compatibility guide](https://kotlinlang.org/docs/multiplatform/multiplatform-compatibility-guide.html)
