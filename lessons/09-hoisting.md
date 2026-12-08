# অধ্যায় 9: State hoisting ও UDF

## 🎯 শেখার লক্ষ্য

- **State owner** কে — চিনতে, এবং stateful বনাম stateless composable আলাদা করতে
- **Value + event** API দিয়ে state hoist করতে
- **State down, event up** — Unidirectional Data Flow (UDF) ব্যবহার করতে
- State কোথায় রাখবে: lowest common ancestor নিয়ম
- কোন UI state composable-এ, কোনটা plain state holder class-এ, কোনটা ViewModel-এ — সিদ্ধান্ত নিতে

## 📋 পূর্বশর্ত

- অধ্যায় ৮ (state, remember)

## 💡 মূল ধারণা

### Stateful বনাম stateless

```kotlin
// Stateful — নিজের state নিজে রাখে
@Composable
fun SearchBoxStateful() {
    var query by rememberSaveable { mutableStateOf("") }
    TextField(value = query, onValueChange = { query = it })
}

// Stateless — state বাইরে থেকে আসে, বদল বাইরে জানায়
@Composable
fun SearchBox(query: String, onQueryChange: (String) -> Unit, modifier: Modifier = Modifier) {
    TextField(value = query, onValueChange = onQueryChange, modifier = modifier)
}
```

Stateless version:
- **Reusable** — যেকোনো উৎসের state দিয়ে চলে
- **Testable/Previewable** — শুধু মান দিলেই হয়
- **Single source of truth** — query একটা জায়গাতেই থাকে
- **Interceptable** — parent চাইলে input বদলে দিতে/আটকাতে পারে (যেমন সর্বোচ্চ ৫০ অক্ষর)

### State hoisting pattern

State-কে component থেকে **ওপরে তুলে (hoist)** দুটো parameter দিয়ে প্রতিস্থাপন:

- `value: T` — বর্তমান মান
- `onValueChange: (T) -> Unit` — নতুন মান চাওয়ার event

Material-এর `TextField`, `Checkbox`, `Switch`, `Slider` — সবাই এই pattern।

### Unidirectional Data Flow

```mermaid
flowchart TB
  O["State owner<br/>(parent / state holder / ViewModel)"]
  O -- "state ↓<br/>(query, notes)" --> UI[Stateless UI]
  UI -- "event ↑<br/>(onQueryChange, onNoteClick)" --> O
```

- State **একদিকে** নামে, event **একদিকে** ওঠে
- UI কখনো নিজে state বদলায় না — অনুরোধ পাঠায়
- ফলে: bug খুঁজতে শুধু owner-এর event handler দেখলেই হয়

### কোথায় hoist করব — তিন নিয়ম

1. যারা state **পড়ে** তাদের মধ্যে **lowest common ancestor**-এ রাখো
2. যারা state **বদলায়** তাদের অন্তত সেই পর্যন্ত তোলো
3. একই event-এ দুটো state বদলালে দুটোকে একসাথে রাখো

উদাহরণ: search box ও result list দুজনেই `query` ব্যবহার করে → তাদের parent `SearchScreen`-এ রাখো। কিন্তু `SearchBox`-এর "clear বাটন দেখানো" শুধু box নিজে জানে → ভেতরেই থাকুক।

```mermaid
flowchart TD
  S["SearchScreen<br/>🟢 query এখানে"] --> B[SearchBox<br/>query পড়ে, বদলায়]
  S --> R[ResultList<br/>query পড়ে]
  S --> H[Header<br/>query লাগে না]
```

### তিন ধরনের state owner

| Owner | কোন state | উদাহরণ |
|---|---|---|
| **Composable** (`remember`) | সহজ UI element state | dropdown খোলা, text field-এর focus |
| **Plain state holder class** (`remember { MyState() }`) | জটিল UI logic, অনেক UI state একসাথে | Calendar picker-এর selected month, bottom sheet, editor-এর selection |
| **ViewModel** | Screen-এর business logic ও data; repository-র সাথে কথা | Note list, search ফলাফল, save করা |

**UI logic** বনাম **business logic**:
- UI logic: "কীভাবে দেখাব" — scroll করো, sheet খোলো, focus সরাও। Android/Compose-এর জিনিস (যেমন `LazyListState`) লাগতে পারে।
- Business logic: "কী ঘটবে" — note save, validation, network। UI-নিরপেক্ষ, ViewModel-এ।

### Plain state holder class

যখন একটা component-এর অনেক state ও তাদের মধ্যে নিয়ম থাকে:

```kotlin
@Stable
class NoteEditorState(initialTitle: String, initialBody: String) {
    var title by mutableStateOf(initialTitle)
        private set
    var body by mutableStateOf(initialBody)
        private set
    var showDiscardDialog by mutableStateOf(false)
        private set

    val isDirty: Boolean get() = title != initialTitleSnapshot || body != initialBodySnapshot
    val canSave: Boolean get() = title.isNotBlank() && title.length <= MAX_TITLE

    private val initialTitleSnapshot = initialTitle
    private val initialBodySnapshot = initialBody

    fun updateTitle(new: String) { title = new.take(MAX_TITLE) }   // input intercept
    fun updateBody(new: String) { body = new }
    fun requestBack(onExit: () -> Unit) { if (isDirty) showDiscardDialog = true else onExit() }
    fun dismissDialog() { showDiscardDialog = false }

    companion object {
        const val MAX_TITLE = 80
        val Saver: Saver<NoteEditorState, *> = listSaver(
            save = { listOf(it.initialTitleSnapshot, it.initialBodySnapshot, it.title, it.body) },
            restore = { NoteEditorState(it[0], it[1]).apply { title = it[2]; body = it[3] } },
        )
    }
}

@Composable
fun rememberNoteEditorState(title: String = "", body: String = "") =
    rememberSaveable(saver = NoteEditorState.Saver) { NoteEditorState(title, body) }
```

`rememberXxxState()` নামকরণ Compose-এর নিজের API-র মতো (`rememberLazyListState`, `rememberDrawerState`)।

## ❓ কেন

- একই data দুই জায়গায় থাকলে অমিল হবেই — hoisting একটা উৎস নিশ্চিত করে
- Stateless composable preview ও UI test-এ সহজ
- UDF-এ debugging সহজ: সব বদল একটা জায়গা দিয়ে যায়

## ⚖️ কখন hoist করব / কখন না

| পরিস্থিতি | সিদ্ধান্ত |
|---|---|
| State শুধু এই composable ব্যবহার করে, বাইরের কারও জানার দরকার নেই | ভেতরে রাখো (over-hoist কোরো না) |
| Sibling-ও state দেখতে চায় | Common parent-এ তোলো |
| Parent state নিয়ন্ত্রণ বা reset করতে চায় | Hoist |
| Reusable library component | Stateless version + optional stateful convenience wrapper |
| State-এ business rule বা data source লাগে | ViewModel |
| অনেক UI state ও নিয়ম, কিন্তু UI-only | Plain state holder class |

> ⚠️ **ViewModel নিচের composable-এ পাঠিও না।** শুধু screen-level composable ViewModel পায়; নিচে state ও lambda পাঠায়। নইলে preview/test কঠিন, আর ছোট component অপ্রয়োজনীয়ভাবে বড় object-এর ওপর নির্ভর করে।

## 🛠️ ধাপে ধাপে উদাহরণ: Search + filter screen

```kotlin
// ফাইল: ui/notes/NotesBrowseScreen.kt

// ---- Stateless leaf component গুলো ----

@Composable
fun SearchBar(
    query: String,
    onQueryChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    OutlinedTextField(
        value = query,
        onValueChange = onQueryChange,
        placeholder = { Text("নোট খোঁজো") },
        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
        trailingIcon = {
            if (query.isNotEmpty()) {
                IconButton(onClick = { onQueryChange("") }) {
                    Icon(Icons.Default.Clear, contentDescription = "খোঁজা মুছো")
                }
            }
        },
        singleLine = true,
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
fun PriorityFilter(
    selected: Set<Priority>,
    onToggle: (Priority) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Priority.entries.forEach { p ->
            FilterChip(
                selected = p in selected,
                onClick = { onToggle(p) },
                label = { Text(p.name) },
            )
        }
    }
}

// ---- State owner: lowest common ancestor ----

@Composable
fun NotesBrowseScreen(
    allNotes: List<Note>,                 // data ওপরের থেকে (পরে ViewModel থেকে)
    onNoteClick: (NoteId) -> Unit,        // event ওপরে
    modifier: Modifier = Modifier,
) {
    // UI state — SearchBar, Filter, List তিনজনেই ব্যবহার করে, তাই এখানে
    var query by rememberSaveable { mutableStateOf("") }
    var selected by rememberSaveable { mutableStateOf(emptySet<Priority>()) }
    // Set<Priority> Bundle-এ যায় কারণ enum Serializable এবং LinkedHashSet Serializable

    val visible = remember(allNotes, query, selected) {
        allNotes.filter { note ->
            (query.isBlank() || note.title.contains(query.trim(), ignoreCase = true)) &&
                (selected.isEmpty() || note.priority in selected)
        }
    }

    Column(modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SearchBar(query = query, onQueryChange = { query = it })
        PriorityFilter(
            selected = selected,
            onToggle = { p -> selected = if (p in selected) selected - p else selected + p },
        )
        Text("${visible.size} টা ফলাফল", style = MaterialTheme.typography.labelLarge)
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(visible, key = { it.id.value }) { note ->
                NoteCard(note, onClick = { onNoteClick(note.id) }, onPinToggle = {})
            }
        }
    }
}
```

Plain state holder দিয়ে editor:

```kotlin
@Composable
fun NoteEditorScreen(
    onSave: (title: String, body: String) -> Unit,
    onExit: () -> Unit,
    state: NoteEditorState = rememberNoteEditorState(),   // test-এ নিজের state পাঠানো যায়
) {
    BackHandler { state.requestBack(onExit) }               // system back-ও ধরো

    Column(Modifier.padding(16.dp)) {
        OutlinedTextField(
            value = state.title,
            onValueChange = state::updateTitle,
            label = { Text("শিরোনাম (${state.title.length}/${NoteEditorState.MAX_TITLE})") },
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = state.body,
            onValueChange = state::updateBody,
            minLines = 5,
            modifier = Modifier.fillMaxWidth(),
        )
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

## 🔍 Code walkthrough

- `SearchBar`, `PriorityFilter` কোনো state রাখে না — শুধু দেখায় ও জানায়।
- `query` ও `selected` তিনটা child-এর lowest common ancestor `NotesBrowseScreen`-এ।
- `allNotes` তবুও বাইরে থেকে আসে: data এই screen-এর নিজের না, এটা ভবিষ্যতে ViewModel দেবে। Filter UI state এখনই screen-এ, কিন্তু অধ্যায় ১২-এ search ViewModel-এ যাবে, কারণ তখন network-এ খোঁজা (business logic)।
- `remember(allNotes, query, selected) { filter }` — তিনটার কোনোটা বদলালে আবার filter; নইলে cache।
- `NoteEditorState.updateTitle` ৮০ অক্ষরে কেটে দেয় — hoisting-এর "intercept" সুবিধা।
- `state: NoteEditorState = rememberNoteEditorState()` — default stateful, কিন্তু test caller নিজে state দিতে পারে।

```mermaid
sequenceDiagram
  participant SB as SearchBar
  participant S as NotesBrowseScreen
  participant L as LazyColumn
  SB->>S: onQueryChange("kot")
  S->>S: query = "kot"
  S->>S: visible = filter(...)
  S->>SB: query = "kot"
  S->>L: visible (2 notes)
```

## 🐞 Common mistakes

| ভুল | সমস্যা | সমাধান |
|---|---|---|
| Child ও parent দুজনের কাছেই একই state | অমিল, "কোনটা সঠিক?" | এক জায়গায় রাখো, অন্যজনকে পাঠাও |
| সব state ViewModel-এ | Expand/scroll-এর জন্যও ViewModel ভারী | UI-only state composable-এ |
| নিচের composable-এ ViewModel পাঠানো | Preview crash, coupling | State + lambda |
| `onValueChange` উপেক্ষা করে নিজের state বদলানো | Parent নিয়ন্ত্রণ হারায় | শুধু event পাঠাও |
| Event lambda-তে অনেক parameter বা বড় object | API অস্পষ্ট | ছোট, নির্দিষ্ট event (`onNoteClick(id)`) |
| Over-hoisting | প্রতিটা ছোট flag top-level-এ | যে পড়ে/লেখে তার নিকটতম স্তরে |

## 🏋️ অনুশীলন

1. **সহজ:** `SearchBar`-এর জন্য দুটো Preview বানাও — খালি ও "Kotlin" লেখা।
2. **মাঝারি:** একটা `RatingBar(rating: Int, onRatingChange: (Int) -> Unit)` stateless component বানাও (৫টা তারা)। তারপর একটা stateful wrapper `RatingBar()` যেটা ভেতরে `rememberSaveable` রাখে।
3. **মাঝারি:** `NotesBrowseScreen`-এ "শুধু pinned" `Switch` যোগ করো। এটার state কোথায় রাখবে — কেন?
4. **কঠিন:** `NoteEditorState`-এর জন্য unit test লেখো (Compose ছাড়া, শুধু class): `isDirty`, `canSave`, `updateTitle`-এর ৮০ অক্ষর সীমা, `requestBack` dirty হলে dialog খোলে।
5. **কঠিন:** একটা ছবি দেখো (Material এর "Exposed dropdown menu")। কোন state ভেতরে (expanded) আর কোনটা বাইরে (selected option) — কারণসহ লেখো।

```quiz
Search box ও result list দুজনেই `query` ব্যবহার করে। `query` কোথায় থাকা উচিত?
- SearchBox-এর ভেতরে
- ResultList-এর ভেতরে
+ দুজনের lowest common ancestor-এ (যেমন SearchScreen)
> যারা state পড়ে ও লেখে তাদের নিকটতম সাধারণ parent-এ রাখলে state একটাই উৎস থাকে এবং কাউকে অপ্রয়োজনীয়ভাবে বেশি জানাতে হয় না।
```

## ✅ Checkpoint

- [ ] যেকোনো stateful composable-কে stateless + wrapper-এ ভাঙতে পারো
- [ ] UDF ছবি আঁকতে ও ব্যাখ্যা করতে পারো
- [ ] Lowest common ancestor নিয়মে state বসাতে পারো
- [ ] UI logic বনাম business logic আলাদা করতে পারো
- [ ] `rememberXxxState()` প্যাটার্নে state holder class লিখতে পারো

## 📚 Official references

- [Where to hoist state](https://developer.android.com/develop/ui/compose/state-hoisting)
- [State holders and UI state](https://developer.android.com/topic/architecture/ui-layer/stateholders)
- [Architecting your Compose UI (UDF)](https://developer.android.com/develop/ui/compose/architecture)
- [UI layer — UDF](https://developer.android.com/topic/architecture/ui-layer#udf)
- [Compose API guidelines — state](https://github.com/androidx/androidx/blob/androidx-main/compose/docs/compose-component-api-guidelines.md)
