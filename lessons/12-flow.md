# অধ্যায় 12: Flow, StateFlow ও SharedFlow

## 🎯 শেখার লক্ষ্য

- Cold Flow ও hot Flow-এর পার্থক্য এবং collection-এর lifetime বুঝতে
- `map`, `filter`, `combine`, `flatMapLatest`, `debounce`, `distinctUntilChanged` ব্যবহার করতে
- `StateFlow`-এর current value, initial value, equality conflation ও `update` বুঝতে
- `SharedFlow`-এর replay, buffer, overflow এবং event হারানোর সীমা জানতে
- `stateIn` বনাম `shareIn`, `SharingStarted` ও scope বাছতে
- `catch`, `retry`, cancellation সঠিকভাবে handle করতে
- Compose-এ `collectAsStateWithLifecycle` দিয়ে নিরাপদে collect করতে
- সম্পূর্ণ debounce search বানাতে ও Flow test করতে
- State, event, `Channel`, `SharedFlow` থেকে সঠিকটা বাছতে

## 📋 পূর্বশর্ত

- অধ্যায় ৫ (coroutine), অধ্যায় ৮–১০
- Dependency: `kotlinx-coroutines-core` (Android-এ `-android`), `androidx.lifecycle:lifecycle-runtime-compose`, `lifecycle-viewmodel-compose`; test-এ `kotlinx-coroutines-test` ও (ঐচ্ছিক) `app.cash.turbine:turbine`

## 💡 মূল ধারণা

### Flow = সময়ের সাথে আসা মানের ধারা

`suspend fun` একটা মান দেয়। `Flow<T>` সময়ের সাথে **অনেকগুলো** মান দেয়।

```kotlin
fun countdown(from: Int): Flow<Int> = flow {
    for (i in from downTo 0) {
        emit(i)
        delay(1000)
    }
}

// collect একটা suspend function — flow শেষ না হওয়া পর্যন্ত থামে
scope.launch {
    countdown(3).collect { println(it) }   // 3, 2, 1, 0
}
```

### Cold বনাম hot

```mermaid
flowchart LR
  subgraph Cold["Cold Flow (flow { })"]
    direction TB
    C1[Collector A] -->|নিজের কপি শুরু| P1[producer চালু]
    C2[Collector B] -->|আরেকটা কপি শুরু| P2[producer আবার চালু]
  end
  subgraph Hot["Hot Flow (StateFlow/SharedFlow)"]
    direction TB
    P[একটাই producer] --> H((shared))
    H --> A[Collector A]
    H --> B[Collector B]
  end
```

| | Cold (`flow {}`, Room query, `callbackFlow`) | Hot (`StateFlow`, `SharedFlow`) |
|---|---|---|
| কখন চালু হয় | প্রতিটা `collect`-এ আলাদাভাবে | Collector থাকুক বা না থাকুক |
| একাধিক collector | প্রত্যেকে নিজের producer | সবাই একই মান |
| কখন থামে | Collector cancel হলে | Scope cancel হলে |
| শেষ হয়? | হতে পারে | কখনো complete হয় না |

**Collection lifetime:** `collect` যে coroutine-এ চলে, সেটা cancel হলে collection থামে এবং cold flow-এর producer-ও থামে। তাই সঠিক scope-এ collect করা মানেই leak নেই।

### মৌলিক operator

```kotlin
notesFlow
    .map { list -> list.filter { !it.archived } }   // রূপান্তর
    .filter { it.isNotEmpty() }                     // বাদ দাও
    .onEach { Log.d("Flow", "size=${it.size}") }    // side effect, মান বদলায় না
    .distinctUntilChanged()                         // আগের মানের সমান হলে বাদ
    .collect { render(it) }
```

| Operator | কাজ |
|---|---|
| `map`, `filter`, `mapNotNull`, `onEach` | প্রতিটা মানে |
| `distinctUntilChanged()` | পরপর একই মান বাদ |
| `debounce(300)` | থামার পর ৩০০ms চুপ থাকলে তবেই শেষ মান যায় |
| `combine(a, b) { x, y -> }` | যেকোনো একটা বদলালে দুটোর সর্বশেষ মান মিলিয়ে |
| `zip(a, b)` | জোড়ায় জোড়ায় (১ম-১ম, ২য়-২য়) |
| `flatMapLatest { }` | নতুন মান এলে আগের ভেতরের flow cancel করে নতুনটা |
| `flatMapConcat`, `flatMapMerge` | ক্রমানুসারে / একসাথে |
| `take(n)`, `first()`, `toList()` | কয়েকটা নিয়ে থামো |
| `scan(initial) { acc, v -> }` | চলমান হিসাব (running total) |
| `flowOn(Dispatchers.IO)` | Upstream কোন dispatcher-এ চলবে |

`combine` উদাহরণ:

```kotlin
val visibleNotes: Flow<List<Note>> = combine(
    repository.observeNotes(),       // Room থেকে
    settings.showArchived,           // DataStore থেকে
    filterState,                     // UI থেকে
) { notes, showArchived, filter ->
    notes.filter { (showArchived || !it.archived) && filter.matches(it) }
}
```

### StateFlow — সবসময় একটা বর্তমান মান আছে

```kotlin
private val _uiState = MutableStateFlow(NotesUiState())   // initial value বাধ্যতামূলক
val uiState: StateFlow<NotesUiState> = _uiState.asStateFlow()

println(uiState.value)                // যেকোনো সময় বর্তমান মান
```

বৈশিষ্ট্য:

1. **Initial value লাগে** — UI প্রথম frame-এ কিছু একটা দেখাতে পারে
2. **নতুন collector সাথে সাথে বর্তমান মান পায়**
3. **Equality conflation** — নতুন মান আগেরটার `==` সমান হলে emit হয় না
4. **Conflated** — ধীর collector মাঝের মান মিস করতে পারে; সর্বশেষটা পাবেই

```kotlin
// ❌ race condition: দুই থ্রেড একসাথে পড়ে-লিখলে একটার update হারায়
_uiState.value = _uiState.value.copy(query = q)

// ✅ atomic — compare-and-set loop
_uiState.update { it.copy(query = q) }
```

⚠️ Conflation-এর ফাঁদ: একই list object mutate করে আবার দিলে `==` true → কিছু emit হয় না। সবসময় **নতুন immutable object** দাও।

### SharedFlow — broadcast, initial value নেই

```kotlin
private val _events = MutableSharedFlow<UiEvent>(
    replay = 0,                                     // নতুন subscriber পুরোনো কয়টা পাবে
    extraBufferCapacity = 1,                        // replay-এর বাইরে কয়টা জমা রাখা যায়
    onBufferOverflow = BufferOverflow.DROP_OLDEST,  // buffer ভরে গেলে কী
)
val events: SharedFlow<UiEvent> = _events.asSharedFlow()

_events.emit(UiEvent.Saved)      // suspend — buffer ভরা থাকলে অপেক্ষা (SUSPEND policy)
_events.tryEmit(UiEvent.Saved)   // non-suspend — জায়গা না থাকলে false
```

| Parameter | মানে |
|---|---|
| `replay` | নতুন collector শেষ N টা মান পায়। `StateFlow` ≈ `replay = 1` + conflation + initial |
| `extraBufferCapacity` | ধীর collector-এর জন্য অতিরিক্ত জায়গা |
| `onBufferOverflow` | `SUSPEND` (default), `DROP_OLDEST`, `DROP_LATEST` |

**Event হারানোর সীমা:** `replay = 0` হলে যে মুহূর্তে কোনো collector নেই (যেমন rotation-এর মাঝে, বা app background-এ — `collectAsStateWithLifecycle` তখন collect বন্ধ রাখে), সেই সময়ের event **হারিয়ে যায়**। `replay = 1` দিলে rotation-এর পর পুরোনো event আবার আসে (snackbar দুইবার)। এই দুই সমস্যার কারণেই Android guidance বলে: **one-off event-কেও state হিসেবে model করো** (নিচে "কখন কোনটা")।

### `stateIn` ও `shareIn` — cold → hot

Repository থেকে cold flow আসে; ViewModel-এ সেটা hot `StateFlow` বানাই যাতে সব collector একটাই upstream ভাগ করে এবং rotation-এ আবার query না হয়:

```kotlin
val uiState: StateFlow<NotesUiState> = repository.observeNotes()
    .map { notes -> if (notes.isEmpty()) NotesUiState.Empty else NotesUiState.Content(notes) }
    .stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = NotesUiState.Loading,
    )
```

| `SharingStarted` | আচরণ | কখন |
|---|---|---|
| `Eagerly` | সাথে সাথে শুরু, scope-এর শেষ পর্যন্ত | সবসময় লাগবে এমন ছোট state |
| `Lazily` | প্রথম collector এলে শুরু, আর থামে না | একবার শুরু হলে রাখতে চাই |
| `WhileSubscribed(5_000)` | Collector থাকলে চলে; শেষ collector চলে যাওয়ার ৫ সেকেন্ড পর থামে | **UI state-এর জন্য সুপারিশকৃত** |

কেন ৫ সেকেন্ড? Rotation-এ কয়েক ms collector থাকে না — তখন upstream থামিয়ে আবার শুরু করা অপচয়। কিন্তু app background-এ গেলে ৫ সেকেন্ড পর DB/network/location শোনা বন্ধ — battery বাঁচে।

`shareIn` একই, কিন্তু `SharedFlow` দেয় (initial value নেই, `replay` বেছে নাও)। Scope: ViewModel-এ `viewModelScope`; app-জুড়ে shared data-র জন্য inject করা application `CoroutineScope`।

### Error handling

```kotlin
repository.observeNotes()
    .map { NotesUiState.Content(it) as NotesUiState }
    .retryWhen { cause, attempt ->
        if (cause is IOException && attempt < 3) {
            delay(1000L * (1 shl attempt.toInt()))   // 1s, 2s, 4s
            true
        } else false
    }
    .catch { e -> emit(NotesUiState.Failure(e.toMessage(), canRetry = true)) }  // upstream-এর error
    .collect { ... }
```

নিয়ম:

- `catch` শুধু **upstream** (নিজের ওপরের) error ধরে; `collect {}`-এর ভেতরের error ধরে না
- `catch` `CancellationException` ধরে না — ঠিকই আছে
- নিজে `try/catch` লিখলে `CancellationException` আবার ছুড়ো
- Error-এর পর flow **শেষ** হয়ে যায়; চালিয়ে যেতে চাইলে `retry`, বা ভেতরের flow-তে `catch` (যেমন `flatMapLatest`-এর ভেতরে) — যাতে বাইরেরটা বেঁচে থাকে

### Compose-এ collect

```kotlin
@Composable
fun NotesRoute(viewModel: NotesViewModel = viewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    NotesScreen(state = state, onQueryChange = viewModel::onQueryChange)
}
```

`collectAsStateWithLifecycle()` Activity **STARTED** অবস্থায় থাকলে collect করে, STOPPED হলে বন্ধ করে। `collectAsState()` background-এও collect চালিয়ে যায় — Android-এ lifecycle version-টাই ব্যবহার করো।

Activity/Fragment (non-Compose) থেকে:

```kotlin
lifecycleScope.launch {
    repeatOnLifecycle(Lifecycle.State.STARTED) {
        viewModel.uiState.collect { render(it) }
    }
}
```

### `callbackFlow` — callback API → Flow

```kotlin
fun Context.connectivityFlow(): Flow<Boolean> = callbackFlow {
    val cm = getSystemService(ConnectivityManager::class.java)
    val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { trySend(true) }
        override fun onLost(network: Network) { trySend(false) }
    }
    cm.registerDefaultNetworkCallback(callback)
    awaitClose { cm.unregisterNetworkCallback(callback) }   // collector cancel হলে
}.distinctUntilChanged()
```

## ❓ কেন Flow

- Room, DataStore, Paging, WorkManager — সবাই Flow দেয়; data বদলালে UI নিজে আপডেট
- Operator দিয়ে জটিল async logic (search, combine) কয়েক লাইনে, cancellation-সহ
- StateFlow + `collectAsStateWithLifecycle` = lifecycle-safe, rotation-safe UI state

## ⚖️ কখন কোনটা: state, event, Channel, SharedFlow

| প্রয়োজন | বেছে নাও | কারণ |
|---|---|---|
| Screen-এর UI state | `StateFlow` (`stateIn` বা `MutableStateFlow`) | সবসময় বর্তমান মান, rotation-safe |
| One-off UI event (snackbar, navigate) — **প্রথম পছন্দ** | State-এ রাখো (`message: String?`) + UI দেখানোর পরে `onMessageShown()` | হারায় না, দুইবারও হয় না |
| One-off event, ঠিক একজন consumer, হারানো চলবে না | `Channel(Channel.BUFFERED)` + `receiveAsFlow()` | Buffer করে; একজনই পায়; তবু lifecycle-এর ফাঁকে delivery নিশ্চিত না (সতর্ক) |
| অনেক consumer-কে broadcast | `SharedFlow` | Fan-out |
| DB/network-এর data stream | Cold `Flow` → ViewModel-এ `stateIn` | Single source of truth |
| একটা মান একবার | `suspend fun` | Flow অতিরিক্ত |

## 🛠️ ধাপে ধাপে উদাহরণ: Debounce search

লক্ষ্য: user টাইপ করে → ৩০০ms থামলে খোঁজো → আগের অনুরোধ চলতে থাকলে cancel → loading/success/empty/error দেখাও।

```mermaid
sequenceDiagram
  participant U as User
  participant Q as query (StateFlow)
  participant D as debounce(300)
  participant F as flatMapLatest
  participant API as search()
  U->>Q: "k"
  U->>Q: "ko"
  U->>Q: "kot"
  Note over D: ৩০০ms চুপ
  D->>F: "kot"
  F->>API: search("kot") শুরু
  U->>Q: "kotl"
  Note over D: ৩০০ms চুপ
  D->>F: "kotl"
  F--xAPI: search("kot") cancel ❌
  F->>API: search("kotl")
  API-->>F: ফলাফল
```

### State

```kotlin
sealed interface SearchUiState {
    data object Idle : SearchUiState
    data object Loading : SearchUiState
    data class Results(val notes: List<Note>) : SearchUiState
    data object NoResults : SearchUiState
    data class Error(val message: String) : SearchUiState
}
```

### Repository (interface — test-এ fake)

```kotlin
interface SearchRepository {
    suspend fun search(query: String): List<Note>   // main-safe, IOException ছুড়তে পারে
}
```

### ViewModel

```kotlin
@OptIn(FlowPreview::class, ExperimentalCoroutinesApi::class)
class SearchViewModel(private val repo: SearchRepository) : ViewModel() {

    private val _query = MutableStateFlow("")
    val query: StateFlow<String> = _query.asStateFlow()

    val uiState: StateFlow<SearchUiState> = _query
        .map { it.trim() }
        .debounce(300)
        .distinctUntilChanged()
        .flatMapLatest { q ->
            if (q.length < 2) {
                flowOf(SearchUiState.Idle)
            } else {
                flow {
                    emit(SearchUiState.Loading)
                    val result = repo.search(q)
                    emit(if (result.isEmpty()) SearchUiState.NoResults else SearchUiState.Results(result))
                }.catch { e ->
                    // ভেতরের flow-তে catch — বাইরের query stream বেঁচে থাকে
                    emit(SearchUiState.Error(if (e is IOException) "ইন্টারনেট নেই" else "কিছু ভুল হয়েছে"))
                }
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), SearchUiState.Idle)

    fun onQueryChange(newQuery: String) {
        _query.value = newQuery
    }
}
```

### UI

```kotlin
@Composable
fun SearchRoute(viewModel: SearchViewModel, onNoteClick: (NoteId) -> Unit) {
    val query by viewModel.query.collectAsStateWithLifecycle()
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    SearchScreen(query, state, viewModel::onQueryChange, onNoteClick)
}

@Composable
fun SearchScreen(
    query: String,
    state: SearchUiState,
    onQueryChange: (String) -> Unit,
    onNoteClick: (NoteId) -> Unit,
) {
    Column(Modifier.padding(16.dp)) {
        SearchBar(query = query, onQueryChange = onQueryChange)   // অধ্যায় ৯
        Spacer(Modifier.height(12.dp))
        when (state) {
            SearchUiState.Idle -> Text("কমপক্ষে ২ অক্ষর লেখো")
            SearchUiState.Loading -> LinearProgressIndicator(Modifier.fillMaxWidth())
            SearchUiState.NoResults -> Text("\"$query\" পাওয়া যায়নি")
            is SearchUiState.Error -> Text(state.message, color = MaterialTheme.colorScheme.error)
            is SearchUiState.Results -> LazyColumn {
                items(state.notes, key = { it.id.value }) { note ->
                    ListItem(headlineContent = { Text(note.title) }, modifier = Modifier.clickable { onNoteClick(note.id) })
                }
            }
        }
    }
}
```

> ⚠️ `query` আলাদা StateFlow কেন, `uiState`-এর ভেতরে না? TextField-কে **সাথে সাথে** (debounce ছাড়া) আপডেট হতে হবে, নইলে cursor লাফায়/অক্ষর হারায়। Text input state সবসময় synchronous রাখো।

## 🧪 Flow test: fake repository ও virtual time

```kotlin
class FakeSearchRepository : SearchRepository {
    val calls = mutableListOf<String>()
    var delayMs = 500L
    var failWith: Throwable? = null
    override suspend fun search(query: String): List<Note> {
        calls += query
        delay(delayMs)
        failWith?.let { throw it }
        return if (query == "none") emptyList() else listOf(Note(NoteId(1), "Kotlin $query"))
    }
}

class MainDispatcherRule(val dispatcher: TestDispatcher = UnconfinedTestDispatcher()) : TestWatcher() {
    override fun starting(d: Description) = Dispatchers.setMain(dispatcher)
    override fun finished(d: Description) = Dispatchers.resetMain()
}

class SearchViewModelTest {
    @get:Rule val mainRule = MainDispatcherRule()

    @Test fun `দ্রুত টাইপে শুধু শেষ query খোঁজা হয়`() = runTest {
        val repo = FakeSearchRepository()
        val vm = SearchViewModel(repo)
        val states = mutableListOf<SearchUiState>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.uiState.toList(states) }

        vm.onQueryChange("ko")
        advanceTimeBy(100)
        vm.onQueryChange("kot")
        advanceTimeBy(100)
        vm.onQueryChange("kotlin")
        advanceUntilIdle()                    // virtual time — সত্যিকারের অপেক্ষা নেই

        assertEquals(listOf("kotlin"), repo.calls)
        assertEquals(SearchUiState.Loading, states[states.size - 2])
        assertTrue(states.last() is SearchUiState.Results)
    }

    @Test fun `পুরোনো অনুরোধ cancel হয়`() = runTest {
        val repo = FakeSearchRepository().apply { delayMs = 1000 }
        val vm = SearchViewModel(repo)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.uiState.collect {} }

        vm.onQueryChange("kot")
        advanceTimeBy(400)                    // debounce পার, search শুরু
        vm.onQueryChange("kotlin")
        advanceUntilIdle()

        assertEquals(listOf("kot", "kotlin"), repo.calls)
        assertEquals("Kotlin kotlin", (vm.uiState.value as SearchUiState.Results).notes.single().title)
    }

    @Test fun `error হলেও পরের query কাজ করে`() = runTest {
        val repo = FakeSearchRepository().apply { failWith = IOException() }
        val vm = SearchViewModel(repo)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.uiState.collect {} }

        vm.onQueryChange("kot"); advanceUntilIdle()
        assertEquals(SearchUiState.Error("ইন্টারনেট নেই"), vm.uiState.value)

        repo.failWith = null
        vm.onQueryChange("none"); advanceUntilIdle()
        assertEquals(SearchUiState.NoResults, vm.uiState.value)
    }
}
```

Turbine দিয়ে আরও পরিষ্কার:

```kotlin
vm.uiState.test {
    assertEquals(SearchUiState.Idle, awaitItem())
    vm.onQueryChange("kotlin")
    assertEquals(SearchUiState.Loading, awaitItem())
    assertTrue(awaitItem() is SearchUiState.Results)
}
```

**Resubscription test:** `WhileSubscribed(5_000)` সঠিক কি না — collector সরিয়ে `advanceTimeBy(4_000)` পরে আবার collect করো → upstream আবার শুরু হয়নি (repo call বাড়েনি); `advanceTimeBy(6_000)` পরে → আবার শুরু হয়েছে।

## 🔍 Code walkthrough

- `map { trim }` → `debounce` → `distinctUntilChanged`: "kot " আর "kot" একই, আবার খোঁজা হয় না।
- `flatMapLatest` — নতুন query এলে আগের ভেতরের `flow { }` cancel → `repo.search` এর `delay`/network call cancel।
- `catch` **ভেতরের** flow-তে — error হলে শুধু সেই একটা search শেষ হয়, বাইরের query stream বেঁচে থাকে। বাইরে `catch` দিলে একবার error হলেই search চিরতরে মরে যেত।
- `stateIn(..., Idle)` — UI প্রথম frame-এই একটা state পায়।
- Test-এ `UnconfinedTestDispatcher` + `advanceUntilIdle` — ৩০০ms debounce ও ১০০০ms delay সত্যিকারে অপেক্ষা না করে চলে।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| `_state.value = _state.value.copy()` | Concurrent update হারায় | `_state.update { }` |
| Mutable list mutate করে আবার set | StateFlow emit করে না | নতুন list |
| `collectAsState()` Android-এ | Background-এ resource খরচ | `collectAsStateWithLifecycle()` |
| ViewModel-এ `stateIn(…, Eagerly)` সবখানে | Background-এও DB/sensor শোনা | `WhileSubscribed(5_000)` |
| বাইরের chain-এ `catch` | একবার error-এ পুরো stream মৃত | ভেতরের flow-তে `catch` |
| `flatMapMerge` search-এ | পুরোনো ফল নতুনটাকে ওভাররাইট | `flatMapLatest` |
| `SharedFlow(replay=0)` দিয়ে navigation | Rotation-এ event হারায় | State-এ রাখো |
| `SharedFlow(replay=1)` দিয়ে snackbar | Rotation-এ দুইবার দেখায় | State + `onShown()` |
| TextField-এর value debounced flow থেকে | Cursor লাফায়, অক্ষর হারায় | Input state synchronous |
| Flow-এর ভেতরে `withContext` দিয়ে emit | `IllegalStateException: Flow invariant is violated` | `flowOn` |

## 🏋️ অনুশীলন

1. **সহজ:** `countdown(5)` flow-কে `map { "$it সেকেন্ড" }` করে collect করো; মাঝপথে `take(3)` দাও।
2. **মাঝারি:** `combine` দিয়ে `notes` ও `selectedPriority: StateFlow<Priority?>` থেকে filtered list বানাও।
3. **মাঝারি:** `connectivityFlow()` বানিয়ে offline হলে search screen-এ banner দেখাও। Airplane mode চালু/বন্ধ করে দেখো।
4. **কঠিন:** Search-এ "সাম্প্রতিক খোঁজ" যোগ করো — `scan` দিয়ে সর্বশেষ ৫টা non-empty query রাখো।
5. **কঠিন:** `WhileSubscribed(5_000)`-এর resubscription test লেখো (উপরের বর্ণনা অনুযায়ী)।

```quiz
Search-এ নতুন query এলে আগের network অনুরোধ বাতিল করতে কোন operator?
- flatMapConcat
- flatMapMerge
+ flatMapLatest
> flatMapLatest নতুন upstream মান এলে আগের ভেতরের flow cancel করে, তাই পুরোনো ফল কখনো নতুনটাকে ঢেকে দেয় না।
```

```quiz
`StateFlow`-এ একই list object mutate করে আবার `value`-তে দিলে কী হয়?
- Collector নতুন মান পায়
+ কিছুই emit হয় না, কারণ নতুন মান আগেরটার সমান (equality conflation)
- Crash
> StateFlow `==` তুলনা করে; একই object হলে সমান। Immutable নতুন object দাও।
```

## ✅ Checkpoint

- [ ] Cold ও hot flow-এর পার্থক্য উদাহরণ দিয়ে বোঝাতে পারো
- [ ] `combine`, `flatMapLatest`, `debounce` দিয়ে pipeline লিখতে পারো
- [ ] `StateFlow` ও `SharedFlow`-এর parameter ও সীমা জানো
- [ ] `stateIn(WhileSubscribed(5_000))` কেন — বোঝাতে পারো
- [ ] Error-এর পর stream বাঁচিয়ে রাখতে পারো
- [ ] Virtual time দিয়ে debounce search test করতে পারো
- [ ] One-off event-এর জন্য সঠিক কৌশল বাছতে পারো

## 📚 Official references

- [Kotlin flows on Android](https://developer.android.com/kotlin/flow)
- [StateFlow and SharedFlow](https://developer.android.com/kotlin/flow/stateflow-and-sharedflow)
- [Testing Kotlin flows on Android](https://developer.android.com/kotlin/flow/test)
- [Asynchronous Flow (kotlinlang)](https://kotlinlang.org/docs/flow.html)
- [UI events](https://developer.android.com/topic/architecture/ui-layer/events)
- [Lifecycle-aware coroutines (`repeatOnLifecycle`)](https://developer.android.com/topic/libraries/architecture/coroutines)
- [`collectAsStateWithLifecycle`](https://developer.android.com/reference/kotlin/androidx/lifecycle/compose/package-summary)
