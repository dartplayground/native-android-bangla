# অধ্যায় 5: Coroutine-এর মানসিক মডেল

## 🎯 শেখার লক্ষ্য

- `suspend` function কী ও কেন "থামে কিন্তু block করে না" বুঝতে
- Coroutine, `CoroutineScope`, `Job`, `launch`, `async` ব্যবহার করতে
- **Structured concurrency** — parent-child lifetime ব্যাখ্যা করতে
- Dispatcher (`Main`, `IO`, `Default`) ও execution context বুঝতে
- Cancellation ও exception কীভাবে ছড়ায় বুঝতে
- `GlobalScope`, UI-তে `runBlocking` ও `Thread.sleep` কেন বিপজ্জনক বলতে

## 📋 পূর্বশর্ত

- অধ্যায় ২ (lambda), অধ্যায় ৪ (Result model)
- Dependency: `org.jetbrains.kotlinx:kotlinx-coroutines-android` (Android-এ `lifecycle`/`activity-compose` সাথে প্রায়ই চলে আসে); test-এর জন্য `kotlinx-coroutines-test`। Version: [kotlinx.coroutines releases](https://github.com/Kotlin/kotlinx.coroutines/releases) দেখে latest stable।

## 💡 মূল ধারণা

### সমস্যা: Main thread

Android-এ UI আঁকা ও touch handle করা হয় একটা থ্রেডে — **main thread**। ৬০Hz screen-এ প্রতি frame-এর জন্য ~১৬ms। Network call ২ সেকেন্ড নিলে আর main thread-এ সেটা অপেক্ষা করলে UI জমে যায়; ৫ সেকেন্ড হলে **ANR** (App Not Responding) dialog।

### Coroutine = থামানো যায় এমন কাজ

Coroutine একটা হালকা কাজের একক। `suspend` function তার মাঝখানে **থেমে (suspend)** থ্রেড ছেড়ে দিতে পারে, পরে ফল এলে আবার সেখান থেকে শুরু হয়।

```kotlin
suspend fun loadNotes(): List<String> {
    delay(1000)            // ১ সেকেন্ড থামো — কিন্তু থ্রেড block করো না
    return listOf("Kotlin", "Compose")
}
```

রান্নাঘরের উপমা: একজন রাঁধুনি (থ্রেড) ভাত চুলায় দিয়ে (suspend) অপেক্ষা না করে সবজি কাটতে চলে যায় (অন্য coroutine)। ভাত হলে ফিরে আসে (resume)। `Thread.sleep` মানে রাঁধুনি চুলার সামনে দাঁড়িয়ে থাকে — অন্য কিছু হয় না।

```mermaid
sequenceDiagram
  participant M as Main thread
  participant C1 as Coroutine A
  participant C2 as Coroutine B
  M->>C1: চালাও
  C1->>C1: delay(1000) — suspend
  C1-->>M: থ্রেড ছেড়ে দিলাম
  M->>C2: চালাও (UI frame, click…)
  C2-->>M: শেষ
  Note over M: ১ সেকেন্ড পর
  M->>C1: resume — পরের লাইন থেকে
```

> **Coroutine থ্রেড নয়।** হাজারটা coroutine কয়েকটা থ্রেডেই চলতে পারে। Coroutine কোন থ্রেডে চলবে সেটা ঠিক করে **dispatcher**।

### Coroutine শুরু করা: scope, `launch`, `async`

`suspend` function কেবল অন্য `suspend` function বা coroutine-এর ভেতর থেকে ডাকা যায়। Coroutine শুরু করতে লাগে একটা **`CoroutineScope`**:

```kotlin
val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

val job: Job = scope.launch {           // ফল ফেরত দেয় না, Job দেয়
    val notes = loadNotes()
    println(notes)
}

val deferred: Deferred<Int> = scope.async {  // ফল ফেরত দেয়
    loadNotes().size
}
scope.launch { println(deferred.await()) }
```

Android-এ নিজে scope বানাতে হয় কম — ready-made আছে:

| Scope | কখন cancel হয় | কোথায় |
|---|---|---|
| `viewModelScope` | ViewModel clear হলে | ViewModel (অধ্যায় ১৫) |
| `lifecycleScope` | Activity/Fragment destroy হলে | Activity |
| `rememberCoroutineScope()` | Composable composition ছাড়লে | Compose (অধ্যায় ১০) |
| `LaunchedEffect` | key বদলালে বা composition ছাড়লে | Compose |

### Structured concurrency

প্রতিটা coroutine একটা parent-এর অধীনে চলে। নিয়ম তিনটা:

1. **Parent শেষ হয় না যতক্ষণ সব child শেষ না হয়**
2. **Parent cancel হলে সব child cancel**
3. **Child fail করলে (exception) parent ও ভাই-বোন cancel** (যদি `SupervisorJob` না হয়)

```kotlin
suspend fun loadDashboard() = coroutineScope {   // নতুন child scope
    val notes = async { fetchNotes() }
    val stats = async { fetchStats() }
    Dashboard(notes.await(), stats.await())        // দুটো একসাথে চলে
}   // দুটো শেষ না হলে এখান থেকে বের হবে না; একটা fail করলে অন্যটাও cancel
```

```mermaid
flowchart TD
  S[viewModelScope] --> A["launch { loadDashboard() }"]
  A --> B["async { fetchNotes() }"]
  A --> C["async { fetchStats() }"]
  style S fill:#e3ecf6
```

ViewModel clear হলে → `viewModelScope` cancel → সব নিচের কাজ cancel। কোনো কাজ "হারিয়ে" চলতে থাকে না — এটাই leak বন্ধ করে।

### Dispatcher

| Dispatcher | কাজ | উদাহরণ |
|---|---|---|
| `Dispatchers.Main` | UI থ্রেড | State আপডেট, ছোট কাজ |
| `Dispatchers.IO` | Blocking I/O-র জন্য বড় থ্রেড pool | File, পুরোনো blocking API, JDBC |
| `Dispatchers.Default` | CPU-ভারী কাজ (core সংখ্যার সমান থ্রেড) | JSON parse, sort, image process |

```kotlin
suspend fun readBigFile(file: File): String = withContext(Dispatchers.IO) {
    file.readText()     // blocking call — তাই IO-তে
}
```

`withContext` একই coroutine-কে অন্য dispatcher-এ সরিয়ে নেয়, কাজ শেষে আগের জায়গায় ফেরায়। নিয়ম: **যে function blocking কাজ করে, সে নিজেই সঠিক dispatcher-এ যাবে** ("main-safe")। Caller-কে মনে রাখতে হবে না। Retrofit ও Room-এর suspend function আগে থেকেই main-safe।

### Cancellation

Cancellation **cooperative** — coroutine নিজে suspend point-এ (`delay`, `withContext`, `yield`...) এসে দেখে সে cancel হয়েছে কি না, তারপর `CancellationException` ছুড়ে থামে।

```kotlin
val job = scope.launch {
    repeat(1000) { i ->
        ensureActive()          // লম্বা CPU loop-এ নিজে check করো
        heavyStep(i)
    }
}
job.cancel()
```

Resource পরিষ্কার:

```kotlin
scope.launch {
    val conn = openConnection()
    try {
        conn.download()
    } finally {
        conn.close()   // cancel হলেও চলবে
    }
}
```

### Exception

- `launch`-এর ভেতরে না-ধরা exception → parent-এ ছড়ায় → scope-এর `CoroutineExceptionHandler` বা crash।
- `async`-এর exception জমা থাকে, `await()`-এ ছোড়া হয়।
- **`CancellationException` কখনো গিলে ফেলবে না** — তাহলে cancel কাজ করে না।

```kotlin
// ❌ ভুল — CancellationException-ও ধরে ফেলে
try { loadNotes() } catch (e: Exception) { showError() }

// ✅ ঠিক
try {
    loadNotes()
} catch (e: CancellationException) {
    throw e
} catch (e: IOException) {
    showError()
}
```

### যা এড়াতে হবে

| জিনিস | কেন খারাপ | বিকল্প |
|---|---|---|
| `GlobalScope.launch` | কোনো parent নেই — screen বন্ধ হলেও চলতে থাকে, leak, test-এ নিয়ন্ত্রণ নেই | `viewModelScope`; সত্যিই app-জুড়ে হলে inject করা application scope বা WorkManager |
| UI-তে `runBlocking` | Main thread block → জমে যাওয়া/ANR | `launch` + suspend |
| `Thread.sleep` coroutine-এ | থ্রেড block, অন্য coroutine আটকে যায় | `delay` |

`runBlocking` শুধু `main()` function বা পুরোনো test-এ চলে; Android UI code-এ কখনো না।

## ❓ কেন coroutine

- Callback hell ছাড়া async code — উপর থেকে নিচে পড়া যায়
- Structured concurrency → screen বন্ধ হলে কাজ আপনা থেকে cancel
- Room, Retrofit, DataStore, WorkManager, Compose — সবাই coroutine-first
- Thread-এর চেয়ে অনেক সস্তা

## ⚖️ কখন কোনটা

| প্রয়োজন | ব্যবহার |
|---|---|
| ফল লাগবে না, কাজ শুরু করো | `launch` |
| কয়েকটা কাজ একসাথে, সবগুলোর ফল | `coroutineScope { async {}; async {} }` + `await` |
| একটা বাদে বাকি চলুক | `supervisorScope` (অধ্যায় ২০) |
| Blocking I/O | `withContext(Dispatchers.IO)` |
| ভারী CPU কাজ | `withContext(Dispatchers.Default)` |
| App বন্ধ হলেও কাজ হতেই হবে | WorkManager (অধ্যায় ২১), coroutine না |

## 🛠️ ধাপে ধাপে উদাহরণ: StudyNotes-এ fake loading

Android ছাড়া, শুধু Kotlin-এ — `main()` দিয়ে চালানো যায়:

```kotlin
import kotlinx.coroutines.*

data class Note(val id: Long, val title: String)

class SlowNoteSource {
    suspend fun fetchNotes(): List<Note> {
        delay(800)                                    // network-এর ভান
        return listOf(Note(1, "Kotlin"), Note(2, "Coroutine"))
    }
    suspend fun fetchStreak(): Int {
        delay(500)
        return 7
    }
    suspend fun fetchBroken(): Int {
        delay(300)
        throw IllegalStateException("সার্ভার পড়ে গেছে")
    }
}

suspend fun loadHome(source: SlowNoteSource): String = coroutineScope {
    val notes = async { source.fetchNotes() }
    val streak = async { source.fetchStreak() }
    "${notes.await().size} টা note, ${streak.await()} দিনের streak"
}

fun main() = runBlocking {   // শুধু demo main-এ runBlocking ঠিক আছে
    val source = SlowNoteSource()

    // ১. Parallel — মোট সময় ~800ms, 1300ms না
    val start = System.currentTimeMillis()
    println(loadHome(source))
    println("সময়: ${System.currentTimeMillis() - start}ms")

    // ২. Cancellation
    val job = launch {
        try {
            repeat(10) { i -> println("sync ধাপ $i"); delay(200) }
        } finally {
            println("পরিষ্কার করলাম")
        }
    }
    delay(450)
    job.cancelAndJoin()
    println("job cancelled = ${job.isCancelled}")

    // ৩. Exception — একটা fail করলে ভাই-বোনও cancel
    val result = runCatching {
        coroutineScope {
            launch { delay(1000); println("এটা কখনো print হবে না") }
            source.fetchBroken()
        }
    }
    println("ফল: ${result.exceptionOrNull()?.message}")
}
```

প্রত্যাশিত output:

```text
2 টা note, 7 দিনের streak
সময়: 8xxms
sync ধাপ 0
sync ধাপ 1
sync ধাপ 2
পরিষ্কার করলাম
job cancelled = true
ফল: সার্ভার পড়ে গেছে
```

### Coroutine test

```kotlin
import kotlinx.coroutines.test.runTest

class LoadHomeTest {
    @Test fun `দুটো ফল মিলিয়ে লেখে`() = runTest {
        // runTest virtual time ব্যবহার করে — delay(800) সাথে সাথে শেষ
        assertEquals("2 টা note, 7 দিনের streak", loadHome(SlowNoteSource()))
    }
}
```

## 🔍 Code walkthrough

- `coroutineScope { }` — একটা child scope; ভেতরের সব `async` শেষ না হলে ফেরে না। একটা fail করলে বাকিগুলো cancel করে exception ওপরে পাঠায়।
- `async` দুটো একসাথে শুরু হয়, তারপর `await` — তাই সময় যোগ না হয়ে সর্বোচ্চটা।
- `finally` cancel-এও চলে — resource বন্ধের জায়গা।
- `runCatching` এখানে demo-র জন্য; production code-এ মনে রেখো এটা `CancellationException`-ও ধরে ফেলে — তাই coroutine-এর ভেতরে সাবধানে ব্যবহার করো।
- `runTest` — virtual time; test সেকেন্ডের বদলে মিলিসেকেন্ডে শেষ।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| `async { }.await()` সাথে সাথে | Parallel হয় না | আগে সব `async`, পরে `await` |
| `catch (e: Exception)` | Cancel কাজ করে না, "zombie" কাজ | `CancellationException` আবার throw |
| Main-এ blocking I/O | Jank, ANR, `NetworkOnMainThreadException` | `withContext(Dispatchers.IO)` |
| `GlobalScope` | Screen বন্ধেও চলে, crash পুরোনো UI-তে | Lifecycle-aware scope |
| লম্বা loop-এ cancel check নেই | Cancel করার পরও চলে | `ensureActive()` / `yield()` |
| Dispatcher hard-code | Test-এ virtual time কাজ করে না | Dispatcher inject (অধ্যায় ২০) |
| `launch`-এর exception handler নেই | App crash | `try/catch` ভেতরে, বা UI state-এ error |

## 🏋️ অনুশীলন

1. **সহজ:** তিনটা `async` (300ms, 500ms, 700ms delay) চালিয়ে মোট সময় মাপো। *প্রত্যাশিত:* ~700ms।
2. **মাঝারি:** একই কাজ sequential (`await` সাথে সাথে) করে সময় মাপো। *প্রত্যাশিত:* ~1500ms।
3. **মাঝারি:** `withTimeoutOrNull(400) { source.fetchNotes() }` চালাও — কী ফেরে? *প্রত্যাশিত:* `null`।
4. **কঠিন:** `suspend fun retry(times: Int, block: suspend () -> T): T` লেখো যা fail হলে delay দিয়ে আবার চেষ্টা করে (100ms, 200ms, 400ms...)। `CancellationException` retry করবে না। `runTest`-এ test করো।
5. **কঠিন:** `CoroutineScope(Job())`-এ দুটো `launch` — একটা throw করে। তারপর `SupervisorJob()` দিয়ে একই। পার্থক্য লিখে রাখো।

```quiz
`delay(1000)` আর `Thread.sleep(1000)`-এর মূল পার্থক্য কী?
- delay দ্রুত, sleep ধীর
+ delay coroutine-কে suspend করে থ্রেড ছেড়ে দেয়; sleep থ্রেড আটকে রাখে
- কোনো পার্থক্য নেই
> Main thread-এ Thread.sleep মানে UI জমে যাওয়া। delay চলাকালীন ওই থ্রেড অন্য কাজ করতে পারে, এবং delay cancellable।
```

## ✅ Checkpoint

- [ ] "Coroutine থ্রেড নয়" — নিজের ভাষায় বোঝাতে পারো
- [ ] `launch` বনাম `async`, `coroutineScope` বনাম `withContext` পার্থক্য জানো
- [ ] Structured concurrency-র তিন নিয়ম বলতে পারো
- [ ] কোন কাজ কোন dispatcher-এ — বাছতে পারো
- [ ] `CancellationException` ঠিকভাবে re-throw করতে পারো
- [ ] `runTest` দিয়ে suspend function test করতে পারো

## 📚 Official references

- [Kotlin coroutines on Android](https://developer.android.com/kotlin/coroutines)
- [Coroutines best practices](https://developer.android.com/kotlin/coroutines/coroutines-best-practices)
- [Coroutines guide (kotlinlang)](https://kotlinlang.org/docs/coroutines-guide.html)
- [Cancellation and timeouts](https://kotlinlang.org/docs/cancellation-and-timeouts.html)
- [Coroutine exception handling](https://kotlinlang.org/docs/exception-handling.html)
- [Testing Kotlin coroutines on Android](https://developer.android.com/kotlin/coroutines/test)
- [Keep your app responsive (ANR)](https://developer.android.com/topic/performance/vitals/anr)
