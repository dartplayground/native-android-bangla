# অধ্যায় 6: প্রথম Compose screen

## 🎯 শেখার লক্ষ্য

- Declarative UI কী, imperative UI থেকে কীভাবে আলাদা — বুঝতে
- `@Composable` function, `setContent`, `@Preview` ব্যবহার করতে
- `Text`, `Image`, `Icon`, `Button` দিয়ে UI বানাতে, callback দিয়ে click handle করতে
- Composable-এর ভেতরে side effect কেন চালানো যাবে না — বুঝতে
- একটা সম্পূর্ণ profile/welcome screen বানাতে

## 📋 পূর্বশর্ত

- অধ্যায় ১ (project চলে), অধ্যায় ২ (lambda, default argument)

## 💡 মূল ধারণা

### Imperative বনাম declarative

পুরোনো View system (XML) ছিল **imperative** — তুমি UI object বানিয়ে পরে নির্দেশ দিতে "এটা বদলাও":

```kotlin
// পুরোনো View — legacy
val textView = findViewById<TextView>(R.id.count)
button.setOnClickListener {
    count++
    textView.text = "গণনা: $count"   // হাতে UI আপডেট — ভুলে গেলে UI ভুল
}
```

Compose **declarative** — তুমি শুধু বলো "এই state-এ UI দেখতে এমন"। State বদলালে Compose নিজে function আবার চালিয়ে UI মিলিয়ে নেয়:

```kotlin
@Composable
fun Counter(count: Int, onIncrement: () -> Unit) {
    Button(onClick = onIncrement) {
        Text("গণনা: $count")
    }
}
```

**UI = f(state)** — UI হলো state-এর একটা function।

### `@Composable` function

- নাম বড় হাতের অক্ষরে (PascalCase), কারণ এটা একটা UI "জিনিস" বর্ণনা করে
- কিছু ফেরত দেয় না (`Unit`) — UI **emit** করে
- কেবল অন্য composable-এর ভেতর থেকে ডাকা যায়
- **যেকোনো ক্রমে, যতবার খুশি, বা না-ও চলতে পারে** — Compose ঠিক করে কখন আবার চালাবে (recomposition, অধ্যায় ৮)

### Composition tree

```mermaid
flowchart TD
  A[setContent] --> T[StudyNotesTheme]
  T --> S[Scaffold]
  S --> P[ProfileScreen]
  P --> I[Image: avatar]
  P --> N[Text: নাম]
  P --> B[Button: শুরু করো]
  B --> BT[Text]
```

Compose প্রথমবার পুরো tree চালায় (**initial composition**)। পরে state বদলালে শুধু প্রভাবিত অংশ আবার চালায়।

### মৌলিক composable

```kotlin
Text(
    text = "স্বাগতম",
    style = MaterialTheme.typography.headlineMedium,
    color = MaterialTheme.colorScheme.primary,
    maxLines = 1,
    overflow = TextOverflow.Ellipsis,
)

Image(
    painter = painterResource(R.drawable.avatar),
    contentDescription = "প্রোফাইল ছবি",   // screen reader পড়বে
)

Icon(
    imageVector = Icons.Default.Favorite,
    contentDescription = null,                // সাজসজ্জা মাত্র হলে null
)

Button(onClick = { /* click */ }) { Text("শুরু করো") }
OutlinedButton(onClick = {}) { Text("পরে") }
TextButton(onClick = {}) { Text("বাদ দাও") }
IconButton(onClick = {}) { Icon(Icons.Default.Settings, contentDescription = "সেটিংস") }
```

> `contentDescription` accessibility-র জন্য। অর্থবহ ছবি/বাটনে লেখো; শুধু সাজসজ্জায় `null` দাও।

### Callback — event ওপরে পাঠানো

Composable নিজে সিদ্ধান্ত নেয় না "click হলে কী হবে" — caller-কে lambda দিয়ে জানায়:

```kotlin
@Composable
fun StartButton(onStart: () -> Unit) {
    Button(onClick = onStart) { Text("পড়া শুরু") }
}
```

এভাবে একই বাটন বিভিন্ন জায়গায় ভিন্ন কাজে ব্যবহার করা যায়, আর preview/test-এ `{}` দিলেই চলে।

### Side effect কেন composable-এ না

Side effect = composable-এর বাইরের দুনিয়া বদলানো: network call, database write, log পাঠানো, global var বদলানো।

```kotlin
@Composable
fun BadScreen(analytics: Analytics) {
    analytics.log("screen_open")   // ❌ প্রতিটা recomposition-এ চলবে — হয়তো সেকেন্ডে ৬০ বার!
    Text("হ্যালো")
}
```

কারণ:

1. Composable **বারবার** চলতে পারে (প্রতি animation frame-ও)
2. Compose কোনো composition **বাতিল** করে দিতে পারে — তখন তোমার side effect ঘটে গেছে কিন্তু UI দেখা যায়নি
3. ভবিষ্যতে composable **parallel** থ্রেডে চলতে পারে

সঠিক জায়গা: click callback-এর ভেতরে, ViewModel-এ, অথবা effect API (`LaunchedEffect`, অধ্যায় ১০)।

## ❓ কেন Compose

- কম code: XML + Kotlin + `findViewById` লাগে না
- State ও UI কখনো অমিল হয় না — UI সবসময় state থেকে হিসাব হয়
- Preview, reusable component, Kotlin-এর সব শক্তি (if, loop, function) UI-তে
- Android-এর নতুন সব UI API Compose-first

## ⚖️ কখন Compose / কখন View

| পরিস্থিতি | সিদ্ধান্ত |
|---|---|
| নতুন app বা নতুন screen | Compose |
| পুরোনো View app | ধীরে ধীরে — `ComposeView` দিয়ে View-এর ভেতর Compose |
| Compose-এ এখনো নেই এমন View (যেমন কিছু MapView/WebView) | `AndroidView { }` দিয়ে Compose-এর ভেতর View |
| Home screen widget | Jetpack Glance (Compose-এর মতো API) |

## 🛠️ ধাপে ধাপে উদাহরণ: StudyNotes welcome screen

### ধাপ ১: একটা ছবি যোগ করা

`res/drawable`-এ right-click → **New → Vector Asset** → একটা icon বেছে নাম দাও `ic_student`।

### ধাপ ২: Strings

```xml
<!-- res/values/strings.xml -->
<resources>
    <string name="app_name">পড়াশোনা</string>
    <string name="welcome_title">স্বাগতম, %1$s!</string>
    <string name="streak">%1$d দিনের streak 🔥</string>
    <string name="start_study">আজকের পড়া শুরু করো</string>
    <string name="later">পরে</string>
    <string name="profile_photo">প্রোফাইল ছবি</string>
</resources>
```

### ধাপ ৩: Screen

```kotlin
// ফাইল: ui/welcome/WelcomeScreen.kt
package com.example.studynotes.ui.welcome

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.studynotes.R

data class Profile(val name: String, val streakDays: Int, val goal: String)

@Composable
fun WelcomeScreen(
    profile: Profile,
    onStartClick: () -> Unit,
    onLaterClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Image(
            painter = painterResource(R.drawable.ic_student),
            contentDescription = stringResource(R.string.profile_photo),
            modifier = Modifier.size(96.dp).clip(CircleShape),
        )
        Spacer(Modifier.height(16.dp))
        Text(
            text = stringResource(R.string.welcome_title, profile.name),
            style = MaterialTheme.typography.headlineSmall,
            textAlign = TextAlign.Center,
        )
        if (profile.streakDays > 0) {           // সাধারণ Kotlin if — UI-তে condition
            Text(
                text = stringResource(R.string.streak, profile.streakDays),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.primary,
            )
        }
        Spacer(Modifier.height(8.dp))
        Text(
            text = profile.goal,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(32.dp))
        Button(onClick = onStartClick, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.start_study))
        }
        TextButton(onClick = onLaterClick) {
            Text(stringResource(R.string.later))
        }
    }
}

@Preview(name = "Streak সহ", showBackground = true)
@Composable
private fun WelcomeWithStreakPreview() {
    MaterialTheme {
        WelcomeScreen(
            profile = Profile("রিনা", streakDays = 7, goal = "আজ ৪৫ মিনিট Kotlin"),
            onStartClick = {},
            onLaterClick = {},
        )
    }
}

@Preview(name = "নতুন user", showBackground = true, locale = "bn")
@Composable
private fun WelcomeNewUserPreview() {
    MaterialTheme {
        WelcomeScreen(Profile("করিম", 0, "প্রথম দিন!"), {}, {})
    }
}
```

### ধাপ ৪: Activity-তে লাগানো

```kotlin
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                Scaffold { padding ->
                    WelcomeScreen(
                        profile = Profile("রিনা", 7, "আজ ৪৫ মিনিট Kotlin"),
                        onStartClick = { Log.d("StudyNotes", "start clicked") }, // ✅ side effect callback-এ
                        onLaterClick = { finish() },
                        modifier = Modifier.padding(padding),
                    )
                }
            }
        }
    }
}
```

## 🔍 Code walkthrough

- **Parameter-এর ক্রম** (Compose convention): প্রথমে data (`profile`), তারপর event (`onStartClick`), তারপর `modifier: Modifier = Modifier`, শেষে optional জিনিস। প্রতিটা public composable-এ একটা `modifier` parameter রাখো এবং **root element-এ** লাগাও।
- `WelcomeScreen` জানে না click হলে কী হবে — শুধু জানায়। এজন্যই preview-তে `{}` দিয়ে চালানো গেল।
- `if (profile.streakDays > 0)` — Compose-এ condition সাধারণ Kotlin। শর্ত মিথ্যা হলে ওই `Text` composition-এ থাকেই না।
- `stringResource(...)` — অনুবাদ ও locale-অনুযায়ী string। Hard-coded বাংলা লেখার চেয়ে ভালো।
- দুটো `@Preview` — একাধিক অবস্থা পাশাপাশি দেখা যায়।

## 🐞 Common mistakes

| ভুল | সমস্যা | সমাধান |
|---|---|---|
| Composable-এ network/DB/log call | বারবার চলে, duplicate | Callback, ViewModel, বা `LaunchedEffect` |
| Composable-এর ভেতর `var count = 0` | প্রতি recomposition-এ রিসেট, UI আপডেট হয় না | State (অধ্যায় ৮) |
| `modifier` parameter নেই | Caller padding/size দিতে পারে না | `modifier: Modifier = Modifier` |
| `modifier` ভেতরের child-এ লাগানো | Caller-এর size ভুল জায়গায় | Root-এ লাগাও |
| সব বাটনে `contentDescription = null` | TalkBack বলে "unlabeled button" | অর্থবহ লেবেল দাও |
| Preview-তে ViewModel পাঠানো | Preview crash | Screen-কে state + lambda নেওয়ার মতো বানাও |
| Hard-coded string | অনুবাদ অসম্ভব | `strings.xml` |

## 🏋️ অনুশীলন

1. **সহজ:** তৃতীয় একটা `@Preview` যোগ করো `uiMode = Configuration.UI_MODE_NIGHT_YES` দিয়ে। *প্রত্যাশিত:* dark theme-এ screen (theme setup অধ্যায় ৭-এ সম্পূর্ণ হবে)।
2. **মাঝারি:** `Profile`-এ `badges: List<String>` যোগ করো এবং প্রতিটা badge একটা `AssistChip` দিয়ে দেখাও (`for (b in profile.badges)` লুপ composable-এর ভেতরে)।
3. **মাঝারি:** "পরে" চাপলে একটা `onLaterClick` এর বদলে `onDismiss(reason: String)` বানাও, এবং caller Logcat-এ কারণ লিখুক।
4. **কঠিন:** একটা `BadCounter` বানাও যেখানে composable-এর ভেতরে `var count = 0` এবং বাটনে `count++`। চালিয়ে দেখো কেন সংখ্যা বাড়ে না। Logcat-এ composable-এর শুরুতে log দিয়ে দেখো কতবার চলে। (উত্তর অধ্যায় ৮-এ।)

```quiz
Composable function-এর ভেতরে সরাসরি `analytics.log()` ডাকা কেন ভুল?
- Composable-এ Kotlin code লেখা যায় না
+ Composable যেকোনো সংখ্যকবার চলতে বা বাতিল হতে পারে, তাই side effect অনিয়ন্ত্রিতভাবে ঘটে
- analytics কেবল Activity-তে কাজ করে
> Side effect-এর জায়গা হলো event callback, ViewModel, অথবা LaunchedEffect-এর মতো effect API।
```

## ✅ Checkpoint

- [ ] UI = f(state) — উদাহরণ দিয়ে বোঝাতে পারো
- [ ] `Text`, `Image`, `Button`, `Icon` ব্যবহার করে screen বানাতে পারো
- [ ] Data + callback + modifier নেওয়া reusable composable লিখতে পারো
- [ ] একাধিক `@Preview` দিয়ে বিভিন্ন অবস্থা দেখতে পারো
- [ ] কোন code composable-এ লেখা যাবে না — বলতে পারো

## 📚 Official references

- [Thinking in Compose](https://developer.android.com/develop/ui/compose/mental-model)
- [Compose quick tutorial](https://developer.android.com/develop/ui/compose/tutorial)
- [Text in Compose](https://developer.android.com/develop/ui/compose/text)
- [Images in Compose](https://developer.android.com/develop/ui/compose/graphics/images/loading)
- [Preview your UI](https://developer.android.com/develop/ui/compose/tooling/previews)
- [API guidelines for Jetpack Compose](https://github.com/androidx/androidx/blob/androidx-main/compose/docs/compose-api-guidelines.md)
- [Interop: Compose and Views](https://developer.android.com/develop/ui/compose/migrate/interoperability-apis)
