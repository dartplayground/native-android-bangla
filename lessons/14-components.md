# অধ্যায় 14: Activity, Intent ও Android app components

## 🎯 শেখার লক্ষ্য

- চারটা app component — Activity, Service, BroadcastReceiver, ContentProvider — কী, কখন লাগে বুঝতে
- Activity lifecycle, saved state ও process death ব্যাখ্যা করতে
- Explicit/implicit Intent, action, data, MIME type, extras, intent filter ব্যবহার করতে
- Started/bound/foreground service ও তাদের platform restriction জানতে
- BroadcastReceiver static/dynamic registration ও দ্রুত handoff করতে
- ContentProvider-এর URI, MIME, permission ও IPC বুঝতে
- Manifest-এ `exported`, permission, URI grant দিয়ে component নিরাপদ রাখতে
- Compose থেকে system share, camera ও document picker খুলতে

## 📋 পূর্বশর্ত

- অধ্যায় ১ (manifest), ১০ (composition lifecycle), ১৩ (Activity Result API)

## 💡 মূল ধারণা

### চারটা component

```mermaid
flowchart TB
  SYS[Android System] --> A[Activity<br/>UI-সহ entry point]
  SYS --> S[Service<br/>UI ছাড়া কাজ]
  SYS --> R[BroadcastReceiver<br/>system/app event]
  SYS --> P[ContentProvider<br/>অন্য app-কে data]
  A -. Intent .-> A2[অন্য Activity/app]
```

প্রতিটা component **system-এর entry point** — system এদের যেকোনোটা দিয়ে তোমার process শুরু করতে পারে। তাই সবগুলো manifest-এ declare করতে হয় (dynamic receiver ছাড়া)।

## 1️⃣ Activity

### Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Created: onCreate
  Created --> Started: onStart (দেখা যাচ্ছে)
  Started --> Resumed: onResume (foreground, input পায়)
  Resumed --> Started: onPause (আংশিক ঢাকা / multi-window-এ focus হারানো)
  Started --> Created: onStop (দেখা যাচ্ছে না)
  Created --> Started: onRestart → onStart
  Created --> [*]: onDestroy
```

| Callback | কী করবে |
|---|---|
| `onCreate` | `setContent`, এককালীন setup |
| `onStart`/`onStop` | দেখা যায় এমন অবস্থার resource (UI update, location) |
| `onResume`/`onPause` | Foreground-exclusive (camera preview) — `onPause`-এ ভারী কাজ করো না |
| `onDestroy` | Finishing বা configuration change — নিশ্চিত চলবে **ধরে নিও না** (process kill-এ আসে না) |

Compose-এ সরাসরি override কমই লাগে — `LifecycleStartEffect`, `collectAsStateWithLifecycle` (অধ্যায় ১০, ১২)।

**Composition বনাম Activity lifecycle (মনে করো):** Home চাপলে Activity STOPPED কিন্তু composition জীবিত। Rotation-এ Activity ও composition দুটোই নতুন, ViewModel টিকে থাকে।

### Saved state ও process death

```mermaid
sequenceDiagram
  participant U as User
  participant A as Activity
  participant OS as Android
  U->>A: Home চাপল
  A->>A: onStop + onSaveInstanceState(bundle)
  Note over OS: memory কম — process kill (কোনো callback না!)
  U->>OS: Recents থেকে app ফেরত
  OS->>A: নতুন process, onCreate(savedInstanceState = bundle)
  A->>A: rememberSaveable / SavedStateHandle পুনরুদ্ধার
```

User-এর দৃষ্টিতে app "ফিরে এসেছে"; তুমি সঠিকভাবে save না করলে খালি form দেখবে। Test: `adb shell am kill com.example.studynotes` (app background-এ থাকা অবস্থায়)।

## 2️⃣ Intent

Intent হলো "একটা কাজের বার্তা"।

### Explicit — নির্দিষ্ট component

```kotlin
val intent = Intent(context, SettingsActivity::class.java).apply {
    putExtra("section", "backup")
}
context.startActivity(intent)
```

### Implicit — "যে পারে সে করো"

```kotlin
// ওয়েব পেজ খোলো
context.startActivity(Intent(Intent.ACTION_VIEW, "https://developer.android.com".toUri()))

// ফোন dialer
context.startActivity(Intent(Intent.ACTION_DIAL, "tel:01700000000".toUri()))

// ইমেইল
val email = Intent(Intent.ACTION_SENDTO, "mailto:".toUri()).apply {
    putExtra(Intent.EXTRA_EMAIL, arrayOf("teacher@example.com"))
    putExtra(Intent.EXTRA_SUBJECT, "প্রশ্ন")
}
```

| অংশ | উদাহরণ |
|---|---|
| **action** | `ACTION_VIEW`, `ACTION_SEND`, `ACTION_DIAL`, `ACTION_PICK` |
| **data** (URI) | `https://…`, `tel:…`, `content://…` |
| **type** (MIME) | `text/plain`, `image/*`, `application/pdf` |
| **category** | `BROWSABLE`, `LAUNCHER`, `DEFAULT` |
| **extras** | Key-value (`putExtra`) — ছোট data |
| **flags** | `FLAG_ACTIVITY_NEW_TASK`, `FLAG_GRANT_READ_URI_PERMISSION` |

কোনো app না থাকলে `ActivityNotFoundException` — ধরো:

```kotlin
try { context.startActivity(intent) } catch (e: ActivityNotFoundException) { showMessage("কোনো app পাওয়া যায়নি") }
```

Android 11+ এ **package visibility**: অন্য app আছে কি না query করতে (`resolveActivity`) manifest-এ `<queries>` লাগে। সরল উপায় — সরাসরি `startActivity` + exception ধরো।

### Intent filter — তোমার app কী গ্রহণ করে

```xml
<activity android:name=".ShareReceiverActivity" android:exported="true">
    <intent-filter>
        <action android:name="android.intent.action.SEND" />
        <category android:name="android.intent.category.DEFAULT" />
        <data android:mimeType="text/plain" />
    </intent-filter>
</activity>
```

এখন অন্য app থেকে লেখা share করলে "পড়াশোনা"-ও তালিকায় আসবে:

```kotlin
class ShareReceiverActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)
            ?.take(10_000)                          // বাইরের input — সীমা দাও
            ?.takeIf { it.isNotBlank() }
        setContent { StudyNotesTheme { QuickNoteScreen(initialBody = text.orEmpty(), onDone = ::finish) } }
    }
}
```

## 3️⃣ Service

UI ছাড়া কাজ। কিন্তু **Service নিজে থ্রেড না** — main thread-এ চলে; ভেতরে coroutine লাগে।

| ধরন | কী | উদাহরণ |
|---|---|---|
| **Started** | `startService()` — কাজ শেষে `stopSelf()` | (আধুনিক app-এ প্রায় সবসময় WorkManager দিয়ে প্রতিস্থাপিত) |
| **Foreground** | User-এর কাছে দৃশ্যমান notification সহ চলমান কাজ | Music playback, চলমান navigation, workout tracking |
| **Bound** | অন্য component `bindService()` করে API ডাকে | Media session, IPC |

**Platform restriction (API level অনুযায়ী):**

- Android 8 (API 26)+: Background app থেকে `startService()` → `IllegalStateException`। Background কাজ = WorkManager।
- Android 12 (API 31)+: Background থেকে foreground service শুরু করা প্রায় নিষিদ্ধ (কিছু ব্যতিক্রম)।
- Android 14 (API 34)+: প্রতিটা foreground service-এ **`foregroundServiceType`** declare করতে হয় (`mediaPlayback`, `location`, `dataSync`, `camera`...) ও সংশ্লিষ্ট permission। ভুল type-এ Play Store review-ও আটকায়।
- Android 15+: কিছু type-এ (যেমন `dataSync`) দৈনিক সময়সীমা।

```xml
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />
<service
    android:name=".audio.StudyAudioService"
    android:exported="false"
    android:foregroundServiceType="mediaPlayback" />
```

```kotlin
class StudyAudioService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("পাঠ শোনা হচ্ছে")
            .setSmallIcon(R.drawable.ic_notification)
            .build()
        ServiceCompat.startForeground(this, NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        scope.launch { playLesson(); stopSelf() }
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null
    override fun onDestroy() { scope.cancel(); super.onDestroy() }
}
```

> Media playback-এর জন্য বাস্তবে **Media3 `MediaSessionService`** ব্যবহার করো — notification, lock screen control সব দেয়।

## 4️⃣ BroadcastReceiver

System বা app event শোনা: battery কম, ভাষা বদল, boot শেষ, airplane mode।

**Static (manifest)** — app চালু না থাকলেও পায়, কিন্তু Android 8+ এ বেশিরভাগ implicit broadcast static receiver-এ আসে **না** (ব্যতিক্রম: `BOOT_COMPLETED`, `LOCALE_CHANGED` ইত্যাদি)।

```xml
<receiver android:name=".BootReceiver" android:exported="false">
    <intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /></intent-filter>
</receiver>
```

```kotlin
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        // onReceive main thread-এ, ~10 সেকেন্ডের মধ্যে শেষ করতে হবে → দ্রুত handoff
        SyncScheduler.schedulePeriodic(context)     // WorkManager-এ পাঠিয়ে দাও
    }
}
```

**Dynamic (code-এ)** — শুধু যতক্ষণ register থাকে:

```kotlin
@Composable
fun rememberIsPowerSaveMode(): Boolean {
    val context = LocalContext.current
    val pm = remember { context.getSystemService(PowerManager::class.java) }
    var saver by remember { mutableStateOf(pm.isPowerSaveMode) }
    DisposableEffect(context) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) { saver = pm.isPowerSaveMode }
        }
        ContextCompat.registerReceiver(
            context, receiver,
            IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED,     // Android 14+ এ export flag বাধ্যতামূলক
        )
        onDispose { context.unregisterReceiver(receiver) }
    }
    return saver
}
```

নিয়ম: `onReceive`-এ লম্বা কাজ না। একটু async দরকার হলে `goAsync()`; বেশি হলে WorkManager।

## 5️⃣ ContentProvider

অন্য app-এর সাথে structured data বা file শেয়ার করার standard interface। Address: **content URI** — `content://authority/path/id`।

তোমার নিজের ContentProvider **লেখা খুব কম লাগে**। সাধারণত লাগে:

| প্রয়োজন | সমাধান |
|---|---|
| অন্য app-কে নিজের file দেখানো (share, camera output) | `FileProvider` (ready-made ContentProvider) — অধ্যায় ১৯, ২২ |
| System data পড়া (contacts, media) | System-এর provider-এ query (`ContentResolver`) |
| Search suggestion, widget-কে data | তখন নিজের provider ভাবো |
| নিজের app-এর ভেতরে data | **Room** — provider না |

পড়া:

```kotlin
context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
    ?.use { c -> if (c.moveToFirst()) println(c.getString(0)) }
```

Provider অন্য process-এ চলে → প্রতিটা call **IPC** (binder) — ধীর হতে পারে, তাই background dispatcher-এ।

## 🔐 Manifest security

| বিষয় | নিয়ম |
|---|---|
| `android:exported` | Intent filter থাকলে declare বাধ্যতামূলক (API 31+)। বাইরের app-এর দরকার না হলে **`false`** |
| Custom permission | Exported component রক্ষা: `android:permission="com.example.studynotes.permission.SYNC"` + `protectionLevel="signature"` (শুধু তোমার signature-এর app) |
| URI grant | পুরো provider export না করে নির্দিষ্ট URI-তে সাময়িক অনুমতি: `Intent.FLAG_GRANT_READ_URI_PERMISSION` |
| `PendingIntent` | `FLAG_IMMUTABLE` (API 31+ এ mutability flag বাধ্যতামূলক) |
| Incoming Intent | Extras অবিশ্বস্ত — type, আকার, মান যাচাই করো |
| Intent redirection | বাইরের Intent-এর ভেতরের Intent সরাসরি `startActivity` কোরো না |

## ❓ কেন জানতে হবে

- Compose সব UI নিলেও app system-এর সাথে কথা বলে এই component দিয়ে
- ভুল `exported` বা mutable PendingIntent = নিরাপত্তা ছিদ্র, Play Store rejection
- Background restriction না জানলে app নতুন Android-এ crash করে

## ⚖️ কখন কোনটা

| প্রয়োজন | ব্যবহার | এড়াও |
|---|---|---|
| নতুন screen | Navigation destination | নতুন Activity |
| অন্য app-এর কাজ (share, camera, browser) | Implicit Intent / Activity Result | নিজে বানানো |
| User-দৃশ্যমান চলমান কাজ (playback) | Foreground service (সঠিক type) | Background service |
| Deferrable, নিশ্চিত হতে হবে (sync, upload) | WorkManager | Service |
| System event শোনা, app চালু থাকাকালীন | Dynamic receiver / callback API | Static receiver |
| File share | FileProvider | `file://` URI (API 24+ এ `FileUriExposedException`) |

## 🛠️ ধাপে ধাপে উদাহরণ: Compose থেকে system কাজ

```kotlin
@Composable
fun NoteActions(note: Note, onImageCaptured: (Uri) -> Unit, onPdfPicked: (Uri) -> Unit) {
    val context = LocalContext.current

    // ১. Share — system Sharesheet
    fun shareNote() {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, note.title)
            putExtra(Intent.EXTRA_TEXT, "${note.title}\n\n${note.body}")
        }
        context.startActivity(Intent.createChooser(send, "নোট শেয়ার করো"))
    }

    // ২. Camera — system camera app দিয়ে ছবি (output URI আমরা দিই)
    var pendingPhotoUri by rememberSaveable { mutableStateOf<Uri?>(null) }
    val takePicture = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        val uri = pendingPhotoUri
        if (success && uri != null) onImageCaptured(uri)
        pendingPhotoUri = null
    }

    // ৩. Document picker — Storage Access Framework, permission লাগে না
    val openPdf = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let(onPdfPicked)                     // user cancel করলে null
    }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        IconButton(onClick = ::shareNote) { Icon(Icons.Default.Share, "শেয়ার") }
        IconButton(onClick = {
            val uri = createImageUri(context)     // FileProvider URI — অধ্যায় ২২
            pendingPhotoUri = uri
            takePicture.launch(uri)
        }) { Icon(Icons.Default.PhotoCamera, "ছবি তোলো") }
        IconButton(onClick = { openPdf.launch(arrayOf("application/pdf")) }) {
            Icon(Icons.Default.AttachFile, "PDF যোগ করো")
        }
    }
}

fun createImageUri(context: Context): Uri {
    val dir = File(context.cacheDir, "camera").apply { mkdirs() }
    val file = File(dir, "note_${System.currentTimeMillis()}.jpg")
    return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
}
```

```xml
<!-- AndroidManifest.xml -->
<provider
    android:name="androidx.core.content.FileProvider"
    android:authorities="${applicationId}.fileprovider"
    android:exported="false"
    android:grantUriPermissions="true">
    <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />
</provider>
```

```xml
<!-- res/xml/file_paths.xml -->
<paths>
    <cache-path name="camera" path="camera/" />
</paths>
```

## 🔍 Code walkthrough

- `Intent.createChooser` — সবসময় Sharesheet দেখায় (default app মনে রাখে না)।
- `TakePicture` system camera app খোলে → **CAMERA permission লাগে না** (তুমি camera ব্যবহার করছ না, অন্য app করছে)।
- `pendingPhotoUri` `rememberSaveable`-এ — camera app খোলা থাকাকালীন আমাদের process মারা গেলেও URI মনে থাকে। Activity Result API process death-এর পর result ঠিকই পৌঁছে দেয়।
- `OpenDocument` — user নিজে file বাছেন, তাই storage permission লাগে না; শুধু সেই file-এ অনুমতি।
- FileProvider `exported="false"` + `grantUriPermissions="true"` — পুরো provider বন্ধ, কিন্তু নির্দিষ্ট URI সাময়িক দেওয়া যায়।

## 🐞 Common mistakes

| ভুল | লক্ষণ | সমাধান |
|---|---|---|
| `onDestroy`-এ data save | Process kill-এ save হয় না | চলতি অবস্থায় save / `onStop` / SavedState |
| Implicit intent-এ exception না ধরা | Emulator-এ app নেই → crash | `try/catch ActivityNotFoundException` |
| Background থেকে `startService` | API 26+ এ crash | WorkManager |
| `foregroundServiceType` নেই | API 34+ এ crash | Manifest + `startForeground` এ type |
| `onReceive`-এ network call | ANR, অসম্পূর্ণ কাজ | WorkManager-এ handoff |
| Dynamic receiver unregister না করা | Leak, "Receiver not registered" crash | `DisposableEffect` + `onDispose` |
| সব component `exported="true"` | অন্য app তোমার কাজ চালাতে পারে | প্রয়োজনে তবেই, permission সহ |
| `file://` URI শেয়ার | `FileUriExposedException` | FileProvider |
| `FLAG_MUTABLE` অপ্রয়োজনে | PendingIntent hijack ঝুঁকি | `FLAG_IMMUTABLE` |

## 🏋️ অনুশীলন

1. **সহজ:** Note detail-এ "শেয়ার" বাটন লাগাও। WhatsApp/Gmail-এ শেয়ার করে দেখো।
2. **মাঝারি:** `ShareReceiverActivity` বানাও — অন্য app থেকে text শেয়ার করলে নতুন note-এর draft খোলে। 10,000 অক্ষরের বেশি text দিয়ে test করো।
3. **মাঝারি:** Activity lifecycle callback-গুলোতে log দাও এবং `LifecycleLogger` (অধ্যায় ১০) পাশাপাশি — Home, rotation, multi-window-এ ক্রম তুলনা করো।
4. **কঠিন:** Form-এ লিখে Home চাপো, তারপর `adb shell am kill com.example.studynotes`, আবার Recents থেকে খোলো। লেখা ফিরল? না ফিরলে `rememberSaveable`/`SavedStateHandle` দিয়ে ঠিক করো।
5. **কঠিন:** তোমার manifest-এর প্রতিটা component-এর `exported` মান কেন — এক লাইনে যুক্তি লেখো।

```quiz
System camera app দিয়ে ছবি তুলতে (`ActivityResultContracts.TakePicture`) CAMERA permission লাগে?
- হ্যাঁ, সবসময়
+ না — কারণ camera হার্ডওয়্যার অন্য app ব্যবহার করছে
- শুধু Android 14+ এ
> নিজে CameraX দিয়ে camera চালালে permission লাগে। Intent দিয়ে system camera app-কে কাজ দিলে লাগে না (তবে manifest-এ CAMERA declare থাকলে runtime-এ দিতে হয়)।
```

## ✅ Checkpoint

- [ ] চারটা component-এর কাজ ও উদাহরণ বলতে পারো
- [ ] Activity lifecycle ও process death আঁকতে ও test করতে পারো
- [ ] Explicit/implicit Intent ও intent filter লিখতে পারো
- [ ] কোন কাজ Service, কোনটা WorkManager — বাছতে পারো
- [ ] Manifest component নিরাপদ রাখার নিয়ম জানো
- [ ] Compose থেকে share, camera, document picker খুলতে পারো

> পুরনো XML layout, RecyclerView আর Fragment-এর জগৎ (আর Compose-এর সাথে জোড়া) পরের অধ্যায় [14.1](#14.1-views-fragments)-এ।

## 📚 Official references

- [Application fundamentals](https://developer.android.com/guide/components/fundamentals)
- [The activity lifecycle](https://developer.android.com/guide/components/activities/activity-lifecycle)
- [Save UI states](https://developer.android.com/topic/libraries/architecture/saving-states)
- [Intents and intent filters](https://developer.android.com/guide/components/intents-filters)
- [Services overview](https://developer.android.com/develop/background-work/services) · [Foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types)
- [Broadcasts overview](https://developer.android.com/develop/background-work/background-tasks/broadcasts)
- [Content providers](https://developer.android.com/guide/topics/providers/content-providers)
- [Package visibility](https://developer.android.com/training/package-visibility)
- [App security best practices](https://developer.android.com/privacy-and-security/security-tips)
- [Sending simple data to other apps](https://developer.android.com/training/sharing/send)
