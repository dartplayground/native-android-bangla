# অধ্যায় 19: DataStore, SharedPreferences ও filesystem

## 🎯 শেখার লক্ষ্য

- SharedPreferences-এর synchronous/legacy সীমাবদ্ধতা বুঝতে
- Preferences DataStore ও Proto DataStore ব্যবহার করতে
- SharedPreferences → DataStore idempotent migration করতে
- Room বনাম DataStore — কোন data কোথায়, সিদ্ধান্ত নিতে
- Internal files, cache, app-specific external storage ব্যবহার করতে
- Storage Access Framework (SAF) দিয়ে document open/create এবং URI permission রাখতে
- MediaStore, FileProvider, content URI, backup ও sensitive file lifecycle বুঝতে
- Export/import বানাতে, canceled picker ও permission হারানো সামলাতে

## 📋 পূর্বশর্ত

- অধ্যায় ১২ (Flow), ১৪ (Intent, FileProvider), ১৭ (Room)
- Dependency: `androidx.datastore:datastore-preferences` (বা `datastore` + protobuf/serialization)। [DataStore releases](https://developer.android.com/jetpack/androidx/releases/datastore) যাচাই করো।

## 💡 মূল ধারণা

### SharedPreferences — কেন legacy

```kotlin
val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
val dark = prefs.getBoolean("dark", false)          // ⚠️ প্রথম পড়ায় পুরো XML file disk থেকে — main thread block হতে পারে
prefs.edit().putBoolean("dark", true).apply()       // async, কিন্তু error জানায় না
prefs.edit().putBoolean("dark", true).commit()      // synchronous — main-এ ANR ঝুঁকি
```

সমস্যা:
- প্রথম লোড synchronous — main thread-এ jank/ANR
- `apply()` পরে `onStop`-এ অপেক্ষা করায় — ANR-এর পরিচিত কারণ
- Error handling নেই, transaction নেই, type safety নেই
- পরিবর্তন শুনতে listener — Flow নয়

### DataStore

| | Preferences DataStore | Proto DataStore |
|---|---|---|
| গঠন | Key-value (SharedPreferences-এর মতো) | Typed object (schema সহ) |
| Type safety | Key-তে type, কিন্তু schema নেই | সম্পূর্ণ |
| Setup | সহজ | Serializer লিখতে হয় |
| কখন | কয়েকটা সরল setting | জটিল/nested setting, migration নিয়ন্ত্রণ |

দুটোই: **coroutine + Flow**, atomic transaction (`updateData`/`edit`), error `IOException` হিসেবে, main-safe।

```kotlin
// একটা file-এর জন্য একটাই instance — top-level property delegate
val Context.settingsDataStore: DataStore<Preferences> by preferencesDataStore(name = "settings")
```

> ⚠️ একই file-এর জন্য দুটো DataStore instance বানালে crash/data corrupt। Delegate একবার top-level-এ, Hilt-এ `@Singleton` হিসেবে দাও।

### Room বনাম DataStore

| প্রশ্ন | Room | DataStore |
|---|---|---|
| অনেক record? | ✅ | ❌ (পুরো file প্রতিবার লেখা হয়) |
| Query/filter/relation? | ✅ | ❌ |
| Partial update? | ✅ | ❌ (পুরো object) |
| কয়েকটা setting, flag, last sync time? | অতিরিক্ত | ✅ |
| Referential integrity? | ✅ | ❌ |

সাধারণ নিয়ম: **settings ও ছোট state → DataStore; user data → Room।**

## 🛠️ উদাহরণ ১: Preferences DataStore

```kotlin
// ফাইল: data/settings/SettingsRepository.kt
enum class ThemeMode { SYSTEM, LIGHT, DARK }

data class UserSettings(
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val dailyGoalMinutes: Int = 30,
    val syncOnWifiOnly: Boolean = false,
    val lastSyncedAt: Long? = null,
)

class SettingsRepository @Inject constructor(private val dataStore: DataStore<Preferences>) {

    private object Keys {
        val THEME = stringPreferencesKey("theme_mode")
        val GOAL = intPreferencesKey("daily_goal_minutes")
        val WIFI_ONLY = booleanPreferencesKey("sync_wifi_only")
        val LAST_SYNC = longPreferencesKey("last_synced_at")
    }

    val settings: Flow<UserSettings> = dataStore.data
        .catch { e ->
            if (e is IOException) emit(emptyPreferences())       // file পড়তে না পারলে default
            else throw e
        }
        .map { p ->
            UserSettings(
                themeMode = p[Keys.THEME]?.let { runCatching { ThemeMode.valueOf(it) }.getOrNull() } ?: ThemeMode.SYSTEM,
                dailyGoalMinutes = (p[Keys.GOAL] ?: 30).coerceIn(5, 600),
                syncOnWifiOnly = p[Keys.WIFI_ONLY] ?: false,
                lastSyncedAt = p[Keys.LAST_SYNC],
            )
        }
        .distinctUntilChanged()

    suspend fun setTheme(mode: ThemeMode) = dataStore.edit { it[Keys.THEME] = mode.name }

    suspend fun setDailyGoal(minutes: Int) = dataStore.edit { it[Keys.GOAL] = minutes.coerceIn(5, 600) }

    suspend fun toggleWifiOnly() = dataStore.edit { p -> p[Keys.WIFI_ONLY] = !(p[Keys.WIFI_ONLY] ?: false) }  // atomic read-modify-write

    suspend fun markSynced(at: Long) = dataStore.edit { it[Keys.LAST_SYNC] = at }
}
```

Hilt:

```kotlin
@Module @InstallIn(SingletonComponent::class)
object DataStoreModule {
    @Provides @Singleton
    fun provideSettingsDataStore(@ApplicationContext context: Context): DataStore<Preferences> =
        PreferenceDataStoreFactory.create(
            corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() },
            migrations = listOf(SharedPreferencesMigration(context, "settings_legacy")),
            scope = CoroutineScope(Dispatchers.IO + SupervisorJob()),
            produceFile = { context.preferencesDataStoreFile("settings") },
        )
}
```

Theme UI-তে:

```kotlin
val settings by settingsRepo.settings.collectAsStateWithLifecycle(initialValue = UserSettings())
val dark = when (settings.themeMode) {
    ThemeMode.SYSTEM -> isSystemInDarkTheme()
    ThemeMode.LIGHT -> false
    ThemeMode.DARK -> true
}
StudyNotesTheme(darkTheme = dark) { ... }
```

## 🛠️ উদাহরণ ২: Proto DataStore (Kotlin Serialization দিয়ে)

Protobuf-এর বদলে JSON serializer দিয়েও "typed DataStore" বানানো যায়:

```kotlin
@Serializable
data class StudyPrefs(
    val subjectsOrder: List<Long> = emptyList(),
    val reminder: Reminder? = null,
    val schemaVersion: Int = 1,
)
@Serializable data class Reminder(val hour: Int, val minute: Int, val days: Set<Int>)

object StudyPrefsSerializer : Serializer<StudyPrefs> {
    override val defaultValue = StudyPrefs()
    override suspend fun readFrom(input: InputStream): StudyPrefs =
        try { Json.decodeFromString(input.readBytes().decodeToString()) }
        catch (e: SerializationException) { throw CorruptionException("ভাঙা prefs", e) }
    override suspend fun writeTo(t: StudyPrefs, output: OutputStream) =
        output.write(Json.encodeToString(t).encodeToByteArray())
}

val Context.studyPrefs: DataStore<StudyPrefs> by dataStore("study_prefs.json", StudyPrefsSerializer)

suspend fun setReminder(r: Reminder?) = context.studyPrefs.updateData { it.copy(reminder = r) }
```

`updateData { }` — atomic; ভেতরের lambda বর্তমান মান পায়, নতুন মান ফেরত দেয়।

## 🔄 SharedPreferences → DataStore migration

`SharedPreferencesMigration` ready-made, এবং **idempotent**: একবার সফল হলে পুরোনো key মুছে দেয়, পরের বার কিছু করে না।

নিজের নিয়মে migration (যেমন key-র নাম ও type বদল):

```kotlin
class LegacyThemeMigration(private val context: Context) : DataMigration<Preferences> {
    private val legacy get() = context.getSharedPreferences("old_prefs", Context.MODE_PRIVATE)
    private val THEME = stringPreferencesKey("theme_mode")

    // দরকার আছে? — পুরোনো key থাকলে এবং নতুনটা না থাকলে
    override suspend fun shouldMigrate(currentData: Preferences): Boolean =
        legacy.contains("dark_mode") && currentData[THEME] == null

    override suspend fun migrate(currentData: Preferences): Preferences {
        val wasDark = legacy.getBoolean("dark_mode", false)
        return currentData.toMutablePreferences().apply {
            this[THEME] = if (wasDark) ThemeMode.DARK.name else ThemeMode.SYSTEM.name
        }.toPreferences()
    }

    // DataStore-এ লেখা সফল হওয়ার পরেই — তাই crash হলে পরের বার আবার চেষ্টা হবে
    override suspend fun cleanUp() {
        legacy.edit().remove("dark_mode").commit()
    }
}
```

**Idempotent** কারণ:
- `shouldMigrate` দুটো শর্ত দেখে — দ্বিতীয়বার চললে false
- `migrate` বর্তমান data-র ওপর বসায়, অন্য key নষ্ট করে না
- `cleanUp` শুধু সফল write-এর পরে

Test:

```kotlin
@Test fun migrationRunsOnceAndKeepsValue() = runTest {
    legacyPrefs.edit().putBoolean("dark_mode", true).commit()
    val ds = PreferenceDataStoreFactory.create(scope = backgroundScope, migrations = listOf(LegacyThemeMigration(ctx))) { tmpFile }
    assertEquals("DARK", ds.data.first()[stringPreferencesKey("theme_mode")])
    assertFalse(legacyPrefs.contains("dark_mode"))
}
```

## 💡 Filesystem

### Storage-এর ধরন

```mermaid
flowchart TB
  subgraph App-specific["App-specific (permission লাগে না, uninstall-এ মুছে যায়)"]
    I["Internal: filesDir, cacheDir<br/>শুধু তোমার app, encrypted-at-rest"]
    E["External app-specific: getExternalFilesDir()<br/>বড় file, অন্য app (প্রায়) দেখে না"]
  end
  subgraph Shared["Shared (uninstall-এর পরেও থাকে)"]
    M["MediaStore: ছবি, ভিডিও, অডিও, Downloads"]
    S["SAF: user যেকোনো document বাছে<br/>(Drive, SD card, Downloads)"]
  end
```

| জায়গা | API | কখন |
|---|---|---|
| Internal files | `context.filesDir` | App-এর নিজের file (attachment, export draft) |
| Cache | `context.cacheDir` | পুনরায় বানানো যায় এমন; system মুছতে পারে |
| App-specific external | `context.getExternalFilesDir(Environment.DIRECTORY_PICTURES)` | বড় media, user-এর কাছে দৃশ্যমান না |
| Shared media | MediaStore | ছবি gallery-তে রাখা |
| User-বাছাই document | SAF (`OpenDocument`, `CreateDocument`) | Import/export, PDF খোলা |

```kotlin
// Internal file লেখা — blocking I/O তাই IO dispatcher
suspend fun saveAttachment(context: Context, name: String, bytes: ByteArray): File = withContext(Dispatchers.IO) {
    val dir = File(context.filesDir, "attachments").apply { mkdirs() }
    val safeName = name.replace(Regex("[^\\p{L}\\p{N}._-]"), "_").take(80)   // path traversal আটকাও
    File(dir, safeName).apply { writeBytes(bytes) }
}
```

> ⚠️ বাইরের file নাম (`../../databases/notes.db`) সরাসরি ব্যবহার করবে না — **path traversal** আক্রমণ। নাম sanitize করো, অথবা নিজে UUID নাম দাও।

### Storage Access Framework (SAF)

User নিজে file বাছেন বা জায়গা ঠিক করেন — app-এর **storage permission লাগে না**।

```kotlin
// খোলা
val open = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? -> ... }
open.launch(arrayOf("application/json"))

// তৈরি (Save As)
val create = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri: Uri? -> ... }
create.launch("studynotes-backup-2026-12-08.json")

// ফোল্ডার বাছাই
val tree = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri: Uri? -> ... }
```

### Persistable URI permission

SAF থেকে পাওয়া URI-র অনুমতি সাধারণত app restart-এ হারায়। পরে আবার ব্যবহার করতে (যেমন auto-backup folder):

```kotlin
context.contentResolver.takePersistableUriPermission(
    uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
)
// পরে যাচাই
val stillGranted = context.contentResolver.persistedUriPermissions.any { it.uri == uri && it.isWritePermission }
```

সীমা আছে (কয়েকশো) — অপ্রয়োজনীয় হলে `releasePersistableUriPermission`।

### MediaStore

Android 10+ (scoped storage) এ নিজের তৈরি media gallery-তে রাখতে permission লাগে না:

```kotlin
suspend fun saveToGallery(context: Context, bitmap: Bitmap, name: String): Uri? = withContext(Dispatchers.IO) {
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "$name.jpg")
        put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
        put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/StudyNotes")
        put(MediaStore.Images.Media.IS_PENDING, 1)                 // লেখা শেষ না হওয়া পর্যন্ত লুকানো
    }
    val resolver = context.contentResolver
    val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@withContext null
    try {
        resolver.openOutputStream(uri)?.use { bitmap.compress(Bitmap.CompressFormat.JPEG, 90, it) }
        values.clear(); values.put(MediaStore.Images.Media.IS_PENDING, 0)
        resolver.update(uri, values, null, null)
        uri
    } catch (e: IOException) {
        resolver.delete(uri, null, null)                            // অর্ধেক file রেখে যেও না
        null
    }
}
```

অন্যের ছবি পড়তে: Photo Picker (`PickVisualMedia`) — permission ছাড়া। `READ_MEDIA_IMAGES` (API 33+) শুধু gallery-ধাঁচের app-এর জন্য; Play policy কঠোর।

### Content URI ও FileProvider

- `content://` URI = অনুমতি-নিয়ন্ত্রিত address; `file://` অন্য app-কে দেওয়া নিষিদ্ধ (API 24+)
- নিজের internal file অন্য app-কে দিতে: FileProvider (অধ্যায় ১৪) + `FLAG_GRANT_READ_URI_PERMISSION`
- Content URI থেকে নাম/size: `OpenableColumns` query

### Backup

Android **Auto Backup** (API 23+) app-এর internal data Google Drive-এ রাখে (user চালু রাখলে, ~25MB সীমা)। কী backup হবে নিয়ন্ত্রণ করো:

```xml
<application
    android:fullBackupContent="@xml/backup_rules"
    android:dataExtractionRules="@xml/data_extraction_rules"> <!-- API 31+ -->
```

```xml
<!-- res/xml/data_extraction_rules.xml -->
<data-extraction-rules>
    <cloud-backup>
        <include domain="database" path="notes.db" />
        <include domain="file" path="datastore/settings.preferences_pb" />
        <exclude domain="sharedpref" path="auth_tokens.xml" />   <!-- token কখনো backup না -->
        <exclude domain="file" path="attachments/private/" />
    </cloud-backup>
    <device-transfer>
        <include domain="database" path="notes.db" />
    </device-transfer>
</data-extraction-rules>
```

### Sensitive file lifecycle

| ধাপ | নিয়ম |
|---|---|
| তৈরি | Internal storage-এ; দরকার হলে Jetpack Security/Tink দিয়ে encrypt |
| শেয়ার | FileProvider + সাময়িক grant; সারাজীবনের অনুমতি না |
| Cache | শেষ হলে মুছো; `cacheDir`-এ রাখলেও নিজে পরিষ্কার করো |
| Backup | Token/চাবি exclude |
| Logout | User-specific file, DB, DataStore মুছো |
| Uninstall | App-specific সব মুছে যায়; shared storage-এ রাখা জিনিস থাকে — sensitive কিছু সেখানে না |

## 🛠️ উদাহরণ ৩: Export/import (সম্পূর্ণ)

```kotlin
@Serializable
data class BackupFile(val format: Int = 1, val exportedAt: Long, val notes: List<BackupNote>)
@Serializable
data class BackupNote(val clientId: String, val title: String, val body: String, val pinned: Boolean)

class BackupManager @Inject constructor(
    @ApplicationContext private val context: Context,
    private val dao: NoteDao,
    private val json: Json,
    private val clock: Clock,
) {
    suspend fun export(uri: Uri): Outcome<Int> = withContext(Dispatchers.IO) {
        try {
            val notes = dao.getAllVisible().map { BackupNote(it.clientId, it.title, it.body, it.pinned) }
            val text = json.encodeToString(BackupFile(exportedAt = clock.millis(), notes = notes))
            context.contentResolver.openOutputStream(uri, "wt")?.use { it.write(text.encodeToByteArray()) }
                ?: return@withContext Outcome.Failure(AppError.Unknown(IOException("stream null")))
            Outcome.Success(notes.size)
        } catch (e: SecurityException) {
            Outcome.Failure(AppError.Forbidden)                     // অনুমতি হারিয়েছে
        } catch (e: IOException) {
            Outcome.Failure(AppError.Unknown(e))
        }
    }

    suspend fun import(uri: Uri): Outcome<Int> = withContext(Dispatchers.IO) {
        try {
            val size = context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)
                ?.use { c -> if (c.moveToFirst()) c.getLong(0) else -1 } ?: -1
            if (size > 10L * 1024 * 1024) return@withContext Outcome.Failure(AppError.Client(413, "file খুব বড়"))

            val text = context.contentResolver.openInputStream(uri)?.use { it.readBytes().decodeToString() }
                ?: return@withContext Outcome.Failure(AppError.NotFound)
            val backup = json.decodeFromString<BackupFile>(text)
            if (backup.format != 1) return@withContext Outcome.Failure(AppError.Client(400, "অজানা format"))

            val entities = backup.notes
                .filter { it.title.isNotBlank() && it.title.length <= 200 }        // অবিশ্বস্ত input
                .map { NoteEntity(clientId = it.clientId, title = it.title, body = it.body.take(100_000), pinned = it.pinned, updatedAt = clock.millis()) }
            dao.insertIgnoringDuplicates(entities)                                 // client_id unique → আবার import-এ duplicate না
            Outcome.Success(entities.size)
        } catch (e: SerializationException) {
            Outcome.Failure(AppError.MalformedResponse)
        } catch (e: SecurityException) {
            Outcome.Failure(AppError.Forbidden)
        } catch (e: IOException) {
            Outcome.Failure(AppError.Unknown(e))
        }
    }
}
```

```kotlin
@Composable
fun BackupSection(viewModel: BackupViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    val exportLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri == null) viewModel.onPickerCanceled() else viewModel.export(uri)     // cancel = সাধারণ ঘটনা, error না
    }
    val importLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) viewModel.onPickerCanceled() else viewModel.import(uri)
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(onClick = { exportLauncher.launch("studynotes-${LocalDate.now()}.json") }) { Text("নোট export করো") }
        OutlinedButton(onClick = { importLauncher.launch(arrayOf("application/json", "text/plain")) }) { Text("Import করো") }
        state.message?.let { Text(it) }
        if (state.permissionLost) {
            TextButton(onClick = { importLauncher.launch(arrayOf("application/json")) }) { Text("আবার file বাছো") }
        }
    }
}
```

## 🔍 Code walkthrough

- `"wt"` mode — write + truncate; পুরোনো বড় file-এর ওপর ছোট লিখলে অবশিষ্ট অংশ থাকবে না।
- Import-এ size সীমা, format version, field যাচাই — import করা file অবিশ্বস্ত।
- `client_id` unique — একই file দুইবার import করলে duplicate না (idempotent)।
- Picker cancel → `uri == null` → error না দেখিয়ে চুপচাপ।
- `SecurityException` → `permissionLost` → user-কে আবার বাছতে বলো (persisted URI বাতিল হলে এমন হয়)।

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| Main thread-এ SharedPreferences | Jank/ANR | DataStore |
| একই file-এ দুই DataStore | Crash | Singleton |
| DataStore-এ বড় list | প্রতিবার পুরো file লেখা, ধীর | Room |
| `dataStore.data`-এ `catch` নেই | Corrupt file-এ crash | `catch IOException` + corruption handler |
| Migration-এ cleanUp আগে | Crash হলে data হারায় | DataStore-এর ক্রম মানো |
| বাইরের file নাম সরাসরি | Path traversal | Sanitize/UUID |
| `file://` শেয়ার | `FileUriExposedException` | FileProvider |
| Storage permission চাওয়া import/export-এর জন্য | অপ্রয়োজনীয়, Play policy | SAF |
| Picker cancel-কে error দেখানো | বিরক্তিকর UX | Null = চুপচাপ |
| Token backup হওয়া | নতুন device-এ পুরোনো session, নিরাপত্তা ঝুঁকি | Backup rules-এ exclude |

## 🏋️ অনুশীলন

1. **সহজ:** Settings screen-এ theme (System/Light/Dark) ও দৈনিক লক্ষ্য slider DataStore-এ রাখো; app restart-এ টিকে কি না দেখো।
2. **মাঝারি:** পুরোনো SharedPreferences-এ `dark_mode=true` রেখে `LegacyThemeMigration` চালাও; দ্বিতীয়বার চালালে কিছু বদলায় না — test লেখো।
3. **মাঝারি:** Export/import বানাও এবং Google Drive-এ save করে অন্য device-এ import করো।
4. **কঠিন:** Auto-backup folder: `OpenDocumentTree` দিয়ে folder বাছো, persistable permission নাও, প্রতিদিন WorkManager দিয়ে সেখানে export। Permission revoke হলে notification দাও।
5. **কঠিন:** `adb shell bmgr backupnow com.example.studynotes` ও restore দিয়ে backup rules যাচাই করো — token backup হয়নি তো?

```quiz
SAF-এর `OpenDocument` দিয়ে file খুলতে কোন permission লাগে?
+ কোনো storage permission লাগে না — user নিজে file বাছেন, শুধু সেই URI-তে অনুমতি পায় app
- READ_EXTERNAL_STORAGE
- MANAGE_EXTERNAL_STORAGE
> SAF-এ user-এর নির্বাচনই অনুমতি। এজন্যই import/export-এর জন্য storage permission চাওয়া অপ্রয়োজনীয়।
```

## ✅ Checkpoint

- [ ] SharedPreferences-এর সমস্যা ও DataStore-এর সমাধান বলতে পারো
- [ ] Preferences ও typed DataStore লিখতে পারো, error handle সহ
- [ ] Idempotent migration লিখে test করতে পারো
- [ ] কোন data Room, কোনটা DataStore, কোনটা file — বাছতে পারো
- [ ] SAF, MediaStore, FileProvider-এর পার্থক্য জানো
- [ ] Backup rules ও sensitive file lifecycle সেট করতে পারো
- [ ] Cancel ও permission হারানো সামলে export/import বানাতে পারো

## 📚 Official references

- [DataStore](https://developer.android.com/topic/libraries/architecture/datastore)
- [Data and file storage overview](https://developer.android.com/training/data-storage)
- [App-specific storage](https://developer.android.com/training/data-storage/app-specific)
- [Access documents and other files (SAF)](https://developer.android.com/training/data-storage/shared/documents-files)
- [Access media files (MediaStore)](https://developer.android.com/training/data-storage/shared/media)
- [Photo picker](https://developer.android.com/training/data-storage/shared/photopicker)
- [FileProvider](https://developer.android.com/reference/androidx/core/content/FileProvider)
- [Back up user data with Auto Backup](https://developer.android.com/identity/data/autobackup)
- [Path traversal (security)](https://developer.android.com/privacy-and-security/risks/path-traversal)
