# অধ্যায় 13: Navigation ও back stack

## 🎯 শেখার লক্ষ্য

- Navigation graph, destination, `NavController`, back stack ও single-Activity model বুঝতে
- Navigation Compose 2.x setup করে **type-safe route** (Kotlin Serialization) ব্যবহার করতে
- Route-এ শুধু ছোট ID পাঠিয়ে repository থেকে data load করতে
- Nested graph, authentication flow, bottom navigation ও state restore করতে
- `popUpTo`, `launchSingleTop`, `saveState`, `restoreState` সঠিকভাবে ব্যবহার করতে
- Deep link, external input validation, notification থেকে navigation ও Back behavior handle করতে
- Activity Result API ও screen-to-screen result ফেরত দিতে
- Navigation UI test লিখতে; Navigation 2.x বনাম Navigation 3 তুলনা করতে

## 📋 পূর্বশর্ত

- অধ্যায় ৯ (hoisting), ১২ (StateFlow)
- Dependency: `androidx.navigation:navigation-compose`, Kotlin Serialization plugin (`org.jetbrains.kotlin.plugin.serialization`) ও `kotlinx-serialization-json`
- ⚠️ **Release-এর দিন যাচাই করো:** [Navigation releases](https://developer.android.com/jetpack/androidx/releases/navigation) ও [Navigation 3 releases](https://developer.android.com/jetpack/androidx/releases/navigation3) — কোনটা stable, কোনটা alpha/beta।

## 💡 মূল ধারণা

### Single-Activity model

আধুনিক Android app সাধারণত **একটা Activity**, ভেতরে অনেক screen (destination)। Screen বদলানো মানে নতুন Activity না, শুধু Compose-এ ভিন্ন composable।

সুবিধা: shared ViewModel সহজ, animation মসৃণ, lifecycle সরল, deep link এক জায়গায়।

### মূল অংশ

| অংশ | কাজ |
|---|---|
| **Destination** | একটা screen (composable) |
| **Route** | Destination-এর পরিচয় — type-safe-এ একটা `@Serializable` class/object |
| **NavGraph** | সব destination ও তাদের সম্পর্ক |
| **NavHost** | Composable যেটা বর্তমান destination দেখায় |
| **NavController** | Navigate করা, back stack নিয়ন্ত্রণ |
| **Back stack** | খোলা screen-গুলোর stack; Back চাপলে ওপরেরটা বেরিয়ে যায় |

```mermaid
flowchart LR
  subgraph Stack["Back stack (নিচ → ওপর)"]
    direction BT
    A[NotesList] --> B["NoteDetail(id=7)"] --> C["Editor(id=7)"]
  end
  Back[Back চাপো] -.->|Editor pop| B
```

প্রতিটা back stack entry-র নিজস্ব lifecycle, ViewModelStore ও SavedState আছে। Screen pop হলে তার ViewModel clear হয়।

### Type-safe route

```kotlin
import kotlinx.serialization.Serializable

@Serializable object NotesList                           // argument নেই
@Serializable data class NoteDetail(val noteId: Long)    // argument
@Serializable data class NoteEditor(val noteId: Long? = null)  // optional — null মানে নতুন
@Serializable object Settings
```

String route (`"detail/{id}"`) পুরোনো পদ্ধতি — typo-তে runtime crash। Type-safe route compile time-এ ধরা পড়ে।

### Route-এ শুধু ID

```kotlin
// ❌ পুরো object পাঠানো
@Serializable data class NoteDetail(val note: Note)
// ✅ শুধু ID
@Serializable data class NoteDetail(val noteId: Long)
```

কেন:
1. Route SavedState-এ (Bundle-এ) save হয় — বড় object `TransactionTooLargeException`
2. Detail screen-এ data **সবসময় সর্বশেষ** থাকা উচিত — repository (single source of truth) থেকে load করো
3. Deep link-এ শুধু ID-ই আসে

ViewModel-এ ID পড়া:

```kotlin
class NoteDetailViewModel(
    savedStateHandle: SavedStateHandle,
    repository: NoteRepository,
) : ViewModel() {
    private val route = savedStateHandle.toRoute<NoteDetail>()
    val state: StateFlow<NoteDetailState> = repository.observeNote(NoteId(route.noteId))
        .map { it?.let(NoteDetailState::Found) ?: NoteDetailState.Missing }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NoteDetailState.Loading)
}
```

## ❓ কেন Navigation component

- Back stack, state save/restore, process death পুনরুদ্ধার, deep link, animation — নিজে লিখলে ভুল হয়
- প্রতি destination-এর ViewModel scope স্বয়ংক্রিয়
- Up/Back আচরণ Android নিয়ম মেনে

## ⚖️ কখন কোনটা

| পরিস্থিতি | সিদ্ধান্ত |
|---|---|
| নতুন Compose app, stable API চাই | Navigation Compose 2.x + type-safe route |
| Back stack নিজে state হিসেবে নিয়ন্ত্রণ, adaptive multi-pane গভীরভাবে | Navigation 3 বিবেচনা করো — release status যাচাই করে |
| একটা screen-এর ভেতরে tab/pager | Navigation না — `TabRow` + `HorizontalPager` বা সাধারণ state |
| Dialog/bottom sheet | `dialog<Route>` destination, অথবা screen-local state (সহজ হলে) |
| আলাদা app/system screen (camera, share) | Intent / Activity Result API (অধ্যায় ১৪) |

**Navigation 2.x বনাম Navigation 3:**

| | Navigation 2.x | Navigation 3 |
|---|---|---|
| Back stack | `NavController`-এর ভেতরে | তোমার নিজের `SnapshotStateList<Key>` — সরাসরি পড়া/লেখা |
| Graph | `NavHost { composable<R> { } }` | `NavDisplay(backStack) { entryProvider }` |
| Multi-pane | সীমিত | Scene strategy দিয়ে list-detail ইত্যাদি |
| পরিপক্বতা | দীর্ঘদিনের stable | নতুন — status release page-এ যাচাই করো |

এই অধ্যায়ে 2.x শেখাচ্ছি; ধারণাগুলো (route-এ ID, back stack, deep link validation) Navigation 3-তেও একই।

## 🛠️ ধাপে ধাপে উদাহরণ

### ধাপ ১: Setup

```toml
# libs.versions.toml (version release page দেখে বসাও)
[libraries]
androidx-navigation-compose = { group = "androidx.navigation", name = "navigation-compose", version.ref = "navigation" }
kotlinx-serialization-json = { group = "org.jetbrains.kotlinx", name = "kotlinx-serialization-json", version.ref = "serialization" }
[plugins]
kotlin-serialization = { id = "org.jetbrains.kotlin.plugin.serialization", version.ref = "kotlin" }
```

```kotlin
// app/build.gradle.kts
plugins { alias(libs.plugins.kotlin.serialization) }
dependencies {
    implementation(libs.androidx.navigation.compose)
    implementation(libs.kotlinx.serialization.json)
}
```

### ধাপ ২: Routes ও graph

```kotlin
// ফাইল: navigation/Routes.kt
@Serializable object AuthGraph
@Serializable object Login

@Serializable object MainGraph
@Serializable object NotesList
@Serializable data class NoteDetail(val noteId: Long)
@Serializable data class NoteEditor(val noteId: Long? = null)
@Serializable object Search
@Serializable object Settings
```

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
        // ---- Nested graph: authentication ----
        navigation<AuthGraph>(startDestination = Login) {
            composable<Login> {
                LoginRoute(onLoggedIn = {
                    navController.navigate(MainGraph) {
                        popUpTo(AuthGraph) { inclusive = true }   // Back চাপলে login-এ ফিরবে না
                    }
                })
            }
        }

        // ---- Nested graph: main app ----
        navigation<MainGraph>(startDestination = NotesList) {
            composable<NotesList> {
                NotesRoute(
                    onNoteClick = { id -> navController.navigate(NoteDetail(id.value)) },
                    onAddClick = { navController.navigate(NoteEditor()) },
                )
            }
            composable<NoteDetail>(
                deepLinks = listOf(navDeepLink<NoteDetail>(basePath = "https://studynotes.example.com/note")),
            ) {
                NoteDetailRoute(
                    onEdit = { id -> navController.navigate(NoteEditor(id.value)) },
                    onBack = { navController.navigateUp() },
                )
            }
            composable<NoteEditor> { entry ->
                NoteEditorRoute(
                    onSaved = { savedId ->
                        // আগের screen-কে result জানাও
                        navController.previousBackStackEntry?.savedStateHandle?.set("saved_note_id", savedId.value)
                        navController.popBackStack()
                    },
                    onCancel = { navController.popBackStack() },
                )
            }
            composable<Search> { SearchRoute(onNoteClick = { navController.navigate(NoteDetail(it.value)) }) }
            composable<Settings> { SettingsRoute() }
        }
    }
}
```

### ধাপ ৩: Bottom navigation ও state restore

```kotlin
data class TopLevel<T : Any>(val route: T, val label: String, val icon: ImageVector)

val topLevels = listOf(
    TopLevel(NotesList, "নোট", Icons.Default.Notes),
    TopLevel(Search, "খোঁজো", Icons.Default.Search),
    TopLevel(Settings, "সেটিংস", Icons.Default.Settings),
)

@Composable
fun StudyApp(isLoggedIn: Boolean) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val current = backStackEntry?.destination
    val showBottomBar = topLevels.any { tl -> current?.hasRoute(tl.route::class) == true }

    Scaffold(
        bottomBar = {
            if (showBottomBar) {
                NavigationBar {
                    topLevels.forEach { tl ->
                        val selected = current?.hierarchy?.any { it.hasRoute(tl.route::class) } == true
                        NavigationBarItem(
                            selected = selected,
                            label = { Text(tl.label) },
                            icon = { Icon(tl.icon, contentDescription = null) },
                            onClick = {
                                navController.navigate(tl.route) {
                                    popUpTo(navController.graph.findStartDestination().id) {
                                        saveState = true     // যে tab ছাড়ছি তার stack save
                                    }
                                    launchSingleTop = true   // একই tab-এ বারবার চাপলে duplicate না
                                    restoreState = true      // আগে save করা stack ফেরত
                                }
                            },
                        )
                    }
                }
            }
        },
    ) { padding ->
        StudyNavHost(navController, isLoggedIn, Modifier.padding(padding))
    }
}
```

```mermaid
flowchart TD
  A["নোট tab: NotesList → Detail(7)"] -->|খোঁজো tab চাপো| B["saveState: [NotesList, Detail(7)] save<br/>stack: NotesList → Search"]
  B -->|নোট tab চাপো| C["restoreState: আবার NotesList → Detail(7)"]
```

### Navigation option-এর সারাংশ

| Option | মানে |
|---|---|
| `popUpTo(X)` | X পর্যন্ত (X বাদে) সব pop করো, তারপর navigate |
| `popUpTo(X) { inclusive = true }` | X সহ pop |
| `popUpTo(X) { saveState = true }` | Pop করা entry-গুলোর state save |
| `launchSingleTop = true` | ওপরে একই destination থাকলে নতুন কপি না |
| `restoreState = true` | এই destination-এর আগে save করা state ফেরত |

### ধাপ ৪: Screen result ফেরত পাওয়া

```kotlin
composable<NotesList> { entry ->
    val savedId by entry.savedStateHandle.getStateFlow<Long?>("saved_note_id", null).collectAsStateWithLifecycle()
    LaunchedEffect(savedId) {
        if (savedId != null) {
            snackbar.showSnackbar("নোট সংরক্ষিত")
            entry.savedStateHandle["saved_note_id"] = null   // একবারই
        }
    }
    NotesRoute(...)
}
```

> অনেক ক্ষেত্রে result পাঠানোর দরকারই নেই: editor repository-তে save করে, list repository-র Flow থেকে নিজে আপডেট পায় (single source of truth)। Result শুধু UI-বার্তার জন্য।

### ধাপ ৫: Deep link ও input validation

Manifest-এ:

```xml
<activity android:name=".MainActivity" android:exported="true">
    <intent-filter android:autoVerify="true">
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="https" android:host="studynotes.example.com" android:pathPrefix="/note" />
    </intent-filter>
</activity>
```

`https://studynotes.example.com/note/42` → `NoteDetail(noteId = 42)`।

**Deep link = বাইরের অবিশ্বস্ত input।** যে কেউ যেকোনো URL দিয়ে তোমার app খুলতে পারে:

```kotlin
class NoteDetailViewModel(savedStateHandle: SavedStateHandle, repo: NoteRepository) : ViewModel() {
    private val noteId: Long? = runCatching { savedStateHandle.toRoute<NoteDetail>().noteId }
        .getOrNull()
        ?.takeIf { it > 0 }                       // validation

    val state: StateFlow<NoteDetailState> = if (noteId == null) {
        MutableStateFlow<NoteDetailState>(NoteDetailState.Missing)   // ভুল link → crash না, "পাওয়া যায়নি"
    } else {
        repo.observeNote(NoteId(noteId))
            .map { note -> note?.let(NoteDetailState::Found) ?: NoteDetailState.Missing }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NoteDetailState.Loading)
    }
}
```

নিয়ম:
- ID বৈধ কি না, user-এর **অনুমতি** আছে কি না (অন্যের note?) — repository/server যাচাই করবে
- Deep link দিয়ে কখনো সরাসরি **কাজ** (delete, পেমেন্ট) করো না — confirmation screen দেখাও
- Login দরকার হলে: আগে login, তারপর মূল destination (deep link ধরে রাখো)
- `https` App Link + `autoVerify` + `assetlinks.json` → অন্য app তোমার link দখল করতে পারে না; custom scheme (`studynotes://`) যেকোনো app দাবি করতে পারে

### ধাপ ৬: Notification থেকে navigation

```kotlin
val intent = Intent(Intent.ACTION_VIEW, "https://studynotes.example.com/note/$noteId".toUri(), context, MainActivity::class.java)
val pending = TaskStackBuilder.create(context).run {
    addNextIntentWithParentStack(intent)
    getPendingIntent(noteId.toInt(), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
}
```

Navigation deep link handle করলে synthetic back stack তৈরি হয় — notification থেকে Detail খুললে Back চাপলে NotesList-এ যায়, app থেকে বেরিয়ে যায় না।

Activity আগে থেকে খোলা থাকলে (`launchMode="singleTop"`) নতুন intent `onNewIntent`-এ আসে:

```kotlin
override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    navController.handleDeepLink(intent)
}
```

### ধাপ ৭: Back behavior

- **Back** (system gesture/বাটন): back stack-এর ওপরেরটা pop; root-এ থাকলে Activity শেষ
- **Up** (top bar-এর ←): app-এর hierarchy-তে এক ধাপ ওপরে — `navController.navigateUp()`
- নিজের আচরণ চাইলে `BackHandler(enabled = isDirty) { showDiscardDialog() }` (অধ্যায় ৯)
- Android 14+ এ **predictive back** animation — `android:enableOnBackInvokedCallback="true"` manifest-এ; Navigation Compose এটা support করে। পুরোনো `onBackPressed()` override deprecated।

### ধাপ ৮: Activity Result API (সংক্ষেপে — বিস্তারিত অধ্যায় ১৪, ১৯)

```kotlin
val pickImage = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
    if (uri != null) onImagePicked(uri)
}
Button(onClick = { pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
    Text("ছবি যোগ করো")
}
```

পুরোনো `startActivityForResult` deprecated — process death-এ result হারাত।

## 🧪 Navigation test

```kotlin
// androidTest; dependency: androidx.navigation:navigation-testing
class NavigationTest {
    @get:Rule val rule = createComposeRule()
    private lateinit var navController: TestNavHostController

    @Before fun setUp() {
        rule.setContent {
            navController = TestNavHostController(LocalContext.current).apply {
                navigatorProvider.addNavigator(ComposeNavigator())
            }
            StudyNavHost(navController, isLoggedIn = true)
        }
    }

    @Test fun startsAtNotesList() {
        assertTrue(navController.currentDestination?.hasRoute<NotesList>() == true)
    }

    @Test fun addButton_opensEditor() {
        rule.onNodeWithText("নতুন নোট").performClick()
        assertTrue(navController.currentDestination?.hasRoute<NoteEditor>() == true)
    }

    @Test fun invalidDeepLink_showsMissing() {
        rule.runOnUiThread { navController.navigate(NoteDetail(noteId = -5)) }
        rule.onNodeWithText("নোটটা আর নেই").assertIsDisplayed()
    }
}
```

## 🔍 Code walkthrough

- `startDestination = if (isLoggedIn) MainGraph else AuthGraph` — login অবস্থা অনুযায়ী শুরু। Login-এর পর `popUpTo(AuthGraph) { inclusive = true }` — auth graph পুরো মুছে যায়।
- Bottom bar-এ `hierarchy.any { hasRoute }` — Detail খোলা থাকলেও "নোট" tab selected দেখায়।
- `saveState`/`restoreState` জোড়া — tab বদলালে প্রতিটা tab-এর নিজস্ব stack ও scroll টিকে থাকে।
- Editor থেকে result `previousBackStackEntry.savedStateHandle`-এ — process death-এও টেকে।
- Detail ViewModel deep link-এর ID validate করে, ভুল হলে crash না করে Missing state।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| Route-এ পুরো object | `TransactionTooLargeException`, পুরোনো data | শুধু ID |
| Login-এর পর `popUpTo` নেই | Back চাপলে login screen | `popUpTo(AuthGraph) { inclusive = true }` |
| Bottom tab-এ `launchSingleTop` নেই | একই tab বারবার stack-এ | `launchSingleTop = true` |
| `saveState`/`restoreState` এর একটা | Tab-এর state হারায় | দুটো একসাথে |
| Composable-এর ভেতরে সরাসরি `navigate()` (event ছাড়া) | Infinite navigation loop | Event callback বা `LaunchedEffect` |
| `NavController` নিচের composable-এ পাঠানো | Preview/test কঠিন | Lambda (`onNoteClick`) পাঠাও |
| Deep link-এর input বিশ্বাস করা | Crash বা অন্যের data দেখা | Validate + server-side authorization |
| Custom scheme দিয়ে sensitive link | অন্য app hijack করতে পারে | Verified App Link (`https` + `autoVerify`) |

## 🏋️ অনুশীলন

1. **সহজ:** `Settings` screen-এ "About" destination যোগ করো এবং top bar-এ Up বাটন।
2. **মাঝারি:** Detail screen-এ "পরের নোট" বাটন যা `NoteDetail(nextId)`-এ যায় কিন্তু stack-এ জমে না (`popUpTo<NoteDetail> { inclusive = true }`)।
3. **মাঝারি:** `adb shell am start -a android.intent.action.VIEW -d "https://studynotes.example.com/note/3" com.example.studynotes` দিয়ে deep link test করো। তারপর `/note/abc` ও `/note/-1` দিয়ে — crash হয় না তো?
4. **কঠিন:** Logged out অবস্থায় deep link এলে login দেখাও, login-এর পর সেই note-এ নিয়ে যাও।
5. **কঠিন:** Bottom tab-এ tab state restore-এর জন্য UI test লেখো: Notes → Detail → Search tab → Notes tab → Detail এখনো দেখা যাচ্ছে।

```quiz
Login সফল হওয়ার পর Back চাপলে যেন login screen না আসে — কী করবে?
- `launchSingleTop = true`
+ Main graph-এ navigate করার সময় `popUpTo(AuthGraph) { inclusive = true }`
- `restoreState = true`
> popUpTo inclusive দিয়ে auth graph-এর সব entry back stack থেকে সরিয়ে দাও।
```

## ✅ Checkpoint

- [ ] Type-safe route দিয়ে NavHost ও nested graph বানাতে পারো
- [ ] Route-এ ID পাঠিয়ে ViewModel-এ `toRoute()` দিয়ে পড়তে পারো
- [ ] Bottom navigation-এ state save/restore সঠিকভাবে করতে পারো
- [ ] Deep link যোগ ও তার input validate করতে পারো
- [ ] Screen result ও Activity Result API ব্যবহার করতে পারো
- [ ] Navigation UI test লিখতে পারো

## 📚 Official references

- [Navigation with Compose](https://developer.android.com/develop/ui/compose/navigation)
- [Type safety in Kotlin DSL and Navigation Compose](https://developer.android.com/guide/navigation/design/type-safety)
- [Navigate to a destination / popUpTo](https://developer.android.com/guide/navigation/use-graph/navigate)
- [Nested graphs](https://developer.android.com/guide/navigation/design/nested-graphs)
- [Bottom navigation with multiple back stacks](https://developer.android.com/guide/navigation/backstack/multi-back-stacks)
- [Create a deep link](https://developer.android.com/guide/navigation/design/deep-link) · [Verify Android App Links](https://developer.android.com/training/app-links/verify-android-applinks)
- [Test navigation](https://developer.android.com/guide/navigation/testing)
- [Get a result from an activity](https://developer.android.com/training/basics/intents/result)
- [Predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture)
- [Navigation 3](https://developer.android.com/guide/navigation/navigation-3) · [Navigation releases](https://developer.android.com/jetpack/androidx/releases/navigation)
