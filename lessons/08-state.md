# অধ্যায় 8: State management — state, recomposition ও কোথায় state রাখবে

> Compose-এ UI হলো state-এর একটা function: **UI = f(state)**। State বদলালে Compose নিজে UI আবার আঁকে। তাই প্রশ্ন দুটো: state কীভাবে বানাবো যাতে Compose বদল টের পায়, আর state কোথায় রাখবো যাতে rotate, back stack, process death পেরিয়ে যতটা দরকার ততটাই টেকে। এই অধ্যায়ে একটা `var count = 0` থেকে শুরু করে ViewModel-এর screen state পর্যন্ত, ধাপে ধাপে।

## 🎯 শেখার লক্ষ্য

অধ্যায়টা সহজ থেকে কঠিনের দিকে সাজানো — ক্রম মেনে পড়ো:

| ধাপ | অংশ | কী শিখবে |
|---|---|---|
| ভিত্তি | 💡, ১–৩ | State, event, composition; `mutableStateOf` + `remember`; recomposition কীভাবে, কতটুকু চলে |
| State-এর আকার | ৪–৫ | List/map/object state; `remember` key, `key()`, identity |
| টিকিয়ে রাখা | ৬ | `rememberSaveable`, `Saver`, configuration change ও process death |
| বাইরের উৎস | ৭–৮ | Flow → State (`collectAsStateWithLifecycle`, `produceState`), State → Flow (`snapshotFlow`), `derivedStateOf` |
| Performance | ৯–১০ | Phase ও read location, stability, skipping, compiler report |
| কে মালিক | ১১–১৩ | Hoisting ও UDF, plain state holder, ViewModel-এ screen UI state, `SavedStateHandle` |
| App-জোড়া ও বিশেষ state | ১৪–১৬ | `CompositionLocal`, `TextFieldState`, snapshot system |
| সিদ্ধান্ত ও যাচাই | ১৭–১৮ | কোন state কোথায় — পূর্ণ সিদ্ধান্ত-ছক; state-এর test |

## 📋 পূর্বশর্ত

- অধ্যায় ৬–৭ (প্রথম screen, layout); অধ্যায় ৬-এর `BadCounter` অনুশীলন
- অংশ ৭ ও ১৩-তে Flow/ViewModel আসে — অধ্যায় ১২ ও ১৫ পরে গভীরে; এখানে শুধু state-এর দিকটা
- ⚠️ **Version যাচাই করো:** [Compose BOM](https://developer.android.com/develop/ui/compose/bom), [Lifecycle releases](https://developer.android.com/jetpack/androidx/releases/lifecycle)। `TextFieldState`-যুক্ত Material 3 TextField আর কিছু API নতুন।

---

## 💡 মূল ধারণা

### State ও event

- **State** — সময়ের সাথে বদলাতে পারে এমন যেকোনো মান যা UI দেখায়: লেখা, checkbox টিক, list, loading চলছে কিনা, scroll position।
- **Event** — বাইরে থেকে আসা ঘটনা যা state বদলাতে চায়: tap, লেখা, network উত্তর, timer।

```mermaid
flowchart LR
  E["Event: tap, লেখা, network"] --> U["State update"]
  U --> S["নতুন state"]
  S --> R["Compose UI আবার আঁকে"]
  R --> E
```

এই চক্রই Compose app-এর পুরো জীবন। View system-এ তুমি `textView.text = ...` লিখে UI-কে **বদলাতে**; Compose-এ তুমি শুধু state বদলাও, UI **নিজে** মেলে।

### তিন ধরনের state

| ধরন | উদাহরণ | সাধারণত কোথায় |
|---|---|---|
| **UI element state** | Dropdown খোলা, কোন tab selected, scroll position, text field-এর লেখা | Composable-এ (`remember`) বা plain state holder |
| **Screen UI state** | নোটের list, loading/error, search ফলাফল | ViewModel |
| **App data** | Database-এর নোট, settings, login token | Room, DataStore, server — state-এর **উৎস** |

অধ্যায়ের বাকিটা এই তিনটাকে সঠিক জায়গায় বসানোর কৌশল।

### Composition — Compose আসলে কী করে

- **Composition**: তোমার `@Composable` function চালিয়ে Compose একটা UI tree বানায় ও মনে রাখে (slot table)।
- **Recomposition**: state বদলালে, যে function সেই state **পড়েছিল** সেগুলো আবার চালিয়ে tree আপডেট।
- Composable function তাই যেকোনো সময়, যতবার খুশি, যেকোনো ক্রমে চলতে পারে — **side effect-মুক্ত** হতে হবে (network call, file লেখা, log-এ গণনা বাড়ানো composable body-তে না — অধ্যায় ১০)।

---

## 1️⃣ কেন `var count = 0` কাজ করে না

```kotlin
@Composable
fun BadCounter() {
    var count = 0                        // ① প্রতিবার function চললে আবার 0
    Button(onClick = { count++ }) {      // ② count বাড়ে, কিন্তু Compose জানে না
        Text("গণনা: $count")
    }
}
```

দুটো আলাদা সমস্যা:

1. **Compose টের পায় না** — `count` সাধারণ Kotlin `var`। বদলালে কেউ Compose-কে বলে না যে আবার আঁকতে হবে।
2. **মনে থাকে না** — কোনোভাবে আবার চললেও প্রথম লাইনে আবার `0`।

দুই সমস্যার দুই সমাধান:

| সমস্যা | সমাধান |
|---|---|
| বদল টের পাওয়া | **Observable state** — `mutableStateOf` |
| Recomposition পেরিয়ে মনে রাখা | **`remember`** |

দুটো একসাথে লাগে — একটা দিয়ে অন্যটা হয় না।

```kotlin
// ❌ শুধু mutableStateOf — প্রতি recomposition-এ নতুন state object, আবার 0 (lint সতর্ক করে)
val count = mutableStateOf(0)

// ❌ শুধু remember — মনে থাকে, কিন্তু বদল টের পায় না
var count = remember { 0 }               // আসলে val-এর মতো, count++ UI বদলায় না
```

---

## 2️⃣ `mutableStateOf` + `remember`

```kotlin
@Composable
fun Counter() {
    var count by remember { mutableStateOf(0) }
    Button(onClick = { count++ }) {
        Text("গণনা: $count")
    }
}
```

- `mutableStateOf(0)` — একটা **snapshot state** object (`MutableState<Int>`)। কে এর `value` পড়ছে Compose তা লিখে রাখে; মান বদলালে সেই পাঠকদের আবার চালানোর ব্যবস্থা করে।
- `remember { }` — প্রথম composition-এ block চালিয়ে ফল জমা রাখে; পরের recomposition-এ জমা ফলটাই ফেরত দেয়।
- `by` — property delegate; `count.value` না লিখে সরাসরি `count`।

### তিনভাবে লেখা যায়

```kotlin
// ক) delegate — সবচেয়ে প্রচলিত (import androidx.compose.runtime.getValue / setValue লাগে)
var count by remember { mutableStateOf(0) }
count++

// খ) State object সরাসরি — child-এ পুরো State পাঠাতে চাইলে
val countState = remember { mutableStateOf(0) }
countState.value++

// গ) destructuring — value আর setter আলাদা
val (count, setCount) = remember { mutableStateOf(0) }
setCount(count + 1)
```

> `by` ব্যবহার করলে "Type 'MutableState<Int>' has no method 'getValue'" error এলে import বাকি: `import androidx.compose.runtime.getValue` ও `setValue`।

### Primitive-এর বিশেষ ভার্সন

```kotlin
var seconds by remember { mutableIntStateOf(0) }       // boxing নেই
var progress by remember { mutableFloatStateOf(0f) }
var startedAt by remember { mutableLongStateOf(0L) }
var ratio by remember { mutableDoubleStateOf(0.0) }
```

ঘন ঘন বদলায় এমন সংখ্যায় (timer, animation, drag) এগুলো ব্যবহার করো।

### Read-only হিসেবে দেখানো

State-এর মালিক লিখবে, বাকিরা শুধু পড়বে:

```kotlin
class TimerState {
    var seconds by mutableIntStateOf(0)
        private set                          // বাইরে থেকে শুধু পড়া

    fun tick() { seconds++ }
}

// বা State<T> দিয়ে
val count: State<Int> = countState           // MutableState-কে State হিসেবে পাঠাও
```

### `mutableStateOf`-এর equality policy

ডিফল্টে নতুন মান আগের সমান (`==`) হলে বদল ধরা হয় না, recomposition হয় না:

```kotlin
var name by remember { mutableStateOf("রিয়া") }
name = "রিয়া"                         // সমান — কিছুই ঘটে না
```

কদাচিৎ দরকার হয় অন্য policy: `mutableStateOf(x, referentialEqualityPolicy())` (`===`) বা `neverEqualPolicy()` (প্রতিটা লেখাই বদল)।

---

## 3️⃣ Recomposition — কী, কখন, কতটুকু

### চক্রটা

```mermaid
sequenceDiagram
  participant U as User
  participant S as count (State)
  participant C as Compose runtime
  participant UI as Counter()
  U->>UI: বাটনে tap
  UI->>S: count++ (0 থেকে 1)
  S->>C: "আমাকে Text-এর lambda পড়েছিল"
  C->>C: পরের frame-এ ওই scope invalidate
  C->>UI: শুধু প্রভাবিত scope আবার চালাও
  UI->>S: count পড়ো = 1
  UI-->>U: "গণনা: 1"
```

### Restart scope — ঠিক কতটুকু আবার চলে

State যেখানে **পড়া** হয়েছে, তার নিকটতম **restart scope** আবার চলে। সাধারণত প্রতিটা non-inline composable function ও composable lambda একটা scope।

```kotlin
@Composable
fun Screen() {
    Log.d("RC", "Screen")                        // ①
    var count by remember { mutableIntStateOf(0) }
    Header()                                     // ②
    Button(onClick = { count++ }) {
        Log.d("RC", "Button content")            // ③
        Text("গণনা: $count")                    // count এখানে পড়া
    }
}

@Composable fun Header() { Log.d("RC", "Header"); Text("আমার counter") }
```

Tap করলে log-এ শুধু `Button content` — কারণ `count` পড়া হয়েছে Button-এর content lambda-র ভেতরে। `Screen` (①) আর `Header` (②) আবার চলে না।

### ⚠️ `Column`, `Row`, `Box` inline — নিজের scope নেই

```kotlin
@Composable
fun Screen() {
    var count by remember { mutableIntStateOf(0) }
    Column {                                     // inline — Screen-এর scope-এর অংশ
        Text("গণনা: $count")                    // এখানে পড়লে পুরো Screen recompose
        Button(onClick = { count++ }) { Text("+") }
        ExpensiveChart()                         // parameter না বদলালে skip হবে (অংশ ১০)
    }
}
```

`Column`-এর content lambda inline, তাই সেখানে state পড়া মানে বাইরের function-এ পড়া। সাধারণত সমস্যা নয় — বাকি child-রা skip হয়। কিন্তু ঘন ঘন বদলানো state (scroll, animation, timer) হলে ছোট আলাদা composable-এ পড়ো:

```kotlin
@Composable
fun Screen() {
    var count by remember { mutableIntStateOf(0) }
    Column {
        CountLabel { count }                     // lambda পাঠালাম — পড়া হবে CountLabel-এর ভেতরে
        Button(onClick = { count++ }) { Text("+") }
    }
}

@Composable fun CountLabel(count: () -> Int) = Text("গণনা: ${count()}")
```

### Recomposition-এর চারটা স্বভাব

1. **Skip করে** — parameter না বদলালে composable আবার চলে না (অংশ ১০)।
2. **আশাবাদী ও বাতিলযোগ্য** — চলার মাঝে নতুন state এলে চলমান recomposition বাদ দিয়ে আবার শুরু হতে পারে। তাই composable body-তে বাইরের জগৎ বদলানো (DB-তে লেখা, counter বাড়ানো) বিপজ্জনক।
3. **ক্রম নিশ্চিত নয়** — sibling composable-এর চলার ক্রমের ওপর নির্ভর কোরো না।
4. **ঘন ঘন চলতে পারে** — animation-এ প্রতি frame-এ। ভারী হিসাব `remember` বা ViewModel-এ।

### নিজে দেখা

Android Studio → **Layout Inspector** → "Show Recomposition Counts" — প্রতিটা composable কতবার recompose আর কতবার skip হলো দেখায়। এই অধ্যায়ের performance অংশগুলো এভাবে মিলিয়ে দেখো।

---

## 4️⃣ List, map ও object — state-এর ভেতরের বদল

`mutableStateOf` শুধু **reference বদল** টের পায়। ভেতরের বদল (list-এ add, object-এর field বদল) টের পায় না।

### ❌ Mutable collection state-এ

```kotlin
val notes by remember { mutableStateOf(mutableListOf<String>()) }
Button(onClick = { notes.add("নতুন") }) { Text("যোগ") }    // UI বদলায় না!
```

`notes`-এর reference একই আছে, তাই Compose জানে না।

### ✅ উপায় ১: Immutable list + নতুন list

```kotlin
var notes by remember { mutableStateOf(listOf<String>()) }
Button(onClick = { notes = notes + "নতুন" }) { Text("যোগ") }        // নতুন list = বদল
// মুছতে: notes = notes - item, বদলাতে: notes = notes.map { if (it.id == id) it.copy(...) else it }
```

### ✅ উপায় ২: Snapshot collection

```kotlin
val notes = remember { mutableStateListOf<String>() }        // SnapshotStateList — ভেতরের বদল observable
Button(onClick = { notes.add("নতুন") }) { Text("যোগ") }

val checked = remember { mutableStateMapOf<Long, Boolean>() } // SnapshotStateMap
checked[noteId] = true
```

| | Immutable list + copy | `mutableStateListOf` |
|---|---|---|
| বাইরে পাঠানো | নিরাপদ — কেউ বদলাতে পারে না | বাইরে `List<T>` হিসেবে দেখাও, নইলে যে কেউ বদলায় |
| বড় list-এ একটা item বদল | পুরো list কপি | সরাসরি |
| ViewModel / StateFlow | ✅ স্বাভাবিক পছন্দ | StateFlow-এ রাখা যায় না অর্থবহভাবে |
| `rememberSaveable` | সরাসরি (ছোট হলে) | নিজের Saver লাগে |

নিয়ম: ডিফল্টে **immutable + copy**। Composable-এর ভেতরে ঘন ঘন বদলানো বড় UI-only collection হলে snapshot collection।

### ❌ Object-এর `var` field

```kotlin
class Draft(var title: String)                  // সাধারণ var — observable না
val draft = remember { Draft("") }
TextField(draft.title, onValueChange = { draft.title = it })   // লেখা দেখা যায় না
```

### ✅ Immutable data class + `copy`

```kotlin
data class Draft(val title: String = "", val body: String = "")
var draft by remember { mutableStateOf(Draft()) }
TextField(draft.title, onValueChange = { draft = draft.copy(title = it) })
```

বা field-গুলোকেই state বানাও (state holder class — অংশ ১২):

```kotlin
class DraftState { var title by mutableStateOf("") }
```

---

## 5️⃣ `remember` গভীরে — key, identity, জীবনকাল

### `remember` কতক্ষণ মনে রাখে

`remember` মান রাখে যতক্ষণ composable **composition-এ আছে**। Composition ছাড়লেই (যেমন `if` false হলো) মান হারায়:

```kotlin
if (showTimer) {
    StudyTimer()          // showTimer false হলে StudyTimer-এর ভেতরের সব remember মুছে যায়
}
```

### Key — কখন আবার হিসাব

`remember(key1, key2) { }` — যেকোনো key বদলালে block আবার চলে:

```kotlin
@Composable
fun NoteDate(millis: Long, locale: Locale) {
    val formatter = remember(locale) { DateTimeFormatter.ofPattern("d MMM yyyy", locale) }   // ভাষা বদলালে নতুন
    val text = remember(millis, formatter) { formatter.format(Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault())) }
    Text(text)
}
```

**State-এর ক্ষেত্রেও key দাও** যখন state একটা input থেকে শুরু হয় আর input বদলালে state রিসেট দরকার:

```kotlin
@Composable
fun NoteTitleEditor(note: Note) {
    // ❌ note বদলালেও পুরনো লেখা থেকে যায় (প্রথম note-এর title দিয়ে একবারই শুরু)
    var title by remember { mutableStateOf(note.title) }

    // ✅ অন্য note এলে নতুন করে শুরু
    var title2 by remember(note.id) { mutableStateOf(note.title) }
}
```

### Identity — loop-এ `key()`

Compose state-কে **অবস্থান (call site + ক্রম)** দিয়ে চেনে। Loop-এ item-এর ক্রম বদলালে state ভুল item-এর সাথে চলে যায়:

```kotlin
Column {
    notes.forEach { note ->
        key(note.id) {                 // ① অবস্থান না, id দিয়ে চেনো
            ExpandableNoteRow(note)    // ভেতরে var expanded by remember { ... }
        }
    }
}
```

① `key()` ছাড়া ওপরে নতুন নোট যোগ হলে প্রতিটা row-এর `expanded` এক ঘর নিচে সরে যেত। `LazyColumn`-এ একই কাজ `items(notes, key = { it.id })`।

```mermaid
flowchart LR
  subgraph NoKey["key ছাড়া — অবস্থান দিয়ে"]
    A1["স্লট 0: expanded=true"] --- A2["নতুন নোট ওপরে এলো"] --- A3["স্লট 0 এখন নতুন নোট, expanded=true ভুল"]
  end
  subgraph WithKey["key(note.id) দিয়ে"]
    B1["id 7: expanded=true"] --- B2["নতুন নোট ওপরে এলো"] --- B3["id 7 এখনো expanded=true"]
  end
```

### Composable-এ ভারী হিসাব

```kotlin
// ❌ প্রতি recomposition-এ sort
val sorted = notes.sortedByDescending { it.updatedAt }

// ✅ notes বদলালেই শুধু
val sorted = remember(notes) { notes.sortedByDescending { it.updatedAt } }
```

খুব ভারী বা data-নির্ভর হিসাব হলে ViewModel-এ করাই ভালো (অংশ ১৩)।

---

## 6️⃣ `rememberSaveable` — rotate ও process death পেরিয়ে

### কী হয় rotate করলে

Configuration change (rotate, dark mode, ভাষা, window resize) হলে Activity নতুন করে তৈরি হয় → composition নতুন → **সব `remember` হারায়**।

`rememberSaveable` মান **Bundle**-এ save করে (Activity-র saved instance state), তাই টেকে — এমনকি process death-এও।

```kotlin
var query by rememberSaveable { mutableStateOf("") }
var selectedTab by rememberSaveable { mutableIntStateOf(0) }
```

| | `remember` | `rememberSaveable` |
|---|---|---|
| Recomposition | ✅ | ✅ |
| Composition ছাড়লে (`if` false) | ❌ | ❌ (navigation back stack-এ থাকলে ✅, lazy list item scroll-এ বেরিয়ে গেলে ✅) |
| Configuration change | ❌ | ✅ |
| Process death | ❌ | ✅ |
| কী রাখা যায় | যেকোনো object | Bundle-এ যায় এমন — নইলে `Saver` |

### Bundle-এ কী সরাসরি যায়

Primitive, `String`, `CharSequence`, enum, `Parcelable`, `Serializable`, আর এদের array/`ArrayList`। বাকি সবের জন্য তিন পথ:

**ক) `@Parcelize`** — সবচেয়ে সহজ:

```kotlin
// plugins { id("kotlin-parcelize") }
@Parcelize
data class NoteDraft(val title: String = "", val body: String = "") : Parcelable

var draft by rememberSaveable { mutableStateOf(NoteDraft()) }
```

**খ) `listSaver` / `mapSaver`** — Parcelable বানাতে না চাইলে (যেমন অন্য module-এর class):

```kotlin
data class NoteDraft(val title: String = "", val body: String = "")

val NoteDraftSaver = listSaver<NoteDraft, String>(
    save = { listOf(it.title, it.body) },
    restore = { NoteDraft(title = it[0], body = it[1]) },
)

val NoteDraftMapSaver = mapSaver(
    save = { mapOf("title" to it.title, "body" to it.body) },
    restore = { NoteDraft(it["title"] as String, it["body"] as String) },
)

var draft by rememberSaveable(stateSaver = NoteDraftSaver) { mutableStateOf(NoteDraft()) }
```

> `stateSaver` — যখন `MutableState<T>`-এর **ভেতরের** T save করতে হয়। `saver` — যখন পুরো object (যেমন state holder class) save করতে হয় — অংশ ১২।

**গ) নিজের `Saver`** — জটিল ক্ষেত্রে:

```kotlin
val LocalDateSaver = Saver<LocalDate, Long>(
    save = { it.toEpochDay() },
    restore = { LocalDate.ofEpochDay(it) },
)
var date by rememberSaveable(stateSaver = LocalDateSaver) { mutableStateOf(LocalDate.now()) }
```

### Key আর input

```kotlin
// noteId বদলালে নতুন করে শুরু, rotate-এ টেকে
var title by rememberSaveable(noteId) { mutableStateOf(initialTitle) }
```

### ⚠️ সীমা

- পুরো app-এর saved state মিলিয়ে Bundle ~১ MB-এর মধ্যে — বেশি হলে `TransactionTooLargeException` crash।
- তাই **শুধু user-এর input আর ছোট UI state** — query, tab, draft লেখা, selected ID। নোটের list, bitmap, network ফলাফল **না** — সেগুলো ViewModel/DB থেকে আবার আসবে।

### Process death — নিজে পরীক্ষা

```bash
# ১. app খোলো, search-এ কিছু লেখো, Home চাপো
adb shell am kill com.example.studynotes
# ২. Recents থেকে খোলো — লেখা থাকা উচিত
```

বা Developer options → **Don't keep activities** চালু করে প্রতিবার background-এ পাঠাও।

---

## 7️⃣ বাইরের উৎস থেকে state — Flow, callback, async

Compose শুধু snapshot state পড়ে বদল টের পায়। অন্য উৎস (Flow, LiveData, callback) থেকে data আনতে **রূপান্তর** লাগে।

### Flow → State: `collectAsStateWithLifecycle`

```kotlin
// libs: androidx.lifecycle:lifecycle-runtime-compose
@Composable
fun NotesRoute(viewModel: NotesViewModel = hiltViewModel()) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()   // StateFlow<NotesUiState>
    NotesScreen(uiState)
}
```

| API | কখন collect চলে | ব্যবহার |
|---|---|---|
| `collectAsStateWithLifecycle()` | শুধু lifecycle STARTED থাকলে — background-এ থামে | ✅ Android app-এ ডিফল্ট |
| `collectAsState()` | Composition-এ থাকা পর্যন্ত, background-এও | Multiplatform বা lifecycle নেই এমন জায়গা |

সাধারণ `Flow` (StateFlow না) হলে শুরুর মান দিতে হয়: `flow.collectAsStateWithLifecycle(initialValue = emptyList())`।

LiveData (পুরনো code): `liveData.observeAsState()` (`runtime-livedata`)।

### Callback/suspend → State: `produceState`

ViewModel ছাড়া ছোট async কাজ, যেমন ফাইলের আকার পড়া:

```kotlin
@Composable
fun AttachmentSize(uri: Uri): String {
    val context = LocalContext.current
    val size by produceState<Long?>(initialValue = null, key1 = uri) {   // uri বদলালে আবার
        value = withContext(Dispatchers.IO) { context.contentResolver.openFileDescriptor(uri, "r")?.use { it.statSize } }
    }
    return size?.let { "${it / 1024} KB" } ?: "…"
}
```

`produceState` = `remember { mutableStateOf() }` + `LaunchedEffect` — বিস্তারিত অধ্যায় ১০। Screen-এর মূল data ViewModel থেকেই আনো।

### State → Flow: `snapshotFlow`

উল্টো দিক — Compose state বদল Flow হিসেবে শুনতে, যেমন scroll-এর analytics:

```kotlin
val listState = rememberLazyListState()
LaunchedEffect(listState) {
    snapshotFlow { listState.firstVisibleItemIndex }
        .map { it > 20 }
        .distinctUntilChanged()
        .filter { it }
        .collect { analytics.log("scrolled_deep") }
}
```

---

## 8️⃣ `derivedStateOf` — অনেক বদল থেকে কম বদল

অন্য state থেকে হিসাব করা মান, যা উৎসের চেয়ে **কম ঘন ঘন** বদলায়:

```kotlin
val listState = rememberLazyListState()

// ❌ firstVisibleItemIndex প্রতি scroll-এ বদলায় — এটা যে পড়ে সে প্রতিবার recompose
val showScrollToTop = listState.firstVisibleItemIndex > 3

// ✅ শুধু true↔false বদলালে recompose
val showScrollToTop by remember {
    derivedStateOf { listState.firstVisibleItemIndex > 3 }
}

AnimatedVisibility(showScrollToTop) { ScrollToTopFab(listState) }
```

### কখন লাগে না

```kotlin
// ❌ অপ্রয়োজনীয় — fullName first/last-এর প্রতিটা বদলেই বদলায়, সুবিধা নেই
val fullName by remember { derivedStateOf { "$first $last" } }
// ✅ সাধারণ হিসাব
val fullName = "$first $last"
```

নিয়ম: **input অনেক বদলায়, output কম** — তখনই `derivedStateOf`।

### ⚠️ বাইরের সাধারণ parameter থাকলে key দাও

```kotlin
@Composable
fun PagedHeader(listState: LazyListState, threshold: Int) {
    // ❌ threshold বদলালেও পুরনো মান দিয়েই হিসাব চলে (remember একবারই block বানিয়েছে)
    val past by remember { derivedStateOf { listState.firstVisibleItemIndex > threshold } }

    // ✅
    val past2 by remember(threshold) { derivedStateOf { listState.firstVisibleItemIndex > threshold } }
}
```

`derivedStateOf` শুধু ভেতরে পড়া **snapshot state** ট্র্যাক করে; সাধারণ parameter (`threshold: Int`) নয়।

---

## 9️⃣ Phase ও read location — composition এড়ানো

Compose-এর প্রতি frame তিন ধাপ: **Composition → Layout → Draw**।

```mermaid
flowchart LR
  C["Composition: কী দেখাব, composable চলে"] --> L["Layout: মাপ ও অবস্থান"] --> D["Draw: pixel আঁকা"]
```

State **যে phase-এ পড়া হয়**, বদলালে সেই phase থেকে কাজ শুরু। Composition-এ পড়লে তিনটাই; layout-এ পড়লে শুধু layout+draw; draw-এ পড়লে শুধু draw।

```kotlin
// ❌ scroll-এর প্রতি pixel-এ Header recompose
@Composable
fun Header(scroll: ScrollState) {
    val offset = scroll.value                                    // composition-এ পড়া
    Image(painter, null, Modifier.offset(y = (offset / 2).dp))
}

// ✅ lambda modifier — layout phase-এ পড়া, recomposition শূন্য
@Composable
fun Header(scroll: ScrollState) {
    Image(painter, null, Modifier.offset { IntOffset(0, scroll.value / 2) })
}

// ✅ draw phase — রং/alpha/scale/translation
Image(painter, null, Modifier.graphicsLayer {
    alpha = 1f - (scroll.value / 600f).coerceIn(0f, 1f)
    translationY = scroll.value * 0.5f
})
```

| Composition-এ পড়ো না | এভাবে পড়ো |
|---|---|
| `Modifier.offset(x, y)` | `Modifier.offset { IntOffset(...) }` |
| `Modifier.alpha(a)` / `scale` / `rotate` | `Modifier.graphicsLayer { alpha = ...; scaleX = ... }` |
| `Modifier.background(color)` animated রং | `Modifier.drawBehind { drawRect(color) }` |
| `Modifier.padding(animated)` | `Modifier.layout { }` বা offset |

### State নিচে পাঠাও lambda হিসেবে

```kotlin
// ❌ value পাঠালে parent-এ পড়া হয়
Parallax(offset = scroll.value)

// ✅ lambda পাঠালে পড়া হয় child-এর lambda modifier-এ
Parallax(offset = { scroll.value })

@Composable
fun Parallax(offset: () -> Int) {
    Box(Modifier.offset { IntOffset(0, offset() / 2) })
}
```

---

## 🔟 Stability ও skipping — কখন composable skip হয়

Parent recompose হলে child-কে আবার চালাতে হবে কি? Compose child skip করে **যদি তার সব parameter আগের সমান হয়**। "সমান" বিশ্বাস করতে parameter **stable** হতে হয়।

### Stable কী

Stable type-এ Compose ধরে নেয়: `equals` একই ফল দেয়, আর বদলালে সে জানবে।

| Stable | Unstable |
|---|---|
| Primitive, `String`, enum | `var` property আছে এমন class |
| Function type (lambda) | `List`, `Set`, `Map` interface (ভেতরে mutable হতে পারে) |
| সব property `val` ও stable type — এমন `data class` | Compose compiler দেখেনি এমন module-এর class (যেমন `java.time.LocalDate` আগে) |
| `State<T>`, `MutableState<T>` | |
| `@Immutable` / `@Stable` চিহ্নিত | |

### Strong skipping (Kotlin 2.0.20+ এ ডিফল্ট)

এখন **unstable parameter-ও skip হতে পারে** — instance একই (`===`) হলে। আর lambda নিজে নিজে `remember` হয়। ফলে আগের অনেক "unstable list" সমস্যা আর নেই। কিন্তু:

```kotlin
// ❌ প্রতি recomposition-এ নতুন List instance → === মেলে না → child skip হয় না
NoteList(notes = uiState.notes.filter { it.pinned })

// ✅ remember বা ViewModel-এ হিসাব
val pinned = remember(uiState.notes) { uiState.notes.filter { it.pinned } }
NoteList(notes = pinned)
```

### Stability ঠিক করার উপায় (দরকার হলে)

```kotlin
// ক) প্রতিশ্রুতি — "এটা কখনো বদলায় না"
@Immutable
data class NotesUi(val notes: List<Note>, val query: String)

// খ) Immutable collection — kotlinx.collections.immutable
data class NotesUi(val notes: ImmutableList<Note>)
// ব্যবহার: notes.toImmutableList(), persistentListOf()

// গ) অন্য module-এর class-কে stable বলা — stability config file
```

```text
// stability_config.conf
java.time.LocalDate
java.time.Instant
com.example.studynotes.core.model.*
```

```kotlin
// app/build.gradle.kts — নাম Compose compiler plugin-এর version অনুযায়ী যাচাই করো
composeCompiler {
    stabilityConfigurationFiles.add(rootProject.layout.projectDirectory.file("stability_config.conf"))
    reportsDestination = layout.buildDirectory.dir("compose_compiler")   // report চালু
}
```

Report (`*-composables.txt`) দেখায় কোন composable `skippable`, কোন parameter `unstable`।

> **নিয়ম:** আগে mutable জিনিস বাদ দাও (`val`, নতুন list)। Annotation/config শুধু যখন Layout Inspector-এ সত্যিই অপ্রয়োজনীয় recomposition দেখো। `@Immutable` দিয়ে মিথ্যা প্রতিশ্রুতি দিলে UI আপডেট হারাবে।

---

## 1️⃣1️⃣ State hoisting ও UDF — state-এর মালিক কে

(পূর্ণ অধ্যায়: ৯। এখানে মূল কথা।)

### Stateful বনাম stateless

```kotlin
// Stateless — state বাইরে থেকে আসে, বদলের অনুরোধ বাইরে যায়
@Composable
fun SearchBox(query: String, onQueryChange: (String) -> Unit, modifier: Modifier = Modifier) {
    OutlinedTextField(value = query, onValueChange = onQueryChange, modifier = modifier)
}

// Stateful wrapper — সুবিধার জন্য
@Composable
fun SearchBox(modifier: Modifier = Modifier) {
    var query by rememberSaveable { mutableStateOf("") }
    SearchBox(query, { query = it }, modifier)
}
```

**Hoisting** = state-কে component থেকে ওপরে তুলে দুটো parameter দিয়ে বদলানো: `value: T` আর `onValueChange: (T) -> Unit`।

### Unidirectional Data Flow

```mermaid
flowchart TB
  O["State owner: parent, state holder বা ViewModel"]
  O -- "state নিচে" --> UI["Stateless UI"]
  UI -- "event ওপরে" --> O
```

State নামে একদিকে, event ওঠে একদিকে। UI নিজে state বদলায় না — অনুরোধ পাঠায়। Bug খুঁজতে শুধু owner-এর event handler দেখলেই হয়।

### কোথায় তুলবো

যারা state **পড়ে বা লেখে**, তাদের **lowest common ancestor**-এ — তার বেশি ওপরে না।

---

## 1️⃣2️⃣ Plain state holder class — জটিল UI state এক জায়গায়

একটা component-এর অনেক state আর তাদের মধ্যে নিয়ম থাকলে composable-এ ছড়িয়ে না রেখে একটা class-এ:

```kotlin
// ফাইল: ui/editor/NoteEditorState.kt
@Stable
class NoteEditorState(
    private val originalTitle: String,
    private val originalBody: String,
) {
    var title by mutableStateOf(originalTitle)
        private set
    var body by mutableStateOf(originalBody)
        private set
    var showDiscardDialog by mutableStateOf(false)
        private set

    val isDirty: Boolean get() = title != originalTitle || body != originalBody       // ① state থেকে হিসাব
    val canSave: Boolean get() = title.isNotBlank() && title.length <= MAX_TITLE

    fun updateTitle(new: String) { title = new.take(MAX_TITLE) }                     // ② নিয়ম এখানে
    fun updateBody(new: String) { body = new }
    fun requestBack(onExit: () -> Unit) { if (isDirty) showDiscardDialog = true else onExit() }
    fun dismissDialog() { showDiscardDialog = false }

    companion object {
        const val MAX_TITLE = 80

        val Saver: Saver<NoteEditorState, *> = listSaver(                            // ③ পুরো holder save
            save = { listOf(it.originalTitle, it.originalBody, it.title, it.body, it.showDiscardDialog) },
            restore = {
                NoteEditorState(it[0] as String, it[1] as String).apply {
                    title = it[2] as String
                    body = it[3] as String
                    showDiscardDialog = it[4] as Boolean
                }
            },
        )
    }
}

@Composable
fun rememberNoteEditorState(title: String = "", body: String = ""): NoteEditorState =
    rememberSaveable(title, body, saver = NoteEditorState.Saver) { NoteEditorState(title, body) }
```

- ① `isDirty` সাধারণ getter — ভেতরে snapshot state পড়ে, তাই যে composable এটা পড়ে সে নিজেই আপডেট পায়।
- ② নিয়ম composable-এ না, class-এ — Compose ছাড়াই unit test করা যায় (অংশ ১৮)।
- ③ `rememberSaveable(saver = ...)` — rotate/process death-এ পুরো holder ফিরে আসে।
- `rememberXxxState()` নাম Compose-এর নিজের API-র মতো: `rememberLazyListState`, `rememberDrawerState`।

```kotlin
@Composable
fun NoteEditorScreen(
    onSave: (title: String, body: String) -> Unit,
    onExit: () -> Unit,
    state: NoteEditorState = rememberNoteEditorState(),     // test/preview নিজের state দিতে পারে
) {
    BackHandler { state.requestBack(onExit) }

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = state.title,
            onValueChange = state::updateTitle,
            label = { Text("শিরোনাম (${state.title.length}/${NoteEditorState.MAX_TITLE})") },
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(value = state.body, onValueChange = state::updateBody, minLines = 5, modifier = Modifier.fillMaxWidth())
        Button(enabled = state.canSave, onClick = { onSave(state.title, state.body) }) { Text("সংরক্ষণ") }
    }

    if (state.showDiscardDialog) {
        AlertDialog(
            onDismissRequest = state::dismissDialog,
            title = { Text("পরিবর্তন বাদ দেবে?") },
            confirmButton = { TextButton(onClick = onExit) { Text("বাদ দাও") } },
            dismissButton = { TextButton(onClick = state::dismissDialog) { Text("থাকো") } },
        )
    }
}
```

**Plain class নাকি ViewModel?** Plain class = **UI logic** (কীভাবে দেখাবো: dialog, focus, scroll, ইনপুট কাটা), composable-এর জীবনকাল। ViewModel = **business logic** (কী ঘটবে: save, validate against DB, network), screen-এর জীবনকাল, repository-র সাথে কথা।

---

## 1️⃣3️⃣ ViewModel-এ screen UI state

Screen-এর data ও business logic ViewModel-এ। ViewModel configuration change-এ টেকে (Activity নতুন হলেও একই instance), navigation-এ entry pop হলে clear।

### ধাপ ১: UI state-এর আকার ঠিক করা

**একটা immutable data class** — screen যা দেখায় সব:

```kotlin
// ফাইল: ui/notes/NotesUiState.kt
data class NotesUiState(
    val isLoading: Boolean = true,
    val notes: List<NoteItemUi> = emptyList(),
    val query: String = "",
    val onlyPinned: Boolean = false,
    val errorMessage: String? = null,
)
```

বা **sealed interface** — অবস্থাগুলো পরস্পর-বর্জিত হলে:

```kotlin
sealed interface NoteDetailUiState {
    data object Loading : NoteDetailUiState
    data class Found(val note: NoteUi, val isSaving: Boolean = false) : NoteDetailUiState
    data object Missing : NoteDetailUiState
    data class Error(val message: String) : NoteDetailUiState
}
```

| | এক data class | Sealed interface |
|---|---|---|
| ভালো যখন | একসাথে অনেক কিছু দেখায় (loading-এর সময়ও পুরনো list) | অবস্থা একটাই হয় একসময় |
| অসম্ভব অবস্থা | সম্ভব (`isLoading=true` আর `errorMessage` দুটোই) | Type দিয়েই বন্ধ |
| UI-তে | `if` দিয়ে | `when` — compiler সব case বাধ্য করে |

### ধাপ ২: ViewModel — private mutable, public read-only

```kotlin
// ফাইল: ui/notes/NotesViewModel.kt
@HiltViewModel
class NotesViewModel @Inject constructor(
    private val repo: NoteRepository,
    private val savedStateHandle: SavedStateHandle,
) : ViewModel() {

    // ① user-এর input — process death-এ টেকে
    private val query = savedStateHandle.getStateFlow("query", "")
    private val onlyPinned = savedStateHandle.getStateFlow("onlyPinned", false)

    // ② একটা public state, বাকি সব থেকে হিসাব
    val uiState: StateFlow<NotesUiState> =
        combine(repo.observeNotes(), query, onlyPinned) { notes, q, pinned ->
            NotesUiState(
                isLoading = false,
                notes = notes
                    .filter { !pinned || it.pinned }
                    .filter { q.isBlank() || it.title.contains(q.trim(), ignoreCase = true) }
                    .map { it.toItemUi() },
                query = q,
                onlyPinned = pinned,
            )
        }
            .catch { emit(NotesUiState(isLoading = false, errorMessage = "লোড করা যায়নি")) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NotesUiState())   // ③

    // ④ event — function, state ফেরত দেয় না
    fun onQueryChange(q: String) { savedStateHandle["query"] = q }
    fun onTogglePinned() { savedStateHandle["onlyPinned"] = !onlyPinned.value }
    fun onPinClick(id: Long) = viewModelScope.launch { repo.togglePin(id) }
}
```

- ① `SavedStateHandle` = ViewModel-এর `rememberSaveable`। Process death-এ ফেরে; navigation argument-ও এখানে।
- ② **Single source of truth** — DB-ই data-র উৎস, ViewModel শুধু মিলিয়ে দেখায়।
- ③ `WhileSubscribed(5_000)` — rotate-এর কয়েক সেকেন্ডে collect না থামে, app background-এ গেলে থামে (অধ্যায় ১২)।
- ④ Function নাম event-এর মতো (`onQueryChange`), UI-কে ViewModel-এর ভেতর জানতে হয় না।

নিজে state বদলাতে হলে (combine না):

```kotlin
private val _uiState = MutableStateFlow(EditorUiState())
val uiState: StateFlow<EditorUiState> = _uiState.asStateFlow()

fun onSave() {
    _uiState.update { it.copy(isSaving = true) }             // ✅ update — atomic, race নেই
    viewModelScope.launch {
        val result = repo.save(_uiState.value.toNote())
        _uiState.update { it.copy(isSaving = false, savedId = result.id) }
    }
}
// ❌ _uiState.value = _uiState.value.copy(...) — দুই coroutine একসাথে লিখলে একটার বদল হারাতে পারে
```

### ধাপ ৩: Route / Screen ভাগ

```kotlin
@Composable
fun NotesRoute(onNoteClick: (Long) -> Unit, viewModel: NotesViewModel = hiltViewModel()) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    NotesScreen(
        uiState = uiState,
        onQueryChange = viewModel::onQueryChange,
        onTogglePinned = viewModel::onTogglePinned,
        onPinClick = viewModel::onPinClick,
        onNoteClick = onNoteClick,
    )
}

@Composable
fun NotesScreen(                               // stateless — preview ও test-এ শুধু data দাও
    uiState: NotesUiState,
    onQueryChange: (String) -> Unit,
    onTogglePinned: () -> Unit,
    onPinClick: (Long) -> Unit,
    onNoteClick: (Long) -> Unit,
) { /* ... */ }
```

**ViewModel নিচের composable-এ পাঠিও না** — শুধু Route পায়; নিচে state আর lambda।

### TextField আর ViewModel — একটা বিশেষ নিয়ম

`StateFlow` asynchronous — লেখার পর মান ফিরে আসতে এক frame দেরি হলে দ্রুত লেখায় cursor লাফায় বা অক্ষর হারায়। তাই TextField-এর লেখা ViewModel-এ রাখলে **Compose `mutableStateOf`** দিয়ে, synchronously আপডেট করো:

```kotlin
class SearchViewModel(private val repo: NoteRepository) : ViewModel() {
    var query by mutableStateOf("")                      // ✅ সাথে সাথে আপডেট
        private set

    val results: StateFlow<List<Note>> = snapshotFlow { query }   // state → Flow
        .debounce(300)
        .mapLatest { repo.search(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun onQueryChange(new: String) { query = new }
}
```

Process death-এও রাখতে: `var query by savedStateHandle.saveable { mutableStateOf("") }` (`@OptIn(SavedStateHandleSaveableApi::class)`), বা অংশ ১৫-এর `TextFieldState`।

### One-off event — state হিসেবেই

"Save হলো, snackbar দেখাও, তারপর বেরিয়ে যাও" — এটাও state:

```kotlin
data class EditorUiState(val isSaving: Boolean = false, val savedId: Long? = null, val userMessage: String? = null)

// UI
LaunchedEffect(uiState.savedId) {
    uiState.savedId?.let { onSaved(it) }                 // navigate
}
uiState.userMessage?.let { msg ->
    LaunchedEffect(msg) {
        snackbarHostState.showSnackbar(msg)
        viewModel.onMessageShown()                       // ViewModel state থেকে মুছে দেয়
    }
}
```

State হলে rotate-এ হারায় না, দুবারও ঘটে না (মুছে ফেলা হয়)। `Channel`/`SharedFlow` event-এর trade-off অধ্যায় ১২-এ।

---

## 1️⃣4️⃣ `CompositionLocal` — tree জুড়ে implicit state

Theme-এর রং, `LocalContext`, `LocalDensity` — এগুলো parameter হিসেবে না পাঠিয়েই যেকোনো গভীরে পাওয়া যায়। নিজেরটাও বানানো যায়:

```kotlin
// ফাইল: ui/theme/StudySpacing.kt
@Immutable
data class StudySpacing(val small: Dp = 4.dp, val medium: Dp = 8.dp, val large: Dp = 16.dp)

val LocalStudySpacing = staticCompositionLocalOf { StudySpacing() }   // ① ডিফল্ট মান

@Composable
fun StudyTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalStudySpacing provides StudySpacing()) {   // ② দেওয়া
        MaterialTheme(content = content)
    }
}

@Composable
fun NoteCard(note: Note) {
    val spacing = LocalStudySpacing.current                            // ③ পড়া
    Card(Modifier.padding(spacing.medium)) { /* ... */ }
}
```

| | `staticCompositionLocalOf` | `compositionLocalOf` |
|---|---|---|
| মান বদলালে | Provider-এর নিচের **পুরো** tree recompose | শুধু যারা `.current` পড়েছে |
| ভালো যখন | প্রায় কখনো বদলায় না (theme spacing, logger) | মাঝে মাঝে বদলায় |

### কখন ব্যবহার করবে না

- **Screen data বা business state** (নোট list, user) — implicit dependency, কে কোথা থেকে পেলো বোঝা যায় না, test কঠিন। Parameter-এ পাঠাও।
- **Callback পাঠাতে** — explicit lambda অনেক পরিষ্কার।

ভালো ব্যবহার: theme token, analytics logger, image loader, shared transition scope (অধ্যায় ১৩) — সারা tree-তে লাগে, বদলায় কম, প্রায় "পরিবেশ"।

---

## 1️⃣5️⃣ `TextFieldState` — text input-এর নতুন state

পুরনো `value` + `onValueChange` TextField-এ উপরের সমস্যা (async আপডেটে cursor লাফানো) আর selection/composition নিয়ে জটিলতা ছিল। নতুন API-তে লেখার state একটা object:

```kotlin
// Material 3 1.4+ / Foundation-এর নতুন TextField — version যাচাই করো
@Composable
fun TitleField() {
    val titleState = rememberTextFieldState(initialText = "")          // rotate ও process death-এ টেকে

    OutlinedTextField(
        state = titleState,
        label = { Text("শিরোনাম") },
        lineLimits = TextFieldLineLimits.SingleLine,
        inputTransformation = InputTransformation.maxLength(80),       // ইনপুট নিয়ম
    )

    Text("${titleState.text.length}/80")                               // পড়া — CharSequence
}
```

- লেখা পড়া: `titleState.text`; বদলানো: `titleState.setTextAndPlaceCursorAtEnd("...")` বা `titleState.edit { replace(0, length, "...") }`।
- ViewModel-এ রাখা যায়: `val title = TextFieldState()` — ViewModel-এর property; `snapshotFlow { title.text }` দিয়ে শোনা।
- `InputTransformation` দিয়ে ইনপুট কাটা/বাধা, `OutputTransformation` দিয়ে দেখানোর format (যেমন phone number-এ space)।

নতুন code-এ এটা বিবেচনা করো; বিদ্যমান `value`/`onValueChange` এখনো পুরোপুরি চলে।

---

## 1️⃣6️⃣ Snapshot system — পর্দার আড়ালে

`mutableStateOf` আসলে **snapshot** system-এর অংশ — database transaction-এর মতো:

- প্রতিটা state পড়া একটা snapshot-এর ভেতরে হয়; Compose রেকর্ড করে কে কী পড়লো।
- লেখা প্রথমে snapshot-এর ভেতরে থাকে; **apply** হলে সবাই দেখে এবং পাঠকরা invalidate হয়।

### একসাথে অনেক বদল — atomic

```kotlin
// background thread থেকে দুটো state বদল — মাঝের অবস্থা কেউ যেন না দেখে
Snapshot.withMutableSnapshot {
    firstName = "রিয়া"
    lastName = "হক"
}   // এখানে একসাথে apply
```

### Thread

- Snapshot state যেকোনো thread থেকে লেখা যায় — thread-safe।
- তবে UI state সাধারণত main thread-এ লেখো; background-এ কাজ শেষে `withContext(Dispatchers.Main)` বা StateFlow (thread-safe, ViewModel-এ স্বাভাবিক)।

### Composable body-তে state লেখা — loop

```kotlin
@Composable
fun Bad(items: List<Note>) {
    var count by remember { mutableIntStateOf(0) }
    count = items.size                  // ❌ composition-এর ভেতরে লেখা → আবার recompose → আবার লেখা...
    Text("$count")
}
// ✅ সরাসরি হিসাব: val count = items.size
```

State লেখো **event-এ** (click, callback) বা **effect-এ** (`LaunchedEffect`) — composition-এর সময়ে না।

---

## 1️⃣7️⃣ কোন state কোথায় — পূর্ণ সিদ্ধান্ত

```mermaid
flowchart TD
  Q{"এই মান কী?"} --> A["শুধু দেখানোর ব্যাপার: expanded, focus, animation"]
  Q --> B["User-এর input: query, draft, selected tab"]
  Q --> C["Screen-এর data: নোট list, loading, error"]
  Q --> D["স্থায়ী data: নোট, settings, token"]
  Q --> E["সারা tree-র পরিবেশ: theme, logger"]
  A --> A1{"অনেক state ও নিয়ম?"}
  A1 -->|না| A2["remember"]
  A1 -->|হ্যাঁ| A3["Plain state holder + rememberXxxState"]
  B --> B1{"Business logic লাগে?"}
  B1 -->|না| B2["rememberSaveable / TextFieldState"]
  B1 -->|হ্যাঁ| B3["ViewModel + SavedStateHandle"]
  C --> C1["ViewModel StateFlow"]
  D --> D1["Room / DataStore, ViewModel দিয়ে দেখাও"]
  E --> E1["CompositionLocal"]
```

### কোন ঘটনায় কী টেকে

| ঘটনা | `remember` | `rememberSaveable` | ViewModel | `SavedStateHandle` | Room / DataStore |
|---|---|---|---|---|---|
| Recomposition | ✅ | ✅ | ✅ | ✅ | ✅ |
| Composable composition ছাড়লো (`if` false) | ❌ | ❌ | ✅ (screen থাকলে) | ✅ | ✅ |
| Navigation-এ অন্য screen-এ গিয়ে ফিরলো | ❌ | ✅ | ✅ | ✅ | ✅ |
| Rotate / dark mode / ভাষা | ❌ | ✅ | ✅ | ✅ | ✅ |
| Process death (system মারলো) | ❌ | ✅ | ❌ (নতুন instance) | ✅ | ✅ |
| User swipe করে app বন্ধ / restart | ❌ | ❌ | ❌ | ❌ | ✅ |
| Screen-এর back stack থেকে pop | ❌ | ❌ | ❌ (clear) | ❌ | ✅ |

### দ্রুত সিদ্ধান্ত-ছক

| প্রয়োজন | ব্যবহার | এড়াও |
|---|---|---|
| ছোট UI-only flag (dropdown খোলা) | `remember { mutableStateOf() }` | ViewModel |
| Text input, selected tab | `rememberSaveable` / `rememberTextFieldState` | `remember` (rotate-এ হারায়) |
| অনেক UI state + নিয়ম | Plain state holder class | Composable-এ ছড়ানো ১০টা `remember` |
| Screen-এর business data | ViewModel-এর `StateFlow<UiState>` | Composable-এ `remember` + network |
| ViewModel-এর input, process death-এ রাখা | `SavedStateHandle.getStateFlow` | শুধু ViewModel property |
| ঘন বদলানো state থেকে কম বদলানো মান | `derivedStateOf` | সরাসরি হিসাব (বাড়তি recompose) |
| Scroll/animation-এ অবস্থান | Lambda modifier / `graphicsLayer` | Composition-এ পড়া |
| State-এর ভেতরে list | Immutable `List` + copy, বা `mutableStateListOf` | `mutableStateOf(mutableListOf())` |
| Theme token, logger | `CompositionLocal` | Screen data-র জন্য CompositionLocal |
| One-off: snackbar, navigate | UI state-এর field + "shown" event | State ছাড়া callback-এ সরাসরি navigate ViewModel থেকে |

---

## 1️⃣8️⃣ State-এর test

### Plain state holder — শুধু JUnit

```kotlin
class NoteEditorStateTest {
    @Test fun titleIsCutAt80() {
        val s = NoteEditorState("", "")
        s.updateTitle("ক".repeat(100))
        assertEquals(80, s.title.length)
    }

    @Test fun backWithChanges_opensDialog() {
        val s = NoteEditorState("পুরনো", "")
        s.updateTitle("নতুন")
        var exited = false
        s.requestBack { exited = true }
        assertTrue(s.showDiscardDialog)
        assertFalse(exited)
    }

    @Test fun backWithoutChanges_exits() {
        val s = NoteEditorState("একই", "")
        var exited = false
        s.requestBack { exited = true }
        assertTrue(exited)
    }
}
```

Snapshot state Compose UI ছাড়াই সাধারণ test-এ পড়া/লেখা যায়।

### ViewModel — fake repository দিয়ে

```kotlin
class NotesViewModelTest {
    @get:Rule val mainRule = MainDispatcherRule()            // অধ্যায় ১২

    @Test fun query_filtersNotes() = runTest {
        val repo = FakeNoteRepository(listOf(note(1, "Kotlin flow"), note(2, "Room")))
        val vm = NotesViewModel(repo, SavedStateHandle())
        backgroundScope.launch { vm.uiState.collect {} }      // WhileSubscribed চালু রাখতে

        vm.onQueryChange("room")
        advanceUntilIdle()

        assertEquals(listOf(2L), vm.uiState.value.notes.map { it.id })
    }

    @Test fun query_restoredAfterProcessDeath() = runTest {
        val handle = SavedStateHandle(mapOf("query" to "kotlin"))   // process death-এর পরে system যা ফেরত দেয়
        val vm = NotesViewModel(FakeNoteRepository(listOf(note(1, "Kotlin flow"), note(2, "Room"))), handle)
        backgroundScope.launch { vm.uiState.collect {} }
        advanceUntilIdle()

        assertEquals("kotlin", vm.uiState.value.query)               // search box-এ লেখা ফিরে এসেছে
        assertEquals(listOf(1L), vm.uiState.value.notes.map { it.id })
    }
}
```

### Compose UI — rotate/process death অনুকরণ

```kotlin
class DraftEditorTest {
    @get:Rule val rule = createComposeRule()

    @Test fun draft_survivesRecreation() {
        val tester = StateRestorationTester(rule)
        tester.setContent { DraftEditor(onSave = {}) }

        rule.onNodeWithText("শিরোনাম").performTextInput("Compose state")
        tester.emulateSavedInstanceStateRestore()           // save → নতুন composition → restore

        rule.onNodeWithText("Compose state").assertIsDisplayed()
    }
}
```

এই test `remember`-এ fail করবে, `rememberSaveable`-এ pass — ঠিক যে পার্থক্যটা দেখতে চাই।

---

## 🛠️ ধাপে ধাপে উদাহরণ: Study timer — সব ধরনের state এক screen-এ

একটা পড়ার timer: শুরু/থামা, ২৫ মিনিটের লক্ষ্য, বিস্তারিত দেখানো, আর process death পেরিয়েও সঠিক সময়।

### ধাপ ১: state ভাগ

| State | ধরন | কোথায় | কেন |
|---|---|---|---|
| শুরুর সময়, জমা সময় | User-এর কাজের ফল | `rememberSaveable` | Rotate ও process death-এ টিকবে |
| এখনকার সময় (প্রতি সেকেন্ডে) | হিসাবের জন্য tick | `remember` | Saved মান থেকে আবার হিসাব হয় |
| "লক্ষ্য পূর্ণ" | Derived | `derivedStateOf` | প্রতি সেকেন্ডে না, একবার বদলায় |
| বিস্তারিত খোলা | UI-only | `remember` | হারালে ক্ষতি নেই |

### ধাপ ২: state holder

```kotlin
// ফাইল: ui/timer/StudyTimerState.kt
@Stable
class StudyTimerState(
    startedAt: Long?,            // চলছে হলে কখন শুরু (elapsedRealtime)
    accumulated: Long,           // আগের সব চলার যোগফল, ms
) {
    var startedAt by mutableStateOf(startedAt)
        private set
    var accumulated by mutableLongStateOf(accumulated)
        private set
    var now by mutableLongStateOf(SystemClock.elapsedRealtime())       // tick-এ বদলায়
        private set

    val running: Boolean get() = startedAt != null
    val elapsedMillis: Long get() = accumulated + (startedAt?.let { now - it } ?: 0L)

    fun start() { if (!running) { now = SystemClock.elapsedRealtime(); startedAt = now } }
    fun pause() {
        startedAt?.let { accumulated += SystemClock.elapsedRealtime() - it }
        startedAt = null
    }
    fun reset() { startedAt = null; accumulated = 0L }
    fun tick() { now = SystemClock.elapsedRealtime() }

    companion object {
        val Saver = listSaver<StudyTimerState, Long>(
            save = { listOf(it.startedAt ?: -1L, it.accumulated) },
            restore = { StudyTimerState(startedAt = it[0].takeIf { v -> v >= 0 }, accumulated = it[1]) },
        )
    }
}

@Composable
fun rememberStudyTimerState(): StudyTimerState =
    rememberSaveable(saver = StudyTimerState.Saver) { StudyTimerState(startedAt = null, accumulated = 0L) }
```

- `elapsedRealtime()` — device boot থেকে সময়, ঘড়ি বদলালে বা timezone বদলালে লাফায় না। `currentTimeMillis()` user ঘড়ি বদলালে ভুল দেয়।
- Save হয় শুধু দুটো সংখ্যা; সেকেন্ড গণনা save হয় না — `now` থেকে প্রতিবার হিসাব। তাই process death-এর পরেও (device restart ছাড়া) সঠিক।

### ধাপ ৩: UI

```kotlin
// ফাইল: ui/timer/StudyTimerCard.kt
private const val GOAL_MILLIS = 25 * 60 * 1000L

@Composable
fun StudyTimerCard(modifier: Modifier = Modifier, timer: StudyTimerState = rememberStudyTimerState()) {
    var showDetails by remember { mutableStateOf(false) }                                // UI-only

    val goalReached by remember(timer) { derivedStateOf { timer.elapsedMillis >= GOAL_MILLIS } }   // ①

    LaunchedEffect(timer.running) {                                                      // ②
        while (timer.running) {
            timer.tick()
            delay(1_000)
        }
    }

    Card(modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            TimerText(elapsed = { timer.elapsedMillis })                                 // ③
            if (goalReached) {
                Text("🎉 ২৫ মিনিট পূর্ণ!", color = MaterialTheme.colorScheme.primary)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { if (timer.running) timer.pause() else timer.start() }) {
                    Text(if (timer.running) "থামাও" else "শুরু")
                }
                OutlinedButton(onClick = timer::reset) { Text("রিসেট") }
                TextButton(onClick = { showDetails = !showDetails }) { Text("বিস্তারিত") }
            }
            if (showDetails) {
                Text("লক্ষ্যের ${(timer.elapsedMillis * 100 / GOAL_MILLIS).coerceAtMost(100)}% হয়েছে")
            }
        }
    }
}

@Composable
private fun TimerText(elapsed: () -> Long) {
    val totalSeconds = elapsed() / 1000                                                  // পড়া এখানে
    Text(
        text = "%02d:%02d".format(totalSeconds / 60, totalSeconds % 60),
        style = MaterialTheme.typography.displayMedium,
    )
}
```

### ধাপ ৪: Draft editor — `@Parcelize` দিয়ে

```kotlin
@Parcelize
data class NoteDraft(val title: String = "", val body: String = "") : Parcelable

@Composable
fun DraftEditor(onSave: (NoteDraft) -> Unit) {
    var draft by rememberSaveable { mutableStateOf(NoteDraft()) }
    val canSave = draft.title.isNotBlank() && draft.title.length <= 80     // সাধারণ হিসাব — derivedStateOf লাগে না

    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = draft.title,
            onValueChange = { draft = draft.copy(title = it) },             // immutable update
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
        Button(onClick = { onSave(draft); draft = NoteDraft() }, enabled = canSave) { Text("সংরক্ষণ") }
    }
}
```

## 🔍 Code walkthrough

- `StudyTimerState` save করে শুধু `startedAt` আর `accumulated` — সময় **গোনা** না, **হিসাব** করা হয়; তাই rotate, background, process death-এর পরেও সঠিক।
- ① `derivedStateOf` — `elapsedMillis` প্রতি সেকেন্ডে বদলায়, কিন্তু "🎉" অংশ একবারই recompose। `remember(timer)` key, যাতে অন্য timer এলে নতুন হিসাব।
- ② `LaunchedEffect(timer.running)` — চালু হলে loop শুরু, থামলে key বদলে পুরনো loop cancel। Tick শুধু `now` বদলায়।
- ③ `TimerText(elapsed = { ... })` — lambda পাঠানো, তাই প্রতি সেকেন্ডে শুধু `TimerText` recompose; Card-এর বাকি অংশ না।
- `showDetails` → `remember`: rotate-এ বন্ধ হয় — গ্রহণযোগ্য, UI-only।
- `DraftEditor`-এ `draft.copy(...)` — নতুন object, তাই বদল ধরা পড়ে; `@Parcelize` তাই `rememberSaveable` Saver ছাড়াই।
- `StudyTimerCard(timer = ...)` — test-এ নিজের state দিয়ে নিয়ন্ত্রণ করা যায়।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| `remember` ছাড়া `mutableStateOf` | প্রতি recomposition-এ রিসেট (lint সতর্ক করে) | `remember { }` |
| `mutableStateOf` ছাড়া `remember` / সাধারণ `var` | Tap করলে UI বদলায় না | `mutableStateOf` |
| `by` ব্যবহারে import নেই | "has no method getValue" compile error | `runtime.getValue`, `setValue` import |
| `remember` দিয়ে input | Rotate-এ লেখা হারায় | `rememberSaveable` |
| বড় list/bitmap `rememberSaveable`-এ | `TransactionTooLargeException` | ViewModel/DB; শুধু ID বা input save |
| `mutableStateOf(mutableListOf())` + `add` | UI আপডেট হয় না | `list = list + item` বা `mutableStateListOf()` |
| Data class-এ `var` field বদলানো | UI আপডেট হয় না | `val` + `copy()` |
| Input থেকে শুরু হওয়া state-এ key নেই | অন্য নোট খুললেও পুরনো লেখা | `remember(note.id) { ... }` |
| Loop-এ `key()` নেই | Reorder-এ state ভুল item-এ | `key(item.id) { }` / lazy `key =` |
| `derivedStateOf`-এ বাইরের parameter, key নেই | পুরনো parameter দিয়ে হিসাব | `remember(param) { derivedStateOf { } }` |
| সবখানে `derivedStateOf` | অতিরিক্ত overhead | শুধু input বেশি বদলায়, output কম |
| Scroll/animation মান composition-এ পড়া | প্রতি frame recompose, jank | Lambda modifier, `graphicsLayer`, lambda parameter |
| Composable body-তে state লেখা | Infinite recomposition | Event বা effect-এ লেখো |
| `collectAsState` Android-এ | Background-এও collect, battery | `collectAsStateWithLifecycle` |
| `_state.value = _state.value.copy()` concurrency-তে | মাঝে মাঝে বদল হারায় | `_state.update { }` |
| TextField-এর লেখা StateFlow দিয়ে async | Cursor লাফায়, অক্ষর হারায় | ViewModel-এ `mutableStateOf` বা `TextFieldState` |
| ViewModel নিচের composable-এ | Preview crash, coupling | Route-এ ViewModel, নিচে state + lambda |
| Screen data `CompositionLocal`-এ | কোথা থেকে আসে বোঝা যায় না, test কঠিন | Parameter |
| মিথ্যা `@Immutable` | UI আপডেট মিস করে | সত্যিকারের immutable হলে তবেই |

Debug: **Layout Inspector** → recomposition count; **Compose compiler report** → কে skippable না।

## 🏋️ অনুশীলন

1. **সহজ:** অধ্যায় ৬-এর `BadCounter` ঠিক করো — প্রথমে শুধু `remember`, rotate করে দেখো হারায়; তারপর `rememberSaveable`।
2. **সহজ:** অংশ ৩-এর `Screen` বানিয়ে log দেখো tap-এ কোনটা চলে। তারপর `Text`-কে `Column`-এর ভেতরে সরিয়ে আবার দেখো — কেন বদলালো?
3. **মাঝারি:** একটা checklist: `mutableStateListOf<Task>()` দিয়ে যোগ/মুছা/টিক। তারপর একই জিনিস immutable list + `copy` দিয়ে। দুটো তুলনা করে লেখো কোনটা কেন।
4. **মাঝারি:** LazyColumn-এ ৫০টা নোট; `derivedStateOf` দিয়ে "⬆ ওপরে যাও" FAB যখন প্রথম দৃশ্যমান item > 5। Layout Inspector-এ `derivedStateOf` সহ ও ছাড়া recomposition count তুলনা করো।
5. **মাঝারি:** `ExpandableNoteRow`-এর list বানাও, একটা খোলো, তারপর ওপরে নতুন নোট যোগ করো — `key()` ছাড়া ও সহ। কী হলো লেখো।
6. **মাঝারি:** `NoteEditorState`-এর জন্য অংশ ১৮-এর মতো তিনটা unit test লেখো, আর `StateRestorationTester` দিয়ে প্রমাণ করো `showDiscardDialog` rotate-এ টেকে।
7. **কঠিন:** Parallax header: প্রথমে `Modifier.offset(y = ...)`, পরে `Modifier.graphicsLayer { translationY = ... }`। Recomposition count তুলনা করো।
8. **কঠিন:** `NotesViewModel` বানাও (fake repository): `query` আর `onlyPinned` `SavedStateHandle`-এ, `uiState` `combine` দিয়ে। Test লেখো: query দিলে filter হয়, আর `SavedStateHandle(mapOf("query" to ...))` দিয়ে process death-এর পরের অবস্থা।
9. **কঠিন:** Compose compiler report চালু করে তোমার app-এর একটা unstable parameter খুঁজে বের করো; `ImmutableList` বা stability config দিয়ে ঠিক করে report আবার দেখো।

```quiz
`var count by remember { mutableStateOf(0) }` — `remember` বাদ দিলে কী হবে?
- কিছুই না, ঠিক চলবে
+ প্রতি recomposition-এ নতুন state 0 দিয়ে তৈরি হবে, গণনা আটকে থাকবে
- Compile error
> `mutableStateOf` বদল টের পায়, কিন্তু recomposition-এ function আবার চললে নতুন object বানায়। `remember` সেই object-কে recomposition পেরিয়ে রাখে।
```

```quiz
Phone rotate করার পর কোনটা টিকে থাকে?
- শুধু `remember`-এ রাখা মান
+ `rememberSaveable` ও ViewModel-এ রাখা মান
- কিছুই না
> Configuration change-এ composition নতুন করে তৈরি হয়, তাই `remember` হারায়। `rememberSaveable` Bundle-এ save হয়, ViewModel Activity recreation-এর বাইরে বাঁচে।
```

```quiz
Process death-এর পরে কোনটা ফিরে আসে না?
- `rememberSaveable`-এর মান
- `SavedStateHandle`-এর মান
+ ViewModel-এর সাধারণ property-তে রাখা মান
> Process মারা গেলে ViewModel-ও যায়; নতুন process-এ নতুন instance। শুধু saved state (Bundle) আর disk টেকে।
```

```quiz
`notes` একটা `mutableStateOf(mutableListOf<Note>())`। `notes.add(note)` করলে UI বদলায় না। কেন?
- `add` thread-safe না
+ State-এর reference একই আছে, ভেতরের বদল Compose টের পায় না
- LazyColumn-এ key নেই
> `mutableStateOf` শুধু নতুন মান assign হলে বদল ধরে। নতুন list assign করো (`notes = notes + note`) বা `mutableStateListOf()` ব্যবহার করো।
```

```quiz
Scroll position দেখে header-এর alpha বদলাতে হবে। সবচেয়ে কম কাজে কোনটা?
- `val a = scroll.value / 600f` তারপর `Modifier.alpha(a)`
+ `Modifier.graphicsLayer { alpha = 1f - scroll.value / 600f }`
- `derivedStateOf { scroll.value }`
> `graphicsLayer`-এর lambda draw phase-এ পড়ে — composition ও layout এড়ানো যায়। প্রথমটা প্রতি pixel-এ recompose করে।
```

## ✅ Checkpoint

- [ ] `remember` আর `mutableStateOf` কেন দুটোই লাগে — বোঝাতে পারো
- [ ] কোন scope recompose হবে আন্দাজ করতে পারো; inline `Column`-এর প্রভাব জানো
- [ ] List/object state ঠিকভাবে আপডেট করতে পারো (copy বা snapshot collection)
- [ ] `remember` key, `key()` দিয়ে identity ঠিক রাখতে পারো
- [ ] `rememberSaveable`-এ `@Parcelize`, `listSaver`, `mapSaver`, নিজের `Saver` লিখতে পারো; Bundle-এর সীমা জানো
- [ ] Flow → State (`collectAsStateWithLifecycle`) ও State → Flow (`snapshotFlow`) করতে পারো
- [ ] `derivedStateOf` কখন লাগে, কখন লাগে না — বলতে পারো
- [ ] Phase ও read location দিয়ে recomposition এড়াতে পারো; stability ও compiler report পড়তে পারো
- [ ] Plain state holder আর ViewModel UI state লিখতে পারো; `SavedStateHandle` দিয়ে process death সামলাতে পারো
- [ ] `CompositionLocal` কখন ঠিক, কখন ভুল জানো
- [ ] যেকোনো state কোথায় রাখবে সিদ্ধান্ত নিতে পারো, আর সেটা test দিয়ে প্রমাণ করতে পারো

## 📚 Official references

- [State and Jetpack Compose](https://developer.android.com/develop/ui/compose/state)
- [Save UI state in Compose](https://developer.android.com/develop/ui/compose/state-saving) · [Save UI states (overview)](https://developer.android.com/topic/libraries/architecture/saving-states)
- [Where to hoist state](https://developer.android.com/develop/ui/compose/state-hoisting)
- [State holders and UI state](https://developer.android.com/topic/architecture/ui-layer/stateholders) · [UI layer](https://developer.android.com/topic/architecture/ui-layer)
- [Compose phases](https://developer.android.com/develop/ui/compose/phases)
- [Lifecycle of composables](https://developer.android.com/develop/ui/compose/lifecycle)
- [Stability in Compose](https://developer.android.com/develop/ui/compose/performance/stability) · [Strong skipping mode](https://developer.android.com/develop/ui/compose/performance/stability/strongskipping)
- [Compose performance best practices](https://developer.android.com/develop/ui/compose/performance/bestpractices)
- [Locally scoped data with CompositionLocal](https://developer.android.com/develop/ui/compose/compositionlocal)
- [Text field state (TextFieldState)](https://developer.android.com/develop/ui/compose/text/user-input)
- [ViewModel and SavedStateHandle](https://developer.android.com/topic/libraries/architecture/viewmodel/viewmodel-savedstate)
