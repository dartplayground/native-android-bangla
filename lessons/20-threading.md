# অধ্যায় 20: Threading, dispatcher ও cancellation

## 🎯 শেখার লক্ষ্য

- Main thread, frame/render কাজ ও ANR-এর কারণ বুঝতে
- কাজের ধরন অনুযায়ী `Main`/`IO`/`Default` dispatcher বাছতে
- Blocking I/O ও suspending API আলাদা করতে
- `async/await`, `coroutineScope`, `supervisorScope` দিয়ে structured parallelism করতে
- Cancellation, exception propagation, race condition বুঝে `Mutex`/atomic state ব্যবহার করতে
- `ExecutorService`, `Handler`/`Looper` ও পুরোনো thread API-কে coroutine-এর সাথে জোড়া দিতে
- Dispatcher inject করে virtual-time test লিখতে এবং callback API-কে Flow বানাতে

## 📋 পূর্বশর্ত

- অধ্যায় ৫ (coroutine-এর মানসিক মডেল), ১২ (Flow, `callbackFlow`), ১৫ (Hilt qualifier)

## 💡 মূল ধারণা

### Main thread ও frame

```mermaid
flowchart LR
  F1["Frame 1<br/>12ms ✅"] --> F2["Frame 2<br/>12ms ✅"] --> F3["Frame 3<br/>37ms ❌ ভারী কাজ<br/>২টা frame বাদ = jank"] --> F4["Frame 4<br/>10ms ✅"]
  style F3 fill:#f6d5d2
```

- প্রতি frame-এ main thread-কে: input handle, recomposition, layout, draw record — সব ১৬.৬ms-এ (90/120Hz-এ ১১/৮ms)
- না পারলে frame বাদ — **jank** (ঝাঁকুনি)
- Main thread দীর্ঘ সময় আটকে থাকলে **ANR**: input-এ ৫ সেকেন্ডে সাড়া না দিলে, BroadcastReceiver ১০ সেকেন্ডে শেষ না হলে, ইত্যাদি
- Render thread আলাদা (GPU-তে পাঠায়), কিন্তু তাকে খাওয়ায় main thread

Main thread-এ **কখনো না**: network, disk I/O, বড় JSON parse, image decode, বড় list sort, `Thread.sleep`, `runBlocking`।

StrictMode দিয়ে debug-এ ধরা:

```kotlin
if (BuildConfig.DEBUG) {
    StrictMode.setThreadPolicy(StrictMode.ThreadPolicy.Builder().detectDiskReads().detectDiskWrites().detectNetwork().penaltyLog().build())
}
```

### Dispatcher বাছাই

| Dispatcher | থ্রেড | কাজ |
|---|---|---|
| `Dispatchers.Main` / `Main.immediate` | UI থ্রেড | State update, UI API |
| `Dispatchers.IO` | বড় pool (৬৪ বা core সংখ্যা, যেটা বেশি) | **Blocking** I/O — যেখানে থ্রেড বসে অপেক্ষা করে |
| `Dispatchers.Default` | Core সংখ্যার সমান | **CPU-bound** — parse, sort, compression, diff |
| `IO.limitedParallelism(n)` | IO pool-এর একটা সীমিত view | একটা resource-এ সর্বোচ্চ n টা একসাথে (যেমন একটা পুরোনো SDK) |

`Main.immediate`: ইতিমধ্যে main-এ থাকলে আবার queue না করে সাথে সাথে চালায় — `viewModelScope` এটা ব্যবহার করে।

### Blocking বনাম suspending

```kotlin
// Blocking — থ্রেড আটকে রাখে
fun readConfig(file: File): String = file.readText()

// Suspending — থ্রেড ছেড়ে দেয় (ভেতরে হয় সত্যিকারের non-blocking I/O, নয়তো সঠিক dispatcher-এ সরায়)
suspend fun readConfigSafe(file: File): String = withContext(Dispatchers.IO) { file.readText() }
```

শুধু `suspend` লিখলেই function non-blocking হয় না! `suspend fun x() { Thread.sleep(1000) }` তবুও থ্রেড আটকায়।

**Main-safety নিয়ম:** প্রতিটা public suspend function main thread থেকে নিরাপদে ডাকা যাবে। তাই যে class blocking কাজ করে, সে-ই `withContext` করবে। Room/Retrofit/DataStore এর suspend API আগে থেকেই main-safe — তাদের চারপাশে `withContext(IO)` অপ্রয়োজনীয়।

### Structured parallelism

```kotlin
// সব বা কিছুই না — একটা fail করলে বাকিরা cancel, exception ওপরে
suspend fun loadDashboard(): Dashboard = coroutineScope {
    val notes = async { notesRepo.recent() }
    val stats = async { statsRepo.week() }
    val streak = async { streakRepo.current() }
    Dashboard(notes.await(), stats.await(), streak.await())
}

// প্রত্যেকে স্বাধীন — একটা fail করলে বাকিরা চলে
suspend fun loadDashboardResilient(): Dashboard = supervisorScope {
    val notes = async { notesRepo.recent() }
    val stats = async { runCatchingNonCancel { statsRepo.week() } }   // ঐচ্ছিক অংশ
    Dashboard(notes.await(), stats.await().getOrNull(), null)
}

inline fun <T> runCatchingNonCancel(block: () -> T): Result<T> = try {
    Result.success(block())
} catch (e: CancellationException) { throw e } catch (e: Exception) { Result.failure(e) }
```

```mermaid
flowchart TD
  subgraph CS["coroutineScope"]
    A1[async A] -->|❌ fail| X[সব cancel, exception ওপরে]
    A2[async B] --> X
  end
  subgraph SS["supervisorScope"]
    B1[async A] -->|❌ fail| Y[শুধু A ব্যর্থ — await-এ exception]
    B2[async B] -->|✅| Z[চলতে থাকে]
  end
```

Parallelism সীমিত রাখা (১০০টা ছবি upload, কিন্তু একসাথে সর্বোচ্চ ৪টা):

```kotlin
suspend fun uploadAll(files: List<File>) = coroutineScope {
    val gate = Semaphore(4)
    files.map { f -> async { gate.withPermit { uploader.upload(f) } } }.awaitAll()
}
```

### Cancellation ও exception propagation

- Parent cancel → সব child cancel (নিচের দিকে)
- Child-এর না-ধরা exception → parent cancel → ভাই-বোন cancel (ওপরের দিকে), যদি `SupervisorJob`/`supervisorScope` না থাকে
- `CancellationException` স্বাভাবিক — parent-কে fail করায় না
- `withTimeout` → `TimeoutCancellationException` (CancellationException-এর subclass!) — `withTimeoutOrNull` প্রায়ই নিরাপদ
- Cancel হওয়ার পরও cleanup-এ suspend লাগলে: `withContext(NonCancellable) { db.markAborted() }`

```kotlin
val handler = CoroutineExceptionHandler { _, e -> crashReporter.log(e) }   // শুধু root launch-এ কাজ করে
appScope.launch(handler) { ... }
```

### Race condition

```kotlin
class Counter {
    private var count = 0
    suspend fun incrementMany() = coroutineScope {
        repeat(1000) { launch(Dispatchers.Default) { count++ } }   // ❌ count++ = read + add + write — atomic না
    }
}
// ফল ১০০০ না হয়ে ৯৮৭, ৯৯৪...
```

সমাধানগুলো:

```kotlin
// ১. Mutex — suspend-friendly lock (থ্রেড block করে না)
private val mutex = Mutex()
private var cache: Map<Long, Note> = emptyMap()

suspend fun refreshCache() = mutex.withLock {
    if (cache.isNotEmpty()) return@withLock          // অন্য কেউ ইতিমধ্যে করেছে
    cache = api.fetchAll().associateBy { it.id.value }
}

// ২. Atomic — সরল সংখ্যা/reference
private val count = AtomicInteger(0)
count.incrementAndGet()

// ৩. MutableStateFlow.update — CAS loop
_state.update { it.copy(count = it.count + 1) }

// ৪. Confinement — সব লেখা একটা থ্রেডে
private val single = Dispatchers.Default.limitedParallelism(1)
suspend fun add(n: Note) = withContext(single) { list += n }
```

| পরিস্থিতি | উপায় |
|---|---|
| একটা সংখ্যা/flag | `AtomicInteger`/`AtomicBoolean` |
| Immutable state object | `MutableStateFlow.update {}` |
| একাধিক ধাপের critical section, ভেতরে suspend | `Mutex.withLock` |
| Java `synchronized` | ভেতরে suspend থাকলে **না** — থ্রেড আটকায়, deadlock ঝুঁকি |

### পুরোনো thread API ও interop

```kotlin
// Java Executor → coroutine dispatcher
val legacyExecutor: ExecutorService = Executors.newFixedThreadPool(2)
val legacyDispatcher = legacyExecutor.asCoroutineDispatcher()
withContext(legacyDispatcher) { legacySdk.doBlocking() }
// কাজ শেষে legacyExecutor.shutdown()

// Handler/Looper — Android-এর message queue
val mainHandler = Handler(Looper.getMainLooper())
mainHandler.post { /* main-এ */ }
val handlerDispatcher = mainHandler.asCoroutineDispatcher()

// HandlerThread — নিজস্ব looper-ওয়ালা থ্রেড (Camera2/sensor-এর পুরোনো API চায়)
val ht = HandlerThread("sensor").apply { start() }
val sensorHandler = Handler(ht.looper)
// শেষে ht.quitSafely()

// Callback (একবার) → suspend
suspend fun FusedLocationProviderClient.awaitLastLocation(): Location? =
    suspendCancellableCoroutine { cont ->
        lastLocation
            .addOnSuccessListener { cont.resume(it) }
            .addOnFailureListener { cont.resumeWithException(it) }
        cont.invokeOnCancellation { /* সম্ভব হলে অনুরোধ বাতিল */ }
    }

// Callback (বহুবার) → Flow
fun SensorManager.accelerometerFlow(): Flow<FloatArray> = callbackFlow {
    val sensor = getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: run { close(); return@callbackFlow }
    val listener = object : SensorEventListener {
        override fun onSensorChanged(e: SensorEvent) { trySend(e.values.copyOf()) }
        override fun onAccuracyChanged(s: Sensor?, a: Int) = Unit
    }
    registerListener(listener, sensor, SensorManager.SENSOR_DELAY_UI)
    awaitClose { unregisterListener(listener) }
}.conflate()                                       // ধীর collector সর্বশেষটাই পাক
```

| পুরোনো | আধুনিক বিকল্প |
|---|---|
| `AsyncTask` | **Removed/deprecated** — coroutine |
| `new Thread {}` | coroutine + dispatcher |
| `Handler.postDelayed` | `delay` |
| RxJava | Flow (interop: `kotlinx-coroutines-rx3`) |
| `Executor` | বাইরের library চাইলে রাখো, `asCoroutineDispatcher()` |

## ❓ কেন এত সতর্কতা

- Jank ও ANR = খারাপ review, Play Console-এর **Android vitals** খারাপ হলে Play visibility কমে
- Race condition = মাঝে মাঝে ঘটা, reproduce কঠিন bug
- Dispatcher inject না করলে test ধীর ও flaky

## ⚖️ কখন কোনটা

| প্রয়োজন | ব্যবহার | এড়াও |
|---|---|---|
| Room/Retrofit call | সরাসরি suspend call | অতিরিক্ত `withContext(IO)` |
| File, পুরোনো blocking SDK | `withContext(io)` | Main-এ |
| বড় JSON/list processing | `withContext(default)` | IO-তে (pool নষ্ট) |
| একাধিক স্বাধীন কাজ, সব দরকার | `coroutineScope` + `async` | Sequential await |
| ঐচ্ছিক অংশ fail করলেও চলবে | `supervisorScope` | `GlobalScope` |
| Shared mutable state | `StateFlow.update`/`Mutex`/atomic | `synchronized` + suspend |
| App screen ছাড়ার পরও চলবে, কিন্তু process-এর মধ্যে | inject করা `@ApplicationScope` | `GlobalScope` |
| App বন্ধ হলেও হতেই হবে | WorkManager | coroutine |

## 🛠️ ধাপে ধাপে উদাহরণ: Dispatcher inject ও test

### ধাপ ১: Inject

```kotlin
// অধ্যায় ১৫-এর qualifier
class NoteStatsCalculator @Inject constructor(
    @DefaultDispatcher private val default: CoroutineDispatcher,
) {
    suspend fun weeklySummary(notes: List<Note>): WeeklySummary = withContext(default) {
        val byDay = notes.groupBy { it.updatedAt.atZone(ZoneId.systemDefault()).dayOfWeek }
        WeeklySummary(
            perDay = DayOfWeek.entries.associateWith { byDay[it].orEmpty().size },
            longest = notes.maxByOrNull { it.body.length }?.title,
        )
    }
}

class AttachmentStore @Inject constructor(
    @ApplicationContext private val context: Context,
    @IoDispatcher private val io: CoroutineDispatcher,
) {
    suspend fun read(name: String): ByteArray = withContext(io) { File(context.filesDir, name).readBytes() }
}
```

### ধাপ ২: ViewModel-এ parallel load

```kotlin
@HiltViewModel
class DashboardViewModel @Inject constructor(
    private val notes: NoteRepository,
    private val stats: NoteStatsCalculator,
    private val streaks: StreakRepository,
) : ViewModel() {
    private val _state = MutableStateFlow<DashboardState>(DashboardState.Loading)
    val state = _state.asStateFlow()
    private var loadJob: Job? = null

    fun load() {
        loadJob?.cancel()                                  // পুরোনো load চললে বাতিল — race এড়াতে
        loadJob = viewModelScope.launch {
            _state.value = DashboardState.Loading
            _state.value = try {
                supervisorScope {
                    val all = async { notes.observeNotes().first() }
                    val streak = async { runCatchingNonCancel { streaks.current() } }
                    val summary = stats.weeklySummary(all.await())
                    DashboardState.Ready(summary, streak.await().getOrNull())
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                DashboardState.Error("ড্যাশবোর্ড লোড হয়নি")
            }
        }
    }
}
```

### ধাপ ৩: Test — virtual time, deterministic

```kotlin
class DashboardViewModelTest {
    @get:Rule val main = MainDispatcherRule(StandardTestDispatcher())   // অধ্যায় ১২-এর rule

    @Test fun `streak fail করলেও dashboard আসে`() = runTest {
        val testDispatcher = StandardTestDispatcher(testScheduler)
        val vm = DashboardViewModel(
            notes = FakeNoteRepository(listOf(note("A"), note("B"))),
            stats = NoteStatsCalculator(testDispatcher),               // inject — virtual time-এ চলে
            streaks = object : StreakRepository {
                override suspend fun current(): Int { delay(5_000); throw IOException() }
            },
        )
        vm.load()
        assertEquals(DashboardState.Loading, vm.state.value)
        advanceUntilIdle()                                             // ৫ সেকেন্ড "পেরিয়ে যায়" তাৎক্ষণিক
        val ready = vm.state.value as DashboardState.Ready
        assertNull(ready.streak)
    }

    @Test fun `দ্বিতীয় load আগেরটা বাতিল করে`() = runTest {
        var calls = 0
        val vm = DashboardViewModel(FakeNoteRepository(), NoteStatsCalculator(StandardTestDispatcher(testScheduler)),
            object : StreakRepository { override suspend fun current(): Int { calls++; delay(1_000); return calls } })
        vm.load(); advanceTimeBy(500)
        vm.load(); advanceUntilIdle()
        assertEquals(2, (vm.state.value as DashboardState.Ready).streak)   // শুধু দ্বিতীয়টার ফল
    }
}
```

`Dispatchers.IO` hard-code করলে test-এ সেটা সত্যিকারের থ্রেডে চলত — `advanceUntilIdle()` তাকে অপেক্ষা করত না, test flaky হতো।

| Test dispatcher | আচরণ |
|---|---|
| `StandardTestDispatcher` | কাজ queue-তে; `advanceUntilIdle`/`runCurrent` চালালে তবে — ক্রম নিয়ন্ত্রণ |
| `UnconfinedTestDispatcher` | সাথে সাথে চালায় — collector-এর জন্য সুবিধাজনক |

একই `testScheduler` সবাই ভাগ করলে virtual time এক থাকে।

## 🔍 Code walkthrough

- `loadJob?.cancel()` — দ্রুত দুইবার refresh চাপলে পুরোনো ফল নতুনটাকে overwrite করতে পারত (race)। এখন শুধু শেষটা।
- `supervisorScope` — streak ঐচ্ছিক; তার failure বাকি dashboard নষ্ট করে না।
- `stats.weeklySummary` injected Default dispatcher-এ — test-এ virtual।
- `catch (e: CancellationException) { throw e }` — নতুন load পুরোনোটা cancel করলে Error state দেখানো যাবে না।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| `suspend` লিখে ভাবা non-blocking | Main-এ jank | `withContext` / আসল async API |
| CPU কাজ `IO`-তে | Pool ভরে, I/O দেরি | `Default` |
| Dispatcher hard-code | Flaky, ধীর test | Inject |
| `synchronized` এর ভেতরে suspend | Compile error/deadlock | `Mutex` |
| `count++` বহু coroutine থেকে | ভুল গণনা | Atomic/`update` |
| `withTimeout` exception ধরতে `catch (e: Exception)` | Cancel-এর সাথে গুলিয়ে যায় | `withTimeoutOrNull` |
| `CoroutineExceptionHandler` child-এ | কাজ করে না | Root scope/launch-এ |
| HandlerThread/Executor বন্ধ না করা | Thread leak | `quitSafely()`/`shutdown()` |
| Parallel upload সীমাহীন | OOM, server throttle | `Semaphore` |

## 🏋️ অনুশীলন

1. **সহজ:** Debug build-এ StrictMode চালু করো; অধ্যায় ১৯-এর SharedPreferences কোড main-এ চালিয়ে log দেখো।
2. **মাঝারি:** Race-যুক্ত `Counter` বানিয়ে ১০০০ বার চালাও, ফল লিখো; তারপর তিনভাবে ঠিক করো (Atomic, Mutex, `limitedParallelism(1)`)।
3. **মাঝারি:** Accelerometer flow বানিয়ে Compose-এ `collectAsStateWithLifecycle` দিয়ে দেখাও; app background-এ গেলে listener বন্ধ হচ্ছে কি না log-এ দেখো।
4. **কঠিন:** একটা callback-ভিত্তিক `LegacyDownloader.download(url, onProgress, onDone, onError)` কে `Flow<DownloadState>` বানাও, cancel হলে download বাতিল হয়। Test লেখো।
5. **কঠিন:** Android Studio **Profiler → CPU** দিয়ে main thread-এ ভারী sort চালিয়ে jank দেখো, তারপর `Default`-এ সরিয়ে তুলনা করো।

```quiz
বড় JSON parse করার জন্য সঠিক dispatcher কোনটা?
- Dispatchers.IO
+ Dispatchers.Default
- Dispatchers.Main
> JSON parse হলো CPU-bound কাজ। IO pool blocking অপেক্ষার জন্য; CPU কাজ সেখানে দিলে core-এর চেয়ে বেশি থ্রেড প্রতিযোগিতা করে।
```

## ✅ Checkpoint

- [ ] Jank ও ANR-এর কারণ ও পার্থক্য বলতে পারো
- [ ] Blocking বনাম suspending চিনে main-safe function লিখতে পারো
- [ ] `coroutineScope` বনাম `supervisorScope` বাছতে পারো
- [ ] Race condition চিনে চারটা উপায়ে ঠিক করতে পারো
- [ ] Executor/Handler/callback API-কে coroutine/Flow-তে আনতে পারো
- [ ] Dispatcher inject করে virtual-time test লিখতে পারো

## 📚 Official references

- [Coroutines best practices (inject dispatchers)](https://developer.android.com/kotlin/coroutines/coroutines-best-practices)
- [Improve app performance with Kotlin coroutines](https://developer.android.com/kotlin/coroutines/coroutines-adv)
- [Shared mutable state and concurrency](https://kotlinlang.org/docs/shared-mutable-state-and-concurrency.html)
- [Coroutine context and dispatchers](https://kotlinlang.org/docs/coroutine-context-and-dispatchers.html)
- [ANRs](https://developer.android.com/topic/performance/vitals/anr)
- [Slow rendering (jank)](https://developer.android.com/topic/performance/vitals/render)
- [StrictMode](https://developer.android.com/reference/android/os/StrictMode)
- [Testing coroutines](https://developer.android.com/kotlin/coroutines/test)
