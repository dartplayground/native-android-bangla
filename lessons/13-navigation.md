# অধ্যায় 13: Compose Navigation — প্রথম screen থেকে nested graph ও Navigation 3

> এক screen থেকে আরেক screen-এ যাওয়া শুনতে সহজ। কিন্তু Back চাপলে কোথায় ফিরবে, rotate বা process death-এর পরে কী থাকবে, tab বদলে ফিরলে আগের জায়গা থাকবে কিনা, notification থেকে খুললে Back কোথায় নেবে — এসব নিজে লিখলে bug-এ ভরে যায়। এই অধ্যায়ে Navigation Compose দিয়ে এগুলো ধাপে ধাপে, একদম প্রথম screen থেকে পূর্ণ app পর্যন্ত।

---

## 🎯 শেখার লক্ষ্য

অধ্যায়টা সহজ থেকে কঠিনের দিকে সাজানো — ক্রম মেনে পড়ো:

| ধাপ | অংশ | কী শিখবে |
|---|---|---|
| ভিত্তি | 💡, ১–৩ | Back stack, destination, `NavController`, `NavHost`, `NavBackStackEntry`, single-Activity; হাতে navigation লিখে library-র দরকার বোঝা; setup ও প্রথম NavHost |
| Data পাঠানো | ৪–৫ | **Type-safe route** — primitive, optional, enum, list, আর **custom object** (custom `NavType`, `typeMap`) |
| Back stack নিয়ন্ত্রণ | ৬–৭ | `popUpTo`, `inclusive`, `launchSingleTop`, `saveState`, `restoreState`; double tap আটকানো; Back, Up, predictive back |
| Screen-এর মধ্যে যোগাযোগ | ৮–১০ | Result ফেরত, ViewModel থেকে navigation, dialog ও bottom sheet destination, transition, shared element |
| বড় app-এর গঠন | ১১–১৪ | **Nested graph**, graph-scoped ViewModel, multi-module ভাগ; **navigation state** পড়া ও `AppState` holder; bottom nav-এ প্রতি tab-এর back stack, `clearBackStack`; adaptive navigation (rail, drawer, list-detail) |
| App-এর বাইরে-ভেতরে | ১৫ | Deep link, `adb` দিয়ে পরীক্ষা, notification, conditional (login) navigation; share/browser/photo picker |
| যাচাই | ১৬ | Navigation test, Robolectric, process death |
| ভবিষ্যৎ ও অতীত | ১৭–১৮ | Navigation 3 (scene, result, deep link); Fragment + Safe Args ও migration |

---

## 📋 পূর্বশর্ত

- অধ্যায় ৮–৯ (state, hoisting), ১২ (StateFlow), 7.4 (NavigationBar)
- ViewModel-এর অংশে Hilt আছে — অধ্যায় ১৫ আগে পড়া না থাকলে `hiltViewModel()`-কে "এই destination-এর ViewModel দাও" হিসেবে পড়ো
- ⚠️ **Release-এর দিন যাচাই করো:** [Navigation releases](https://developer.android.com/jetpack/androidx/releases/navigation), [Navigation 3 releases](https://developer.android.com/jetpack/androidx/releases/navigation3)। এই অধ্যায়ের type-safe API Navigation **2.8+** এর।

---

## 💡 মূল ধারণা

### Single-Activity model

আধুনিক app সাধারণত **একটা Activity**, ভেতরে অনেক screen (destination)। Screen বদলানো মানে নতুন Activity না — `NavHost` শুধু অন্য composable দেখায়।

সুবিধা: screen-এর মধ্যে shared ViewModel সহজ, animation মসৃণ, deep link এক জায়গায়, Activity lifecycle-এর জটিলতা একবারই।

### শব্দভাণ্ডার

| অংশ | কাজ |
|---|---|
| **Destination** | একটা screen (বা dialog) |
| **Route** | Destination-এর পরিচয় + তার argument — type-safe-এ একটা `@Serializable` class/object |
| **NavGraph** | Destination-গুলোর দল ও তাদের start destination। Graph-এর ভেতরে graph থাকতে পারে (nested) |
| **NavHost** | Composable — বর্তমান destination দেখায় |
| **NavController** | Navigate করা, back stack বদলানো, state পড়া |
| **Back stack** | খোলা destination-গুলোর stack; Back চাপলে ওপরেরটা বেরিয়ে যায় |
| **NavBackStackEntry** | Back stack-এর একটা entry — নিজস্ব lifecycle, `ViewModelStore`, `SavedStateHandle`, argument |

```mermaid
flowchart LR
  subgraph Stack["Back stack — নিচ থেকে ওপরে"]
    direction BT
    A[NotesList] --> B["NoteDetail id=7"] --> C["NoteEditor id=7"]
  end
  Back["Back চাপো"] -.->|"Editor pop হয়"| B
```

Entry pop হলে তার ViewModel `onCleared()` হয়, saved state মুছে যায়। Entry stack-এ থাকা পর্যন্ত (এমনকি নিচে চাপা পড়ে থাকলেও) ViewModel বেঁচে থাকে।

### Navigation-এর তিন নিয়ম

1. **Route-এ শুধু যা দরকার, যতটা সম্ভব ছোট** — সাধারণত ID। বড় data repository থেকে।
2. **Screen composable `NavController` জানে না** — শুধু lambda (`onNoteClick: (Long) -> Unit`) পায়। NavController থাকে ওপরে, NavHost-এর কাছে।
3. **Navigation state-এর একটাই মালিক** — NavController (Navigation 2) বা তোমার back stack list (Navigation 3)। Screen-এর ভেতরে "কোন screen দেখাচ্ছি" আলাদা করে রেখো না।

---

## 1️⃣ Library ছাড়া — হাতে navigation, আর কেন library

Library কী সমস্যা সমাধান করে বুঝতে আগে নিজে লিখি:

```kotlin
sealed interface Screen {
    data object List : Screen
    data class Detail(val id: Long) : Screen
}

@Composable
fun ManualNavApp() {
    // navigation state = একটা list
    val backStack = remember { mutableStateListOf<Screen>(Screen.List) }

    BackHandler(enabled = backStack.size > 1) { backStack.removeAt(backStack.lastIndex) }

    when (val top = backStack.last()) {
        Screen.List -> NoteListScreen(onOpen = { id -> backStack.add(Screen.Detail(id)) })
        is Screen.Detail -> NoteDetailScreen(top.id, onBack = { backStack.removeAt(backStack.lastIndex) })
    }
}
```

কাজ করে! কিন্তু:

| সমস্যা | কেন |
|---|---|
| Rotate/process death-এ stack হারায় | `remember` — saveable না (Saver লিখতে হবে) |
| Detail-এর ViewModel pop-এর পরেও বেঁচে থাকে | ViewModel Activity-scope-এ; entry-ভিত্তিক scope নেই |
| List-এ ফিরলে scroll position হারায় | List composable composition থেকে সরে গিয়েছিল; saveable state holder নেই |
| Deep link, animation, tab-এর আলাদা stack | সব নিজে লিখতে হবে |

Navigation library এই সব দেয়। (মজার কথা: Navigation 3 ঠিক এই "back stack = তোমার list" ধারণাকেই official বানিয়েছে, বাকি সমস্যাগুলো সমাধান করে — অংশ ১৭-এ।)

### কেন Navigation library

- Back stack, state save/restore, process death, deep link, animation — নিজে লিখলে ভুল হয়
- প্রতি destination ও প্রতি graph-এর ViewModel scope বিনা খরচে
- Up/Back আচরণ Android নিয়ম মেনে; tab-এর multiple back stack এক লাইনের option-এ

---

## 2️⃣ Setup

```toml
# gradle/libs.versions.toml — version release page দেখে বসাও
[versions]
navigation = "<version>"
serialization = "<version>"

[libraries]
androidx-navigation-compose = { group = "androidx.navigation", name = "navigation-compose", version.ref = "navigation" }
androidx-navigation-testing = { group = "androidx.navigation", name = "navigation-testing", version.ref = "navigation" }
kotlinx-serialization-json = { group = "org.jetbrains.kotlinx", name = "kotlinx-serialization-json", version.ref = "serialization" }

[plugins]
kotlin-serialization = { id = "org.jetbrains.kotlin.plugin.serialization", version.ref = "kotlin" }
```

```kotlin
// app/build.gradle.kts
plugins {
    alias(libs.plugins.kotlin.serialization)
    id("kotlin-parcelize")              // Parcelable custom object-এর জন্য (৪ নম্বর অংশ)
}
dependencies {
    implementation(libs.androidx.navigation.compose)
    implementation(libs.kotlinx.serialization.json)
    androidTestImplementation(libs.androidx.navigation.testing)
}
```

---

## 3️⃣ প্রথম NavHost — দুই screen

### ধাপ ১: route

```kotlin
// ফাইল: navigation/Routes.kt
import kotlinx.serialization.Serializable

@Serializable object NotesList                        // argument নেই → object
@Serializable data class NoteDetail(val noteId: Long) // argument আছে → data class
```

### ধাপ ২: NavHost

```kotlin
@Composable
fun SimpleNavHost() {
    val navController = rememberNavController()            // ① composition-এ একবার, saveable

    NavHost(navController = navController, startDestination = NotesList) {
        composable<NotesList> {
            NoteListScreen(onOpen = { id -> navController.navigate(NoteDetail(id)) })   // ②
        }
        composable<NoteDetail> { backStackEntry ->
            val route: NoteDetail = backStackEntry.toRoute()                             // ③
            NoteDetailScreen(noteId = route.noteId, onBack = { navController.popBackStack() })
        }
    }
}
```

- ① `rememberNavController()` — back stack rotate ও process death-এ নিজে save/restore করে।
- ② `navigate(NoteDetail(id))` — object পাঠাও, library সেটা route string-এ রূপান্তর করে।
- ③ `toRoute()` — উল্টো দিক: entry থেকে আবার `NoteDetail` object।

### ধাপ ৩: যা পেলাম বিনা খরচে

- Back চাপলে Detail pop, List ফিরে আসে, **scroll position সহ** (প্রতিটা entry-র saveable state রাখা হয়)।
- Rotate করলে Detail-ই থাকে, `noteId` সহ।
- Detail-এর ViewModel শুধু Detail entry-র — pop হলে clear।

---

## 4️⃣ Argument — primitive, optional, enum, list

Type-safe route-এ নিচের type গুলো **কোনো বাড়তি code ছাড়াই** চলে:

| Type | উদাহরণ |
|---|---|
| `Int`, `Long`, `Float`, `Double`, `Boolean`, `String` | `val noteId: Long` |
| Nullable সংস্করণ | `val noteId: Long? = null` |
| Default মান | `val tab: Int = 0` |
| `enum class` | `val sort: SortOrder` |
| Primitive-এর list/array | `val tagIds: List<Long>`, `IntArray` |

```kotlin
enum class SortOrder { Newest, Oldest, Title }

@Serializable data class NoteEditor(val noteId: Long? = null)                 // null মানে নতুন নোট
@Serializable data class SubjectNotes(val subject: String, val sort: SortOrder = SortOrder.Newest)
@Serializable data class CompareNotes(val noteIds: List<Long>)
```

```kotlin
navController.navigate(NoteEditor())                                  // নতুন
navController.navigate(NoteEditor(noteId = 7))                        // সম্পাদনা
navController.navigate(SubjectNotes("Kotlin", SortOrder.Title))
navController.navigate(CompareNotes(listOf(3, 7, 9)))
```

### ViewModel-এ argument পড়া

Screen composable-এ `toRoute()` করে parameter পাঠানো যায়, কিন্তু সাধারণত ViewModel নিজেই পড়ে — `SavedStateHandle` থেকে:

```kotlin
@HiltViewModel
class NoteDetailViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    repository: NoteRepository,
) : ViewModel() {
    private val route = savedStateHandle.toRoute<NoteDetail>()        // Navigation argument গুলো SavedStateHandle-এ থাকে

    val state: StateFlow<NoteDetailState> = repository.observeNote(NoteId(route.noteId))
        .map { it?.let(NoteDetailState::Found) ?: NoteDetailState.Missing }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NoteDetailState.Loading)
}
```

```kotlin
composable<NoteDetail> {
    NoteDetailRoute(onBack = navController::popBackStack)   // ViewModel নিজে route পড়বে
}
```

### Route-এ শুধু ID — কেন

```kotlin
@Serializable data class NoteDetail(val note: Note)     // ❌
@Serializable data class NoteDetail(val noteId: Long)   // ✅
```

1. Route **SavedState (Bundle)-এ** save হয়। Bundle-এর মোট সীমা প্রায় 1MB, পুরো app-এর জন্য — বড় object `TransactionTooLargeException` crash ঘটায়।
2. Detail screen-এ data **সর্বশেষ** থাকা উচিত। Object পাঠালে সেটা navigate করার মুহূর্তের কপি — অন্য কোথাও সম্পাদনা হলে Detail পুরনোটা দেখাবে। Repository-ই single source of truth।
3. Deep link-এ শুধু ID-ই আসতে পারে — ID-ভিত্তিক design হলে deep link বিনা খরচে।

তবু কখনো কখনো ছোট একটা **custom object** পাঠানো যুক্তিসঙ্গত — পরের অংশ।

---

## 5️⃣ Custom object পাঠানো

### কখন custom object যুক্তিসঙ্গত

| পরিস্থিতি | উপযুক্ত? |
|---|---|
| ছোট "query" বা "configuration" — filter, sort, search option | ✅ হ্যাঁ — এটা data না, screen কী দেখাবে তার নির্দেশ |
| ছোট value object — `DateRange(from, to)`, `GeoPoint(lat, lng)` | ✅ |
| Database/network-এর entity (`Note`, `User`) | ❌ ID পাঠাও |
| বড় list, ছবি, Bitmap | ❌ কখনো না |
| Wizard-এর কয়েক ধাপে জমা হওয়া data | ❌ graph-scoped shared ViewModel (৭ নম্বর অংশ) |

### উদাহরণ: `NoteFilter` পাঠানো

Search screen থেকে ব্যবহারকারী filter বানায়, তারপর ফলাফলের screen-এ যায়:

```kotlin
// ফাইল: navigation/NoteFilter.kt
@Serializable
@Parcelize
data class NoteFilter(
    val subject: String? = null,
    val tags: List<String> = emptyList(),
    val onlyPinned: Boolean = false,
    val sort: SortOrder = SortOrder.Newest,
) : Parcelable

@Serializable
data class FilteredNotes(val filter: NoteFilter)    // ⚠️ এভাবে লিখলেই চলবে না — NavType লাগবে
```

Navigation জানে না `NoteFilter`-কে কীভাবে route string আর Bundle-এ রাখতে হয়। তাকে শেখাতে **custom `NavType`**।

### ধাপ ১: NavType লেখা

`NavType`-এর চারটা কাজ:

```mermaid
flowchart LR
  O["NoteFilter object"] -->|"serializeAsValue: URL-এর জন্য string"| S["route string"]
  S -->|"parseValue: string থেকে object"| O
  O -->|"put: Bundle-এ রাখা"| B["Bundle / SavedState"]
  B -->|"get: Bundle থেকে পড়া"| O
```

```kotlin
// ফাইল: navigation/NoteFilterNavType.kt
val NoteFilterNavType = object : NavType<NoteFilter>(isNullableAllowed = false) {

    override fun get(bundle: Bundle, key: String): NoteFilter? =
        BundleCompat.getParcelable(bundle, key, NoteFilter::class.java)

    override fun put(bundle: Bundle, key: String, value: NoteFilter) =
        bundle.putParcelable(key, value)

    override fun parseValue(value: String): NoteFilter =
        Json.decodeFromString(Uri.decode(value))

    override fun serializeAsValue(value: NoteFilter): String =
        Uri.encode(Json.encodeToString(value))      // ① JSON-এ '/', '?', '&' থাকতে পারে — encode জরুরি
}
```

① Route আসলে একটা URL-এর মতো string (`FilteredNotes?filter=...`)। Encode না করলে `/` বা `&` থাকা লেখা route ভেঙে দেয়।

### ধাপ ২: `typeMap` দিয়ে নিবন্ধন — destination-এ

```kotlin
composable<FilteredNotes>(
    typeMap = mapOf(typeOf<NoteFilter>() to NoteFilterNavType),     // kotlin.reflect.typeOf
) { entry ->
    val route = entry.toRoute<FilteredNotes>()
    FilteredNotesScreen(filter = route.filter, onOpen = { navController.navigate(NoteDetail(it)) })
}
```

### ধাপ ৩: navigate করা — স্বাভাবিকভাবে

```kotlin
navController.navigate(FilteredNotes(NoteFilter(subject = "Kotlin", tags = listOf("coroutine"), onlyPinned = true)))
```

### ধাপ ৪: ViewModel-এ পড়া — typeMap আবার লাগবে

```kotlin
@HiltViewModel
class FilteredNotesViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    repository: NoteRepository,
) : ViewModel() {
    private val filter = savedStateHandle
        .toRoute<FilteredNotes>(typeMap = mapOf(typeOf<NoteFilter>() to NoteFilterNavType))
        .filter

    val notes = repository.observeFiltered(filter)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
}
```

typeMap এক জায়গায় রাখো, দুবার লিখে ভুল এড়াতে:

```kotlin
object NavTypeMaps {
    val filteredNotes = mapOf(typeOf<NoteFilter>() to NoteFilterNavType)
}
// composable<FilteredNotes>(typeMap = NavTypeMaps.filteredNotes)
// savedStateHandle.toRoute<FilteredNotes>(NavTypeMaps.filteredNotes)
```

### সব custom type-এর জন্য একটা generic NavType

Parcelable ছাড়া শুধু `@Serializable` দিয়েও চলে — Bundle-এ JSON string রাখো:

```kotlin
// ফাইল: navigation/SerializableNavType.kt
inline fun <reified T : Any> serializableNavType(
    isNullableAllowed: Boolean = false,
    json: Json = Json { ignoreUnknownKeys = true },
): NavType<T> = object : NavType<T>(isNullableAllowed) {
    override fun get(bundle: Bundle, key: String): T? =
        bundle.getString(key)?.let { json.decodeFromString<T>(it) }

    override fun put(bundle: Bundle, key: String, value: T) =
        bundle.putString(key, json.encodeToString(value))

    override fun parseValue(value: String): T = json.decodeFromString(Uri.decode(value))

    override fun serializeAsValue(value: T): String = Uri.encode(json.encodeToString(value))
}

// ব্যবহার — Parcelize ছাড়াই
@Serializable data class DateRange(val fromEpochDay: Long, val toEpochDay: Long)
@Serializable data class StudyReport(val range: DateRange)

composable<StudyReport>(typeMap = mapOf(typeOf<DateRange>() to serializableNavType<DateRange>())) { /* ... */ }
```

### Nullable custom object

```kotlin
@Serializable data class NotesSearch(val filter: NoteFilter? = null)

composable<NotesSearch>(
    typeMap = mapOf(typeOf<NoteFilter?>() to serializableNavType<NoteFilter>(isNullableAllowed = true)),  // ① `?` সহ type
) { /* ... */ }
```

① typeMap-এর key route-এর property-র **ঠিক type** — nullable হলে `typeOf<NoteFilter?>()`। না মিললে runtime-এ "Route ... could not find any NavType for argument" ধরনের exception।

> Navigation-এর নতুন version-এ (KMP-সমর্থিত) `get`/`put`-এর parameter type `SavedState` — Android-এ সেটা আসলে `Bundle`-এরই alias। Compile error এলে signature IDE দিয়ে override করে নাও।

### Object পাঠানোর বিকল্পগুলো — তুলনা

| উপায় | কখন | সমস্যা |
|---|---|---|
| Route-এ ID | প্রায় সবসময় | — |
| Route-এ ছোট custom object (NavType) | Filter/config/value object | Bundle সীমা, deep link-এ লম্বা URL |
| Graph-scoped shared ViewModel | কয়েক screen-এর flow, বড় বা বদলাতে থাকা data | Graph-এর বাইরে পাওয়া যায় না |
| `previousBackStackEntry.savedStateHandle` | **ফেরত** result (৯ নম্বর অংশ) | একমুখী, ছোট data |
| Repository/in-memory cache | বড় data, অনেক screen শেয়ার করে | Process death-এ in-memory cache হারায় — persist করো |
| Global singleton-এ "selectedNote" রাখা | ❌ কখনো না | Process death-এ হারায়, race condition |

---

## 6️⃣ Navigation option — `popUpTo`, `launchSingleTop`, `saveState`, `restoreState`

`navigate(route) { ... }`-এর block-এ back stack কীভাবে বদলাবে বলা যায়।

| Option | মানে |
|---|---|
| `popUpTo<X>()` | X-এর ওপরের সব pop করো (X থাকে), তারপর নতুনটা push |
| `popUpTo<X> { inclusive = true }` | X-সহ pop |
| `popUpTo<X> { saveState = true }` | যা pop হলো তার state save করে রাখো (পরে restore করা যাবে) |
| `launchSingleTop = true` | ওপরে ইতিমধ্যে একই destination থাকলে নতুন কপি না বানিয়ে সেটাই রাখো |
| `restoreState = true` | এই destination-এর আগে save করা state থাকলে ফেরত আনো |

### দৃশ্য ধরে ধরে

**ক) সাধারণ navigate**

```kotlin
navController.navigate(NoteDetail(7))
// [NotesList] → [NotesList, NoteDetail(7)]
```

**খ) একই screen বারবার চাপা — duplicate এড়ানো**

```kotlin
navController.navigate(Search) { launchSingleTop = true }
// [NotesList, Search] → আবার চাপলে → [NotesList, Search]   (নতুন Search না)
```

**গ) "পরের নোট" — stack-এ জমবে না**

```kotlin
navController.navigate(NoteDetail(nextId)) { popUpTo<NoteDetail> { inclusive = true } }
// [NotesList, NoteDetail(7)] → [NotesList, NoteDetail(8)]
```

**ঘ) Login-এর পর login মুছে দেওয়া** (`AuthGraph`/`MainGraph` হলো nested graph — অংশ ১১-এ বিস্তারিত)

```kotlin
navController.navigate(MainGraph) { popUpTo<AuthGraph> { inclusive = true } }
// [Login] → [NotesList]   — Back চাপলে app বন্ধ, login-এ ফেরে না
```

**ঙ) Save শেষে editor বন্ধ করে detail-এ**

```kotlin
navController.navigate(NoteDetail(savedId)) { popUpTo<NotesList>() }
// [NotesList, NoteEditor] → [NotesList, NoteDetail(savedId)]
```

**চ) Logout — সব মুছে login**

```kotlin
navController.navigate(AuthGraph) { popUpTo(navController.graph.id) { inclusive = true } }
// যা-ই থাকুক → [Login]
```

**ছ) Tab বদল — প্রতি tab-এর stack রাখা** (অংশ ১৩-এ বিস্তারিত)

```kotlin
navController.navigate(SearchGraph) {
    popUpTo(navController.graph.findStartDestination().id) { saveState = true }
    launchSingleTop = true
    restoreState = true
}
```

### `popBackStack` বনাম `navigateUp`

| Function | কাজ |
|---|---|
| `popBackStack()` | ওপরেরটা pop; stack খালি হলে `false` (Activity বন্ধ হয় না — খালি screen!) |
| `popBackStack<X>(inclusive = false)` | X পর্যন্ত pop |
| `navigateUp()` | Top bar-এর ← — hierarchy-তে ওপরে; deep link থেকে এলে নিজের app-এর parent-এ যায় |

> System Back NavHost নিজেই handle করে — তোমাকে কিছু করতে হয় না। নিজের "back" বাটনে সাধারণত `navigateUp()`।

### একই click দুবার — double navigation আটকানো

দ্রুত দুবার tap করলে, বা transition চলাকালীন আবার tap করলে, একই screen দুবার stack-এ ওঠে — Back চাপলে একই Detail আবার আসে। `launchSingleTop` এটা সবসময় আটকায় না (argument আলাদা হলে, বা আগের screen তখনো animate করছে)।

সমাধান: যে screen **এখন RESUMED না** (transition চলছে, বা ইতিমধ্যে চলে যাচ্ছে), তার click ফেলে দাও:

```kotlin
// lifecycle-runtime-compose 2.8+
import androidx.lifecycle.compose.dropUnlessResumed

composable<NotesList> {
    NotesRoute(
        onNoteClick = { id -> navController.navigate(NoteDetail(id)) },    // ⚠️ double tap-এ দুবার
    )
}

composable<NotesList> {
    NotesRoute(
        onNewNote = dropUnlessResumed { navController.navigate(NewNoteFlow) },   // ✅
    )
}
```

`dropUnlessResumed { }` একটা `() -> Unit` বানায় — শুধু তখন চলে যখন **এই destination-এর** entry RESUMED। প্রথম tap-এ navigate শুরু হলেই entry RESUMED থেকে নেমে যায়, দ্বিতীয় tap ফেলে দেওয়া হয়। Argument-সহ callback-এ (`(Long) -> Unit`) একই যুক্তি হাতে:

```kotlin
composable<NotesList> { entry ->
    NotesRoute(
        onNoteClick = { id ->
            if (entry.lifecycle.currentState == Lifecycle.State.RESUMED) {
                navController.navigate(NoteDetail(id))
            }
        },
    )
}
```

> Up বাটনেও একই সমস্যা — দুবার চাপলে দুই ধাপ পেছনে। `onBack = dropUnlessResumed { navController.navigateUp() }`।

---

## 7️⃣ Back, Up ও predictive back

- **Back** (system gesture/বাটন): ওপরেরটা pop; root-এ থাকলে Activity শেষ। NavHost নিজে handle করে।
- **Up** (top bar-এর ←): `navigateUp()` — app-এর hierarchy-তে এক ধাপ ওপরে।
- নিজের আচরণ: `BackHandler(enabled = hasUnsavedChanges) { showDiscardDialog = true }` — enabled থাকলে NavHost-এর আগে এটা পায়।
- Android 14+ **predictive back** — Back gesture টানার সময় আগের screen উঁকি দেয়। Manifest-এ `android:enableOnBackInvokedCallback="true"` (target 35+ এ ডিফল্ট চালু)। Navigation Compose-এর নতুন version এটা animation সহ সমর্থন করে। পুরনো `onBackPressed()` override deprecated — `BackHandler`/`OnBackPressedCallback` ব্যবহার করো।

---

## 8️⃣ Result ফেরত পাঠানো

### ধাপ ১: পাঠানো ও শোনার helper

```kotlin
// ফাইল: navigation/NavResults.kt
fun <T> NavController.sendResult(key: String, value: T) {
    previousBackStackEntry?.savedStateHandle?.set(key, value)
    popBackStack()
}

@Composable
fun <T> NavBackStackEntry.ResultEffect(key: String, onResult: (T) -> Unit) {
    val result by savedStateHandle.getStateFlow<T?>(key, null).collectAsStateWithLifecycle()
    LaunchedEffect(result) {
        result?.let {
            onResult(it)
            savedStateHandle.remove<T>(key)        // একবারই — rotate-এ আবার আসবে না
        }
    }
}
```

### ধাপ ২: ব্যবহার

```kotlin
// editor → আগের screen
NoteEditorRoute(onSaved = { id -> navController.sendResult("saved_note_id", id) })

// আগের screen (যেমন NoteDetail বা NotesList)
composable<NotesList> { entry ->
    entry.ResultEffect<Long>("saved_note_id") { id -> snackbar.show("নোট সংরক্ষিত") }
    NotesRoute(/* ... */)
}
```

### Custom object result

`SavedStateHandle`-এ শুধু Bundle-এ রাখা যায় এমন type যায় — primitive, String, **Parcelable**, তাদের list। তাই:

```kotlin
@Parcelize
data class PickedSubject(val id: String, val name: String) : Parcelable

// পাঠাও
navController.sendResult("picked_subject", PickedSubject("k", "Kotlin"))

// শোনো
entry.ResultEffect<PickedSubject>("picked_subject") { vm.setSubject(it.name) }
```

শুধু `@Serializable` হলে JSON string বানিয়ে পাঠাও: `sendResult("x", Json.encodeToString(obj))`, পড়তে `Json.decodeFromString<T>(it)`।

> অনেক সময় result লাগেই না: editor repository-তে save করে, list repository-র Flow থেকে নিজে আপডেট পায়। Result শুধু "সংরক্ষিত" জাতীয় UI বার্তা বা picker-এর জন্য।

---

## 9️⃣ ViewModel থেকে navigation trigger

ViewModel `NavController` রাখবে না (Activity-র object — leak, test কঠিন)। দুটো পথ:

**ক) State দিয়ে** — সবচেয়ে নিরাপদ:

```kotlin
data class EditorUiState(val title: String = "", val savedNoteId: Long? = null)

@Composable
fun NoteEditorRoute(onSaved: (Long) -> Unit, vm: NoteEditorViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    LaunchedEffect(state.savedNoteId) {
        state.savedNoteId?.let { id ->
            onSaved(id)
            vm.onNavigated()                 // savedNoteId = null — দুবার navigate না
        }
    }
    NoteEditorScreen(state, onTitle = vm::onTitle, onSave = vm::save)
}
```

**খ) One-off event (Channel)** — অধ্যায় ১২-এর pattern:

```kotlin
// ViewModel
private val _events = Channel<EditorEvent>(Channel.BUFFERED)
val events = _events.receiveAsFlow()
fun save() = viewModelScope.launch { val id = repo.save(...); _events.send(EditorEvent.Saved(id)) }

// Route
LaunchedEffect(Unit) {
    vm.events.collect { if (it is EditorEvent.Saved) onSaved(it.id) }
}
```

> Composable body-তে সরাসরি `navController.navigate(...)` লিখো না (event/effect-এর বাইরে) — প্রতি recomposition-এ navigate হয়ে loop।

---

## 🔟 Dialog, bottom sheet destination ও transition animation

### Dialog destination

```kotlin
dialog<ConfirmDelete> {
    ConfirmDeleteDialog(onConfirm = { /* ... */ }, onDismiss = navController::popBackStack)
}
navController.navigate(ConfirmDelete(noteId))
```

Back stack-এ বসে, Back চাপলে বন্ধ, deep link-ও দেওয়া যায়। সরল নিশ্চিতকরণ dialog-এর জন্য screen-এর local state (`var show by remember`, 7.4) যথেষ্ট — dialog destination তখন, যখন একাধিক screen থেকে খোলে বা নিজের ViewModel লাগে।

### Bottom sheet destination

Sort/filter-এর মতো sheet একাধিক screen থেকে খোলে বা নিজের ViewModel লাগে — তখন sheet-কেও destination বানানো যায়। Navigation-এর বাইরের library `androidx.compose.material:material-navigation` এটা দেয় (⚠️ ভেতরে **Material 2**-এর sheet; Material 3-এর জন্য release page দেখো):

```kotlin
// libs: androidx.compose.material:material-navigation — version যাচাই করো
@Serializable data class SortSheet(val current: SortOrder)

@Composable
fun StudyNavHostWithSheets() {
    val bottomSheetNavigator = rememberBottomSheetNavigator()
    val navController = rememberNavController(bottomSheetNavigator)     // ① navigator যোগ

    ModalBottomSheetLayout(bottomSheetNavigator) {                       // ② NavHost-কে ঘিরে
        NavHost(navController, startDestination = NotesList) {
            composable<NotesList> { /* ... onSortClick = { navController.navigate(SortSheet(current)) } */ }
            bottomSheet<SortSheet> { entry ->                            // ③ sheet destination
                val args = entry.toRoute<SortSheet>()
                SortSheetContent(
                    selected = args.current,
                    onPick = { order ->
                        navController.sendResult("sort", order)          // অংশ ৮-এর helper
                    },
                )
            }
        }
    }
}
```

- Sheet back stack-এ বসে — Back বা নিচে টানলে pop।
- সিদ্ধান্ত: একটা screen-এর নিজস্ব sheet হলে **screen-local state + `ModalBottomSheet`** (7.4) সহজ ও Material 3। Destination শুধু যখন বহু জায়গা থেকে খোলে, deep link লাগে, বা নিজের ViewModel লাগে।

### Shared element transition — list থেকে detail

নোটের শিরোনাম list থেকে Detail-এর top-এ "উড়ে" যায়। দুটো scope লাগে: `SharedTransitionScope` (পুরো NavHost-কে ঘিরে) আর `AnimatedVisibilityScope` (প্রতিটা `composable { }`-এর receiver নিজেই):

```kotlin
@Composable
fun StudyNavHostShared(navController: NavHostController) {
    SharedTransitionLayout {                                             // ① সব destination-এর ওপরে
        NavHost(navController, startDestination = NotesList) {
            composable<NotesList> {
                NotesListShared(
                    sharedScope = this@SharedTransitionLayout,
                    animatedScope = this@composable,                     // ② এই destination-এর animation
                    onNoteClick = { id -> navController.navigate(NoteDetail(id)) },
                )
            }
            composable<NoteDetail> { entry ->
                NoteDetailShared(
                    noteId = entry.toRoute<NoteDetail>().noteId,
                    sharedScope = this@SharedTransitionLayout,
                    animatedScope = this@composable,
                )
            }
        }
    }
}

@Composable
fun NoteTitle(
    note: Note,
    sharedScope: SharedTransitionScope,
    animatedScope: AnimatedVisibilityScope,
    style: TextStyle,
) = with(sharedScope) {
    Text(
        note.title,
        style = style,
        modifier = Modifier.sharedBounds(
            sharedContentState = rememberSharedContentState(key = "title-${note.id}"),   // ③ দুই screen-এ একই key
            animatedVisibilityScope = animatedScope,
        ),
    )
}
```

- ③ List-এর item আর Detail-এর শিরোনাম একই key পেলে Compose দুটোকে জোড়া লাগিয়ে animate করে। Key-তে ID রাখো, নইলে সব item একসাথে মেলে।
- ছবির জন্য `sharedElement(...)` (একই content), লেখা/কার্ডের জন্য `sharedBounds(...)` (content বদলায়, সীমানা মেলে)।
- Scope দুটো অনেক স্তর নিচে পাঠাতে হলে `CompositionLocal` বানাও (`LocalSharedTransitionScope`) — প্রতিটা composable-এ parameter টানতে হয় না।
- Predictive back-এর সাথে shared element-ও টানার সাথে সাথে animate হয় (নতুন Navigation version-এ)।

### Transition

```kotlin
NavHost(
    navController, startDestination = MainGraph,
    enterTransition = { slideIntoContainer(AnimatedContentTransitionScope.SlideDirection.Start, tween(300)) },
    exitTransition = { slideOutOfContainer(AnimatedContentTransitionScope.SlideDirection.Start, tween(300)) },
    popEnterTransition = { slideIntoContainer(AnimatedContentTransitionScope.SlideDirection.End, tween(300)) },
    popExitTransition = { slideOutOfContainer(AnimatedContentTransitionScope.SlideDirection.End, tween(300)) },
) { /* ... */ }

// নির্দিষ্ট destination-এ আলাদা
composable<NoteEditor>(
    enterTransition = { slideIntoContainer(AnimatedContentTransitionScope.SlideDirection.Up) },
    popExitTransition = { slideOutOfContainer(AnimatedContentTransitionScope.SlideDirection.Down) },
) { /* ... */ }
```

Tab বদলে slide না, শুধু fade ভালো দেখায় — lambda-র ভেতরে `initialState.destination` / `targetState.destination` দেখে আলাদা transition ফেরত দিতে পারো। List থেকে detail-এ শিরোনাম বা ছবি "উড়ে যাওয়া" — নিচে shared element।

---

## 1️⃣1️⃣ Nested navigation

### Nested graph কী

Graph-এর ভেতরে graph — একটা feature-এর destination-গুলো দল বাঁধা, নিজস্ব start destination সহ:

```mermaid
flowchart TD
  Root["NavHost root"] --> Auth["AuthGraph"]
  Root --> Main["MainGraph"]
  Auth --> Login
  Auth --> Register
  Main --> NG["NotesGraph (tab)"]
  Main --> SG["SearchGraph (tab)"]
  Main --> STG["SettingsGraph (tab)"]
  Main --> Det["NoteDetail"]
  Main --> NF["NewNoteFlow (wizard)"]
  NG --> NL[NotesList]
  NG --> SN[SubjectNotes]
  SG --> S[Search]
  SG --> FN[FilteredNotes]
  STG --> ST[Settings]
  STG --> AB[About]
  NF --> P1[PickSubject]
  NF --> P2[WriteNote]
  NF --> P3[ReviewNote]
```

কী লাভ:

1. **Graph-এ navigate** করলে তার start destination খোলে — `navigate(AuthGraph)` মানে Login।
2. **পুরো graph একবারে pop** — `popUpTo<AuthGraph> { inclusive = true }`।
3. **Graph-scoped ViewModel** — graph-এর সব screen একটা ViewModel শেয়ার করে, graph থেকে বের হলে clear।
4. **Tab-এর পরিচয়** — hierarchy দিয়ে বোঝা যায় কোন tab-এ আছি (অংশ ১২)।
5. **Code ভাগ** — প্রতিটা feature নিজের file/module-এ graph দেয়।

### ধাপ ১: graph route

```kotlin
// ফাইল: navigation/Routes.kt
// ---- graphs ----
@Serializable object AuthGraph
@Serializable object MainGraph
@Serializable object NotesGraph
@Serializable object SearchGraph
@Serializable object SettingsGraph
@Serializable object NewNoteFlow

// ---- auth ----
@Serializable object Login
@Serializable object Register

// ---- notes tab ----
@Serializable object NotesList
@Serializable data class SubjectNotes(val subject: String, val sort: SortOrder = SortOrder.Newest)

// ---- search tab ----
@Serializable object Search
@Serializable data class FilteredNotes(val filter: NoteFilter)

// ---- settings tab ----
@Serializable object Settings
@Serializable object About

// ---- full-screen, tab-এর বাইরে ----
@Serializable data class NoteDetail(val noteId: Long)
@Serializable data class NoteEditor(val noteId: Long? = null)
@Serializable data class ConfirmDelete(val noteId: Long)

// ---- wizard ----
@Serializable object PickSubject
@Serializable object WriteNote
@Serializable object ReviewNote
```

### ধাপ ২: feature অনুযায়ী graph — `NavGraphBuilder` extension

প্রতিটা feature নিজের file-এ দুটো জিনিস দেয়: graph বানানোর function আর সেখানে যাওয়ার function। NavHost শুধু জোড়া লাগায়।

```kotlin
// ফাইল: feature/auth/AuthNavigation.kt
fun NavGraphBuilder.authGraph(
    onLoggedIn: () -> Unit,
    onNavigateToRegister: () -> Unit,
) {
    navigation<AuthGraph>(startDestination = Login) {
        composable<Login> { LoginRoute(onLoggedIn = onLoggedIn, onRegister = onNavigateToRegister) }
        composable<Register> { RegisterRoute(onRegistered = onLoggedIn) }
    }
}

fun NavController.navigateToRegister() = navigate(Register)
```

```kotlin
// ফাইল: feature/notes/NotesNavigation.kt
fun NavGraphBuilder.notesGraph(
    onOpenNote: (Long) -> Unit,
    onOpenSubject: (String) -> Unit,
    onNewNote: () -> Unit,
) {
    navigation<NotesGraph>(startDestination = NotesList) {
        composable<NotesList> {
            NotesRoute(onNoteClick = onOpenNote, onSubjectClick = onOpenSubject, onAddClick = onNewNote)
        }
        composable<SubjectNotes> {
            SubjectNotesRoute(onNoteClick = onOpenNote)      // ViewModel toRoute<SubjectNotes>() পড়ে
        }
    }
}

fun NavController.navigateToSubject(subject: String) = navigate(SubjectNotes(subject))
fun NavController.navigateToNote(id: Long) = navigate(NoteDetail(id))
```

```kotlin
// ফাইল: feature/search/SearchNavigation.kt
fun NavGraphBuilder.searchGraph(onOpenNote: (Long) -> Unit, onShowResults: (NoteFilter) -> Unit) {
    navigation<SearchGraph>(startDestination = Search) {
        composable<Search> { SearchRoute(onApplyFilter = onShowResults) }
        composable<FilteredNotes>(typeMap = NavTypeMaps.filteredNotes) {
            FilteredNotesRoute(onNoteClick = onOpenNote)
        }
    }
}

// ফাইল: feature/settings/SettingsNavigation.kt
fun NavGraphBuilder.settingsGraph(onAbout: () -> Unit, onLogout: () -> Unit) {
    navigation<SettingsGraph>(startDestination = Settings) {
        composable<Settings> { SettingsRoute(onAbout = onAbout, onLogout = onLogout) }
        composable<About> { AboutScreen() }
    }
}
```

বড় app-এ প্রতিটা feature আলাদা Gradle module — এই function গুলো সেই module-এর public API। Module একে অপরকে চেনে না; শুধু `app` module সব জোড়া দেয় (অধ্যায় ১৫, ২৪)।

### ধাপ ৩: graph-scoped shared ViewModel — নতুন নোটের wizard

তিন ধাপের "নতুন নোট" flow: বিষয় বাছো → লেখো → দেখে নিশ্চিত করো। তিনটা screen একই draft দেখবে ও বদলাবে। Draft route-এ পাঠানো যেত না (বদলাতে থাকা data), global-এ রাখাও ঠিক না। সমাধান: **`NewNoteFlow` graph-এর entry-তে scoped ViewModel**।

```kotlin
// ফাইল: feature/newnote/NewNoteFlowViewModel.kt
@HiltViewModel
class NewNoteFlowViewModel @Inject constructor(
    private val savedStateHandle: SavedStateHandle,       // process death-এও draft টেকে
    private val repository: NoteRepository,
) : ViewModel() {
    val subject = savedStateHandle.getStateFlow("subject", "")
    val body = savedStateHandle.getStateFlow("body", "")

    fun setSubject(s: String) { savedStateHandle["subject"] = s }
    fun setBody(b: String) { savedStateHandle["body"] = b }

    suspend fun save(): Long = repository.create(subject.value, body.value).value
}
```

```kotlin
// ফাইল: feature/newnote/NewNoteNavigation.kt
fun NavGraphBuilder.newNoteGraph(navController: NavController, onDone: (Long) -> Unit) {
    navigation<NewNoteFlow>(startDestination = PickSubject) {

        composable<PickSubject> { entry ->
            val vm = entry.sharedFlowViewModel(navController)
            PickSubjectScreen(
                selected = vm.subject.collectAsStateWithLifecycle().value,
                onSelect = vm::setSubject,
                onNext = { navController.navigate(WriteNote) },
            )
        }

        composable<WriteNote> { entry ->
            val vm = entry.sharedFlowViewModel(navController)
            WriteNoteScreen(
                body = vm.body.collectAsStateWithLifecycle().value,
                onBodyChange = vm::setBody,
                onNext = { navController.navigate(ReviewNote) },
            )
        }

        composable<ReviewNote> { entry ->
            val vm = entry.sharedFlowViewModel(navController)
            val scope = rememberCoroutineScope()
            ReviewNoteScreen(
                subject = vm.subject.collectAsStateWithLifecycle().value,
                body = vm.body.collectAsStateWithLifecycle().value,
                onSave = {
                    scope.launch {
                        val id = vm.save()
                        onDone(id)                    // ① পুরো flow বন্ধ করে detail-এ
                    }
                },
            )
        }
    }
}

/** এই entry যে graph-এর ভেতরে (NewNoteFlow), সেই graph entry-র ViewModel */
@Composable
private fun NavBackStackEntry.sharedFlowViewModel(navController: NavController): NewNoteFlowViewModel {
    val parentEntry = remember(this) { navController.getBackStackEntry<NewNoteFlow>() }   // ②
    return hiltViewModel(parentEntry)                                                      // ③
}
```

- ② Graph-এ navigate করলে back stack-এ graph-এর নিজেরও একটা entry বসে (`NewNoteFlow`)। সেই entry-টা ধরছি। `remember(this)` — প্রতি recomposition-এ খোঁজা এড়ায়।
- ③ `hiltViewModel(parentEntry)` — ViewModel-এর মালিক graph entry, screen entry না। তিন screen একই instance পায়। (Hilt ছাড়া: `viewModel(parentEntry)`। `hiltViewModel`-এর import path Hilt version অনুযায়ী বদলেছে — `androidx.hilt.navigation.compose` বা `androidx.hilt.lifecycle.viewmodel.compose`।)
- ① `onDone`-এ caller করে: `navigate(NoteDetail(id)) { popUpTo<NewNoteFlow> { inclusive = true } }` — পুরো wizard stack থেকে মুছে যায়, graph entry-ও, তাই ViewModel clear।

```mermaid
sequenceDiagram
  participant L as NotesList
  participant G as NewNoteFlow graph entry
  participant P as PickSubject
  participant W as WriteNote
  participant R as ReviewNote
  L->>G: navigate NewNoteFlow
  G->>P: start destination
  Note over G: NewNoteFlowViewModel এখানে বাস করে
  P->>W: navigate WriteNote
  W->>R: navigate ReviewNote
  R->>L: save, তারপর popUpTo NewNoteFlow inclusive
  Note over G: graph entry pop, ViewModel cleared
```

### ধাপ ৪: পুরো NavHost জোড়া লাগানো

```kotlin
// ফাইল: navigation/StudyNavHost.kt
@Composable
fun StudyNavHost(
    navController: NavHostController,
    isLoggedIn: Boolean,
    modifier: Modifier = Modifier,
) {

    NavHost(
        navController = navController,
        startDestination = if (isLoggedIn) MainGraph else AuthGraph,
        modifier = modifier,
    ) {
        authGraph(
            onLoggedIn = { navController.navigate(MainGraph) { popUpTo<AuthGraph> { inclusive = true } } },
            onNavigateToRegister = navController::navigateToRegister,
        )

        navigation<MainGraph>(startDestination = NotesGraph) {
            notesGraph(
                onOpenNote = navController::navigateToNote,
                onOpenSubject = navController::navigateToSubject,
                onNewNote = { navController.navigate(NewNoteFlow) },
            )
            searchGraph(
                onOpenNote = navController::navigateToNote,
                onShowResults = { filter -> navController.navigate(FilteredNotes(filter)) },
            )
            settingsGraph(
                onAbout = { navController.navigate(About) },
                onLogout = { navController.navigate(AuthGraph) { popUpTo(navController.graph.id) { inclusive = true } } },
            )

            // tab-এর বাইরের full-screen destination
            composable<NoteDetail>(
                deepLinks = listOf(navDeepLink<NoteDetail>(basePath = "https://studynotes.example.com/note")),
            ) {
                NoteDetailRoute(
                    onEdit = { id -> navController.navigate(NoteEditor(id)) },
                    onDelete = { id -> navController.navigate(ConfirmDelete(id)) },
                    onBack = navController::navigateUp,
                )
            }
            composable<NoteEditor> {
                NoteEditorRoute(onSaved = { id -> navController.sendResult("saved_note_id", id) }, onCancel = navController::popBackStack)
            }
            dialog<ConfirmDelete> { entry ->
                ConfirmDeleteDialog(
                    onConfirm = { navController.popBackStack<NoteDetail>(inclusive = true) },
                    onDismiss = navController::popBackStack,
                )
            }

            newNoteGraph(navController, onDone = { id ->
                navController.navigate(NoteDetail(id)) { popUpTo<NewNoteFlow> { inclusive = true } }
            })
        }
    }
}
```

### Multi-module navigation — feature `api` / `impl`

বড় app-এ প্রতিটা feature আলাদা Gradle module। সমস্যা: `notes` feature `search`-এর Detail-এ যেতে চায় — কিন্তু feature module একে অপরের ওপর নির্ভর করলে build ধীর আর চক্র (cycle) তৈরি হয়। সমাধান: প্রতি feature দুই ভাগ।

```mermaid
flowchart TD
  App[":app — NavHost জোড়া লাগায়"] --> NI[":feature:notes:impl"]
  App --> SI[":feature:search:impl"]
  App --> NA[":feature:notes:api"]
  App --> SA[":feature:search:api"]
  NI --> NA
  NI --> SA
  SI --> SA
  SI --> NA
```

| Module | কী থাকে | কে নির্ভর করে |
|---|---|---|
| `:feature:notes:api` | শুধু route (`@Serializable`) আর `NavController.navigateToNote()` | যে কেউ — খুব ছোট, কম বদলায় |
| `:feature:notes:impl` | Screen, ViewModel, `NavGraphBuilder.notesGraph()` | শুধু `:app` |

```kotlin
// :feature:notes:api — NotesRoutes.kt
@Serializable object NotesGraph
@Serializable data class NoteDetail(val noteId: Long)

fun NavController.navigateToNote(id: Long, navOptions: NavOptions? = null) =
    navigate(NoteDetail(id), navOptions)
```

```kotlin
// :feature:search:impl — search NoteDetail-এ যায়, কিন্তু notes:impl চেনে না
fun NavGraphBuilder.searchGraph(onOpenNote: (Long) -> Unit) {
    navigation<SearchGraph>(startDestination = Search) {
        composable<Search> { SearchRoute(onOpenNote = onOpenNote) }
    }
}
```

```kotlin
// :app — একমাত্র জায়গা যে সব impl চেনে
searchGraph(onOpenNote = navController::navigateToNote)
notesGraph(/* ... */)
```

```kotlin
// :feature:notes:api/build.gradle.kts
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)       // route @Serializable — api module-এই লাগে
}
dependencies { implementation(libs.androidx.navigation.compose) }
```

- Feature module-এর ভেতরে কোথাও `NavController` যায় না — শুধু lambda। তাই `:feature:search:impl`-কে `:feature:notes:impl` জানতে হয় না।
- `impl` বদলালে শুধু সেটা আর `:app` আবার build হয়; অন্য feature না।
- ছোট app-এ (৩–৪ feature) এক module-এ package ভাগই যথেষ্ট — module ভাগ তখন, যখন build সময় বা দল বড় হয়।

### Nested `NavHost` — আলাদা NavController সহ (সাধারণত এড়াও)

কখনো কেউ প্রতি tab-এর ভেতরে আলাদা `NavHost` আর আলাদা `rememberNavController()` রাখে:

```kotlin
// ⚠️ সাধারণত দরকার নেই
@Composable
fun NotesTab() {
    val innerNav = rememberNavController()
    NavHost(innerNav, startDestination = NotesList) { /* ... */ }
}
```

| | এক NavHost + nested graph (✅ ডিফল্ট) | Nested NavHost |
|---|---|---|
| Back stack | একটা, সব জানা | দুটো; Back কোনটা আগে pop করবে জটিল |
| Deep link | এক জায়গায় | ভেতরের host-এ পৌঁছানো কঠিন |
| Tab-এর state রাখা | `saveState`/`restoreState` | নিজে প্রতিটা inner controller save করতে হয় |
| Detail screen tab bar ঢেকে full-screen | সহজ | ভেতরের host থেকে বাইরে যেতে outer controller লাগে |

Nested NavHost যুক্তিসঙ্গত শুধু **সম্পূর্ণ স্বাধীন ছোট flow**-তে — যেমন একটা bottom sheet-এর ভেতরে কয়েক ধাপের picker, যার বাইরের app-এর সাথে navigation সম্পর্ক নেই।

---

## 1️⃣2️⃣ Navigation state পড়া ও ব্যবহার

"Navigation state" মানে: এখন কোন destination, back stack-এ কী কী, আগেরটা কে। UI-র অনেক কিছু এর ওপর নির্ভর করে — bottom bar দেখাব কিনা, কোন tab selected, top bar-এ Up বাটন থাকবে কিনা।

### বর্তমান entry — Compose state হিসেবে

```kotlin
val navController = rememberNavController()
val currentEntry by navController.currentBackStackEntryAsState()    // State<NavBackStackEntry?> — বদলালে recompose
val currentDestination: NavDestination? = currentEntry?.destination
```

### Destination চেনা — `hasRoute`

```kotlin
val onNotesList = currentDestination?.hasRoute<NotesList>() == true          // reified রূপ
val onDetail = currentDestination?.hasRoute(NoteDetail::class) == true       // KClass রূপ
```

### Hierarchy — nested graph-এর মধ্যে আছি কিনা

`destination.hierarchy` = destination নিজে, তার parent graph, তার parent... root পর্যন্ত:

```mermaid
flowchart BT
  D["SubjectNotes (destination)"] --> G1["NotesGraph"] --> G2["MainGraph"] --> R["root graph"]
```

```kotlin
val inNotesTab = currentDestination?.hierarchy?.any { it.hasRoute<NotesGraph>() } == true
```

এজন্যই tab highlight-এ `hierarchy` ব্যবহার করি: `SubjectNotes`-এ থাকলেও "নোট" tab selected থাকবে।

### বর্তমান route-এর argument পড়া (UI-র বাইরের অংশে)

```kotlin
val title = when {
    currentDestination?.hasRoute<SubjectNotes>() == true -> currentEntry?.toRoute<SubjectNotes>()?.subject ?: ""
    currentDestination?.hasRoute<NotesList>() == true -> "সব নোট"
    else -> ""
}
```

### আগের entry ও back stack-এর তথ্য

```kotlin
val canGoBack = navController.previousBackStackEntry != null      // Up বাটন দেখাব?
val notesEntry = navController.getBackStackEntry<NotesList>()     // stack-এ না থাকলে exception — সাবধানে
```

### Destination বদল শোনা — analytics, logging

```kotlin
// composable-এ:
LaunchedEffect(navController) {
    navController.currentBackStackEntryFlow.collect { entry ->
        analytics.logScreen(entry.destination.route ?: "unknown")
    }
}

// বা listener (Activity-তে, composable-এর বাইরে):
navController.addOnDestinationChangedListener { _, destination, _ ->
    Log.d("Nav", "now at ${destination.route}")
}
```

### Navigation state holder — `StudyAppState`

Navigation-সম্পর্কিত সিদ্ধান্ত (কোন tab, bar দেখাব কিনা, tab-এ কীভাবে navigate) এক জায়গায় রাখলে `StudyApp` composable পরিষ্কার থাকে আর test করা যায়। এটা Google-এর Now in Android sample-এর pattern:

```kotlin
// ফাইল: ui/StudyAppState.kt
enum class TopLevelDestination(
    val graph: Any,                   // tab-এর nested graph route
    val label: String,
    val icon: ImageVector,
    val selectedIcon: ImageVector,
) {
    Notes(NotesGraph, "নোট", Icons.Outlined.Description, Icons.Filled.Description),
    Search(SearchGraph, "খোঁজো", Icons.Outlined.Search, Icons.Filled.Search),
    Settings(SettingsGraph, "সেটিংস", Icons.Outlined.Settings, Icons.Filled.Settings),
}

@Stable
class StudyAppState(val navController: NavHostController) {

    val currentDestination: NavDestination?
        @Composable get() = navController.currentBackStackEntryAsState().value?.destination

    /** এখন কোন tab-এর ভেতরে আছি; tab-এর বাইরের screen (Detail, Editor) হলে null */
    val currentTopLevel: TopLevelDestination?
        @Composable get() {
            val dest = currentDestination ?: return null
            return TopLevelDestination.entries.firstOrNull { tl ->
                dest.hierarchy.any { it.hasRoute(tl.graph::class) }
            }
        }

    val showBottomBar: Boolean
        @Composable get() = currentTopLevel != null

    fun navigateToTopLevel(tl: TopLevelDestination) {
        navController.navigate(tl.graph) {
            popUpTo(navController.graph.findStartDestination().id) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    fun navigateUp() = navController.navigateUp()
}

@Composable
fun rememberStudyAppState(navController: NavHostController = rememberNavController()): StudyAppState =
    remember(navController) { StudyAppState(navController) }
```

- Getter-গুলো `@Composable` — ভেতরে `currentBackStackEntryAsState()` পড়ে, তাই destination বদলালে যে composable এগুলো পড়ে সে recompose হয়।
- NavController নিজেই state save করে, তাই এই class `remember`-ই যথেষ্ট — `rememberSaveable` লাগে না।

---

## 1️⃣3️⃣ Bottom navigation — প্রতি tab-এর নিজস্ব back stack

### ধাপ ১: app shell

```kotlin
// ফাইল: ui/StudyApp.kt
@Composable
fun StudyApp(isLoggedIn: Boolean, appState: StudyAppState = rememberStudyAppState()) {
    val current = appState.currentTopLevel

    Scaffold(
        bottomBar = {
            AnimatedVisibility(appState.showBottomBar, enter = slideInVertically { it }, exit = slideOutVertically { it }) {
                NavigationBar {
                    TopLevelDestination.entries.forEach { tl ->
                        val selected = tl == current
                        NavigationBarItem(
                            selected = selected,
                            onClick = { appState.navigateToTopLevel(tl) },
                            icon = { Icon(if (selected) tl.selectedIcon else tl.icon, contentDescription = null) },
                            label = { Text(tl.label) },
                        )
                    }
                }
            }
        },
    ) { padding ->
        StudyNavHost(appState.navController, isLoggedIn, Modifier.padding(padding))
    }
}
```

### ধাপ ২: কী ঘটে — ধাপে ধাপে

```mermaid
flowchart TD
  A["নোট tab: NotesList → SubjectNotes Kotlin"] -->|"খোঁজো tab চাপো"| B["saveState: NotesGraph-এর stack save<br/>stack এখন: SearchGraph → Search"]
  B -->|"Search → FilteredNotes"| C["stack: Search → FilteredNotes"]
  C -->|"নোট tab চাপো"| D["SearchGraph-এর stack save<br/>NotesGraph restore: NotesList → SubjectNotes Kotlin"]
  D -->|"খোঁজো tab চাপো"| E["restore: Search → FilteredNotes, scroll সহ"]
```

- `popUpTo(startDestination) { saveState = true }` — যে tab ছাড়ছি তার পুরো stack **save** করে pop।
- `restoreState = true` — যে tab-এ যাচ্ছি তার আগের stack থাকলে **ফেরত**।
- `launchSingleTop = true` — একই tab বারবার চাপলে duplicate না।

### ধাপ ৩: একই tab আবার চাপলে tab-এর শুরুতে ফেরা

অনেক app-এ selected tab আবার চাপলে সেই tab-এর root-এ ফেরে:

```kotlin
fun navigateToTopLevel(tl: TopLevelDestination, currentTopLevel: TopLevelDestination?) {
    if (tl == currentTopLevel) {
        // tab-এর graph-এর start পর্যন্ত pop
        navController.popBackStack(route = tl.graph, inclusive = false)
        return
    }
    navController.navigate(tl.graph) {
        popUpTo(navController.graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}
```

### Tab-এর বাইরের screen

`NoteDetail`, `NoteEditor`, `NewNoteFlow` কোনো tab graph-এর ভেতরে না — MainGraph-এর সরাসরি child। তাই সেখানে `currentTopLevel == null`, bottom bar লুকায়, screen পুরো জায়গা পায়। Detail-এ Back চাপলে যে tab থেকে এসেছিলে সেখানে ফেরে।

> Bottom bar দেখানো/লুকানো একটা **ডিজাইন সিদ্ধান্ত**। Detail-এ bar রাখতে চাইলে Detail-কে প্রতিটা tab graph-এর ভেতরে রাখতে হবে — কিন্তু একই route class দুই graph-এ রাখা যায় না। তখন tab-অনুযায়ী আলাদা route (`NotesTabDetail`, `SearchTabDetail`) বা Navigation 3-এর per-tab back stack (অংশ ১৭)।

### Logout-এ tab-এর saved state মোছা — `clearBackStack`

`saveState = true` দিয়ে save করা tab stack NavController-এর ভেতরে থেকে যায় — শুধু `popUpTo(graph.id) { inclusive = true }` এগুলো মোছে না। ফলে: user A logout, user B login, "খোঁজো" tab চাপলে **A-র** খোঁজার পাতা `restoreState`-এ ফিরে আসে।

```kotlin
// StudyAppState-এ
fun logout() {
    navController.navigate(AuthGraph) {
        popUpTo(navController.graph.id) { inclusive = true }    // saveState নেই — এখনকার stack মুছে
    }
    TopLevelDestination.entries.forEach { tl ->
        navController.clearBackStack(tl.graph)                  // ① আগে save করা প্রতিটা tab stack মুছে
    }
}
```

① `clearBackStack(route)` — ওই route-এর জন্য save করা state মুছে দেয়, তার ViewModel-ও clear হয় (version অনুযায়ী overload যাচাই করো: `clearBackStack<NotesGraph>()` বা `clearBackStack(NotesGraph)`)। Login/logout-এর মতো "নতুন ব্যবহারকারী" মুহূর্তে সবসময় এটা করো।

---

## 1️⃣4️⃣ Adaptive navigation — phone, foldable, tablet

একই app phone-এ bottom bar, tablet-এ পাশে rail, বড় screen-এ drawer — আর tablet-এ list ও detail পাশাপাশি। দুটো আলাদা সমস্যা:

| সমস্যা | Tool |
|---|---|
| Top-level tab কোথায় দেখাবে (bar/rail/drawer) | `NavigationSuiteScaffold` |
| এক screen-এ list + detail পাশাপাশি | `ListDetailPaneScaffold` (বা Navigation 3-এর scene, অংশ ১৭) |

### ধাপ ১: `NavigationSuiteScaffold` দিয়ে shell

অংশ ১৩-এর `NavigationBar`-ওয়ালা `Scaffold` বদলে:

```kotlin
// libs: androidx.compose.material3:material3-adaptive-navigation-suite — version যাচাই করো
@Composable
fun StudyAdaptiveApp(isLoggedIn: Boolean, appState: StudyAppState = rememberStudyAppState()) {
    val current = appState.currentTopLevel
    val adaptiveInfo = currentWindowAdaptiveInfo()

    val layoutType = if (appState.showBottomBar) {
        NavigationSuiteScaffoldDefaults.calculateFromAdaptiveInfo(adaptiveInfo)   // ① জানালার মাপ দেখে
    } else {
        NavigationSuiteType.None                                                // ② Detail/Editor-এ লুকাও
    }

    NavigationSuiteScaffold(
        layoutType = layoutType,
        navigationSuiteItems = {
            TopLevelDestination.entries.forEach { tl ->
                val selected = tl == current
                item(
                    selected = selected,
                    onClick = { appState.navigateToTopLevel(tl) },
                    icon = { Icon(if (selected) tl.selectedIcon else tl.icon, contentDescription = null) },
                    label = { Text(tl.label) },
                )
            }
        },
    ) {
        StudyNavHost(appState.navController, isLoggedIn)
    }
}
```

- ① Compact width-এ bottom bar, medium-এ rail, expanded-এ (কিছু ক্ষেত্রে) drawer — নিজে `if (width > 600.dp)` লিখতে হয় না।
- Navigation-এর যুক্তি (`navigateToTopLevel`, `saveState`) একটুও বদলায় না — শুধু **কোথায় দেখাবে** বদলায়। AppState holder রাখার এটাই লাভ।

### ধাপ ২: list-detail — একটা destination-এর ভেতরে দুই pane

Tablet-এ NotesList-এ চাপলে Detail নতুন screen না, ডানে খোলে; phone-এ আগের মতো পুরো screen। Navigation 2.x-এ পদ্ধতি: list ও detail **একটাই destination**, ভেতরে pane-এর নিজস্ব navigator:

```kotlin
// libs: androidx.compose.material3.adaptive:adaptive-layout / adaptive-navigation — API version যাচাই করো
composable<NotesList> {
    val navigator = rememberListDetailPaneScaffoldNavigator<Long>()    // ① pane-এর back stack, content = noteId
    val scope = rememberCoroutineScope()

    BackHandler(enabled = navigator.canNavigateBack()) {               // ② phone-এ Detail থেকে Back = List
        scope.launch { navigator.navigateBack() }
    }

    ListDetailPaneScaffold(
        directive = navigator.scaffoldDirective,
        value = navigator.scaffoldValue,
        listPane = {
            AnimatedPane {
                NotesRoute(onNoteClick = { id ->
                    scope.launch { navigator.navigateTo(ListDetailPaneScaffoldRole.Detail, id) }
                })
            }
        },
        detailPane = {
            AnimatedPane {
                val id = navigator.currentDestination?.contentKey
                if (id != null) NoteDetailPane(noteId = id) else SelectANotePlaceholder()
            }
        },
    )
}
```

- ① Pane navigator জানে এখন কতগুলো pane জায়গা পায়: phone-এ একটা (Detail খুললে List লুকায়), tablet-এ দুটো।
- ② Phone-এ Detail থেকে Back চাপলে NavHost-এর আগে pane navigator পায়। নতুন version-এ `NavigableListDetailPaneScaffold` এটা নিজেই করে।
- **Trade-off:** Detail এখন আলাদা destination না, তাই `NoteDetail`-এর deep link এখানে সরাসরি পৌঁছায় না — deep link-এ `NotesList`-এ এসে `navigator.navigateTo(Detail, id)` করো, বা deep link-এর জন্য আলাদা full-screen `NoteDetail` রেখে দাও।
- Rotate বা fold খুললে: pane state save থাকে, phone-এর Detail tablet-এ list+detail হয়ে যায় — নিজে কিছু করতে হয় না।

---

## 1️⃣5️⃣ Deep link ও app-এর বাইরে যাওয়া-আসা

### Manifest

```xml
<activity android:name=".MainActivity" android:exported="true" android:launchMode="singleTop">
    <intent-filter android:autoVerify="true">
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="https" android:host="studynotes.example.com" android:pathPrefix="/note" />
    </intent-filter>
</activity>
```

`https://studynotes.example.com/note/42` → `NoteDetail(noteId = 42)` (route-এর property path-এ যায়; default মান থাকা property query parameter হয়)।

### Deep link = অবিশ্বস্ত input

যে কেউ যেকোনো URL দিয়ে তোমার app খুলতে পারে:

```kotlin
@HiltViewModel
class NoteDetailViewModel @Inject constructor(savedStateHandle: SavedStateHandle, repo: NoteRepository) : ViewModel() {
    private val noteId: Long? = runCatching { savedStateHandle.toRoute<NoteDetail>().noteId }
        .getOrNull()
        ?.takeIf { it > 0 }

    val state: StateFlow<NoteDetailState> = if (noteId == null) {
        MutableStateFlow<NoteDetailState>(NoteDetailState.Missing)          // crash না, "পাওয়া যায়নি"
    } else {
        repo.observeNote(NoteId(noteId))
            .map { note -> note?.let(NoteDetailState::Found) ?: NoteDetailState.Missing }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NoteDetailState.Loading)
    }
}
```

নিয়ম:
- ID বৈধ কি না, ব্যবহারকারীর **অনুমতি** আছে কি না (অন্যের note?) — repository/server যাচাই করবে।
- Deep link দিয়ে কখনো সরাসরি **কাজ** (delete, পেমেন্ট) করো না — confirmation screen দেখাও।
- `https` App Link + `autoVerify` + server-এ `assetlinks.json` → অন্য app তোমার link দখল করতে পারে না। Custom scheme (`studynotes://`) যেকোনো app দাবি করতে পারে।
- Custom object (NavType) আছে এমন route-এ deep link দিলে পুরো JSON URL-এ আসবে — বাইরের input হিসেবে parse fail হলে সামলাও।

### Notification থেকে

```kotlin
val intent = Intent(Intent.ACTION_VIEW, "https://studynotes.example.com/note/$noteId".toUri(), context, MainActivity::class.java)
val pending = TaskStackBuilder.create(context).run {
    addNextIntentWithParentStack(intent)
    getPendingIntent(noteId.toInt(), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
}
```

Navigation deep link থেকে **synthetic back stack** বানায় — graph-এর start destination গুলো নিচে বসিয়ে — তাই notification থেকে Detail খুলে Back চাপলে NotesList-এ যায়, app থেকে বেরিয়ে যায় না।

App আগে থেকে খোলা (`singleTop`) থাকলে নতুন intent `onNewIntent`-এ:

```kotlin
override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    navController.handleDeepLink(intent)
}
```

### Deep link হাতে পরীক্ষা — `adb`

```bash
# link দিয়ে app খোলো (app বন্ধ বা খোলা — দুই অবস্থাতেই চালিয়ে দেখো)
adb shell am start -W -a android.intent.action.VIEW \
  -d "https://studynotes.example.com/note/42" com.example.studynotes

# ভুল input
adb shell am start -W -a android.intent.action.VIEW \
  -d "https://studynotes.example.com/note/abc" com.example.studynotes

# App Link verify হয়েছে কিনা (Android 12+)
adb shell pm get-app-links com.example.studynotes
adb shell pm verify-app-links --re-verify com.example.studynotes
```

`get-app-links`-এ domain `verified` না দেখালে link browser-এ বা chooser-এ যায় — `assetlinks.json`-এর SHA-256 (release **আর** Play App Signing দুটোরই) আর `https://<domain>/.well-known/assetlinks.json` path দেখো।

Compose test-এ deep link চালানো:

```kotlin
rule.runOnUiThread {
    navController.navigate("https://studynotes.example.com/note/42".toUri())   // Uri overload
}
assertTrue(navController.currentDestination?.hasRoute<NoteDetail>() == true)
```

### App-এর বাইরে যাওয়া — অন্য Activity, অন্য app

NavHost শুধু নিজের destination চেনে। Share sheet, camera, browser, system settings — এগুলো **Intent**। নিয়ম একই: screen lambda দেয়, Intent বানায় ওপরের স্তর।

```kotlin
composable<NoteDetail> {
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current

    NoteDetailRoute(
        onShare = { note ->                                              // অন্য app — share sheet
            val send = Intent(Intent.ACTION_SEND)
                .setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, "${note.title}\n\n${note.body}")
            context.startActivity(Intent.createChooser(send, null))
        },
        onOpenSource = { url -> uriHandler.openUri(url) },               // browser
        onOpenAppSettings = {                                            // system screen
            context.startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()),
            )
        },
    )
}
```

**ফলাফল নিয়ে ফেরা** (ছবি বাছো, ফাইল খোলো) — Activity Result API, navigation না:

```kotlin
@Composable
fun AttachImageButton(onPicked: (Uri) -> Unit) {
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        uri?.let(onPicked)                                       // বাতিল করলে null
    }
    Button(onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
        Text("ছবি যোগ করো")
    }
}
```

নিজের app-এর **অন্য Activity** (পুরনো XML screen, আলাদা process-এর কিছু) graph-এ রাখতে চাইলে `activity<Route> { activityClass = LegacyExportActivity::class }` destination আছে — কিন্তু নতুন code-এ সাধারণত Intent-ই সরল। (API version যাচাই করো।)

### Conditional navigation — login লাগবে এমন deep link

```kotlin
@Composable
fun StudyRoot(sessionVm: SessionViewModel = hiltViewModel()) {
    val session by sessionVm.session.collectAsStateWithLifecycle()
    val appState = rememberStudyAppState()

    when (session) {
        SessionState.Loading -> SplashScreen()                     // ① অজানা অবস্থায় NavHost বানিও না
        SessionState.LoggedOut, is SessionState.LoggedIn ->
            StudyApp(isLoggedIn = session is SessionState.LoggedIn, appState = appState)
    }

    // logged-in থেকে logged-out হলে (token expired) auth-এ পাঠাও
    LaunchedEffect(session) {
        if (session == SessionState.LoggedOut && appState.navController.currentDestination != null) {
            appState.navController.navigate(AuthGraph) { popUpTo(appState.navController.graph.id) { inclusive = true } }
        }
    }
}
```

① Login অবস্থা জানার আগে start destination ঠিক করা যায় না — আগে splash।

Logged-out অবস্থায় deep link এলে: link-টা (`intent.data`) ViewModel-এ রেখে দাও, login সফল হলে `MainGraph`-এ navigate করে তারপর `navController.navigate(NoteDetail(id))` — অনুশীলন ৫।

---

## 1️⃣6️⃣ Navigation test

```kotlin
// androidTest
class NavigationTest {
    @get:Rule val rule = createComposeRule()
    private lateinit var navController: TestNavHostController

    @Before fun setUp() {
        rule.setContent {
            navController = TestNavHostController(LocalContext.current).apply {
                navigatorProvider.addNavigator(ComposeNavigator())
                navigatorProvider.addNavigator(DialogNavigator())
            }
            StudyApp(isLoggedIn = true, appState = StudyAppState(navController))
        }
    }

    private inline fun <reified T : Any> assertAt() =
        assertTrue(navController.currentDestination?.hasRoute<T>() == true)

    @Test fun startsAtNotesList() = assertAt<NotesList>()

    @Test fun newNoteFlow_isClearedAfterSave() {
        rule.onNodeWithText("নতুন নোট").performClick()
        assertAt<PickSubject>()
        rule.onNodeWithText("Kotlin").performClick(); rule.onNodeWithText("পরের").performClick()
        rule.onNodeWithTag("body").performTextInput("coroutine scope")
        rule.onNodeWithText("পরের").performClick()
        rule.onNodeWithText("সংরক্ষণ").performClick()
        rule.waitUntil { navController.currentDestination?.hasRoute<NoteDetail>() == true }
        // wizard-এর কোনো entry stack-এ নেই
        assertTrue(runCatching { navController.getBackStackEntry<PickSubject>() }.isFailure)
    }

    @Test fun tabState_isRestored() {
        rule.runOnUiThread { navController.navigate(SubjectNotes("Kotlin")) }
        rule.onNodeWithText("খোঁজো").performClick()
        assertAt<Search>()
        rule.onNodeWithText("নোট").performClick()
        assertAt<SubjectNotes>()                              // আগের জায়গায় ফিরেছে
    }

    @Test fun customObjectRoute_roundTrips() {
        val filter = NoteFilter(subject = "Room", tags = listOf("a/b & c"), onlyPinned = true)
        rule.runOnUiThread { navController.navigate(FilteredNotes(filter)) }
        val route = navController.currentBackStackEntry!!.toRoute<FilteredNotes>()
        assertEquals(filter, route.filter)                   // '/' ও '&' সহ লেখা encode/decode ঠিক
    }

    @Test fun invalidDeepLink_showsMissing() {
        rule.runOnUiThread { navController.navigate(NoteDetail(noteId = -5)) }
        rule.onNodeWithText("নোটটা আর নেই").assertIsDisplayed()
    }
}
```

`NoteFilterNavType`-এর জন্য JVM unit test-ও লেখা যায় — `serializeAsValue` → `parseValue` করে আগের object ফেরত আসে কিনা।

### Robolectric — একই test emulator ছাড়া, `src/test`-এ

Instrumented test ধীর। একই Compose navigation test Robolectric-এ JVM-এ চলে:

```kotlin
// build.gradle.kts
android { testOptions { unitTests.isIncludeAndroidResources = true } }
dependencies {
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.compose.ui.test.junit4)
    testImplementation(libs.androidx.navigation.testing)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
```

```kotlin
// src/test/.../NoteFilterNavTypeTest.kt
@RunWith(AndroidJUnit4::class)            // Robolectric runner — Uri, Bundle আসল মতো চলে
class NoteFilterNavTypeTest {
    @Test fun roundTrip_withSpecialCharacters() {
        val original = NoteFilter(subject = "Room/DAO", tags = listOf("a & b", "১০০%"), onlyPinned = true)
        val encoded = NoteFilterNavType.serializeAsValue(original)
        assertFalse(encoded.contains('/'))                         // route ভাঙবে না
        assertEquals(original, NoteFilterNavType.parseValue(encoded))
    }

    @Test fun bundle_roundTrip() {
        val bundle = Bundle()
        val original = NoteFilter(subject = "Kotlin")
        NoteFilterNavType.put(bundle, "filter", original)
        assertEquals(original, NoteFilterNavType.get(bundle, "filter"))
    }
}
```

`Uri.encode` Android API — plain JUnit-এ "Method ... not mocked" দেয়; তাই Robolectric। উপরের `NavigationTest`-ও `src/test`-এ সরিয়ে `@RunWith(AndroidJUnit4::class)` দিলে চলে — CI-তে emulator ছাড়া।

### Process death test

Rotate-এ যা টেকে, process death-এ তা নাও টিকতে পারে (memory-তে রাখা জিনিস হারায়, শুধু saved state থাকে)।

**হাতে:**

```bash
# ১. app খোলো, NotesList → SubjectNotes("Kotlin") → NoteDetail(7) যাও
# ২. Home চাপো (app background-এ)
adb shell am kill com.example.studynotes        # system যেভাবে মারে সেভাবে
# ৩. Recents থেকে app খোলো — NoteDetail(7)-এই থাকা উচিত, Back-এ SubjectNotes
```

বা Developer options → **Don't keep activities** চালু করে প্রতিবার background-এ পাঠাও।

**Test-এ** — `StateRestorationTester` saved state save করে নতুন composition-এ restore করে:

```kotlin
@Test fun backStack_survivesRecreation() {
    val tester = StateRestorationTester(rule)
    lateinit var nav: NavHostController
    tester.setContent {
        nav = rememberNavController()                  // rememberSaveable দিয়ে stack save করে
        StudyApp(isLoggedIn = true, appState = StudyAppState(nav))
    }
    rule.runOnUiThread { nav.navigate(NoteDetail(7)) }

    tester.emulateSavedInstanceStateRestore()         // save → নতুন composition → restore

    assertTrue(nav.currentDestination?.hasRoute<NoteDetail>() == true)
    assertEquals(7L, nav.currentBackStackEntry!!.toRoute<NoteDetail>().noteId)
}
```

ViewModel-এর অংশ (wizard-এর draft) আলাদা পরীক্ষা করো: `SavedStateHandle(mapOf("body" to "draft"))` দিয়ে ViewModel বানিয়ে দেখো draft ফেরত আসে কিনা।

---

## 1️⃣7️⃣ Navigation 3 — back stack তোমার হাতে

Navigation 3 আলাদা library। মূল ধারণা: **navigation state = তোমার নিজের list**। ঠিক অংশ ১-এর হাতে লেখা মডেল, কিন্তু save/restore, ViewModel scope, saveable state, animation সব সহ।

```kotlin
// dependency: androidx.navigation3:navigation3-runtime, navigation3-ui,
//             androidx.lifecycle:lifecycle-viewmodel-navigation3 — version ও API release page-এ যাচাই করো
@Serializable data object NotesListKey : NavKey
@Serializable data class NoteDetailKey(val noteId: Long) : NavKey
@Serializable data class FilteredNotesKey(val filter: NoteFilter) : NavKey   // ① custom object-এ NavType লাগে না

@Composable
fun StudyNav3App() {
    val backStack = rememberNavBackStack(NotesListKey)            // saveable — key গুলো @Serializable হতে হবে

    NavDisplay(
        backStack = backStack,
        onBack = { backStack.removeLastOrNull() },
        entryDecorators = listOf(
            rememberSaveableStateHolderNavEntryDecorator(),      // প্রতি entry-র rememberSaveable
            rememberViewModelStoreNavEntryDecorator(),           // প্রতি entry-র ViewModel scope
        ),
        entryProvider = entryProvider {
            entry<NotesListKey> {
                NotesRoute(onNoteClick = { id -> backStack.add(NoteDetailKey(id)) })
            }
            entry<NoteDetailKey> { key ->
                NoteDetailScreen(noteId = key.noteId, onBack = { backStack.removeLastOrNull() })
            }
            entry<FilteredNotesKey> { key -> FilteredNotesScreen(key.filter) }
        },
    )
}
```

- Navigate = `backStack.add(...)`, Back = `removeLastOrNull()`, login-এর পর সব মুছে = `backStack.clear(); backStack.add(MainKey)`। `popUpTo`-জাতীয় option নেই — list-এর সাধারণ operation।
- ① Key সরাসরি object — `NavType`/`typeMap` লাগে না; `@Serializable` হলেই save হয়। তবু **ID-ই পাঠাও** — একই কারণে (save state-এর সীমা, সর্বশেষ data)।
- **Navigation state পড়া** = list পড়া: `backStack.last()`, `backStack.size > 1`।
- **Nested / per-tab**: প্রতি tab-এর জন্য আলাদা back stack রাখো, NavDisplay-এ বর্তমান tab-এর stack দেখাও:

```kotlin
val stacks = mapOf(
    TopLevelDestination.Notes to rememberNavBackStack(NotesListKey),
    TopLevelDestination.Search to rememberNavBackStack(SearchKey),
    TopLevelDestination.Settings to rememberNavBackStack(SettingsKey),
)
var currentTab by rememberSaveable { mutableStateOf(TopLevelDestination.Notes) }
val backStack = stacks.getValue(currentTab)
NavDisplay(backStack = backStack, onBack = { backStack.removeLastOrNull() }, entryProvider = /* ... */)
```

এতে প্রতি tab-এর ভেতরেও Detail রাখা যায় (অংশ ১৩-এর সীমাবদ্ধতা নেই)। List-detail-এর মতো multi-pane layout-এর জন্য **Scene strategy** আছে — নিচে।

### Nav3-এ list-detail — scene strategy

Navigation 2.x-এ list-detail মানে এক destination-এর ভেতরে দুই pane (অংশ ১৪)। Nav3-এ entry-গুলো আলাদাই থাকে; **scene strategy** দেখে কোন entry পাশাপাশি বসবে:

```kotlin
// libs: androidx.compose.material3.adaptive:adaptive-navigation3 — নাম ও API যাচাই করো
val listDetail = rememberListDetailSceneStrategy<NavKey>()

NavDisplay(
    backStack = backStack,
    onBack = { backStack.removeLastOrNull() },
    sceneStrategy = listDetail,
    entryProvider = entryProvider {
        entry<NotesListKey>(
            metadata = ListDetailSceneStrategy.listPane(
                detailPlaceholder = { SelectANotePlaceholder() },
            ),
        ) {
            NotesRoute(onNoteClick = { id ->
                backStack.removeAll { it is NoteDetailKey }            // detail pane-এ একটাই নোট
                backStack.add(NoteDetailKey(id))
            })
        }
        entry<NoteDetailKey>(metadata = ListDetailSceneStrategy.detailPane()) { key ->
            NoteDetailScreen(noteId = key.noteId, onBack = { backStack.removeLastOrNull() })
        }
    },
)
```

Back stack `[NotesListKey, NoteDetailKey(7)]` — phone-এ শুধু Detail দেখায়, tablet-এ দুটো পাশাপাশি। Back stack একই, শুধু দেখানো আলাদা। এটাই Nav3-এর বড় সুবিধা।

### Nav3-এ result ফেরত

Built-in `savedStateHandle` result নেই। সবচেয়ে সরল: দুই entry একই state holder শেয়ার করে — যেমন wizard-এর ViewModel, বা NavDisplay-এর ওপরে রাখা ছোট holder:

```kotlin
class ResultStore {
    private val results = mutableStateMapOf<String, Any>()
    fun <T : Any> set(key: String, value: T) { results[key] = value }
    @Suppress("UNCHECKED_CAST")
    fun <T : Any> consume(key: String): T? = results.remove(key) as T?
}

val resultStore = remember { ResultStore() }      // ⚠️ remember — process death-এ হারায়; দরকার হলে Saver লেখো

entry<PickSubjectKey> {
    PickSubjectScreen(onPicked = { subject ->
        resultStore.set("subject", subject)
        backStack.removeLastOrNull()
    })
}
entry<NoteEditorKey> {
    val picked = remember { resultStore.consume<String>("subject") }   // একবার পড়ে মুছে
    NoteEditorScreen(initialSubject = picked)
}
```

### Nav3-এ deep link

Nav3 URL চেনে না — Intent-এর URL নিজে parse করে **পুরো back stack** বানাও (synthetic back stack নিজের হাতে):

```kotlin
fun deepLinkToBackStack(uri: Uri?): List<NavKey> {
    val segments = uri?.takeIf { it.host == "studynotes.example.com" }?.pathSegments.orEmpty()
    return when (segments.firstOrNull()) {
        "note" -> {
            val id = segments.getOrNull(1)?.toLongOrNull()?.takeIf { it > 0 }   // অবিশ্বস্ত input
            if (id != null) listOf(NotesListKey, NoteDetailKey(id)) else listOf(NotesListKey)
        }
        else -> listOf(NotesListKey)
    }
}

// MainActivity.onCreate → setContent
val initial = remember { deepLinkToBackStack(intent?.data) }
val backStack = rememberNavBackStack(*initial.toTypedArray())     // Back চাপলে NotesList-এ ফেরে
```

App খোলা অবস্থায় নতুন link (`onNewIntent`) এলে: একই function দিয়ে key বানাও, `backStack.clear(); backStack.addAll(...)`।

| | Navigation 2.x | Navigation 3 |
|---|---|---|
| Navigation state | NavController-এর ভেতরে, পড়তে API লাগে | তোমার `SnapshotStateList` |
| Navigate | `navigate(route) { options }` | `backStack.add(key)` |
| Custom object | Custom `NavType` + `typeMap` | Key-তে সরাসরি (`@Serializable`) |
| Nested | Nested graph | একাধিক back stack / list-এর ওপর নিজের যুক্তি |
| Graph-scoped ViewModel | `getBackStackEntry<Graph>()` | নিজের decorator বা shared parent key — কম সরল |
| Deep link | Built-in | নিজে URL parse করে back stack বানাও (উপরে) |
| Multi-pane | এক destination-এ `ListDetailPaneScaffold` | Scene strategy — entry আলাদা থাকে |
| পরিপক্বতা | দীর্ঘদিনের stable | নতুন — release page যাচাই করো |

এই বইয়ের বাকি অংশে Navigation 2.x। নতুন project-এ দুটোই যৌক্তিক — দল যেটা বেশি চেনে আর যেটার feature (deep link বনাম multi-pane) বেশি লাগে।

---

## 1️⃣8️⃣ Fragment-ভিত্তিক Navigation — পুরনো project-এর জন্য

অনেক চালু app এখনো XML + Fragment-এ। একই Navigation library, শুধু destination Fragment আর graph সাধারণত XML-এ। (Fragment নিজে — অধ্যায় 14.1।)

### ধাপ ১: XML graph

```xml
<!-- res/navigation/nav_graph.xml -->
<navigation xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:id="@+id/nav_graph"
    app:startDestination="@id/notesListFragment">

    <fragment
        android:id="@+id/notesListFragment"
        android:name="com.example.studynotes.notes.NotesListFragment"
        android:label="নোট">
        <action
            android:id="@+id/toDetail"
            app:destination="@id/noteDetailFragment"
            app:enterAnim="@anim/slide_in_right"
            app:popExitAnim="@anim/slide_out_right" />
    </fragment>

    <fragment
        android:id="@+id/noteDetailFragment"
        android:name="com.example.studynotes.notes.NoteDetailFragment">
        <argument android:name="noteId" app:argType="long" />
        <deepLink app:uri="https://studynotes.example.com/note/{noteId}" />
    </fragment>

    <dialog
        android:id="@+id/confirmDeleteDialog"
        android:name="com.example.studynotes.notes.ConfirmDeleteDialogFragment" />
</navigation>
```

### ধাপ ২: Activity-তে `NavHostFragment`

```xml
<!-- res/layout/activity_main.xml -->
<androidx.fragment.app.FragmentContainerView
    android:id="@+id/nav_host"
    android:name="androidx.navigation.fragment.NavHostFragment"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    app:defaultNavHost="true"
    app:navGraph="@navigation/nav_graph" />
```

`defaultNavHost="true"` — system Back এই host পায়।

### ধাপ ৩: Safe Args দিয়ে type-safe argument

```kotlin
// settings/project build.gradle.kts
plugins { id("androidx.navigation.safeargs.kotlin") version "<nav-version>" apply false }
// app/build.gradle.kts
plugins { id("androidx.navigation.safeargs.kotlin") }
```

```kotlin
// NotesListFragment — action থেকে generate হওয়া Directions class
adapter = NoteAdapter(onClick = { note ->
    findNavController().navigate(NotesListFragmentDirections.toDetail(noteId = note.id))
})

// NoteDetailFragment — argument থেকে generate হওয়া Args class
class NoteDetailFragment : Fragment(R.layout.fragment_note_detail) {
    private val args: NoteDetailFragmentArgs by navArgs()
    // args.noteId : Long
}

// ViewModel-এ — SavedStateHandle থেকেই
class NoteDetailViewModel(savedStateHandle: SavedStateHandle) : ViewModel() {
    private val noteId = NoteDetailFragmentArgs.fromSavedStateHandle(savedStateHandle).noteId
}
```

> Navigation 2.8+-এ Fragment-এও Kotlin DSL-এর type-safe route চলে (`fragment<NoteDetailFragment, NoteDetail>()`) — নতুন Fragment code-এ XML + Safe Args-এর বদলে এটা বিবেচনা করো।

### ধাপ ৪: Bottom navigation ও toolbar

```kotlin
val navController = (supportFragmentManager.findFragmentById(R.id.nav_host) as NavHostFragment).navController
binding.bottomNav.setupWithNavController(navController)     // tab-এর multiple back stack নিজেই (2.4+)
val appBarConfig = AppBarConfiguration(setOf(R.id.notesListFragment, R.id.searchFragment, R.id.settingsFragment))
binding.toolbar.setupWithNavController(navController, appBarConfig)   // top-level-এ Up বাটন নেই
```

Bottom menu item-এর `id` আর graph-এর destination `id` এক হতে হবে — এভাবেই library মেলায়।

### Compose-এ ধাপে ধাপে migration

| ধাপ | কী করো |
|---|---|
| ১ | Fragment রাখো, ভেতরের UI `ComposeView`-এ Compose (14.1) |
| ২ | নতুন screen Compose-এ লেখো, Fragment-এর ভেতরে host করো — graph XML-এই থাকে |
| ৩ | সব screen Compose হয়ে গেলে graph `NavHost` + type-safe route-এ সরাও, Fragment মুছো |

একই app-এ দুটো NavController (Fragment-এর আর Compose-এর) একসাথে চালানো এড়াও — একটা স্তর থেকেই navigate করো।

---

## ⚖️ কখন কোনটা

| পরিস্থিতি | সিদ্ধান্ত |
|---|---|
| নতুন Compose app, deep link লাগে | Navigation Compose 2.x + type-safe route |
| Back stack সরাসরি নিয়ন্ত্রণ, adaptive multi-pane গুরুত্বপূর্ণ | Navigation 3 বিবেচনা করো |
| একটা screen-এর ভেতরে tab/pager | Navigation না — Tab + Pager (7.4) |
| সরল নিশ্চিতকরণ dialog | Screen-local state |
| একাধিক জায়গা থেকে খোলা dialog, নিজের ViewModel | `dialog<Route>` destination |
| Screen-এ entity দেখাতে | Route-এ ID |
| Filter/sort/date range-এর মতো ছোট config | Route-এ custom object + `NavType` |
| কয়েক ধাপের flow, data জমে | Nested graph + graph-scoped ViewModel |
| Screen থেকে আগের screen-এ ছোট উত্তর | `previousBackStackEntry.savedStateHandle` |
| Feature ভাগ করা | `NavGraphBuilder.featureGraph()` extension |
| প্রতি tab-এর আলাদা stack | `saveState` + `restoreState` + `launchSingleTop` |
| প্রতি tab-এ আলাদা NavHost | এড়াও (স্বাধীন ছোট flow ছাড়া) |
| আলাদা app/system screen (camera, share) | Intent / Activity Result API (অংশ ১৫) |
| Tablet/foldable-এ bar বনাম rail বনাম drawer | `NavigationSuiteScaffold` |
| Tablet-এ list ও detail পাশাপাশি | `ListDetailPaneScaffold` (2.x) / scene strategy (Nav3) |
| একাধিক screen থেকে খোলা sheet | `bottomSheet<Route>`; একটা screen-এর নিজস্ব হলে local `ModalBottomSheet` |
| List থেকে detail-এ উপাদান "উড়ে যাওয়া" | `SharedTransitionLayout` + `sharedBounds` |
| বড় app, অনেক feature module | Feature `api` (route) / `impl` (graph) ভাগ |
| পুরনো XML/Fragment app | `NavHostFragment` + Safe Args, ধাপে ধাপে Compose-এ |

---

## 🔍 Code walkthrough

- `startDestination = if (isLoggedIn) MainGraph else AuthGraph` — অবস্থা জানার পরে NavHost বানানো হয় (splash আগে)।
- প্রতিটা feature-এর `NavGraphBuilder.xxxGraph()` — NavHost ছোট, feature স্বাধীন, NavController কোনো screen-এ যায় না।
- `StudyAppState` — `currentTopLevel` hierarchy দিয়ে tab চেনে; `showBottomBar` tab-এর বাইরে false; `navigateToTopLevel`-এ তিন option একসাথে।
- `NewNoteFlow` graph entry-তে ViewModel — তিন screen একই draft; `popUpTo<NewNoteFlow> { inclusive = true }`-এ সব মুছে ViewModel clear; draft `SavedStateHandle`-এ বলে process death-এও টেকে।
- `FilteredNotes(filter: NoteFilter)` — `typeMap` destination-এ ও ViewModel-এর `toRoute`-এ দুই জায়গায়ই লাগে, তাই `NavTypeMaps`-এ এক জায়গায়।
- `sendResult`/`ResultEffect` — result `SavedStateHandle`-এ, পড়ার পর মুছে ফেলা হয়।
- Detail ViewModel deep link-এর ID validate করে; ভুল হলে Missing state।

---

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| Route-এ পুরো entity | `TransactionTooLargeException`, পুরনো data | ID পাঠাও |
| Custom object-এ `typeMap` নেই | Runtime: "could not find any NavType" | Destination-এ `typeMap` |
| `typeMap` destination-এ আছে, ViewModel-এর `toRoute`-এ নেই | ViewModel-এ crash | দুই জায়গায় একই map |
| Nullable property, typeMap-এ `typeOf<T>()` | NavType পাওয়া যায় না | `typeOf<T?>()` + `isNullableAllowed = true` |
| `serializeAsValue`-এ `Uri.encode` নেই | `/` বা `&` থাকলে route ভাঙে, ভুল data | Encode/decode |
| Login-এর পর `popUpTo` নেই | Back-এ login screen | `popUpTo<AuthGraph> { inclusive = true }` |
| Tab-এ `saveState`/`restoreState`-এর একটা | Tab-এর state হারায় | দুটো একসাথে + `launchSingleTop` |
| Tab highlight-এ `hasRoute` (hierarchy ছাড়া) | Tab-এর ভেতরের দ্বিতীয় screen-এ কোনো tab selected না | `hierarchy.any { it.hasRoute(...) }` |
| Shared ViewModel `hiltViewModel()` (parent entry ছাড়া) | প্রতি screen আলাদা instance, data হারায় | `hiltViewModel(parentEntry)` |
| `getBackStackEntry` `remember` ছাড়া, বা graph stack-এ নেই | Exception বা অপ্রয়োজনীয় খোঁজ | `remember(entry)`; শুধু graph-এর ভেতরের screen থেকে |
| প্রতি tab-এ আলাদা NavHost | Back, deep link, state জটিল | এক NavHost + nested graph |
| Composable body-তে সরাসরি `navigate()` | Navigation loop | Event callback বা `LaunchedEffect` |
| ViewModel-এ `NavController` | Leak, test কঠিন | State/event দিয়ে UI-কে জানাও |
| Result পড়ে মুছে না ফেলা | Rotate-এ আবার snackbar | `savedStateHandle.remove(key)` |
| Deep link-এর input বিশ্বাস | Crash বা অন্যের data | Validate + server-side authorization |
| দ্রুত double tap-এ দুবার navigate | একই screen দুবার stack-এ | `dropUnlessResumed { }` |
| Logout-এ শুধু `popUpTo`, `clearBackStack` নেই | নতুন user আগের user-এর tab state দেখে | প্রতি tab graph-এ `clearBackStack` |
| `assetlinks.json`-এ শুধু debug/upload key-এর SHA | Play থেকে install-এ link browser-এ খোলে | Play App Signing key-এর SHA-ও দাও; `pm get-app-links` দিয়ে দেখো |
| Feature `impl` module অন্য feature-এর `impl`-এ নির্ভর | Build ধীর, dependency cycle | Route `api` module-এ, যোগাযোগ lambda দিয়ে |
| Shared element-এর key-তে ID নেই | সব item একসাথে animate | `"title-${note.id}"` |

---

## 🏋️ অনুশীলন

1. **সহজ:** `Settings` → `About` যোগ করো, top bar-এ Up বাটন যা শুধু `previousBackStackEntry != null` হলে দেখায়।
2. **সহজ:** `SubjectNotes`-এ `sort: SortOrder` enum argument দাও; top bar-এর menu থেকে sort বদলালে `navigate(SubjectNotes(subject, newSort)) { popUpTo<SubjectNotes> { inclusive = true } }`।
3. **মাঝারি — custom object:** `StudyReport(range: DateRange)` route বানাও `serializableNavType` দিয়ে। Settings-এ "গত ৭ দিনের রিপোর্ট" বাটন; ViewModel-এ range পড়ে দিনের সংখ্যা দেখাও। `NavType`-এর জন্য একটা JVM test লেখো (round-trip)।
4. **মাঝারি — nested:** `OnboardingGraph` (৩ screen) বানাও; প্রথমবার app খুললে দেখাবে, শেষে `popUpTo<OnboardingGraph> { inclusive = true }`। Back চাপলে onboarding-এ ফেরা যাবে না।
5. **মাঝারি — navigation state:** `StudyAppState`-এ `currentTitle` যোগ করো যা route দেখে top bar-এর শিরোনাম দেয় (SubjectNotes-এ বিষয়ের নাম)। Destination বদলে log-এ লেখো `currentBackStackEntryFlow` দিয়ে।
6. **কঠিন — conditional:** Logged out অবস্থায় `https://studynotes.example.com/note/3` এলে login দেখাও; login-এর পর সরাসরি NoteDetail(3), আর Back চাপলে NotesList (login না)।
7. **কঠিন — custom result:** Editor থেকে "বিষয় বাছো" screen-এ যাও, `PickedSubject` (Parcelable) result নিয়ে ফেরো; rotate করলে result দুবার প্রয়োগ হচ্ছে না — test দিয়ে প্রমাণ করো।
8. **কঠিন — Navigation 3:** অংশ ১৭-এর per-tab back stack দিয়ে একই app বানাও, যেখানে Detail প্রতিটা tab-এর ভেতরে খোলে আর bottom bar দেখা যায়।
9. **মাঝারি — adaptive:** অংশ ১৩-এর shell-কে `NavigationSuiteScaffold`-এ বদলাও, NotesList-কে list-detail বানাও। Emulator-এ phone, foldable আর tablet profile-এ চালিয়ে দেখো; fold খোলা/বন্ধ করলে খোলা নোট হারায় না।
10. **মাঝারি — test:** অংশ ১৬-এর `NavigationTest` Robolectric-এ সরাও; `StateRestorationTester` দিয়ে প্রমাণ করো যে `FilteredNotes(filter)` (custom object) recreation-এর পরেও একই filter পায়।
11. **কঠিন — shared element + double tap:** NotesList → NoteDetail-এ শিরোনাম shared element-এ animate করাও। দ্রুত দুবার tap করলে যেন দুটো Detail stack-এ না ওঠে — test লিখে প্রমাণ করো।

```quiz
Route-এ `NoteFilter` (data class) পাঠাতে কী লাগে?
- কিছু না, `@Serializable` হলেই চলে
+ Custom `NavType` আর destination-এ (ও `toRoute`-এ) `typeMap`
- Route-কে Parcelable বানানো
> Navigation primitive, String, enum আর তাদের list নিজে চেনে। নিজের class-কে route string ও Bundle-এ রাখার নিয়ম NavType দিয়ে শেখাতে হয়, typeMap দিয়ে নিবন্ধন।
```

```quiz
তিন ধাপের wizard-এর তিন screen একই draft শেয়ার করবে। ViewModel কোথায় scope করবে?
- প্রতিটা screen-এর নিজের entry-তে
+ Wizard-এর nested graph-এর entry-তে (`getBackStackEntry<NewNoteFlow>()`)
- Activity-তে
> Graph entry wizard-এর পুরো সময় বেঁচে থাকে, wizard pop হলে clear হয়। Activity-scope হলে পরের wizard-এ পুরনো draft থেকে যেত।
```

```quiz
Bottom bar-এ "নোট" tab selected দেখাতে, যখন তুমি NotesGraph-এর ভেতরের SubjectNotes-এ আছ — কোনটা ঠিক?
- `currentDestination?.hasRoute<NotesList>()`
+ `currentDestination?.hierarchy?.any { it.hasRoute<NotesGraph>() }`
- `navController.previousBackStackEntry`
> hierarchy destination থেকে root পর্যন্ত সব parent graph দেয় — tab-এর graph তার মধ্যে আছে কিনা দেখো।
```

```quiz
Login সফল হওয়ার পর Back চাপলে যেন login screen না আসে?
- `launchSingleTop = true`
+ `navigate(MainGraph) { popUpTo<AuthGraph> { inclusive = true } }`
- `restoreState = true`
> popUpTo inclusive দিয়ে auth graph-এর সব entry back stack থেকে সরে যায়।
```

---

## ✅ Checkpoint

- [ ] Back stack entry-র lifecycle, ViewModel ও SavedState কোথায় থাকে বোঝাতে পারো
- [ ] Type-safe route-এ primitive, optional, enum, list argument পাঠাতে ও ViewModel-এ `toRoute()` দিয়ে পড়তে পারো
- [ ] Custom object-এর জন্য `NavType` লিখে `typeMap`-এ নিবন্ধন করতে পারো; কখন object না পাঠিয়ে ID পাঠাবে জানো
- [ ] `currentBackStackEntryAsState`, `hasRoute`, `hierarchy` দিয়ে navigation state পড়ে UI সিদ্ধান্ত নিতে পারো; `AppState` holder লিখতে পারো
- [ ] Nested graph, feature extension, graph-scoped shared ViewModel বানাতে পারো
- [ ] `popUpTo`/`inclusive`/`launchSingleTop`/`saveState`/`restoreState`-এর ফল আগেই বলতে পারো
- [ ] Bottom navigation-এ প্রতি tab-এর stack রাখতে পারো
- [ ] Result (custom object সহ) ফেরত, dialog destination, transition, deep link, conditional navigation করতে পারো
- [ ] Double tap থেকে navigation রক্ষা, logout-এ `clearBackStack` করতে পারো
- [ ] Bottom sheet destination ও shared element transition দিতে পারো
- [ ] Feature `api`/`impl` module-এ navigation ভাগ করতে পারো
- [ ] `NavigationSuiteScaffold` আর list-detail দিয়ে adaptive navigation বানাতে পারো
- [ ] Share, browser, settings, photo picker-এর মতো app-এর বাইরের কাজ Intent/Activity Result দিয়ে করতে পারো
- [ ] `adb` দিয়ে deep link ও process death হাতে পরীক্ষা, Robolectric ও `StateRestorationTester` দিয়ে test লিখতে পারো
- [ ] Navigation 3-এর মডেল, scene strategy, result ও deep link ব্যাখ্যা করতে পারো
- [ ] পুরনো Fragment app-এ `NavHostFragment` + Safe Args চিনতে ও Compose-এ সরানোর পথ বলতে পারো

---

## 📚 Official references

- [Navigation with Compose](https://developer.android.com/develop/ui/compose/navigation)
- [Type safety in Kotlin DSL and Navigation Compose](https://developer.android.com/guide/navigation/design/type-safety)
- [Pass data between destinations (custom types)](https://developer.android.com/guide/navigation/use-graph/pass-data)
- [Navigate to a destination / popUpTo](https://developer.android.com/guide/navigation/use-graph/navigate)
- [Nested graphs](https://developer.android.com/guide/navigation/design/nested-graphs)
- [Encapsulate your navigation code](https://developer.android.com/guide/navigation/design/encapsulate)
- [Multiple back stacks](https://developer.android.com/guide/navigation/backstack/multi-back-stacks)
- [Programmatically interact / back stack, results](https://developer.android.com/guide/navigation/use-graph/programmatic)
- [Create a deep link](https://developer.android.com/guide/navigation/design/deep-link) · [Verify Android App Links](https://developer.android.com/training/app-links/verify-android-applinks)
- [Test navigation](https://developer.android.com/guide/navigation/testing)
- [Predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture)
- [Navigation 3](https://developer.android.com/guide/navigation/navigation-3) · [Navigation releases](https://developer.android.com/jetpack/androidx/releases/navigation)
- [Now in Android (AppState pattern, multi-module)](https://github.com/android/nowinandroid)
- [Navigation in multi-module projects](https://developer.android.com/guide/navigation/integrations/multi-module)
- [Shared elements with Navigation Compose](https://developer.android.com/develop/ui/compose/animation/shared-elements/navigation)
- [Build adaptive navigation (NavigationSuiteScaffold)](https://developer.android.com/develop/ui/compose/layouts/adaptive/build-adaptive-navigation) · [List-detail layout](https://developer.android.com/develop/ui/compose/layouts/adaptive/list-detail)
- [Fragment navigation & Safe Args](https://developer.android.com/guide/navigation/use-graph/safe-args)
- [Activity Result API](https://developer.android.com/training/basics/intents/result)
