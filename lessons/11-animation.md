# অধ্যায় 11: Animation, gesture ও adaptive UI

## 🎯 শেখার লক্ষ্য

- `animate*AsState`, `AnimatedVisibility`, `AnimatedContent`, `updateTransition`, `Animatable` থেকে সঠিকটা বাছতে
- Spring বনাম tween, interruption, reduced motion বুঝতে এবং animation test করতে
- Tap, swipe, drag, nested scroll gesture handle করতে এবং gesture-এর accessible বিকল্প দিতে
- Window size class দিয়ে phone, tablet, foldable-এর জন্য adaptive layout বানাতে

## 📋 পূর্বশর্ত

- অধ্যায় ৮ (state), অধ্যায় ১০ (`LaunchedEffect`, `rememberCoroutineScope`)

## 💡 মূল ধারণা: Animation

### কোন API কখন

```mermaid
flowchart TD
  Q{কী animate করবে?} --> V[কোনো একটা মান<br/>রং, size, alpha]
  Q --> A[কিছু দেখা দেওয়া / লুকানো]
  Q --> C[এক content থেকে আরেক content]
  Q --> M[একই state-এ অনেক মান একসাথে]
  Q --> G[Gesture-চালিত / হাতে নিয়ন্ত্রণ]
  V --> V1["animate*AsState"]
  A --> A1[AnimatedVisibility]
  C --> C1[AnimatedContent / Crossfade]
  M --> M1[updateTransition]
  G --> G1[Animatable]
```

### `animate*AsState` — সবচেয়ে সহজ

Target বদলালে মান নিজে থেকে animate করে সেখানে যায়:

```kotlin
val bg by animateColorAsState(
    targetValue = if (note.pinned) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
    label = "pinBg",
)
val scale by animateFloatAsState(if (pressed) 0.96f else 1f, label = "press")

Card(Modifier.graphicsLayer { scaleX = scale; scaleY = scale }) { ... }
```

`Dp`, `Color`, `Float`, `Int`, `Offset`, `Size`... — সবগুলোর জন্য আছে। `label` Android Studio-র Animation Preview-তে দেখায়।

### `AnimatedVisibility`

```kotlin
AnimatedVisibility(
    visible = showDetails,
    enter = fadeIn() + expandVertically(),
    exit = fadeOut() + shrinkVertically(),
) {
    Text(note.body)
}
```

### `AnimatedContent`

```kotlin
AnimatedContent(
    targetState = count,
    transitionSpec = {
        if (targetState > initialState) {
            slideInVertically { it } + fadeIn() togetherWith slideOutVertically { -it } + fadeOut()
        } else {
            slideInVertically { -it } + fadeIn() togetherWith slideOutVertically { it } + fadeOut()
        }
    },
    label = "count",
) { value -> Text("$value টা নোট") }
```

Loading → Content → Error পরিবর্তনেও দারুণ:

```kotlin
AnimatedContent(targetState = uiState, contentKey = { it::class }, label = "state") { s ->
    when (s) { /* Loading, Content, Failure */ }
}
```

`contentKey = { it::class }` — শুধু ধরন বদলালে animate; Content-এর ভেতরের data বদলালে না।

### `updateTransition` — এক state, অনেক মান

```kotlin
enum class CardState { Collapsed, Expanded }

val transition = updateTransition(targetState = cardState, label = "card")
val height by transition.animateDp(label = "h") { if (it == CardState.Expanded) 240.dp else 80.dp }
val corner by transition.animateDp(label = "c") { if (it == CardState.Expanded) 24.dp else 12.dp }
val elevation by transition.animateDp(label = "e") { if (it == CardState.Expanded) 8.dp else 1.dp }
```

সব মান একসাথে শুরু ও শেষ হয়, একসাথে interrupt হয়।

### `Animatable` — হাতে নিয়ন্ত্রণ

Gesture-এর সাথে, অথবা ক্রমানুসারে কয়েক ধাপ:

```kotlin
val offsetX = remember { Animatable(0f) }

LaunchedEffect(shakeTrigger) {
    if (shakeTrigger > 0) {
        repeat(3) {
            offsetX.animateTo(12f, tween(50))
            offsetX.animateTo(-12f, tween(50))
        }
        offsetX.animateTo(0f, spring())
    }
}
Modifier.offset { IntOffset(offsetX.value.roundToInt(), 0) }
```

`snapTo()` (animation ছাড়া লাফ), `animateDecay()` (fling-এর পরে ধীরে থামা), `stop()`।

### Animation spec: spring বনাম tween

| Spec | বৈশিষ্ট্য | কখন |
|---|---|---|
| `spring(dampingRatio, stiffness)` | Physics-ভিত্তিক, সময় নির্দিষ্ট না; **interrupt হলে velocity ধরে রাখে** — মসৃণ | Default; gesture, toggle |
| `tween(durationMillis, easing)` | নির্দিষ্ট সময়, easing curve | Fade, design spec-এ নির্দিষ্ট সময় |
| `keyframes { }` | নির্দিষ্ট সময়ে নির্দিষ্ট মান | জটিল ছন্দ |
| `infiniteRepeatable` | চলতেই থাকে | Loading shimmer |
| `snap()` | Animation ছাড়া | Reduced motion |

**Interruption:** animation চলার মাঝে target বদলালে Compose-এর animation **বর্তমান মান ও velocity থেকে** নতুন target-এর দিকে যায় — ঝাঁকুনি নেই। Spring এতে সবচেয়ে স্বাভাবিক দেখায়।

### Reduced motion

কিছু ব্যবহারকারীর motion sickness হয়; তারা **Settings → Accessibility → Remove animations** চালু করেন। এতে system animator duration scale 0 হয়ে যায়, এবং Compose-এর animation সাধারণত সাথে সাথে শেষ হয়। নিজের অসীম/বড় animation-এর জন্য নিজে যাচাই করতে পারো:

```kotlin
@Composable
fun rememberReducedMotion(): Boolean {
    val context = LocalContext.current
    return remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
}

val spec: AnimationSpec<Float> = if (rememberReducedMotion()) snap() else spring()
```

নিয়ম: animation কখনো **তথ্যের একমাত্র বাহক** হবে না — animation ছাড়াও state বোঝা যেতে হবে।

### Animation test

```kotlin
@get:Rule val rule = createComposeRule()

@Test fun details_expand() {
    rule.mainClock.autoAdvance = false              // সময় হাতে চালাব
    rule.setContent { ExpandableNote(note) }
    rule.onNodeWithText("বিস্তারিত").performClick()
    rule.mainClock.advanceTimeBy(150)               // মাঝপথে
    rule.onNodeWithText(note.body).assertExists()
    rule.mainClock.advanceTimeUntil { /* শেষ */ true }
    rule.onNodeWithText(note.body).assertIsDisplayed()
}
```

## 💡 মূল ধারণা: Gesture

### উচ্চ-স্তরের modifier আগে

| প্রয়োজন | Modifier |
|---|---|
| Tap | `clickable` (accessibility সহ) |
| Long press, double tap | `combinedClickable(onLongClick = ..., onDoubleClick = ...)` |
| এক দিকে drag | `draggable(state, orientation)` |
| Swipe করে দুই/তিন অবস্থার মাঝে | `anchoredDraggable` |
| Scroll | `verticalScroll`, `scrollable`, Lazy list |
| Zoom/pan/rotate | `transformable` |
| সব নিজে | `pointerInput { detectTapGestures / detectDragGestures / awaitPointerEventScope }` |

### Swipe-to-dismiss (Material)

```kotlin
val dismissState = rememberSwipeToDismissBoxState(
    confirmValueChange = { value ->
        if (value == SwipeToDismissBoxValue.EndToStart) { onDelete(note.id); true } else false
    },
)
SwipeToDismissBox(
    state = dismissState,
    enableDismissFromStartToEnd = false,
    backgroundContent = {
        Box(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.errorContainer).padding(horizontal = 20.dp),
            contentAlignment = Alignment.CenterEnd,
        ) { Icon(Icons.Default.Delete, contentDescription = null) }
    },
) { NoteCard(note, ...) }
```

### Nested scroll

Collapsing top bar — list scroll করলে top bar ছোট হয়:

```kotlin
val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
Scaffold(
    modifier = Modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
    topBar = { LargeTopAppBar(title = { Text("আমার নোট") }, scrollBehavior = scrollBehavior) },
) { padding -> LazyColumn(contentPadding = padding) { /* ... */ } }
```

Nested scroll-এ child আগে scroll-এর সুযোগ দেয় parent-কে (`onPreScroll`), নিজে নেয়, বাকিটা আবার parent-কে (`onPostScroll`)।

### Gesture-এর accessible বিকল্প

Swipe, long-press, drag — TalkBack/switch ব্যবহারকারী করতে পারেন না সহজে। প্রতিটা gesture-এর বিকল্প দাও:

```kotlin
NoteCard(
    modifier = Modifier.semantics {
        customActions = listOf(
            CustomAccessibilityAction("মুছে ফেলো") { onDelete(note.id); true },
            CustomAccessibilityAction(if (note.pinned) "pin সরাও" else "pin করো") { onPinToggle(note.id); true },
        )
    },
)
```

TalkBack-এ card-এ focus করে "Actions" মেনু থেকে এগুলো পাওয়া যায়। পাশাপাশি overflow মেনুতেও "মুছো" রাখো।

## 💡 মূল ধারণা: Adaptive UI

### Window size class

Device-এর ধরন (phone/tablet) নয়, **app-এর জানালার আকার** দেখো — কারণ tablet-এ split-screen-এ app phone-এর মতো সরু, আর foldable খুললে বড়।

| Width class | আনুমানিক | সাধারণ layout |
|---|---|---|
| Compact | < 600dp | এক pane, bottom navigation |
| Medium | 600–840dp | এক/দুই pane, navigation rail |
| Expanded | > 840dp | List-detail দুই pane, rail/drawer |

```kotlin
// material3-adaptive
val windowSizeClass = currentWindowAdaptiveInfo().windowSizeClass
val twoPane = windowSizeClass.isWidthAtLeastBreakpoint(WindowSizeClass.WIDTH_DP_EXPANDED_LOWER_BOUND)
```

> API নাম library version অনুযায়ী বদলেছে (`windowWidthSizeClass == WindowWidthSizeClass.EXPANDED` পুরোনো রূপ)। তোমার version-এর docs দেখো।

### Ready-made adaptive scaffold

- `NavigationSuiteScaffold` — width অনুযায়ী bottom bar ↔ navigation rail ↔ drawer নিজে বদলায়
- `ListDetailPaneScaffold` — compact-এ list থেকে detail-এ navigate, expanded-এ পাশাপাশি
- Foldable posture (tabletop, book) — `WindowInfoTracker` দিয়ে hinge জানা যায়

## ❓ কেন

- অর্থবহ animation = ব্যবহারকারী বোঝে কোথা থেকে কী এল (continuity)
- Gesture দ্রুত, কিন্তু বিকল্প ছাড়া অনেকের জন্য অগম্য
- Large screen ও foldable-এ ভালো layout না দিলে Play Store-এ quality rating কমে; তার চেয়েও বড় কথা, ব্যবহারকারী বিরক্ত হয়

## ⚖️ কখন করব / কখন না

| করো | কোরো না |
|---|---|
| State পরিবর্তন বোঝাতে ছোট animation (150–300ms) | প্রতিটা জিনিস নাচানো |
| Spring default | ১ সেকেন্ডের বেশি UI আটকে রাখা animation |
| Gesture + বিকল্প বাটন/মেনু/custom action | Gesture-ই একমাত্র উপায় |
| Window size class | `isTablet` boolean বা device model দেখে সিদ্ধান্ত |
| Orientation lock না করা | `screenOrientation="portrait"` দিয়ে সমস্যা লুকানো (large screen-এ Android 16+ এ উপেক্ষিতও হয়) |

## 🛠️ ধাপে ধাপে উদাহরণ: Expandable, swipeable, adaptive notes

```kotlin
// ১. Expandable card — একাধিক animation একসাথে
@Composable
fun ExpandableNoteCard(
    note: Note,
    expanded: Boolean,
    onExpandToggle: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val rotation by animateFloatAsState(if (expanded) 180f else 0f, label = "arrow")
    val container by animateColorAsState(
        if (note.pinned) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainer,
        label = "container",
    )
    Card(
        onClick = onExpandToggle,
        colors = CardDefaults.cardColors(containerColor = container),
        modifier = modifier
            .fillMaxWidth()
            .animateContentSize(spring(stiffness = Spring.StiffnessMediumLow))
            .semantics {
                stateDescription = if (expanded) "খোলা" else "বন্ধ"
                customActions = listOf(CustomAccessibilityAction("মুছে ফেলো") { onDelete(); true })
            },
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(note.title, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                Icon(
                    Icons.Default.ExpandMore,
                    contentDescription = null,
                    modifier = Modifier.graphicsLayer { rotationZ = rotation },
                )
            }
            AnimatedVisibility(visible = expanded) {
                Text(note.body, Modifier.padding(top = 8.dp))
            }
        }
    }
}

// ২. List-detail — width অনুযায়ী
@Composable
fun AdaptiveNotes(notes: List<Note>) {
    var selectedId by rememberSaveable { mutableStateOf<Long?>(null) }
    val twoPane = currentWindowAdaptiveInfo().windowSizeClass
        .isWidthAtLeastBreakpoint(WindowSizeClass.WIDTH_DP_EXPANDED_LOWER_BOUND)

    if (twoPane) {
        Row(Modifier.fillMaxSize()) {
            NotesList(notes, onClick = { selectedId = it }, modifier = Modifier.weight(0.4f))
            VerticalDivider()
            Box(Modifier.weight(0.6f)) {
                AnimatedContent(targetState = selectedId, label = "detail") { id ->
                    val note = notes.firstOrNull { it.id.value == id }
                    if (note != null) NoteDetailPane(note) else Text("একটা নোট বেছে নাও", Modifier.padding(24.dp))
                }
            }
        }
    } else {
        val note = notes.firstOrNull { it.id.value == selectedId }
        if (note == null) {
            NotesList(notes, onClick = { selectedId = it })
        } else {
            BackHandler { selectedId = null }
            NoteDetailPane(note)
        }
    }
}
```

## 🔍 Code walkthrough

- `animateContentSize()` — body দেখা দিলে card-এর উচ্চতা মসৃণভাবে বাড়ে। Modifier chain-এ `padding`-এর **আগে** রাখো যাতে পুরো size animate হয়।
- `graphicsLayer { rotationZ = rotation }` — draw phase-এ পড়া, recomposition কম।
- `stateDescription` — TalkBack বলবে "খোলা"/"বন্ধ"; শুধু তীরের ঘূর্ণনে এই তথ্য থাকত না।
- `AdaptiveNotes` — `selectedId` `rememberSaveable`-এ, তাই foldable খুললে/বন্ধ করলে (configuration change) নির্বাচন টিকে থাকে এবং layout নিজে বদলায়।
- বাস্তব app-এ ২ নং-এর জন্য `ListDetailPaneScaffold` ব্যবহার করো; এখানে নিজে লিখলাম ধারণা বোঝাতে।

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| Animated মান composition-এ পড়া (`Modifier.offset(x.dp)`) | প্রতি frame recompose | `offset { }`, `graphicsLayer { }` |
| `AnimatedContent`-এ `contentKey` নেই | Data বদলালেও পুরো content animate | `contentKey` |
| `tween` সবখানে | Interrupt হলে ঝাঁকুনি | `spring` |
| শুধু swipe দিয়ে delete | TalkBack ব্যবহারকারী পারে না | Custom action + মেনু |
| `pointerInput(Unit)` এর ভেতরে বদলানো callback | পুরোনো callback ডাকে | `rememberUpdatedState` বা সঠিক key |
| `LocalConfiguration.screenWidthDp` দিয়ে tablet বোঝা | Multi-window-এ ভুল | Window size class |
| Orientation lock | Large screen/foldable-এ খারাপ অভিজ্ঞতা | Adaptive layout |

## 🏋️ অনুশীলন

1. **সহজ:** Pin toggle-এ pin icon-কে `animateFloatAsState` দিয়ে 0.8→1.0 scale "pop" দাও।
2. **মাঝারি:** Notes count-এর জন্য `AnimatedContent` দিয়ে বাড়লে ওপরে, কমলে নিচে slide।
3. **মাঝারি:** Swipe-to-delete যোগ করো এবং delete-এর পর snackbar-এ "Undo"। Undo চাপলে note ফেরত। একই কাজ custom accessibility action-এও।
4. **কঠিন:** Resizable emulator বা foldable emulator-এ `AdaptiveNotes` চালাও; জানালা বড়-ছোট করে নির্বাচন টিকছে কি না দেখো।
5. **কঠিন:** `ExpandableNoteCard`-এর জন্য compose UI test লেখো `mainClock.autoAdvance = false` দিয়ে।

```quiz
Animation চলার মাঝে target বদলালে কোন spec সবচেয়ে মসৃণভাবে নতুন দিকে যায়?
+ spring — কারণ বর্তমান velocity ধরে রাখে
- tween
- snap
> Spring physics-ভিত্তিক; interruption হলে বর্তমান অবস্থান ও গতি থেকে নতুন target-এর দিকে চলে, তাই ঝাঁকুনি হয় না।
```

## ✅ Checkpoint

- [ ] পাঁচটা animation API থেকে পরিস্থিতি অনুযায়ী বাছতে পারো
- [ ] Spring ও tween-এর পার্থক্য ও interruption আচরণ বোঝাতে পারো
- [ ] Swipe/drag gesture লিখতে এবং তার accessible বিকল্প দিতে পারো
- [ ] Window size class দিয়ে এক pane ↔ দুই pane layout বদলাতে পারো
- [ ] Compose animation test-এ clock নিয়ন্ত্রণ করতে পারো

## 📚 Official references

- [Animations in Compose](https://developer.android.com/develop/ui/compose/animation/introduction)
- [Choose an animation API](https://developer.android.com/develop/ui/compose/animation/choose-api)
- [Customize animations (spec)](https://developer.android.com/develop/ui/compose/animation/customize)
- [Test animations](https://developer.android.com/develop/ui/compose/animation/testing)
- [Gestures](https://developer.android.com/develop/ui/compose/touch-input/pointer-input)
- [Nested scroll](https://developer.android.com/develop/ui/compose/touch-input/pointer-input/scroll#nested-scrolling)
- [Use window size classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes)
- [Build adaptive apps](https://developer.android.com/develop/ui/compose/layouts/adaptive)
- [Accessibility custom actions](https://developer.android.com/develop/ui/compose/accessibility/semantics)
