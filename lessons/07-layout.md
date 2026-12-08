# অধ্যায় 7: Layout, Modifier ও Material Design

## 🎯 শেখার লক্ষ্য

- `Row`, `Column`, `Box`, `Scaffold` দিয়ে layout বানাতে এবং constraint কীভাবে কাজ করে বুঝতে
- Modifier-এর **ক্রম** কেন গুরুত্বপূর্ণ — ব্যাখ্যা করতে
- Size, padding, `clickable`, `semantics` ঠিকভাবে ব্যবহার করতে
- Material 3 theme — color, typography, shape, dark ও dynamic color সেট করতে
- `LazyColumn`/`LazyRow`/`LazyVerticalGrid` stable key সহ ব্যবহার করতে
- `TextField` দিয়ে form input বানাতে

## 📋 পূর্বশর্ত

- অধ্যায় ৬

> এই অধ্যায় পুরো ছবিটা এক নজরে দেখায়। প্রতিটা অংশ বিস্তারিত, ধাপে ধাপে আছে পরের চারটা অধ্যায়ে: [7.1 Layout গভীরে](#07.1-layouts), [7.2 Modifier](#07.2-modifiers), [7.3 Text, Image, Button ও input](#07.3-basic-components), [7.4 Card, dialog, sheet, navigation](#07.4-container-components)।

## 💡 মূল ধারণা

### তিনটা মৌলিক layout

```kotlin
Column { A(); B(); C() }   // ওপর থেকে নিচে
Row { A(); B(); C() }      // বাঁ থেকে ডানে (RTL ভাষায় উল্টো)
Box { A(); B() }           // একটার ওপর আরেকটা (stack)
```

```kotlin
Row(
    modifier = Modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.SpaceBetween,   // মূল অক্ষ বরাবর ফাঁকা
    verticalAlignment = Alignment.CenterVertically,     // আড়াআড়ি অক্ষে align
) {
    Text("Kotlin", modifier = Modifier.weight(1f))      // বাকি জায়গা নেবে
    Text("২৫ মিনিট")
}
```

### Constraint কীভাবে কাজ করে

Compose layout এক pass-এ হয়, তিনটা ধাপে:

```mermaid
flowchart TD
  P[Parent] -- "১. constraints পাঠায়<br/>(min/max width, height)" --> C[Child]
  C -- "২. নিজের size ঠিক করে জানায়" --> P
  P -- "৩. child-কে কোথায় বসাবে ঠিক করে" --> C
```

- Parent বলে "তুমি 0–360dp চওড়া হতে পারো"
- Child নিজের size বেছে নেয় সেই সীমার মধ্যে
- প্রতিটা child একবারই measure হয় — তাই Compose দ্রুত, nested layout-এ খরচ বাড়ে না

### Modifier — ক্রমই সব

Modifier একটা chain; প্রতিটা আগের ফলাফলের ওপর কাজ করে, **ওপর থেকে নিচে**:

```kotlin
// A: padding বাইরে — পুরো 100dp-তে নীল, ভেতরে 16dp ফাঁক রেখে content
Modifier.size(100.dp).background(Color.Blue).padding(16.dp)

// B: padding আগে — background ছোট (68dp), চারপাশে ফাঁকা margin-এর মতো
Modifier.size(100.dp).padding(16.dp).background(Color.Blue)
```

Click area-ও ক্রমের ওপর নির্ভর করে:

```kotlin
Modifier.clickable { }.padding(16.dp)   // padding সহ পুরোটা click করা যায় ✅ বড় touch target
Modifier.padding(16.dp).clickable { }   // শুধু ভেতরের অংশ
```

> কোনো আলাদা `margin` নেই — `padding` কোথায় বসাচ্ছ তার ওপর নির্ভর করে সেটা margin বা padding।

### দরকারি modifier

| Modifier | কাজ |
|---|---|
| `fillMaxWidth()`, `fillMaxSize()`, `fillMaxWidth(0.5f)` | Parent-এর পুরো/আংশিক জায়গা |
| `size()`, `width()`, `height()`, `sizeIn(min, max)` | নির্দিষ্ট size |
| `wrapContentSize()` | Content যত বড় |
| `weight(1f)` | Row/Column-এর ভেতর বাকি জায়গা ভাগ |
| `padding()` | ফাঁকা জায়গা |
| `background(color, shape)`, `clip(shape)`, `border()` | চেহারা |
| `clickable { }`, `toggleable()`, `selectable()` | Interaction (accessibility role সহ) |
| `semantics { }`, `clearAndSetSemantics { }` | Screen reader-এর জন্য অর্থ |
| `verticalScroll(rememberScrollState())` | ছোট content scroll |
| `testTag("x")` | UI test-এ খোঁজার জন্য |

### Semantics

TalkBack ব্যবহারকারী screen দেখতে পান না — semantics tree শোনেন। একটা card-এর ভেতর ৩টা Text থাকলে TalkBack আলাদা আলাদা পড়ে; একসাথে পড়াতে:

```kotlin
Row(Modifier.semantics(mergeDescendants = true) { }) {
    Icon(Icons.Default.Star, contentDescription = null)
    Text("Kotlin")
    Text("২৫ মিনিট")
}
// TalkBack: "Kotlin, ২৫ মিনিট"
```

### Scaffold

Material screen-এর standard কাঠামো:

```kotlin
Scaffold(
    topBar = { TopAppBar(title = { Text("আমার নোট") }) },
    floatingActionButton = {
        FloatingActionButton(onClick = onAdd) { Icon(Icons.Default.Add, "নতুন নোট") }
    },
    snackbarHost = { SnackbarHost(snackbarHostState) },
) { innerPadding ->
    NotesList(modifier = Modifier.padding(innerPadding))  // ⚠️ innerPadding লাগাতেই হবে
}
```

### Material 3 theme

```kotlin
// ফাইল: ui/theme/Theme.kt
private val LightColors = lightColorScheme(
    primary = Color(0xFF3F6FA3),
    secondary = Color(0xFF2F7A6B),
    background = Color(0xFFFAF7F2),
)
private val DarkColors = darkColorScheme(
    primary = Color(0xFF82A9D4),
    secondary = Color(0xFF7FBFAE),
)

@Composable
fun StudyNotesTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = true,          // Android 12+ এ wallpaper থেকে রং
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val colors = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        darkTheme -> DarkColors
        else -> LightColors
    }
    MaterialTheme(colorScheme = colors, typography = AppTypography, shapes = AppShapes, content = content)
}
```

Typography ও shape:

```kotlin
val HindSiliguri = FontFamily(
    Font(R.font.hind_siliguri_regular, FontWeight.Normal),
    Font(R.font.hind_siliguri_semibold, FontWeight.SemiBold),
)
val AppTypography = Typography().let { base ->
    base.copy(
        bodyLarge = base.bodyLarge.copy(fontFamily = HindSiliguri, lineHeight = 26.sp),
        titleLarge = base.titleLarge.copy(fontFamily = HindSiliguri, fontWeight = FontWeight.SemiBold),
    )
}
val AppShapes = Shapes(medium = RoundedCornerShape(12.dp))
```

> **রং hard-code না করে** `MaterialTheme.colorScheme.primary`, `surface`, `onSurfaceVariant` ব্যবহার করো — তাহলে dark theme ও dynamic color আপনা থেকে কাজ করবে। প্রতিটা `xxx` রঙের ওপর লেখার জন্য `onXxx` রং আছে (contrast নিশ্চিত)।

### Lazy list

হাজার item-এর list-এ `Column` + loop সব item একসাথে বানায় — ধীর। `LazyColumn` শুধু screen-এ দেখা item বানায়:

```kotlin
LazyColumn(
    contentPadding = PaddingValues(16.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
) {
    item { Header("Pinned") }
    items(items = pinned, key = { it.id.value }) { note -> NoteCard(note) }
    item { Header("সব নোট") }
    items(items = others, key = { it.id.value }, contentType = { "note" }) { note -> NoteCard(note) }
}
```

**`key` কেন জরুরি:** key না দিলে item-এর পরিচয় তার **position**। ওপরে নতুন item এলে সব item-এর position বদলে যায় → state (যেমন expand করা card) ভুল item-এ চলে যায়, animation ভুল হয়। Stable, unique key (database ID) দাও।

Grid:

```kotlin
LazyVerticalGrid(columns = GridCells.Adaptive(minSize = 160.dp)) {
    items(subjects, key = { it.id }) { SubjectTile(it) }
}
```

`GridCells.Adaptive` — phone-এ ২ কলাম, tablet-এ ৪-৫ কলাম আপনা থেকে।

### Form input

```kotlin
var title by rememberSaveable { mutableStateOf("") }   // state — অধ্যায় ৮-এ বিস্তারিত
val isError = title.length > 80

OutlinedTextField(
    value = title,
    onValueChange = { title = it },
    label = { Text("শিরোনাম") },
    singleLine = true,
    isError = isError,
    supportingText = { Text("${title.length}/80") },
    keyboardOptions = KeyboardOptions(
        capitalization = KeyboardCapitalization.Sentences,
        imeAction = ImeAction.Next,
    ),
    modifier = Modifier.fillMaxWidth(),
)
```

## ❓ কেন

- সঠিক modifier ক্রম = সঠিক touch area ও চেহারা, accessibility ভালো
- Theme token = এক জায়গায় রং বদলালে পুরো app বদলায়, dark mode বিনা খরচে
- Lazy list + key = বড় list-এ smooth scroll, সঠিক state

## ⚖️ কখন কোনটা

| পরিস্থিতি | ব্যবহার | এড়াও |
|---|---|---|
| অল্প কয়েকটা item, scroll লাগে না | `Column` | `LazyColumn` (অতিরিক্ত) |
| অনেক/অজানা সংখ্যক item | `LazyColumn` + `key` | `Column` + `verticalScroll` + loop |
| Overlay (badge, ছবির ওপর লেখা) | `Box` + `Modifier.align()` | Negative padding hack |
| জটিল আপেক্ষিক অবস্থান | `ConstraintLayout` (compose) বা custom `Layout` | গভীর nested Row/Column |
| বিভিন্ন screen width | `GridCells.Adaptive`, `BoxWithConstraints`, window size class (অধ্যায় ১১) | Fixed dp কলাম |
| LazyColumn-এর ভেতর LazyColumn একই দিকে | এক LazyColumn-এ `item`/`items` মিলিয়ে | Nested — crash/infinite height |

## 🛠️ ধাপে ধাপে উদাহরণ: Note list screen

```kotlin
// ফাইল: ui/notes/NotesScreen.kt
package com.example.studynotes.ui.notes

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotesScreen(
    notes: List<Note>,
    onNoteClick: (NoteId) -> Unit,
    onPinToggle: (NoteId) -> Unit,
    onAddClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Scaffold(
        modifier = modifier,
        topBar = { TopAppBar(title = { Text("আমার নোট") }) },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onAddClick,
                icon = { Icon(Icons.Default.Add, contentDescription = null) },
                text = { Text("নতুন নোট") },
            )
        },
    ) { padding ->
        if (notes.isEmpty()) {
            EmptyNotes(Modifier.padding(padding))
        } else {
            LazyColumn(
                contentPadding = PaddingValues(
                    start = 16.dp, end = 16.dp,
                    top = padding.calculateTopPadding() + 8.dp,
                    bottom = padding.calculateBottomPadding() + 88.dp, // FAB-এর নিচে শেষ item ঢাকবে না
                ),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(notes, key = { it.id.value }) { note ->
                    NoteCard(
                        note = note,
                        onClick = { onNoteClick(note.id) },
                        onPinToggle = { onPinToggle(note.id) },
                    )
                }
            }
        }
    }
}

@Composable
fun NoteCard(note: Note, onClick: () -> Unit, onPinToggle: () -> Unit, modifier: Modifier = Modifier) {
    Card(onClick = onClick, modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 12.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(note.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (note.body.isNotBlank()) {
                    Text(
                        note.body,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                PriorityLabel(note.priority, Modifier.padding(top = 6.dp))
            }
            IconToggleButton(checked = note.pinned, onCheckedChange = { onPinToggle() }) {
                Icon(
                    imageVector = if (note.pinned) Icons.Filled.PushPin else Icons.Outlined.PushPin,
                    contentDescription = if (note.pinned) "pin সরাও" else "pin করো",
                )
            }
        }
    }
}

@Composable
private fun PriorityLabel(priority: Priority, modifier: Modifier = Modifier) {
    val (text, color) = when (priority) {
        Priority.HIGH -> "জরুরি" to MaterialTheme.colorScheme.error
        Priority.MEDIUM -> "মাঝারি" to MaterialTheme.colorScheme.primary
        Priority.LOW -> "কম" to MaterialTheme.colorScheme.outline
    }
    Text(
        text = text,
        style = MaterialTheme.typography.labelSmall,
        color = color,
        modifier = modifier
            .border(1.dp, color, MaterialTheme.shapes.small)
            .padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

@Composable
private fun EmptyNotes(modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("📝", style = MaterialTheme.typography.displayMedium)
        Text("এখনো কোনো নোট নেই", style = MaterialTheme.typography.titleMedium)
        Text("নিচের বাটনে চেপে প্রথম নোট লেখো", color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Preview(showBackground = true)
@Preview(showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Preview(showBackground = true, fontScale = 1.5f)
@Composable
private fun NotesPreview() {
    StudyNotesTheme(dynamicColor = false) {
        NotesScreen(
            notes = listOf(
                Note(NoteId(1), "Kotlin basics", "val, var, when", Priority.HIGH, pinned = true),
                Note(NoteId(2), "Compose layout", "Row, Column, Box এবং modifier-এর ক্রম মনে রাখতে হবে"),
                Note(NoteId(3), "অনেক লম্বা একটা শিরোনাম যেটা এক লাইনে ধরবে না কোনোভাবেই", priority = Priority.LOW),
            ),
            onNoteClick = {}, onPinToggle = {}, onAddClick = {},
        )
    }
}
```

(`Icons.Filled.PushPin`-এর জন্য `material-icons-extended` dependency লাগে; না চাইলে `Icons.Default.Star` ব্যবহার করো।)

## 🔍 Code walkthrough

- `Modifier.weight(1f)` লেখার `Column`-কে বাকি জায়গা দেয় — pin বাটন সবসময় ডানে থাকে, লম্বা শিরোনাম `Ellipsis` হয়।
- `Card(onClick = ...)` — পুরো card-ই clickable, সঠিক ripple ও accessibility role সহ।
- `IconToggleButton` — 48dp minimum touch target ও "toggle" role নিজে থেকে।
- `items(notes, key = { it.id.value })` — ID দিয়ে পরিচয়; pin করলে item জায়গা বদলালেও state ঠিক থাকে।
- `contentPadding`-এ bottom 88dp — FAB-এর নিচে শেষ নোট চাপা পড়ে না, কিন্তু scroll করলে content padding-এর পেছনে যায় (দেখতে ভালো)।
- তিনটা Preview: light, dark, বড় font — একবারে তিনটা ঝুঁকি দেখা।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| Scaffold-এর `innerPadding` উপেক্ষা | Content top bar-এর নিচে লুকায় | Content-এ padding লাগাও |
| `padding().clickable()` | ছোট touch area | `clickable().padding()` |
| Lazy item-এ key নেই | ভুল item-এ state, অদ্ভুত animation | Stable unique key |
| `Color(0xFF...)` সরাসরি UI-তে | Dark mode-এ পড়া যায় না | `MaterialTheme.colorScheme.*` |
| Fixed height text container | বড় font-এ লেখা কেটে যায় | `heightIn(min=...)`, wrap content |
| `Column(Modifier.verticalScroll())` এর ভেতরে `LazyColumn` | "infinite height" crash | এক LazyColumn |
| `fillMaxSize()` সবখানে | Row-এর ভেতরে অন্য child জায়গা পায় না | `weight` বা wrap |

## 🏋️ অনুশীলন

1. **সহজ:** Modifier ক্রমের দুটো ভার্সন (A ও B উপরের) পাশাপাশি Preview করে স্ক্রিনশট নাও।
2. **মাঝারি:** `NoteCard`-এ `semantics(mergeDescendants = true)` দাও এবং TalkBack চালু করে (Settings → Accessibility) শোনো। *প্রত্যাশিত:* এক টানে শিরোনাম, body, priority পড়বে।
3. **মাঝারি:** Subject-এর জন্য `LazyRow` দিয়ে filter chip সারি বানাও (`FilterChip`)।
4. **মাঝারি:** একটা `NoteEditorForm` বানাও — শিরোনাম (`singleLine`, ৮০ অক্ষর সীমা), body (multi-line, `minLines = 4`), priority (`SegmentedButton` বা `RadioButton` সারি), "সংরক্ষণ" বাটন যা শিরোনাম খালি হলে disabled।
5. **কঠিন:** `LazyVerticalGrid` দিয়ে tablet-এ ৩ কলাম, phone-এ ১ কলাম note দেখাও। Preview-তে `device = Devices.TABLET` দিয়ে যাচাই।

```quiz
`Modifier.padding(16.dp).clickable { }` আর `Modifier.clickable { }.padding(16.dp)` — কোনটায় touch area বড়?
- padding আগে
+ clickable আগে
- দুটো সমান
> Modifier ওপর থেকে নিচে প্রয়োগ হয়। clickable আগে থাকলে পরের padding সহ পুরো এলাকাই click করা যায়।
```

## ✅ Checkpoint

- [ ] Row/Column/Box দিয়ে যেকোনো সাধারণ card layout বানাতে পারো
- [ ] Constraint flow (নিচে constraint, ওপরে size) বোঝাতে পারো
- [ ] Modifier ক্রম বদলালে কী হয় আগেই বলতে পারো
- [ ] Material 3 theme, dark ও dynamic color সেট করতে পারো
- [ ] Stable key সহ LazyColumn ও adaptive grid লিখতে পারো
- [ ] Validation সহ form বানাতে পারো

## 📚 Official references

- [Compose layout basics](https://developer.android.com/develop/ui/compose/layouts/basics)
- [Compose modifiers](https://developer.android.com/develop/ui/compose/modifiers)
- [Lists and grids](https://developer.android.com/develop/ui/compose/lists)
- [Material Design 3 in Compose](https://developer.android.com/develop/ui/compose/designsystems/material3)
- [Text fields](https://developer.android.com/develop/ui/compose/text/user-input)
- [Semantics in Compose](https://developer.android.com/develop/ui/compose/accessibility/semantics)
- [Material 3 guidelines](https://m3.material.io/)
