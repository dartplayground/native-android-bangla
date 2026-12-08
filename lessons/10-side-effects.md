# অধ্যায় 10: Compose lifecycle ও side effects

## 🎯 শেখার লক্ষ্য

- Composable-এর জীবনচক্র: composition-এ ঢোকা, recompose, বেরিয়ে যাওয়া — ব্যাখ্যা করতে
- Activity lifecycle আর composition lifecycle-এর পার্থক্য বুঝতে
- `LaunchedEffect`, `DisposableEffect`, `SideEffect` সঠিক জায়গায় ব্যবহার করতে
- `rememberCoroutineScope`, `rememberUpdatedState`, `produceState`, `snapshotFlow` চিনতে
- Effect key, cancellation ও **stale callback** সমস্যা এড়াতে

## 📋 পূর্বশর্ত

- অধ্যায় ৫ (coroutine, cancellation), অধ্যায় ৮–৯

## 💡 মূল ধারণা

### Composable-এর lifecycle

```mermaid
stateDiagram-v2
  [*] --> Composition: প্রথমবার UI-তে আসে (enter)
  Composition --> Composition: recompose (০ বা বহুবার)
  Composition --> [*]: UI থেকে সরে যায় (leave/dispose)
```

- **Enter:** `if (show) Panel()` — `show` true হলে Panel composition-এ ঢোকে, তার `remember` শুরু হয়
- **Recompose:** input/state বদলালে আবার চলে
- **Leave:** `show` false হলে Panel বেরিয়ে যায়; তার সব `remember` মুছে যায়, effect cancel/dispose

একটা composable-এর **পরিচয়** তার call site (code-এর কোন জায়গা থেকে ডাকা) + `key()`। Loop-এ `key(item.id) { Row(item) }` দিলে ক্রম বদলালেও পরিচয় ঠিক থাকে।

### Activity lifecycle বনাম Composition lifecycle

| | Activity | Composable |
|---|---|---|
| ধাপ | onCreate → onStart → onResume → onPause → onStop → onDestroy | Enter → Recompose* → Leave |
| কে নিয়ন্ত্রণ করে | Android system | Compose runtime (state অনুযায়ী) |
| "দেখা যাচ্ছে" মানে | STARTED/RESUMED | Composition-এ থাকা মানেই দেখা যাচ্ছে না (যেমন background-এ app) |
| Rotation-এ | Destroy + Create | পুরো composition নতুন |

গুরুত্বপূর্ণ: App background-এ গেলে (Home চাপলে) Activity STOPPED, কিন্তু composition **থেকে যায়**। তাই location update বা sensor শোনার মতো কাজ "composition-এ আছি" দেখে চালালে background-এও চলবে — battery নষ্ট। এর জন্য lifecycle-aware API লাগে (নিচে দেখবে)।

### `LaunchedEffect` — composable-এর জীবনকালে suspend কাজ

```kotlin
LaunchedEffect(key1, key2) {
    // composition-এ ঢুকলে coroutine শুরু
    // key বদলালে: পুরোনো coroutine cancel → নতুন শুরু
    // composition ছাড়লে: cancel
}
```

```kotlin
@Composable
fun NoteDetail(noteId: NoteId, load: suspend (NoteId) -> Note?) {
    var note by remember { mutableStateOf<Note?>(null) }
    LaunchedEffect(noteId) {            // ID বদলালে আবার load, পুরোনোটা cancel
        note = null
        note = load(noteId)
    }
    Text(note?.title ?: "লোড হচ্ছে…")
}
```

`LaunchedEffect(Unit)` বা `LaunchedEffect(true)` — শুধু প্রথম enter-এ একবার।

### `DisposableEffect` — নিবন্ধন ও পরিষ্কার

Listener/callback যোগ করলে অবশ্যই সরাতে হবে:

```kotlin
@Composable
fun LifecycleLogger(lifecycleOwner: LifecycleOwner = LocalLifecycleOwner.current) {
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event -> Log.d("Lifecycle", "event = $event") }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {                                   // বাধ্যতামূলক
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }
}
```

`onDispose` চলে: composable বেরিয়ে গেলে, বা key বদলালে (নতুন effect চালানোর আগে)।

### `SideEffect` — প্রতি সফল recomposition-এর পরে

Compose state-কে বাইরের (non-Compose) object-এর সাথে sync করতে:

```kotlin
@Composable
fun AnalyticsUser(userId: String, analytics: Analytics) {
    SideEffect {
        analytics.setUserProperty("user_id", userId)   // composition সফল হলে তবেই
    }
}
```

এটা কম লাগে। কাজটা suspend বা cleanup দরকার হলে `LaunchedEffect`/`DisposableEffect`।

### `rememberCoroutineScope` — event থেকে coroutine

`LaunchedEffect` composition দিয়ে চালিত। কিন্তু **click-এ** coroutine শুরু করতে চাইলে:

```kotlin
val scope = rememberCoroutineScope()
val snackbar = remember { SnackbarHostState() }
val listState = rememberLazyListState()

Button(onClick = {
    scope.launch { listState.animateScrollToItem(0) }        // suspend API
    scope.launch { snackbar.showSnackbar("ওপরে গেলাম") }
}) { Text("ওপরে") }
```

Scope composable বেরিয়ে গেলে cancel হয়।

> Business কাজ (save, network) এভাবে করো না — composable বেরিয়ে গেলে মাঝপথে cancel হবে। ওগুলো ViewModel-এর `viewModelScope`-এ। `rememberCoroutineScope` UI কাজের জন্য: scroll, animation, snackbar, drawer।

### `rememberUpdatedState` — stale callback সমস্যা

```kotlin
@Composable
fun SplashTimeout(onTimeout: () -> Unit) {
    // ❌ সমস্যা: LaunchedEffect(Unit) একবারই চলে; ৩ সেকেন্ডের মাঝে parent নতুন onTimeout দিলে
    //    আমরা পুরোনোটাই ডাকব (stale)
    // ✅ সমাধান:
    val currentOnTimeout by rememberUpdatedState(onTimeout)
    LaunchedEffect(Unit) {
        delay(3000)
        currentOnTimeout()      // সর্বশেষ lambda
    }
}
```

`onTimeout`-কে key বানালে কী হতো? Lambda বদলালেই timer আবার শুরু — ভুল। তাই: **effect restart করতে চাই না কিন্তু সর্বশেষ মান চাই** → `rememberUpdatedState`।

### `produceState` — non-Compose উৎস থেকে State

```kotlin
@Composable
fun rememberNoteCount(repo: NoteRepository): State<Int?> =
    produceState<Int?>(initialValue = null, repo) {
        value = repo.count()           // suspend
    }
```

### `snapshotFlow` — Compose state → Flow

```kotlin
val listState = rememberLazyListState()
LaunchedEffect(listState) {
    snapshotFlow { listState.firstVisibleItemIndex }
        .map { it > 0 }
        .distinctUntilChanged()
        .collect { scrolled -> analytics.log("scrolled=$scrolled") }
}
```

### Effect key বেছে নেওয়ার নিয়ম

- Effect যে মানগুলো **ব্যবহার করে এবং বদলালে নতুন করে শুরু হওয়া উচিত** → key
- যে মান ব্যবহার করে কিন্তু restart চাই না → `rememberUpdatedState`
- কখনো key ছাড়া (`LaunchedEffect(Unit)`) কিন্তু ভেতরে বদলাতে পারে এমন parameter সরাসরি পড়া — stale bug

### Lifecycle-aware কাজ

Compose-এ Activity lifecycle বুঝতে:

```kotlin
// lifecycle-runtime-compose
LifecycleResumeEffect(Unit) {
    camera.start()
    onPauseOrDispose { camera.stop() }
}

LifecycleStartEffect(locationClient) {
    locationClient.startUpdates()
    onStopOrDispose { locationClient.stopUpdates() }
}

// শুধু STARTED অবস্থায় flow collect — অধ্যায় ১২
val notes by viewModel.notes.collectAsStateWithLifecycle()
```

## ❓ কেন effect API

- Composable বারবার চলে, তাই "একবার করো" বা "পরিষ্কার করো" ধরনের কাজের জন্য নিয়ন্ত্রিত জায়গা লাগে
- Effect API composition lifecycle-এর সাথে বাঁধা — leak হয় না, পুরোনো কাজ cancel হয়

## ⚖️ কোন effect কখন

| প্রয়োজন | API |
|---|---|
| Composable দেখা দিলে / key বদলালে suspend কাজ | `LaunchedEffect(key)` |
| Listener register + unregister | `DisposableEffect(key) { ...; onDispose { } }` |
| প্রতি recomposition-এর পর বাইরের object sync | `SideEffect` |
| Click/event থেকে UI coroutine (scroll, snackbar) | `rememberCoroutineScope()` |
| দীর্ঘ effect-এ সর্বশেষ lambda/মান | `rememberUpdatedState` |
| Suspend/callback উৎস থেকে `State` | `produceState` |
| Compose state পরিবর্তনকে Flow হিসেবে | `snapshotFlow` |
| Activity resume/start-এর সাথে বাঁধা কাজ | `LifecycleResumeEffect` / `LifecycleStartEffect` |
| Business কাজ (save, sync) | ViewModel — effect নয় |

## 🛠️ ধাপে ধাপে উদাহরণ: Note detail screen-এ effect

```kotlin
// ফাইল: ui/detail/NoteDetailScreen.kt
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NoteDetailScreen(
    state: NoteDetailState,                 // অধ্যায় ৪-এর sealed state
    message: String?,                       // ViewModel থেকে one-off বার্তা
    onMessageShown: () -> Unit,
    onBack: () -> Unit,
    onScreenViewed: (NoteId) -> Unit,
) {
    val snackbarHostState = remember { SnackbarHostState() }
    val scrollState = rememberScrollState()
    val scope = rememberCoroutineScope()

    // ১. বার্তা এলে snackbar — message বদলালে নতুন করে
    val currentOnMessageShown by rememberUpdatedState(onMessageShown)
    LaunchedEffect(message) {
        if (message != null) {
            snackbarHostState.showSnackbar(message)     // suspend — dismiss না হওয়া পর্যন্ত
            currentOnMessageShown()
        }
    }

    // ২. Analytics: note-টা দেখা হলে একবার (প্রতি ID-তে)
    if (state is NoteDetailState.Found) {
        LaunchedEffect(state.note.id) { onScreenViewed(state.note.id) }
    }

    // ৩. Screen চালু থাকা অবস্থায় display জাগিয়ে রাখা — পড়ার সময় screen নিভবে না
    val view = LocalView.current
    DisposableEffect(view) {
        view.keepScreenOn = true
        onDispose { view.keepScreenOn = false }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text((state as? NoteDetailState.Found)?.note?.title ?: "") },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "পেছনে") }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) },
        floatingActionButton = {
            // ৪. Click → UI coroutine
            if (scrollState.value > 0) {
                SmallFloatingActionButton(onClick = { scope.launch { scrollState.animateScrollTo(0) } }) {
                    Icon(Icons.Default.KeyboardArrowUp, "ওপরে যাও")
                }
            }
        },
    ) { padding ->
        Box(Modifier.padding(padding).fillMaxSize()) {
            when (state) {
                NoteDetailState.Loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                NoteDetailState.Missing -> Text("নোটটা আর নেই", Modifier.align(Alignment.Center))
                is NoteDetailState.Failure -> Text(state.message, Modifier.align(Alignment.Center))
                is NoteDetailState.Found -> Text(
                    state.note.body,
                    modifier = Modifier.verticalScroll(scrollState).padding(16.dp),
                )
            }
        }
    }
}
```

## 🔍 Code walkthrough

- **Effect ১:** `message` key। নতুন বার্তা → পুরোনো snackbar coroutine cancel, নতুনটা দেখায়। দেখানো শেষে `onMessageShown()` — ViewModel বার্তা মুছে দেয়, যাতে rotation-এ আবার না আসে।
- **Effect ২:** `if` এর ভেতরে `LaunchedEffect` — state `Found` না হলে effect composition-এই নেই। Key `note.id` — একই note-এ recompose হলে আবার log হয় না।
- **Effect ৩:** `DisposableEffect` — screen ছেড়ে গেলে `keepScreenOn` বন্ধ। না করলে অন্য screen-এও display জাগা থাকত।
- **৪:** `scrollState.value > 0` composition-এ পড়া হচ্ছে — scroll-এর প্রতি pixel-এ recompose হবে। উন্নত করো: `val showUp by remember { derivedStateOf { scrollState.value > 0 } }` (অধ্যায় ৮)।

```mermaid
sequenceDiagram
  participant VM as ViewModel
  participant S as NoteDetailScreen
  participant E as LaunchedEffect(message)
  VM->>S: message = "সংরক্ষিত"
  S->>E: key বদলেছে → নতুন coroutine
  E->>E: showSnackbar() — suspend
  Note over E: user dismiss / timeout
  E->>VM: onMessageShown()
  VM->>S: message = null
  S->>E: key বদলেছে → কিছু করে না
```

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| Composable body-তে সরাসরি suspend/side effect | বারবার চলে | Effect API |
| `LaunchedEffect(Unit)` কিন্তু ভেতরে বদলানো parameter | পুরোনো মান ব্যবহার (stale) | Key দাও অথবা `rememberUpdatedState` |
| Lambda/object-কে key | প্রতি recomposition-এ নতুন lambda → effect বারবার restart | স্থির key (ID) + `rememberUpdatedState` |
| `DisposableEffect`-এ `onDispose` খালি | Listener leak | সত্যিকারের cleanup লেখো |
| `rememberCoroutineScope` দিয়ে save | Screen ছাড়লে save মাঝপথে cancel | ViewModel |
| Composition-এ থাকা মানে visible ভাবা | Background-এ sensor চলতে থাকে | `LifecycleStartEffect` / `collectAsStateWithLifecycle` |
| `LaunchedEffect`-এর ভেতরে `catch (e: Exception)` | Cancel ঠিকমতো হয় না | `CancellationException` re-throw |

## 🏋️ অনুশীলন

1. **সহজ:** `LifecycleLogger` screen-এ লাগিয়ে Home চাপো, ফিরে এসো, rotate করো। *প্রত্যাশিত:* ON_PAUSE, ON_STOP, ON_START, ON_RESUME… Logcat-এ।
2. **মাঝারি:** `SplashTimeout` বানাও — ২ সেকেন্ড পর `onTimeout`। Parent ১ সেকেন্ড পরে ভিন্ন `onTimeout` দিক। `rememberUpdatedState` সহ ও ছাড়া পার্থক্য দেখো।
3. **মাঝারি:** `snapshotFlow` দিয়ে LazyColumn-এর শেষ item দেখা গেলে `onLoadMore()` ডাকো (pagination-এর শুরু)। `distinctUntilChanged` কেন লাগে?
4. **কঠিন:** একটা `rememberBatteryLevel(): State<Int>` বানাও — `DisposableEffect` দিয়ে `ACTION_BATTERY_CHANGED` BroadcastReceiver register/unregister করে (অধ্যায় ১৪-এর পূর্বাভাস)।
5. **কঠিন:** উপরের ৪ নং পয়েন্টের FAB-কে `derivedStateOf` দিয়ে উন্নত করে Layout Inspector-এ recomposition count আগে-পরে তুলনা করো।

```quiz
Click-এ list-কে animate করে ওপরে নিতে কোনটা ব্যবহার করবে?
- LaunchedEffect(Unit)
+ rememberCoroutineScope() দিয়ে scope.launch { listState.animateScrollToItem(0) }
- SideEffect
> Event (click) থেকে UI-সংক্রান্ত suspend কাজ শুরু করতে rememberCoroutineScope। LaunchedEffect composition বা key-এর পরিবর্তনে চলে, click-এ নয়।
```

## ✅ Checkpoint

- [ ] Composable enter/recompose/leave এবং Activity lifecycle-এর পার্থক্য বোঝাতে পারো
- [ ] চারটা মূল effect API-র কোনটা কোন সমস্যায় — বলতে পারো
- [ ] সঠিক effect key বাছতে পারো
- [ ] Stale callback চিনে `rememberUpdatedState` দিয়ে ঠিক করতে পারো
- [ ] Lifecycle-aware effect দিয়ে background-এ অপ্রয়োজনীয় কাজ বন্ধ রাখতে পারো

## 📚 Official references

- [Lifecycle of composables](https://developer.android.com/develop/ui/compose/lifecycle)
- [Side-effects in Compose](https://developer.android.com/develop/ui/compose/side-effects)
- [Integrate Lifecycle with Compose](https://developer.android.com/topic/libraries/architecture/compose)
- [Handling lifecycles](https://developer.android.com/topic/libraries/architecture/lifecycle)
- [UI events](https://developer.android.com/topic/architecture/ui-layer/events)
