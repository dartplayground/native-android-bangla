# অধ্যায় 21: WorkManager ও durable background work

## 🎯 শেখার লক্ষ্য

- Coroutine, WorkManager ও foreground service-এর মধ্যে সঠিকটা বাছতে
- `Worker`/`CoroutineWorker`, `OneTimeWorkRequest`, `PeriodicWorkRequest` লিখতে
- Constraint, input/output, tag, progress, chaining ও cancellation ব্যবহার করতে
- Unique work ও `KEEP`/`REPLACE`/`APPEND` policy বুঝতে
- Retry/backoff, permanent বনাম transient failure ও idempotency সামলাতে
- Periodic work-এর ন্যূনতম interval ও exact-time সীমাবদ্ধতা জানতে
- Foreground worker notification ও বর্তমান platform নিয়ম মানতে
- WorkManager test, Background Task Inspector ও বাস্তব device আচরণ যাচাই করতে

## 📋 পূর্বশর্ত

- অধ্যায় ১৪ (service restriction), ১৫ (Hilt worker), ১৮ (outbox sync)
- Dependency: `androidx.work:work-runtime-ktx`, `work-testing`, Hilt-এর জন্য `androidx.hilt:hilt-work`। [WorkManager releases](https://developer.android.com/jetpack/androidx/releases/work) যাচাই করো।

## 💡 মূল ধারণা

### Background কাজের তিন পথ

```mermaid
flowchart TD
  Q{কাজটা কী?} --> A{User এখন দেখছে/অপেক্ষা করছে?<br/>screen-এর সাথে বাঁধা?}
  A -- হ্যাঁ --> C[Coroutine<br/>viewModelScope]
  A -- না --> B{App বন্ধ/reboot হলেও<br/>শেষ হতেই হবে?}
  B -- হ্যাঁ --> D{User-এর চোখে চলমান,<br/>তাৎক্ষণিক ও দীর্ঘ?<br/>যেমন music, navigation}
  D -- হ্যাঁ --> F[Foreground service]
  D -- না --> W[WorkManager]
  B -- না --> C2["Application scope coroutine<br/>(process-এর মধ্যে)"]
```

| | Coroutine (`viewModelScope`) | WorkManager | Foreground service |
|---|---|---|---|
| App বন্ধ হলে | থামে | **চলবে** (পরে) | চলতে থাকে |
| Reboot-এর পর | ❌ | ✅ আবার schedule | ❌ (নিজে শুরু করতে হয়) |
| Constraint (Wi‑Fi, charging) | ❌ | ✅ | ❌ |
| তাৎক্ষণিক? | ✅ | সাধারণত কয়েক সেকেন্ড-মিনিট; system ঠিক করে | ✅ |
| User notification | না | দীর্ঘ হলে (foreground worker) | বাধ্যতামূলক |
| উদাহরণ | Screen data load | Sync, upload, backup, log পাঠানো, cleanup | Music, call, workout tracking |

WorkManager ভেতরে API level অনুযায়ী JobScheduler ইত্যাদি ব্যবহার করে, এবং কাজের তথ্য নিজের **Room DB**-তে রাখে — তাই process মরলেও কাজ হারায় না।

### Worker

```kotlin
class CleanupWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val days = inputData.getInt(KEY_DAYS, 7)
        val deleted = cleanOldCache(applicationContext, days)
        return Result.success(workDataOf(KEY_DELETED to deleted))
    }
    companion object {
        const val KEY_DAYS = "days"
        const val KEY_DELETED = "deleted"
    }
}
```

- `CoroutineWorker` — `doWork` suspend; default-এ `Dispatchers.Default`-এ
- `Worker` — synchronous, background থ্রেডে (Java/পুরোনো code)
- ফলাফল: `Result.success(output)`, `Result.failure(output)`, `Result.retry()`
- **সময়সীমা ~১০ মিনিট** একবারের execution-এ; বেশি লাগলে ভাগ করো বা foreground worker

### Request

```kotlin
val cleanup = OneTimeWorkRequestBuilder<CleanupWorker>()
    .setInputData(workDataOf(CleanupWorker.KEY_DAYS to 14))
    .setConstraints(
        Constraints.Builder()
            .setRequiresCharging(true)
            .setRequiresBatteryNotLow(true)
            .setRequiresStorageNotLow(true)
            .build(),
    )
    .addTag("maintenance")
    .setInitialDelay(1, TimeUnit.HOURS)
    .build()

WorkManager.getInstance(context).enqueue(cleanup)
```

| Constraint | মানে |
|---|---|
| `setRequiredNetworkType(CONNECTED / UNMETERED / NOT_ROAMING)` | যেকোনো network / Wi‑Fi-ধাঁচের / roaming না |
| `setRequiresCharging` | চার্জে |
| `setRequiresBatteryNotLow` | ব্যাটারি কম না |
| `setRequiresDeviceIdle` | Device অলস (API 23+) |
| `setRequiresStorageNotLow` | Storage কম না |

Input/output data ছোট রাখো (**সর্বোচ্চ ১০KB**) — ID, path; বড় data DB/file-এ।

### Periodic work

```kotlin
val daily = PeriodicWorkRequestBuilder<SyncWorker>(
    repeatInterval = 12, repeatIntervalTimeUnit = TimeUnit.HOURS,
    flexTimeInterval = 2, flexTimeIntervalUnit = TimeUnit.HOURS,     // শেষ ২ ঘণ্টার জানালায় যেকোনো সময়
).setConstraints(Constraints(requiredNetworkType = NetworkType.UNMETERED)).build()

WorkManager.getInstance(context).enqueueUniquePeriodicWork(
    "periodic-sync", ExistingPeriodicWorkPolicy.KEEP, daily,
)
```

সীমাবদ্ধতা:
- **ন্যূনতম interval ১৫ মিনিট** — কম দিলে ১৫ মিনিট হয়ে যায়
- **Exact time না** — Doze, App Standby bucket, battery saver অনুযায়ী দেরি হতে পারে (ঘণ্টাও)
- নির্দিষ্ট সময়ে (যেমন সকাল ৭টায় reminder) চাইলে: `AlarmManager` exact alarm — Android 12+ এ `SCHEDULE_EXACT_ALARM` permission, Android 14+ এ বেশিরভাগ app-এর জন্য default-এ দেওয়া হয় না; alarm clock/calendar ধাঁচের app ছাড়া এড়াও। সাধারণ reminder-এর জন্য `setInitialDelay` দিয়ে আনুমানিক সময়ই যথেষ্ট।

### Unique work ও policy

একই কাজ বারবার enqueue হলে কী হবে?

```kotlin
workManager.enqueueUniqueWork("sync", ExistingWorkPolicy.KEEP, request)
```

| OneTime policy | আগের কাজ চলছে/অপেক্ষায় থাকলে | কখন |
|---|---|---|
| `KEEP` | নতুনটা বাদ | "একটা চললেই যথেষ্ট" |
| `REPLACE` | পুরোনো **cancel**, নতুনটা | নতুন parameter-ই সঠিক (যেমন নতুন search export) |
| `APPEND` | পুরোনো শেষ হলে নতুনটা; পুরোনো fail করলে নতুনটাও fail | ক্রমানুসার upload |
| `APPEND_OR_REPLACE` | APPEND, কিন্তু পুরোনো fail/cancel থাকলে নতুন chain | **Sync-এর জন্য ভালো** (অধ্যায় ১৮) |

Periodic: `KEEP`, `UPDATE` (চলমান কাজ না থামিয়ে নতুন spec), `CANCEL_AND_REENQUEUE`।

### Chaining

```kotlin
workManager
    .beginUniqueWork("photo-upload-$noteId", ExistingWorkPolicy.REPLACE, compress)
    .then(upload)                     // compress-এর output → upload-এর input
    .then(attachToNote)
    .enqueue()
```

Parallel শাখা: `beginWith(listOf(a, b)).then(c)` — `c`-এ input merge করতে `setInputMerger(ArrayCreatingInputMerger::class)`।

### Retry ও backoff

```kotlin
.setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)   // 30s, 60s, 120s... (সর্বোচ্চ ৫ ঘণ্টা)
```

```kotlin
override suspend fun doWork(): Result = when (val r = engine.syncOnce()) {
    is Outcome.Success -> Result.success()
    is Outcome.Failure -> when {
        r.error.isRetryable && runAttemptCount < 8 -> Result.retry()        // transient
        r.error.isRetryable -> Result.failure(workDataOf("reason" to "gave_up"))
        else -> Result.failure(workDataOf("reason" to r.error.toString()))   // permanent — retry বৃথা
    }
}
```

| Failure | উদাহরণ | করণীয় |
|---|---|---|
| Transient | Offline, timeout, 5xx, 429 | `Result.retry()` |
| Permanent | 400, 403, ভাঙা input file | `Result.failure()` + user-কে জানাও |

**Idempotency:** Worker যেকোনো মুহূর্তে মারা যেতে পারে এবং আবার শুরু হয় (system stop, constraint হারানো, process death)। তাই `doWork` **একাধিকবার চললেও ক্ষতি নেই** এমন হতে হবে — idempotency key, "ইতিমধ্যে হয়েছে কি?" check, ধাপে ধাপে progress DB-তে।

`isStopped` / cancellation: constraint হারালে coroutine cancel হয় — `CancellationException`-এ cleanup, পরে আবার চলবে।

### Progress ও observe

```kotlin
// Worker-এ
setProgress(workDataOf("percent" to 40))

// UI-তে
val info by workManager.getWorkInfosForUniqueWorkFlow("sync")
    .map { it.firstOrNull() }
    .collectAsStateWithLifecycle(initialValue = null)

when (info?.state) {
    WorkInfo.State.ENQUEUED -> Text("Network-এর অপেক্ষায়…")
    WorkInfo.State.RUNNING -> LinearProgressIndicator(progress = { (info!!.progress.getInt("percent", 0)) / 100f })
    WorkInfo.State.SUCCEEDED -> Text("সিঙ্ক সম্পূর্ণ")
    WorkInfo.State.FAILED -> Text("ব্যর্থ: ${info!!.outputData.getString("reason")}")
    WorkInfo.State.BLOCKED -> Text("আগের কাজের অপেক্ষায়")
    WorkInfo.State.CANCELLED, null -> Unit
}
```

Cancel: `cancelUniqueWork("sync")`, `cancelAllWorkByTag("maintenance")`, `cancelWorkById(id)`।

### Foreground worker (দীর্ঘ কাজ)

১০ মিনিটের বেশি বা user-এর কাছে গুরুত্বপূর্ণ (বড় file upload):

```kotlin
class UploadWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun getForegroundInfo(): ForegroundInfo = createForegroundInfo(0)

    override suspend fun doWork(): Result {
        setForeground(createForegroundInfo(0))          // সম্ভব হলে foreground-এ নাও
        uploadInChunks { pct ->
            setProgress(workDataOf("percent" to pct))
            setForeground(createForegroundInfo(pct))    // notification আপডেট
        }
        return Result.success()
    }

    private fun createForegroundInfo(pct: Int): ForegroundInfo {
        val cancel = WorkManager.getInstance(applicationContext).createCancelPendingIntent(id)
        val n = NotificationCompat.Builder(applicationContext, CHANNEL_UPLOADS)
            .setContentTitle("ছবি আপলোড হচ্ছে")
            .setProgress(100, pct, false)
            .setSmallIcon(R.drawable.ic_upload)
            .setOngoing(true)
            .addAction(R.drawable.ic_close, "বাতিল", cancel)
            .build()
        return ForegroundInfo(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    }
}
```

```xml
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" /> <!-- API 33+ runtime permission -->
<service
    android:name="androidx.work.impl.foreground.SystemForegroundService"
    android:foregroundServiceType="dataSync"
    tools:node="merge" />
```

বর্তমান platform নিয়ম (release-এর দিন আবার যাচাই করো):
- Android 12+: background থেকে foreground শুরুর সীমা — `setForeground` ব্যর্থ হতে পারে (`ForegroundServiceStartNotAllowedException`); Expedited work বিবেচনা করো
- Android 13+: notification দেখাতে `POST_NOTIFICATIONS` runtime permission; না দিলেও কাজ চলে, notification দেখা যায় না
- Android 14+: `foregroundServiceType` বাধ্যতামূলক
- Android 15+: `dataSync` type-এ দৈনিক সময়সীমা (২৪ ঘণ্টায় ~৬ ঘণ্টা) — বড় transfer-এর জন্য user-initiated data transfer job বিবেচনা করো

**Expedited work** — ছোট, জরুরি, user-শুরু করা কাজ (message পাঠানো):

```kotlin
OneTimeWorkRequestBuilder<SendWorker>()
    .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
    .build()
```

### Hilt ও initialization

```xml
<!-- Default initializer সরাও — Hilt-এর worker factory ব্যবহার করব -->
<provider
    android:name="androidx.startup.InitializationProvider"
    android:authorities="${applicationId}.androidx-startup"
    tools:node="merge">
    <meta-data android:name="androidx.work.WorkManagerInitializer" android:value="androidx.startup" tools:node="remove" />
</provider>
```

তারপর `Application : Configuration.Provider` (অধ্যায় ১৫)।

## ❓ কেন WorkManager

- নিশ্চয়তা: app বন্ধ, process death, reboot — সব পেরিয়ে কাজ শেষ হয়
- Battery-বান্ধব: system উপযুক্ত সময়ে batch করে চালায়
- Constraint, retry, chain, unique — সব built-in

## ⚖️ কখন না

| পরিস্থিতি | বিকল্প |
|---|---|
| Screen-এর data load | ViewModel coroutine |
| ঠিক ৭:০০টায় alarm | `AlarmManager` exact (কঠোর নিয়ম) |
| প্রতি ১ মিনিটে poll | Push (FCM) — WorkManager ১৫ মিনিটের কম না |
| চলমান music/navigation | Foreground service (Media3) |
| Server থেকে real-time | FCM push → প্রয়োজনে WorkManager চালাও |

## 🛠️ ধাপে ধাপে উদাহরণ: StudyNotes sync সম্পূর্ণ

```kotlin
@HiltWorker
class SyncWorker @AssistedInject constructor(
    @Assisted ctx: Context,
    @Assisted params: WorkerParameters,
    private val engine: SyncEngine,                   // অধ্যায় ১৮
    private val settings: SettingsRepository,
    private val clock: Clock,
) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result {
        setProgress(workDataOf(PROGRESS to "push"))
        if (!engine.push()) return retryOrGiveUp()
        setProgress(workDataOf(PROGRESS to "pull"))
        if (!engine.pull()) return retryOrGiveUp()
        settings.markSynced(clock.millis())
        return Result.success()
    }

    private fun retryOrGiveUp(): Result =
        if (runAttemptCount < MAX_ATTEMPTS) Result.retry()
        else Result.failure(workDataOf(REASON to "too_many_attempts"))

    companion object {
        const val PROGRESS = "progress"
        const val REASON = "reason"
        const val MAX_ATTEMPTS = 10
    }
}

class SyncScheduler @Inject constructor(
    private val workManager: WorkManager,
    private val settings: SettingsRepository,
) {
    /** Note save হলে — যত দ্রুত সম্ভব, network থাকলে */
    suspend fun requestSync() {
        val wifiOnly = settings.settings.first().syncOnWifiOnly
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(Constraints(requiredNetworkType = if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED))
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .addTag(TAG_SYNC)
            .build()
        workManager.enqueueUniqueWork(UNIQUE_ONE_TIME, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }

    /** App শুরুতে একবার — নিয়মিত pull */
    fun schedulePeriodic() {
        val request = PeriodicWorkRequestBuilder<SyncWorker>(6, TimeUnit.HOURS)
            .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED, requiresBatteryNotLow = true))
            .addTag(TAG_SYNC)
            .build()
        workManager.enqueueUniquePeriodicWork(UNIQUE_PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    fun observe(): Flow<WorkInfo?> =
        workManager.getWorkInfosForUniqueWorkFlow(UNIQUE_ONE_TIME).map { it.lastOrNull() }

    companion object {
        const val TAG_SYNC = "sync"
        const val UNIQUE_ONE_TIME = "sync-now"
        const val UNIQUE_PERIODIC = "sync-periodic"
    }
}
```

## 🔍 Code walkthrough

- `APPEND_OR_REPLACE` — note save-এর পর sync চলাকালীন আরেকটা save এলে নতুনটা পরে চলবে (নতুন outbox entry ধরবে); আগেরটা fail হয়ে থাকলে নতুন chain।
- Periodic-এ `KEEP` — প্রতিবার app খুললে `schedulePeriodic()` ডাকলেও একটাই থাকে; `REPLACE` দিলে প্রতিবার timer রিসেট হয়ে কখনো চলতই না!
- `runAttemptCount` — অসীম retry বন্ধ।
- Push/pull নিজেরা idempotent (অধ্যায় ১৮) — worker মাঝপথে মারা গেলে আবার চালানো নিরাপদ।

## 🧪 Test

```kotlin
// work-testing
@RunWith(AndroidJUnit4::class)
class SyncWorkerTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test fun pushFails_returnsRetry() = runTest {
        val worker = TestListenableWorkerBuilder<SyncWorker>(context)
            .setWorkerFactory(object : WorkerFactory() {
                override fun createWorker(c: Context, name: String, p: WorkerParameters) =
                    SyncWorker(c, p, FakeSyncEngine(pushOk = false), fakeSettings, FakeClock())
            })
            .setRunAttemptCount(0)
            .build()
        assertEquals(ListenableWorker.Result.retry(), worker.doWork())
    }

    @Test fun constraintsAndUniqueness() {
        val config = Configuration.Builder().setExecutor(SynchronousExecutor()).build()
        WorkManagerTestInitHelper.initializeTestWorkManager(context, config)
        val wm = WorkManager.getInstance(context)
        val testDriver = WorkManagerTestInitHelper.getTestDriver(context)!!

        val req = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED)).build()
        wm.enqueueUniqueWork("sync-now", ExistingWorkPolicy.KEEP, req).result.get()

        assertEquals(WorkInfo.State.ENQUEUED, wm.getWorkInfoById(req.id).get()!!.state)
        testDriver.setAllConstraintsMet(req.id)                 // network "এল"
        // এখন worker চলে (SynchronousExecutor) — state যাচাই
    }
}
```

`TestDriver`-এ আরও: `setInitialDelayMet(id)`, `setPeriodDelayMet(id)`।

### Background Task Inspector

**App Inspection → Background Task Inspector** — চলমান/অপেক্ষমাণ worker, তাদের constraint, chain graph, retry, output দেখা যায়। Periodic কাজ সত্যিই schedule হয়েছে কি না এখানে যাচাই করো।

### বাস্তব device আচরণ

```bash
# Doze-এ পাঠাও
adb shell dumpsys deviceidle force-idle
# App standby bucket বদলাও (active, working_set, frequent, rare, restricted)
adb shell am set-standby-bucket com.example.studynotes rare
# JobScheduler-এর অবস্থা দেখো
adb shell dumpsys jobscheduler | grep studynotes
# Doze থেকে ফেরো
adb shell dumpsys deviceidle unforce
```

- কিছু নির্মাতা (Xiaomi, Oppo, Vivo, Samsung-এর কিছু মডেল) aggressive battery optimization দিয়ে background কাজ মেরে ফেলে — বাস্তব device-এ test করো; [dontkillmyapp.com](https://dontkillmyapp.com) এ নির্মাতা-ভিত্তিক তথ্য
- **Force stop** (Settings থেকে) করলে user আবার app না খোলা পর্যন্ত WorkManager চলবে না — এটা নিয়ম, bug না

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| Periodic-এ `REPLACE` প্রতিবার app খুললে | Timer রিসেট — কখনো চলে না | `KEEP`/`UPDATE` |
| Unique work ছাড়া enqueue | Duplicate sync একসাথে | `enqueueUniqueWork` |
| ১৫ মিনিটের কম periodic | ১৫ মিনিটে নেমে আসে | Push বা ভিন্ন নকশা |
| Exact সময় আশা | Doze-এ দেরি | AlarmManager (সীমিত) বা গ্রহণ করো |
| বড় data `inputData`-এ | `IllegalStateException` (>10KB) | ID/path পাঠাও |
| Non-idempotent `doWork` | Retry-তে duplicate | Idempotency key/check |
| সব failure-এ `retry()` | অসীম retry, battery | Permanent → `failure()` |
| Hilt worker-এ default initializer সরানো হয়নি | "Could not instantiate" crash | Manifest-এ `tools:node="remove"` |
| Foreground type নেই | API 34+ এ crash | Manifest + `ForegroundInfo`-তে type |

## 🏋️ অনুশীলন

1. **সহজ:** `CleanupWorker` বানাও যা ৭ দিনের পুরোনো `cacheDir` file মুছে; charging constraint সহ। Inspector-এ দেখো।
2. **মাঝারি:** Settings-এ "শুধু Wi‑Fi-তে sync" বদলালে চলমান periodic work `UPDATE` policy দিয়ে নতুন constraint পায়।
3. **মাঝারি:** Sync screen-এ `WorkInfo` থেকে "অপেক্ষায়/চলছে/সম্পূর্ণ/ব্যর্থ" দেখাও।
4. **কঠিন:** ছবি compress → upload → note-এ attach chain বানাও; upload foreground worker হিসেবে progress notification সহ, "বাতিল" বাটন কাজ করে।
5. **কঠিন:** Doze ও `rare` bucket-এ periodic sync কখন চলছে log করো; ফলাফল লিখে রাখো।

```quiz
App খোলার প্রতিবার `enqueueUniquePeriodicWork("sync", REPLACE, ...)` ডাকলে কী সমস্যা?
- কোনো সমস্যা নেই
+ প্রতিবার পুরোনো periodic কাজ বাতিল হয়ে নতুন timer শুরু হয় — user ঘন ঘন app খুললে কাজ হয়তো কখনো চলেই না
- দুটো periodic কাজ চলে
> Periodic work schedule করতে KEEP (বা spec বদলাতে UPDATE) ব্যবহার করো।
```

## ✅ Checkpoint

- [ ] Coroutine/WorkManager/foreground service থেকে সঠিকটা বাছতে পারো
- [ ] Constraint, input/output, tag সহ OneTime ও Periodic request লিখতে পারো
- [ ] Unique work policy-র পার্থক্য উদাহরণ দিয়ে বলতে পারো
- [ ] Transient/permanent failure আলাদা করে retry নীতি লিখতে পারো
- [ ] Idempotent worker লিখতে পারো
- [ ] Foreground worker notification ও platform নিয়ম জানো
- [ ] Worker test, Inspector ও adb দিয়ে বাস্তব আচরণ যাচাই করতে পারো

## 📚 Official references

- [Background work overview](https://developer.android.com/develop/background-work/background-tasks)
- [WorkManager — getting started](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started)
- [Define work requests](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work)
- [Managing work (unique work)](https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/manage-work)
- [Support for long-running workers](https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/long-running)
- [Testing WorkManager](https://developer.android.com/develop/background-work/background-tasks/testing/persistent/integration-testing)
- [Background Task Inspector](https://developer.android.com/studio/inspect/task)
- [Power management: Doze and App Standby](https://developer.android.com/training/monitoring-device-state/doze-standby)
- [Schedule exact alarms](https://developer.android.com/develop/background-work/services/alarms/schedule)
- [Foreground service timeouts](https://developer.android.com/develop/background-work/services/fgs/timeout)
