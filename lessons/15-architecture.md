# অধ্যায় 15: ViewModel, repository ও Hilt

## 🎯 শেখার লক্ষ্য

- UI layer, data layer ও optional domain layer আলাদা করতে
- ViewModel-এর দায়িত্ব, lifecycle ও সীমা বুঝতে
- Repository, data source, source of truth ও error mapping ডিজাইন করতে
- Use case কখন দরকার, কখন অতিরিক্ত — বিচার করতে
- Dagger Hilt setup করে constructor injection, `@Binds`, `@Provides`, qualifier, scope ব্যবহার করতে
- Hilt ViewModel, Worker injection এবং test-এ dependency বদলাতে
- LiveData চিনতে, legacy interop করতে ও Flow-তে migrate করতে

## 📋 পূর্বশর্ত

- অধ্যায় ৩ (interface, fake), ১২ (StateFlow, stateIn), ১৩ (SavedStateHandle)
- Dependency: Hilt (`com.google.dagger:hilt-android`, `hilt-compiler` via **KSP**), `androidx.hilt:hilt-navigation-compose` (বা নতুন `hilt-lifecycle-viewmodel-compose`), lifecycle-viewmodel-compose। [Hilt releases](https://github.com/google/dagger/releases) ও [AndroidX Hilt releases](https://developer.android.com/jetpack/androidx/releases/hilt) যাচাই করো।

## 💡 মূল ধারণা

### Layer

```mermaid
flowchart TB
  subgraph UI["UI layer"]
    C[Composable screen] <--> VM[ViewModel<br/>UI state holder]
  end
  subgraph DOM["Domain layer (ঐচ্ছিক)"]
    UC[Use case]
  end
  subgraph DATA["Data layer"]
    R[Repository] --> L[(Local data source<br/>Room)]
    R --> N[(Remote data source<br/>Retrofit)]
  end
  VM --> UC --> R
  VM -.সরাসরিও চলে.-> R
```

নির্ভরতা **একদিকে**: UI → domain → data। Data layer UI সম্পর্কে কিছু জানে না।

| Layer | দায়িত্ব | জানে না |
|---|---|---|
| UI | দেখানো, user event নেওয়া, UI state বানানো | Data কোথা থেকে আসে |
| Domain | একাধিক repository মিলিয়ে reusable business rule | UI, Android framework |
| Data | Data আনা, রাখা, sync, cache, error mapping; **source of truth** | কোন screen ব্যবহার করছে |

### ViewModel

- **কাজ:** screen-এর UI state তৈরি ও ধরে রাখা, event handle করা, business logic ডাকা
- **Lifecycle:** Configuration change-এ টেকে; screen (navigation back stack entry বা Activity) **চিরতরে** চলে গেলে `onCleared()` ও `viewModelScope` cancel
- **সীমা:**
  - Process death-এ মরে যায় → ছোট input `SavedStateHandle`-এ
  - `Context`, `View`, `Activity`, `NavController`, composable-এর কোনো reference রাখবে **না** (leak)। Application context লাগলে inject করা repository-র ভেতরে রাখো।
  - App বন্ধ হলেও কাজ চালাতে হবে? → ViewModel না, WorkManager।

```kotlin
class NotesViewModel(
    private val repository: NoteRepository,
    private val savedStateHandle: SavedStateHandle,
) : ViewModel() {

    val query: StateFlow<String> = savedStateHandle.getStateFlow("query", "")

    val uiState: StateFlow<NotesUiState> = combine(repository.observeNotes(), query) { notes, q ->
        val filtered = if (q.isBlank()) notes else notes.filter { it.title.contains(q, ignoreCase = true) }
        if (filtered.isEmpty()) NotesUiState.Empty else NotesUiState.Content(filtered)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NotesUiState.Loading)

    fun onQueryChange(q: String) { savedStateHandle["query"] = q }   // process death-এও টেকে

    fun onPinToggle(id: NoteId) {
        viewModelScope.launch { repository.togglePin(id) }
    }
}
```

### Repository

- App-এর বাকি অংশের জন্য **একমাত্র দরজা** কোনো data type-এ (`NoteRepository`)
- এক বা একাধিক **data source** লুকিয়ে রাখে
- **Source of truth** ঠিক করে: offline-first-এ local DB (অধ্যায় ১৮)
- **Error mapping:** `HttpException`, `IOException`, `SQLiteException` → domain error (`AppError`) — UI কখনো Retrofit/Room exception দেখবে না
- Main-safe suspend function ও Flow দেয়

```kotlin
interface NoteRepository {
    fun observeNotes(): Flow<List<Note>>
    fun observeNote(id: NoteId): Flow<Note?>
    suspend fun save(draft: NoteDraft): Outcome<NoteId>
    suspend fun togglePin(id: NoteId)
    suspend fun refresh(): Outcome<Unit>
}
```

### Use case — কখন

```kotlin
class GetStudyDashboardUseCase @Inject constructor(
    private val notes: NoteRepository,
    private val sessions: SessionRepository,
    private val clock: Clock,
) {
    operator fun invoke(): Flow<Dashboard> = combine(notes.observeNotes(), sessions.observeToday()) { n, s ->
        Dashboard(totalNotes = n.size, minutesToday = s.sumOf { it.minutes }, streak = computeStreak(s, clock))
    }
}
```

| Use case লেখো যখন | লিখো না যখন |
|---|---|
| একাধিক repository মেলাতে হয় | শুধু `repository.observeNotes()` ফরোয়ার্ড করবে |
| একই logic কয়েকটা ViewModel-এ লাগে | একটা ViewModel-ই ব্যবহার করে, logic ছোট |
| জটিল business rule আলাদা test করতে চাও | "Clean architecture-এ আছে বলে" |

> Pass-through use case (`GetNotesUseCase` যে শুধু repository ডাকে) মানে অতিরিক্ত ফাইল, অতিরিক্ত indirection, কোনো লাভ নেই।

### Dependency injection — কেন

DI ছাড়া:

```kotlin
class NotesViewModel : ViewModel() {
    private val repo = OfflineFirstNoteRepository(            // ViewModel জানে কীভাবে বানাতে হয়
        NoteDatabase.getInstance(???).noteDao(),              // Context কোথায় পাব?
        Retrofit.Builder()...build().create(NoteApi::class.java),
    )
}
```

সমস্যা: test-এ fake বসানো অসম্ভব, প্রতিটা class নিজের dependency তৈরি করে, singleton নিয়ন্ত্রণ নেই।

DI-তে: class **বলে কী লাগবে** (constructor parameter), কেউ একজন (Hilt) **বানিয়ে দেয়**।

### Hilt setup

```kotlin
// root build.gradle.kts
plugins {
    alias(libs.plugins.hilt) apply false
    alias(libs.plugins.ksp) apply false
}
// app/build.gradle.kts
plugins {
    alias(libs.plugins.hilt)
    alias(libs.plugins.ksp)
}
dependencies {
    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
    implementation(libs.androidx.hilt.navigation.compose)  // hiltViewModel()
    implementation(libs.androidx.hilt.work)                // Worker injection
    ksp(libs.androidx.hilt.compiler)
    testImplementation(libs.hilt.android.testing)
    androidTestImplementation(libs.hilt.android.testing)
    kspAndroidTest(libs.hilt.compiler)
}
```

```kotlin
@HiltAndroidApp                         // Hilt-এর root container তৈরি
class StudyNotesApp : Application()
```

```xml
<application android:name=".StudyNotesApp" ...>
```

```kotlin
@AndroidEntryPoint                      // এই Activity-তে inject করা যাবে
class MainActivity : ComponentActivity() { ... }
```

### Constructor injection

```kotlin
class OfflineFirstNoteRepository @Inject constructor(
    private val dao: NoteDao,
    private val api: NoteApi,
    @IoDispatcher private val io: CoroutineDispatcher,
) : NoteRepository { ... }
```

`@Inject constructor` — Hilt জানে কীভাবে বানাতে হয়।

### `@Binds` — interface → implementation

```kotlin
@Module
@InstallIn(SingletonComponent::class)
abstract class DataModule {
    @Binds
    @Singleton
    abstract fun bindNoteRepository(impl: OfflineFirstNoteRepository): NoteRepository
}
```

### `@Provides` — যে class তুমি বানাওনি (builder লাগে)

```kotlin
@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {
    @Provides
    @Singleton
    fun provideDatabase(@ApplicationContext context: Context): NoteDatabase =
        Room.databaseBuilder(context, NoteDatabase::class.java, "notes.db")
            .addMigrations(MIGRATION_1_2)
            .build()

    @Provides
    fun provideNoteDao(db: NoteDatabase): NoteDao = db.noteDao()
}
```

### Qualifier — একই type, ভিন্ন জিনিস

```kotlin
@Qualifier @Retention(AnnotationRetention.BINARY) annotation class IoDispatcher
@Qualifier @Retention(AnnotationRetention.BINARY) annotation class DefaultDispatcher
@Qualifier @Retention(AnnotationRetention.BINARY) annotation class ApplicationScope

@Module
@InstallIn(SingletonComponent::class)
object CoroutinesModule {
    @Provides @IoDispatcher fun io(): CoroutineDispatcher = Dispatchers.IO
    @Provides @DefaultDispatcher fun default(): CoroutineDispatcher = Dispatchers.Default

    @Provides @Singleton @ApplicationScope
    fun appScope(@DefaultDispatcher d: CoroutineDispatcher): CoroutineScope = CoroutineScope(SupervisorJob() + d)
}
```

### Scope ও component

| Component | Scope annotation | কতদিন বাঁচে |
|---|---|---|
| `SingletonComponent` | `@Singleton` | পুরো app process |
| `ActivityRetainedComponent` | `@ActivityRetainedScoped` | Activity (configuration change পার হয়ে) |
| `ViewModelComponent` | `@ViewModelScoped` | একটা ViewModel |
| `ActivityComponent` | `@ActivityScoped` | একটা Activity instance |

**Scope মানে "এই component-এ একটাই instance"।** Scope না দিলে প্রতিবার নতুন instance — যেটা প্রায়ই ঠিক এবং সস্তা। Scope দাও শুধু যখন shared state বা ভারী তৈরি (Database, OkHttpClient, Retrofit)।

### Hilt ViewModel

```kotlin
@HiltViewModel
class NotesViewModel @Inject constructor(
    private val repository: NoteRepository,
    private val savedStateHandle: SavedStateHandle,   // Hilt নিজে দেয়, route argument সহ
) : ViewModel() { ... }

@Composable
fun NotesRoute(onNoteClick: (NoteId) -> Unit, viewModel: NotesViewModel = hiltViewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    NotesScreen(state, onNoteClick, viewModel::onPinToggle)
}
```

`hiltViewModel()` NavHost-এর ভেতরে ডাকলে ViewModel ওই **back stack entry**-তে scoped — screen pop হলে clear।

Nested graph-এ shared ViewModel:

```kotlin
composable<CheckoutStep2> { entry ->
    val parent = remember(entry) { navController.getBackStackEntry(CheckoutGraph) }
    val shared: CheckoutViewModel = hiltViewModel(parent)
}
```

Runtime argument দরকার হলে (SavedStateHandle-এর বাইরে): **assisted injection** — `@HiltViewModel(assistedFactory = ...)` + `@AssistedInject`।

### Worker injection

```kotlin
@HiltWorker
class SyncWorker @AssistedInject constructor(
    @Assisted context: Context,
    @Assisted params: WorkerParameters,
    private val repository: NoteRepository,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = when (repository.refresh()) {
        is Outcome.Success -> Result.success()
        is Outcome.Failure -> Result.retry()
    }
}

@HiltAndroidApp
class StudyNotesApp : Application(), Configuration.Provider {
    @Inject lateinit var workerFactory: HiltWorkerFactory
    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder().setWorkerFactory(workerFactory).build()
}
```

Manifest-এ default WorkManager initializer সরাতে হয় (অধ্যায় ২১-এ সম্পূর্ণ)।

### Test-এ dependency বদলানো

**Unit test (ViewModel):** Hilt লাগবেই না — constructor-এ fake দাও:

```kotlin
@Test fun `query filter করে`() = runTest {
    val repo = FakeNoteRepository(listOf(note("Kotlin"), note("Compose")))
    val vm = NotesViewModel(repo, SavedStateHandle())
    backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.uiState.collect {} }
    vm.onQueryChange("kot")
    assertEquals(listOf("Kotlin"), (vm.uiState.value as NotesUiState.Content).notes.map { it.title })
}
```

**Instrumented test (পুরো app, Hilt সহ):**

```kotlin
@TestInstallIn(components = [SingletonComponent::class], replaces = [DataModule::class])
@Module
abstract class FakeDataModule {
    @Binds @Singleton abstract fun bind(fake: FakeNoteRepository): NoteRepository
}

@HiltAndroidTest
class NotesScreenTest {
    @get:Rule(order = 0) val hilt = HiltAndroidRule(this)
    @get:Rule(order = 1) val compose = createAndroidComposeRule<MainActivity>()
    @Inject lateinit var repo: FakeNoteRepository

    @Before fun setUp() = hilt.inject()

    @Test fun showsNotesFromRepository() {
        repo.emit(listOf(note("Kotlin")))
        compose.onNodeWithText("Kotlin").assertIsDisplayed()
    }
}
```

`HiltTestRunner` (custom `AndroidJUnitRunner` যেটা `HiltTestApplication` দেয়) `testInstrumentationRunner`-এ সেট করতে হয়।

### LiveData — legacy ও migration

LiveData lifecycle-aware observable — Flow আসার আগে ViewModel → UI-র standard ছিল।

| | LiveData | StateFlow |
|---|---|---|
| Initial value | ঐচ্ছিক (null হতে পারে) | বাধ্যতামূলক |
| Operator | সীমিত (`map`, `switchMap`) | Flow-এর সব |
| Thread | `setValue` শুধু main; `postValue` conflate করে | যেকোনো থ্রেড, `update` atomic |
| Lifecycle-aware | নিজে থেকেই | `collectAsStateWithLifecycle`/`repeatOnLifecycle` দিয়ে |
| Kotlin-only/KMP | Android-only | Multiplatform |

পুরোনো code-এর সাথে interop:

```kotlin
val legacy: LiveData<List<Note>> = repository.observeNotes().asLiveData()   // Flow → LiveData
val flow: Flow<User> = legacyUserLiveData.asFlow()                          // LiveData → Flow

@Composable fun Old(vm: LegacyViewModel) {
    val notes by vm.notes.observeAsState(emptyList())                        // runtime-livedata
}
```

Migration ধাপ: (১) Repository/DAO Flow দিক → (২) ViewModel-এ `MutableLiveData` → `MutableStateFlow`, `Transformations.map` → Flow `map`, শেষে `stateIn` → (৩) UI-তে `observeAsState` → `collectAsStateWithLifecycle` → (৪) test-এ `InstantTaskExecutorRule` বাদ, `runTest` + Turbine।

## ❓ কেন এই architecture

- Layer আলাদা = প্রতিটা অংশ আলাদা test, আলাদা বদলানো যায়
- Repository = UI-কে network/DB-এর জটিলতা থেকে বাঁচায়, error এক ভাষায়
- Hilt = boilerplate ছাড়া DI, Android lifecycle-এর সাথে মেলানো scope, test-এ সহজ বদল

## ⚖️ কখন করব / কখন না

| করো | কোরো না |
|---|---|
| প্রতি screen-এ একটা ViewModel | প্রতিটা ছোট composable-এ ViewModel |
| Repository interface (fake-এর জন্য) | একটাই implementation, test-ও নেই, এমন জায়গায় interface-এর পাহাড় |
| Use case যখন সত্যিই reuse/combine | Pass-through use case |
| `@Singleton` ভারী/shared জিনিসে | সব কিছুতে scope |
| ViewModel unit test-এ constructor-এ fake | Unit test-এ Hilt চালানো |

## 🔍 Code walkthrough: পুরো wiring

```mermaid
flowchart LR
  APP["@HiltAndroidApp<br/>StudyNotesApp"] --> SC[SingletonComponent]
  SC --> DB[(NoteDatabase @Singleton)]
  SC --> API[NoteApi @Singleton]
  SC --> REPO["NoteRepository ← @Binds<br/>OfflineFirstNoteRepository"]
  REPO --> DB
  REPO --> API
  ACT["@AndroidEntryPoint<br/>MainActivity"] --> NAV[NavHost]
  NAV --> E1[Back stack entry: NotesList]
  E1 --> VM["@HiltViewModel NotesViewModel"]
  VM --> REPO
```

- `NoteRepository` চাইলে Hilt `@Binds` দেখে `OfflineFirstNoteRepository` বানায়, তার জন্য `NoteDao` (`@Provides`), `NoteApi`, `@IoDispatcher` খুঁজে দেয়।
- `@Singleton` — পুরো app-এ একটাই repository, তাই সব screen একই data দেখে।
- `hiltViewModel()` — back stack entry-র সাথে বাঁধা; `SavedStateHandle`-এ route argument থাকে।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| ViewModel-এ Activity/Context রাখা | Memory leak | Application context repository-তে, বা প্রয়োজন UI-তে |
| ViewModel-এ `NavController` | Leak, test কঠিন | Event/lambda দিয়ে navigation UI-তে |
| `@AndroidEntryPoint` ভুলে যাওয়া | "Hilt ViewModel cannot be created" crash | Activity-তে annotation |
| Application class manifest-এ নেই | `@HiltAndroidApp` কাজ করে না | `android:name=".StudyNotesApp"` |
| একই type-এর দুই `@Provides` qualifier ছাড়া | "bound multiple times" compile error | Qualifier |
| Unscoped Database | প্রতিবার নতুন DB instance, lock সমস্যা | `@Singleton` |
| UI-তে `HttpException` handle | Layer ভাঙা | Repository-তে mapping |
| ViewModel `init {}`-এ সব load, collect `Eagerly` | Background-এও চলে, test কঠিন | `stateIn(WhileSubscribed)` |
| KAPT ব্যবহার | ধীর build | KSP |

## 🏋️ অনুশীলন

1. **সহজ:** `InMemoryNoteRepository` (অধ্যায় ৩) কে `Flow` দেওয়ার মতো বদলাও (`MutableStateFlow<List<Note>>`), এবং `@Binds` দিয়ে Hilt-এ লাগাও।
2. **মাঝারি:** `NotesViewModel`-এর জন্য তিনটা unit test: Loading → Content, Empty, query filter process death-এর পর (`SavedStateHandle(mapOf("query" to "kot"))`)।
3. **মাঝারি:** `Clock` interface বানিয়ে inject করো; test-এ নির্দিষ্ট সময় দেওয়া `FakeClock`।
4. **কঠিন:** `@TestInstallIn` দিয়ে `FakeNoteRepository` বসিয়ে একটা Hilt instrumented test লেখো।
5. **কঠিন:** একটা পুরোনো LiveData-ভিত্তিক ViewModel (নিজে লেখো) ধাপে ধাপে StateFlow-তে migrate করো, প্রতিটা ধাপে test সবুজ রেখে।

```quiz
ViewModel-এ Activity-র reference রাখলে কী হয়?
- কিছু না, ViewModel Activity-র সাথে মরে
+ Rotation-এ পুরোনো Activity leak হয়, কারণ ViewModel Activity-র চেয়ে বেশি বাঁচে
- Compile error
> ViewModel configuration change পার হয়ে বাঁচে; পুরোনো Activity-র reference রাখলে সেটা garbage collect হতে পারে না।
```

## ✅ Checkpoint

- [ ] তিন layer ও তাদের নির্ভরতার দিক আঁকতে পারো
- [ ] ViewModel-এ কী রাখবে, কী রাখবে না — বলতে পারো
- [ ] Repository-তে error mapping ও source of truth ব্যাখ্যা করতে পারো
- [ ] Use case-এর প্রয়োজন বিচার করতে পারো
- [ ] Hilt-এ `@Inject`, `@Binds`, `@Provides`, qualifier, scope ব্যবহার করতে পারো
- [ ] ViewModel unit test ও Hilt instrumented test লিখতে পারো
- [ ] LiveData → Flow migration-এর ধাপ জানো

## 📚 Official references

- [Guide to app architecture](https://developer.android.com/topic/architecture)
- [UI layer](https://developer.android.com/topic/architecture/ui-layer) · [Data layer](https://developer.android.com/topic/architecture/data-layer) · [Domain layer](https://developer.android.com/topic/architecture/domain-layer)
- [ViewModel overview](https://developer.android.com/topic/libraries/architecture/viewmodel)
- [Dependency injection with Hilt](https://developer.android.com/training/dependency-injection/hilt-android)
- [Hilt and Jetpack integrations](https://developer.android.com/training/dependency-injection/hilt-jetpack)
- [Hilt testing guide](https://developer.android.com/training/dependency-injection/hilt-testing)
- [LiveData overview](https://developer.android.com/topic/libraries/architecture/livedata)
- [Now in Android sample app](https://github.com/android/nowinandroid)
