# অধ্যায় 8: Compose state ও recomposition

## 🎯 শেখার লক্ষ্য

- Snapshot state ও recomposition কীভাবে কাজ করে — মানসিক মডেল তৈরি করতে
- `mutableStateOf`, `remember`, `rememberSaveable` সঠিকভাবে ব্যবহার করতে
- State **কোথায় পড়া হচ্ছে** তা recomposition-এর পরিধি ঠিক করে — বুঝতে
- `derivedStateOf`, immutability ও stability দিয়ে অপ্রয়োজনীয় recomposition কমাতে
- Configuration change বনাম process death আলাদা করে state কোথায় রাখবে ঠিক করতে

## 📋 পূর্বশর্ত

- অধ্যায় ৬–৭; অধ্যায় ৬-এর `BadCounter` অনুশীলন

## 💡 মূল ধারণা

### কেন `var count = 0` কাজ করে না

```kotlin
@Composable
fun BadCounter() {
    var count = 0                        // প্রতিবার function চললে আবার 0
    Button(onClick = { count++ }) {      // count বাড়ে, কিন্তু Compose জানে না
        Text("গণনা: $count")
    }
}
```

দুটো সমস্যা:
1. Compose জানে না `count` বদলেছে → আবার চালায় না (recompose হয় না)
2. আবার চালালেও `count = 0` থেকে শুরু হতো

### সমাধান: observable state + remember

```kotlin
@Composable
fun Counter() {
    var count by remember { mutableStateOf(0) }
    Button(onClick = { count++ }) {
        Text("গণনা: $count")
    }
}
```

- `mutableStateOf(0)` — একটা **snapshot state** object। এর মান কে পড়ছে Compose তা ট্র্যাক করে; মান বদলালে সেই পাঠকদের আবার চালাতে নির্ধারণ (schedule) করে।
- `remember { }` — প্রথম composition-এ block চালিয়ে ফল জমা রাখে; পরের recomposition-এ জমা মান ফেরত দেয়।
- `by` — property delegate; `count.value` না লিখে সরাসরি `count`।

Primitive-এর জন্য বিশেষ ভার্সন আছে (boxing কম): `mutableIntStateOf(0)`, `mutableFloatStateOf`, `mutableLongStateOf`।

### Recomposition চক্র

```mermaid
sequenceDiagram
  participant U as User
  participant S as count (State)
  participant C as Compose runtime
  participant UI as Counter()
  U->>UI: বাটনে tap
  UI->>S: count++ (0 → 1)
  S->>C: "আমাকে Text-এর lambda পড়েছিল"
  C->>C: পরের frame-এ invalidate
  C->>UI: শুধু প্রভাবিত scope আবার চালাও
  UI->>S: count পড়ো = 1
  UI-->>U: "গণনা: 1"
```

গুরুত্বপূর্ণ বৈশিষ্ট্য:

- **Recomposition আশাবাদী ও বাতিলযোগ্য** — নতুন মান এলে চলমান recomposition বাদ দিয়ে আবার শুরু হতে পারে
- **Skip করা যায়** — যে composable-এর input বদলায়নি, Compose তাকে আবার না চালিয়ে আগের ফল রাখে
- **যতটা ছোট সম্ভব** — শুধু state যেখানে পড়া হয়েছে সেই "restart scope" আবার চলে

### State read location

যেখানে state **পড়া** হয়, সেখানেই recomposition হয়। তাই দেরিতে পড়া = কম কাজ:

```kotlin
// ❌ scroll-এর প্রতিটা pixel-এ পুরো Header recompose
@Composable
fun Header(scroll: ScrollState) {
    val offset = scroll.value                      // composition-এ পড়লাম
    Image(..., modifier = Modifier.offset(y = (offset / 2).dp))
}

// ✅ lambda-modifier: layout ধাপে পড়া — recomposition একদম হয় না
@Composable
fun Header(scroll: ScrollState) {
    Image(..., modifier = Modifier.offset { IntOffset(0, scroll.value / 2) })
}
```

Compose-এর তিনটা phase: **Composition → Layout → Draw**। State যদি layout/draw phase-এ পড়া যায় (`offset { }`, `drawBehind { }`, `graphicsLayer { }`), composition পুরোপুরি এড়ানো যায়।

### `remember` বনাম `rememberSaveable`

| | `remember` | `rememberSaveable` |
|---|---|---|
| Recomposition | ✅ টেকে | ✅ টেকে |
| Composition ছাড়লে (যেমন `if` false) | ❌ হারায় | ❌ হারায় (navigation back stack-এ থাকলে টেকে) |
| Configuration change (rotation, dark mode, ভাষা) | ❌ হারায় | ✅ টেকে |
| Process death | ❌ | ✅ টেকে (Bundle-এ save) |
| কী রাখা যায় | যেকোনো object | Bundle-এ যায় এমন: primitive, String, Parcelable, বা custom `Saver` |

```kotlin
var query by rememberSaveable { mutableStateOf("") }

// Custom type-এর জন্য Saver
data class Draft(val title: String, val body: String)
val DraftSaver = listSaver<Draft, String>(
    save = { listOf(it.title, it.body) },
    restore = { Draft(it[0], it[1]) },
)
var draft by rememberSaveable(stateSaver = DraftSaver) { mutableStateOf(Draft("", "")) }
```

> ⚠️ Bundle-এর আকার সীমিত (~১ MB পুরো transaction)। বড় list বা bitmap `rememberSaveable`-এ রাখবে না — শুধু ID বা ছোট input।

### `remember` key

`remember(key) { }` — key বদলালে আবার হিসাব:

```kotlin
val formatter = remember(locale) { DateTimeFormatter.ofPattern("d MMM", locale) }
```

### `derivedStateOf`

অন্য state থেকে হিসাব করা মান, যা **কম ঘন ঘন** বদলায়:

```kotlin
val listState = rememberLazyListState()
// firstVisibleItemIndex প্রতি scroll-এ বদলায়; কিন্তু showButton শুধু true/false-এর মধ্যে বদলালেই recompose
val showScrollToTop by remember {
    derivedStateOf { listState.firstVisibleItemIndex > 3 }
}
```

`derivedStateOf` লাগবে না যখন input ও output সমান হারে বদলায়:

```kotlin
// ❌ অপ্রয়োজনীয় — fullName প্রতিবার first/last বদলালেই বদলায়
val fullName by remember { derivedStateOf { "$first $last" } }
// ✅ সাধারণ হিসাব
val fullName = "$first $last"
```

### Immutability ও stability

Compose কোনো composable skip করতে পারে যদি তার সব parameter **stable** হয় এবং আগের মানের সমান (`equals`) হয়।

**Stable** মানে: Compose বিশ্বাস করতে পারে যে মান বদলালে সে জানতে পারবে। Stable ধরা হয়:
- Primitive, `String`, function type (lambda)
- সব property `val` ও stable type এমন `data class`
- `State<T>`/`MutableState<T>`

Unstable ধরা হয়:
- `var` property আছে এমন class
- `List<T>`, `Map`, `Set` (interface — ভেতরে `MutableList` থাকতে পারে) — **Kotlin 2.0.20+ এর strong skipping mode** চালু থাকলে unstable parameter-ও instance equality (`===`) দিয়ে skip হয়; এখন এটা default
- অন্য module-এর class যেটা Compose compiler দেখেনি

উপায়:

```kotlin
@Immutable                                   // "আমি প্রতিশ্রুতি দিচ্ছি, কখনো বদলাবে না"
data class NotesUi(val notes: List<Note>)

// অথবা kotlinx.collections.immutable
data class NotesUi(val notes: ImmutableList<Note>)
```

> নিয়ম: আগে **mutable জিনিস বাদ দাও** (data class-এ `val`, নতুন list দিয়ে update)। Stability annotation শুধু তখন, যখন Layout Inspector-এ সত্যিই অপ্রয়োজনীয় recomposition দেখো।

### State কোথায় রাখব — configuration change বনাম process death

```mermaid
flowchart TD
  Q{কোন ধরনের state?} --> A[শুধু UI element-এর<br/>যেমন expand, scroll]
  Q --> B[User-এর input<br/>যেমন search query, draft]
  Q --> C[Screen data<br/>যেমন note list]
  Q --> D[স্থায়ী data<br/>যেমন note, settings]
  A --> A1["remember<br/>(বা rememberSaveable যদি rotation-এ রাখা দরকার)"]
  B --> B1["rememberSaveable<br/>অথবা ViewModel + SavedStateHandle"]
  C --> C1["ViewModel<br/>(rotation টেকে, process death-এ আবার load)"]
  D --> D1["Room / DataStore<br/>(সব কিছু টেকে)"]
```

| ঘটনা | কী হয় | কী টেকে |
|---|---|---|
| Recomposition | Function আবার চলে | `remember`-এর সবকিছু |
| Configuration change | Activity destroy+create, composition নতুন | `rememberSaveable`, ViewModel |
| Process death (background-এ system memory নিল) | পুরো process মারা যায়; user ফিরলে নতুন process, শেষ screen পুনরুদ্ধার | `rememberSaveable`, `SavedStateHandle`, disk |
| User swipe করে app বন্ধ | সব শেষ | শুধু disk |

Process death test: Developer options → **"Don't keep activities"** চালু, অথবা app background-এ রেখে `adb shell am kill com.example.studynotes`।

## ❓ কেন

- সঠিক state API = rotation-এ form-এর লেখা হারানো, scroll position হারানো বন্ধ
- Read location ও `derivedStateOf` বোঝা = smooth scroll ও animation
- Immutable data = সঠিক ও দ্রুত skip

## ⚖️ কখন কোনটা

| প্রয়োজন | ব্যবহার | এড়াও |
|---|---|---|
| ছোট UI-only flag (dropdown খোলা) | `remember { mutableStateOf() }` | ViewModel |
| Text input, selected tab | `rememberSaveable` | `remember` (rotation-এ হারায়) |
| Screen-এর business data | ViewModel-এর StateFlow (অধ্যায় ১২, ১৫) | Composable-এ `remember` |
| ঘন ঘন বদলানো state থেকে কম বদলানো boolean | `derivedStateOf` | সরাসরি হিসাব (অতিরিক্ত recompose) |
| Scroll/animation-এ position | Lambda modifier (`offset { }`, `graphicsLayer { }`) | Composition-এ পড়া |
| State-এর মধ্যে list | Immutable `List` + নতুন list | `mutableListOf` রেখে `add` |

## 🛠️ ধাপে ধাপে উদাহরণ: Study timer ও note draft

```kotlin
// ফাইল: ui/timer/StudyTimerCard.kt
@Composable
fun StudyTimerCard(modifier: Modifier = Modifier) {
    // rotation-এ টিকবে
    var elapsedSeconds by rememberSaveable { mutableIntStateOf(0) }
    var running by rememberSaveable { mutableStateOf(false) }

    // শুধু UI: details দেখানো — rotation-এ হারালে সমস্যা নেই
    var showDetails by remember { mutableStateOf(false) }

    // প্রতি সেকেন্ডে বদলায়, কিন্তু "লক্ষ্য পূর্ণ" শুধু একবার false→true
    val goalReached by remember { derivedStateOf { elapsedSeconds >= 25 * 60 } }

    // running হলে প্রতি সেকেন্ডে বাড়াও (LaunchedEffect — অধ্যায় ১০-এ বিস্তারিত)
    LaunchedEffect(running) {
        while (running) {
            delay(1000)
            elapsedSeconds++
        }
    }

    Card(modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text(
                text = "%02d:%02d".format(elapsedSeconds / 60, elapsedSeconds % 60),
                style = MaterialTheme.typography.displayMedium,
            )
            if (goalReached) {
                Text("🎉 ২৫ মিনিট পূর্ণ!", color = MaterialTheme.colorScheme.primary)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { running = !running }) { Text(if (running) "থামাও" else "শুরু") }
                OutlinedButton(onClick = { running = false; elapsedSeconds = 0 }) { Text("রিসেট") }
                TextButton(onClick = { showDetails = !showDetails }) { Text("বিস্তারিত") }
            }
            if (showDetails) {
                Text("মোট ${elapsedSeconds / 60} মিনিট পড়েছ")
            }
        }
    }
}
```

Draft editor — custom Saver:

```kotlin
data class NoteDraft(val title: String = "", val body: String = "")

private val NoteDraftSaver = mapSaver(
    save = { mapOf("t" to it.title, "b" to it.body) },
    restore = { NoteDraft(it["t"] as String, it["b"] as String) },
)

@Composable
fun DraftEditor(onSave: (NoteDraft) -> Unit) {
    var draft by rememberSaveable(stateSaver = NoteDraftSaver) { mutableStateOf(NoteDraft()) }
    val canSave = draft.title.isNotBlank() && draft.title.length <= 80   // সাধারণ হিসাব, derivedStateOf লাগে না

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = draft.title,
            onValueChange = { draft = draft.copy(title = it) },   // immutable update
            label = { Text("শিরোনাম") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = draft.body,
            onValueChange = { draft = draft.copy(body = it) },
            label = { Text("বিস্তারিত") },
            minLines = 4,
            modifier = Modifier.fillMaxWidth(),
        )
        Button(onClick = { onSave(draft); draft = NoteDraft() }, enabled = canSave) {
            Text("সংরক্ষণ")
        }
    }
}
```

## 🔍 Code walkthrough

- `elapsedSeconds` ও `running` → `rememberSaveable`: phone ঘোরালেও timer চলতে থাকে।
- `showDetails` → `remember`: rotation-এ বন্ধ হয়ে যায় — গ্রহণযোগ্য।
- `goalReached` → `derivedStateOf`: ১৫০০ বার `elapsedSeconds` বদলালেও "🎉" অংশের জন্য recompose একবার।
- `LaunchedEffect(running)` — `running` বদলালে পুরোনো loop cancel, নতুন শুরু।
- `draft.copy(title = it)` — নতুন object, তাই Compose বদল ধরে।
- `rememberSaveable(stateSaver = NoteDraftSaver)` — process death-এও draft ফিরে আসে।

⚠️ সীমা: এই timer app background-এ গেলেও coroutine চলে, কিন্তু process মারা গেলে বা app বন্ধ হলে সময় গোনা থামে। বাস্তব timer-এর জন্য **শুরুর timestamp** save করে হিসাব করা ভালো — অনুশীলন ৪।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| `remember` ছাড়া `mutableStateOf` | প্রতি recomposition-এ রিসেট (lint সতর্ক করে) | `remember { }` |
| `remember` দিয়ে input | Rotation-এ লেখা হারায় | `rememberSaveable` |
| বড় list `rememberSaveable`-এ | `TransactionTooLargeException` crash | ViewModel/DB, শুধু ID save |
| `mutableStateOf(mutableListOf())` + `add` | UI আপডেট হয় না | `list = list + item` বা `mutableStateListOf()` |
| Scroll value composition-এ পড়া | প্রতি frame recompose, jank | Lambda modifier |
| সবখানে `derivedStateOf` | অতিরিক্ত overhead | শুধু input বেশি বদলায়, output কম |
| Composable-এর ভেতর state লেখা (click ছাড়া) | Infinite recomposition loop | Event/effect-এ লেখো |

Debug: Android Studio **Layout Inspector** → "Show Recomposition Counts" — কোন composable কতবার recompose হচ্ছে দেখা যায়।

## 🏋️ অনুশীলন

1. **সহজ:** অধ্যায় ৬-এর `BadCounter`-কে ঠিক করো। Rotation-এ গণনা টিকছে কি না দেখো; না টিকলে `rememberSaveable`।
2. **মাঝারি:** LazyColumn-এ ৫০টা note দেখাও এবং `derivedStateOf` দিয়ে "⬆ ওপরে যাও" FAB দেখাও যখন প্রথম দৃশ্যমান item > 5। Layout Inspector-এ recomposition count মিলিয়ে দেখো।
3. **মাঝারি:** "Don't keep activities" চালু করে `DraftEditor`-এ লিখে Home চাপো, আবার খোলো। *প্রত্যাশিত:* লেখা ফিরে এসেছে।
4. **কঠিন:** Timer-কে `startedAtMillis: Long?` ও `accumulatedMillis: Long` দিয়ে লেখো যাতে process death-এর পরেও সঠিক সময় দেখায়। (`SystemClock.elapsedRealtime()` vs `System.currentTimeMillis()` কোনটা — কেন?)
5. **কঠিন:** একটা `Header` বানাও যেখানে scroll-এর সাথে ছবি parallax করে। প্রথমে `Modifier.offset(y = ...)`, পরে `Modifier.graphicsLayer { translationY = ... }` দিয়ে recomposition count তুলনা করো।

```quiz
Phone rotate করার পর কোনটা টিকে থাকে?
- শুধু `remember`-এ রাখা মান
+ `rememberSaveable` ও ViewModel-এ রাখা মান
- কিছুই না
> Configuration change-এ composition নতুন করে তৈরি হয়, তাই `remember` হারায়। `rememberSaveable` Bundle-এ save হয়, ViewModel Activity recreation-এর বাইরে বাঁচে।
```

## ✅ Checkpoint

- [ ] `remember` + `mutableStateOf` কেন দুটোই লাগে — বোঝাতে পারো
- [ ] Recomposition কোন scope-এ হবে আন্দাজ করতে পারো
- [ ] `remember` / `rememberSaveable` / ViewModel / DB থেকে সঠিকটা বাছতে পারো
- [ ] `derivedStateOf` কখন লাগে, কখন লাগে না — বলতে পারো
- [ ] Process death test করতে পারো

## 📚 Official references

- [State and Jetpack Compose](https://developer.android.com/develop/ui/compose/state)
- [Save UI state in Compose](https://developer.android.com/develop/ui/compose/state-saving)
- [Compose phases](https://developer.android.com/develop/ui/compose/phases)
- [Stability in Compose](https://developer.android.com/develop/ui/compose/performance/stability)
- [Strong skipping mode](https://developer.android.com/develop/ui/compose/performance/stability/strongskipping)
- [Compose performance best practices](https://developer.android.com/develop/ui/compose/performance/bestpractices)
- [Lifecycle of composables](https://developer.android.com/develop/ui/compose/lifecycle)
