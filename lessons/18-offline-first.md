# অধ্যায় 18: Offline-first ও synchronization

## 🎯 শেখার লক্ষ্য

- Local database-কে UI-র read path-এর **single source of truth** বানাতে
- Network refresh → local DB update → Flow → UI — এই চক্র তৈরি করতে
- Offline write-এ pending state ও **outbox** pattern দিয়ে WorkManager sync করতে
- Idempotency key দিয়ে duplicate request ও server acknowledgment সামলাতে
- Conflict resolution — server wins, client wins, merge — বাছতে
- Delete/tombstone, clock skew, multi-device update ও retry handle করতে
- Airplane mode, process death ও reconnect test করতে

## 📋 পূর্বশর্ত

- অধ্যায় ১৫ (repository), ১৬ (Retrofit, error model), ১৭ (Room)
- অধ্যায় ২১-এর WorkManager-এর পূর্বাভাস এখানে; বিস্তারিত পরে

## 💡 মূল ধারণা

### Offline-first কী

App-এর সব **read** local DB থেকে। Network শুধু local DB-কে আপডেট রাখার উপায়।

```mermaid
flowchart LR
  UI[UI] -- observe --> DB[(Room<br/>source of truth)]
  UI -- "event (save, refresh)" --> R[Repository]
  R -- write --> DB
  R -- "sync (WorkManager)" --> API[(Server)]
  API -- fresh data --> R
  DB -- Flow --> UI
```

তুলনা:

| | Network-first | Offline-first |
|---|---|---|
| UI data কোথা থেকে | API response সরাসরি | Local DB |
| Offline-এ | Error screen | আগের data + offline banner |
| Write | API সফল হলে তবে | সাথে সাথে local-এ, পরে sync |
| জটিলতা | কম | বেশি (sync, conflict) |
| অভিজ্ঞতা | ধীর network-এ spinner | তাৎক্ষণিক |

### Read path

```kotlin
override fun observeNotes(): Flow<List<Note>> =
    dao.observeAll().map { rows -> rows.filter { !it.deleted }.map { it.toDomain() } }

override suspend fun refresh(): Outcome<Unit> =
    when (val remote = remote.fetchChangesSince(syncState.lastPulledAt())) {
        is Outcome.Failure -> remote                                // UI-তে পুরোনো data থাকেই
        is Outcome.Success -> {
            db.withTransaction { mergeRemote(remote.data) }          // DB আপডেট → Flow নিজে emit
            syncState.setLastPulledAt(remote.data.serverTime)
            Outcome.Success(Unit)
        }
    }
```

UI কখনো `refresh()`-এর ফল থেকে list পায় না — শুধু সফল/ব্যর্থ জানে। List সবসময় DB Flow থেকে।

### Write path: outbox pattern

```mermaid
sequenceDiagram
  participant UI
  participant R as Repository
  participant DB as Room
  participant W as SyncWorker
  participant S as Server
  UI->>R: save("Kotlin")
  R->>DB: transaction { note (PENDING) + outbox row }
  DB-->>UI: Flow: note দেখা যায় ⏳ চিহ্নসহ
  R->>W: enqueueUniqueWork (network constraint)
  Note over W: network এলে
  W->>DB: outbox পড়ো
  W->>S: POST /notes (Idempotency-Key: client_id)
  S-->>W: 201 {id: 42, version: 1}
  W->>DB: transaction { note.serverId=42, SYNCED, outbox row মুছো }
  DB-->>UI: Flow: ✓ synced
```

নিয়ম:
1. **Note ও outbox entry একই transaction-এ** — একটা লেখা হলো, আরেকটা হলো না, এমন হবে না
2. Outbox **ক্রমানুসারে** পাঠাও (create-এর আগে update না)
3. Server ack পেলে তবেই outbox থেকে মুছো
4. Sync WorkManager-এ — app বন্ধ হলেও, reboot-এর পরেও হবে

### Idempotency

Network-এ সবচেয়ে কঠিন প্রশ্ন: "request পৌঁছেছিল কিন্তু উত্তর হারিয়েছে?" — timeout হলে জানা যায় না। Retry করলে duplicate note।

সমাধান: প্রতিটা create-এ client নিজে একটা **UUID** (idempotency key / `client_id`) বানায়। Server সেই key আগে দেখে থাকলে নতুন তৈরি না করে আগের ফলাফল ফেরত দেয়।

```kotlin
@POST("v1/notes")
suspend fun create(
    @Header("Idempotency-Key") key: String,
    @Body body: CreateNoteRequest,
): NoteDto
```

Local DB-তেও `client_id` unique index (অধ্যায় ১৭) — server থেকে pull করার সময় একই note দুইবার ঢুকবে না।

### Conflict resolution

একই note দুই device-এ offline অবস্থায় বদলানো হলো। Sync-এ কোনটা টিকবে?

| কৌশল | কীভাবে | সুবিধা | অসুবিধা | কখন |
|---|---|---|---|---|
| **Server wins** | Server-এর version-ই চূড়ান্ত; local বদল বাতিল | সরল | User-এর কাজ হারাতে পারে | Server-নিয়ন্ত্রিত data (catalog, settings) |
| **Client wins / last-write-wins** | শেষ যে লিখেছে | সরল | অন্য device-এর কাজ চুপচাপ হারায় | একক user, কম গুরুত্বপূর্ণ |
| **Merge** | Field-ভিত্তিক মেলাও (title একজন, body আরেকজন বদলালে দুটোই রাখো); দুজনেই একই field বদলালে user-কে জিজ্ঞেস বা দুটো কপি | কাজ হারায় না | জটিল | Notes, documents |

**Version-ভিত্তিক detection** (optimistic concurrency):

```kotlin
// local row-এ server-এর শেষ জানা version রাখি
// Update পাঠানোর সময়: If-Match: <version>
// Server: version মিললে আপডেট + version+1; না মিললে 409/412 Conflict
```

### Clock skew

Device-এর ঘড়ি ভুল হতে পারে (user নিজে বদলেছে, timezone গোলমাল)। তাই:
- "কোনটা নতুন" ঠিক করতে **device-এর সময় বিশ্বাস করো না** — server-এর `version` বা server timestamp ব্যবহার করো
- Incremental pull-এর জন্য `lastPulledAt` হিসেবে **server-এর দেওয়া** `serverTime` রাখো, device-এর `now()` না
- UI-তে "২ মিনিট আগে" দেখাতে local সময় চলে

### Delete ও tombstone

Offline-এ delete করলে row সাথে সাথে মুছে দিলে server জানবে কীভাবে? আর অন্য device-এ মুছলে আমরা জানব কীভাবে?

- Local delete → row মুছো না, `deleted = true` (**tombstone**) + outbox-এ DELETE
- UI query `WHERE deleted = 0`
- Server ack-এর পর tombstone সত্যিই মুছে ফেলো
- Server pull-এ deleted item-ও আসে (`deleted_ids` বা `deleted: true`) → local থেকে মুছো
- Delete বনাম edit conflict (এক device মুছল, আরেকটা বদলাল) — নীতি ঠিক করো (সাধারণত delete জেতে, বা "restore?" জিজ্ঞেস)

## ❓ কেন offline-first

- বাংলাদেশসহ অনেক জায়গায় network অনিয়মিত — app সবসময় চালু থাকা দরকার
- তাৎক্ষণিক UI — লিখলেই দেখা যায়
- Single source of truth — UI-র কোথাও অমিল data থাকে না

## ⚖️ কখন করব / কখন না

| করো | দরকার নেই |
|---|---|
| User data তৈরি/সম্পাদনা (notes, tasks, form) | Payment, stock trading — server-এর তাৎক্ষণিক নিশ্চয়তা লাগে |
| বারবার দেখা data (feed, catalog) | এককালীন, সবসময় নতুন লাগে (OTP verify) |
| খারাপ network-এর ব্যবহারকারী | সম্পূর্ণ online tool (live chat-এ অন্তত read cache রাখো) |

## 🛠️ ধাপে ধাপে উদাহরণ

### ধাপ ১: Schema

```kotlin
enum class SyncStatus { SYNCED, PENDING, FAILED }

@Entity(tableName = "notes", indices = [Index("client_id", unique = true), Index("server_id", unique = true)])
data class NoteEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    @ColumnInfo(name = "client_id") val clientId: String,          // UUID, device-এ তৈরি
    @ColumnInfo(name = "server_id") val serverId: Long? = null,    // sync-এর পর
    val title: String,
    val body: String,
    val pinned: Boolean = false,
    @ColumnInfo(name = "server_version") val serverVersion: Int = 0,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,          // local display-এর জন্য
    @ColumnInfo(name = "sync_status") val syncStatus: SyncStatus = SyncStatus.PENDING,
    val deleted: Boolean = false,                                  // tombstone
)

enum class OutboxOp { CREATE, UPDATE, DELETE }

@Entity(tableName = "outbox", indices = [Index("note_client_id")])
data class OutboxEntity(
    @PrimaryKey(autoGenerate = true) val seq: Long = 0,            // ক্রম
    @ColumnInfo(name = "note_client_id") val noteClientId: String,
    val op: OutboxOp,
    val attempts: Int = 0,
    @ColumnInfo(name = "created_at") val createdAt: Long,
)

@Dao
interface OutboxDao {
    @Insert suspend fun add(entry: OutboxEntity)
    @Query("SELECT * FROM outbox ORDER BY seq LIMIT :limit") suspend fun peek(limit: Int = 50): List<OutboxEntity>
    @Query("DELETE FROM outbox WHERE seq = :seq") suspend fun remove(seq: Long)
    @Query("UPDATE outbox SET attempts = attempts + 1 WHERE seq = :seq") suspend fun bumpAttempts(seq: Long)
    @Query("SELECT COUNT(*) FROM outbox") fun observePendingCount(): Flow<Int>
}
```

### ধাপ ২: Repository — write

```kotlin
class OfflineFirstNoteRepository @Inject constructor(
    private val db: NoteDatabase,
    private val noteDao: NoteDao,
    private val outbox: OutboxDao,
    private val syncScheduler: SyncScheduler,
    private val clock: Clock,
) : NoteRepository {

    override fun observeNotes(): Flow<List<Note>> =
        noteDao.observeVisible().map { rows -> rows.map { it.toDomain() } }

    override fun observePendingCount(): Flow<Int> = outbox.observePendingCount()

    override suspend fun create(title: String, body: String): NoteId {
        val now = clock.millis()
        val clientId = UUID.randomUUID().toString()
        val id = db.withTransaction {
            val rowId = noteDao.insert(NoteEntity(clientId = clientId, title = title, body = body, updatedAt = now))
            outbox.add(OutboxEntity(noteClientId = clientId, op = OutboxOp.CREATE, createdAt = now))
            rowId
        }
        syncScheduler.requestSync()
        return NoteId(id)
    }

    override suspend fun update(id: NoteId, title: String, body: String) {
        db.withTransaction {
            val row = noteDao.getById(id.value) ?: return@withTransaction
            noteDao.update(row.copy(title = title, body = body, updatedAt = clock.millis(), syncStatus = SyncStatus.PENDING))
            // ponytail: প্রতিটা edit আলাদা outbox entry; অনেক edit হলে একই note-এর UPDATE গুলো coalesce করা যায়
            outbox.add(OutboxEntity(noteClientId = row.clientId, op = OutboxOp.UPDATE, createdAt = clock.millis()))
        }
        syncScheduler.requestSync()
    }

    override suspend fun delete(id: NoteId) {
        db.withTransaction {
            val row = noteDao.getById(id.value) ?: return@withTransaction
            if (row.serverId == null) {
                // কখনো server-এ যায়নি → সরাসরি মুছো, pending CREATE/UPDATE-ও বাতিল
                noteDao.deleteById(row.id)
                outbox.removeAllFor(row.clientId)
            } else {
                noteDao.update(row.copy(deleted = true, syncStatus = SyncStatus.PENDING))
                outbox.add(OutboxEntity(noteClientId = row.clientId, op = OutboxOp.DELETE, createdAt = clock.millis()))
            }
        }
        syncScheduler.requestSync()
    }
}
```

### ধাপ ৩: Sync engine — push

```kotlin
class SyncEngine @Inject constructor(
    private val db: NoteDatabase,
    private val noteDao: NoteDao,
    private val outbox: OutboxDao,
    private val api: NoteApi,
    private val syncState: SyncStateStore,
) {
    /** সফল হলে true। Transient error-এ false — WorkManager retry করবে। */
    suspend fun push(): Boolean {
        while (true) {
            val batch = outbox.peek()
            if (batch.isEmpty()) return true
            for (entry in batch) {
                val note = noteDao.getByClientId(entry.noteClientId)
                if (note == null) { outbox.remove(entry.seq); continue }      // ইতিমধ্যে মুছে গেছে

                val result = safeApiCall {
                    when (entry.op) {
                        OutboxOp.CREATE -> api.create(
                            key = note.clientId,                               // idempotency
                            body = CreateNoteRequest(note.title, note.body, note.clientId),
                        ).let { dto -> AckResult.Saved(dto.id, dto.version) }
                        OutboxOp.UPDATE -> api.update(
                            id = note.serverId ?: error("UPDATE before CREATE ack"),
                            version = note.serverVersion.toString(),
                            body = mapOf("title" to note.title, "body" to note.body),
                        ).let { dto -> AckResult.Saved(dto.id, dto.version) }
                        OutboxOp.DELETE -> {
                            api.delete(note.serverId!!)
                            AckResult.Deleted
                        }
                    }
                }

                when (result) {
                    is Outcome.Success -> db.withTransaction {
                        when (val ack = result.data) {
                            is AckResult.Saved -> noteDao.markSynced(note.clientId, ack.serverId, ack.version)
                            AckResult.Deleted -> noteDao.deleteByClientId(note.clientId)   // tombstone সরাও
                        }
                        outbox.remove(entry.seq)
                    }
                    is Outcome.Failure -> when (result.error) {
                        AppError.Conflict -> resolveConflict(note, entry)
                        AppError.NotFound -> if (entry.op == OutboxOp.DELETE) {
                            db.withTransaction { noteDao.deleteByClientId(note.clientId); outbox.remove(entry.seq) }
                        } else markFailed(note, entry)
                        else -> if (result.error.isRetryable) {
                            outbox.bumpAttempts(entry.seq)
                            return false                                         // ক্রম রক্ষা — পরে আবার
                        } else markFailed(note, entry)                           // 400/403 — retry বৃথা
                    }
                }
            }
        }
    }

    private suspend fun resolveConflict(local: NoteEntity, entry: OutboxEntity) {
        // Merge কৌশল: server-এর সর্বশেষ আনো, field-ভিত্তিক মেলাও
        val serverDto = (safeApiCall { api.getNote(local.serverId!!) } as? Outcome.Success)?.data ?: return
        val base = noteDao.getBaseSnapshot(local.clientId)          // শেষ synced অবস্থা (ঐচ্ছিক table)
        val merged = mergeNote(base = base, local = local, remote = serverDto)
        db.withTransaction {
            noteDao.update(merged.copy(serverVersion = serverDto.version, syncStatus = SyncStatus.PENDING))
            // outbox entry থাকছে — পরের loop-এ নতুন version দিয়ে আবার UPDATE যাবে
        }
    }

    private suspend fun markFailed(note: NoteEntity, entry: OutboxEntity) = db.withTransaction {
        noteDao.setStatus(note.clientId, SyncStatus.FAILED)
        outbox.remove(entry.seq)                                     // UI-তে "sync ব্যর্থ — আবার চেষ্টা?" দেখাবে
    }
}

sealed interface AckResult {
    data class Saved(val serverId: Long, val version: Int) : AckResult
    data object Deleted : AckResult
}
```

### ধাপ ৪: Merge function (pure — সহজে test)

```kotlin
/** তিন-পথ merge: base (শেষ synced), local, remote। দুজনেই একই field বদলালে remote জেতে, local কপি রাখি। */
fun mergeNote(base: NoteEntity?, local: NoteEntity, remote: NoteDto): NoteEntity {
    fun <T> pick(baseV: T?, localV: T, remoteV: T): T = when {
        localV == remoteV -> localV
        baseV == localV -> remoteV          // শুধু remote বদলেছে
        baseV == remoteV -> localV          // শুধু local বদলেছে
        else -> remoteV                     // দুজনেই — নীতি অনুযায়ী (এখানে remote)
    }
    val remoteBody = remote.body.orEmpty()
    val bothChangedBody = base != null && base.body != local.body && base.body != remoteBody && local.body != remoteBody
    return local.copy(
        title = pick(base?.title, local.title, remote.title),
        body = if (bothChangedBody) "$remoteBody\n\n--- এই device-এর সংস্করণ ---\n${local.body}"
               else pick(base?.body, local.body, remoteBody),
        pinned = pick(base?.pinned, local.pinned, remote.isPinned),
    )
}
```

```kotlin
class MergeNoteTest {
    @Test fun `ভিন্ন field বদল — দুটোই থাকে`() {
        val base = entity(title = "A", body = "x")
        val local = base.copy(title = "A2")
        val remote = dto(title = "A", body = "y")
        val m = mergeNote(base, local, remote)
        assertEquals("A2", m.title); assertEquals("y", m.body)
    }
    @Test fun `একই body দুজন বদলালে কিছুই হারায় না`() {
        val m = mergeNote(entity(body = "x"), entity(body = "local"), dto(body = "remote"))
        assertTrue("local" in m.body && "remote" in m.body)
    }
}
```

### ধাপ ৫: Pull

```kotlin
suspend fun pull(): Boolean {
    val since = syncState.lastPulledServerTime()               // server-এর সময় — clock skew নিরাপদ
    val res = safeApiCall { api.changesSince(since) } as? Outcome.Success ?: return false
    db.withTransaction {
        res.data.deletedIds.forEach { noteDao.deleteByServerId(it) }
        res.data.items.forEach { dto ->
            val local = noteDao.getByServerId(dto.id) ?: noteDao.getByClientId(dto.clientId)
            when {
                local == null -> noteDao.insert(dto.toEntity(SyncStatus.SYNCED))
                local.syncStatus == SyncStatus.SYNCED -> noteDao.update(dto.toEntity(SyncStatus.SYNCED).copy(id = local.id))
                else -> Unit    // local-এ pending বদল আছে — push-এর conflict handling সামলাবে
            }
        }
    }
    syncState.setLastPulledServerTime(res.data.serverTime)
    return true
}
```

### ধাপ ৬: Worker ও scheduling (সংক্ষেপে — অধ্যায় ২১)

```kotlin
@HiltWorker
class SyncWorker @AssistedInject constructor(
    @Assisted ctx: Context, @Assisted params: WorkerParameters,
    private val engine: SyncEngine,
) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result =
        if (engine.push() && engine.pull()) Result.success() else Result.retry()
}

class SyncScheduler @Inject constructor(private val workManager: WorkManager) {
    fun requestSync() {
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        workManager.enqueueUniqueWork("sync", ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }
}
```

### ধাপ ৭: UI — sync অবস্থা দেখানো

```kotlin
@Composable
fun SyncBadge(status: SyncStatus) {
    when (status) {
        SyncStatus.SYNCED -> Icon(Icons.Default.CloudDone, contentDescription = "সিঙ্ক হয়েছে", tint = MaterialTheme.colorScheme.outline)
        SyncStatus.PENDING -> Icon(Icons.Default.CloudUpload, contentDescription = "সিঙ্কের অপেক্ষায়")
        SyncStatus.FAILED -> Icon(Icons.Default.CloudOff, contentDescription = "সিঙ্ক ব্যর্থ", tint = MaterialTheme.colorScheme.error)
    }
}
// Top bar-এ: "৩টা পরিবর্তন সিঙ্কের অপেক্ষায়" — observePendingCount()
// Offline banner: connectivityFlow() (অধ্যায় ১২)
```

## 🔍 Code walkthrough

- Note + outbox একই `withTransaction`-এ — crash হলেও অর্ধেক অবস্থা নেই।
- `serverId == null` হলে delete সরাসরি — server কখনো জানেইনি, tombstone অপ্রয়োজনীয়।
- Push-এ retryable error হলে **থেমে যাও** (`return false`) — পরের entry পাঠালে ক্রম ভাঙত (UPDATE আগে, CREATE পরে)।
- 409 → merge → আবার PENDING; outbox entry থাকে, পরের loop-এ নতুন version দিয়ে যায়।
- Pull-এ local pending row overwrite করা হয় না — user-এর অসমাপ্ত কাজ রক্ষা।
- `lastPulledServerTime` server-এর — device clock ভুল হলেও কিছু বাদ পড়ে না।

## 🧪 পরীক্ষার চেকলিস্ট (বাস্তব device)

| দৃশ্য | প্রত্যাশা |
|---|---|
| Airplane mode-এ ৩টা note লেখো | সাথে সাথে দেখা যায়, ⏳ চিহ্ন, "৩টা অপেক্ষায়" |
| Airplane mode বন্ধ | কয়েক সেকেন্ডে ✓, server-এ ৩টাই, duplicate নেই |
| লিখে সাথে সাথে app swipe করে বন্ধ | পরে network এলে sync হয় (WorkManager) |
| Process death (`adb shell am kill`) sync চলাকালীন | আবার চালু হলে retry, duplicate নেই (idempotency) |
| Server timeout ভান (MockWebServer `SocketPolicy.NO_RESPONSE`) | Retry, একটাই note |
| দুই device-এ offline-এ একই note-এর ভিন্ন field বদল | দুটো বদলই থাকে |
| একই field বদল | দুটো সংস্করণই body-তে |
| Device-এর ঘড়ি ১ দিন পিছিয়ে | Pull-এ কিছু বাদ পড়ে না |
| এক device-এ delete, আরেকটায় offline edit | নীতি অনুযায়ী (ঠিক করে test লেখো) |

Automated: `SyncEngine`-এর জন্য fake `NoteApi` + in-memory Room দিয়ে উপরের প্রতিটা দৃশ্য JVM test-এ।

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| UI API response সরাসরি দেখায়, DB-ও আছে | দুই উৎস, অমিল | UI শুধু DB |
| Note ও outbox আলাদা transaction | Crash-এ হারানো বদল | এক transaction |
| Idempotency key নেই | Timeout retry-তে duplicate | Client UUID |
| Device সময় দিয়ে "কোনটা নতুন" | Clock skew-এ ভুল জেতে | Server version/time |
| সরাসরি row delete | অন্য device/server জানে না | Tombstone |
| Pull-এ pending row overwrite | User-এর offline কাজ হারায় | Pending রক্ষা |
| সব error-এ retry চিরকাল | 400-এ অসীম loop, battery | Permanent error → FAILED |
| ViewModel-এ sync | App বন্ধে থামে | WorkManager |

## 🏋️ অনুশীলন

1. **সহজ:** Top bar-এ pending count ও offline banner যোগ করো।
2. **মাঝারি:** একই note-এর পরপর ৫টা UPDATE outbox-এ একটায় coalesce করো (`ponytail` comment-এর upgrade)। Test লেখো।
3. **মাঝারি:** FAILED note-এ "আবার চেষ্টা" বাটন — outbox-এ আবার যোগ করে।
4. **কঠিন:** `mergeNote` "delete বনাম edit" নীতি সহ বাড়াও; truth table ধরে test।
5. **কঠিন:** উপরের "পরীক্ষার চেকলিস্ট" বাস্তব phone-এ চালাও এবং ফল লিখে রাখো।

```quiz
Network timeout-এর পর POST retry করলে duplicate note এড়ানোর সবচেয়ে ভালো উপায় কী?
- Retry বন্ধ রাখা
+ Client-এ তৈরি idempotency key (UUID) পাঠানো, যাতে server একই key আবার দেখলে নতুন তৈরি না করে
- Timeout বাড়ানো
> Timeout-এ জানা যায় না request পৌঁছেছিল কি না। Idempotency key দিয়ে retry নিরাপদ হয়।
```

## ✅ Checkpoint

- [ ] Offline-first-এর read ও write path আঁকতে পারো
- [ ] Outbox pattern transaction-সহ লিখতে পারো
- [ ] Idempotency কেন দরকার উদাহরণ দিয়ে বোঝাতে পারো
- [ ] তিন conflict কৌশলের সুবিধা-অসুবিধা ও three-way merge জানো
- [ ] Tombstone ও clock skew সমস্যা সমাধান করতে পারো
- [ ] Airplane mode/process death/reconnect দৃশ্য test করতে পারো

## 📚 Official references

- [Build an offline-first app](https://developer.android.com/topic/architecture/data-layer/offline-first)
- [Data layer](https://developer.android.com/topic/architecture/data-layer)
- [WorkManager overview](https://developer.android.com/topic/libraries/architecture/workmanager)
- [Room transactions (`withTransaction`)](https://developer.android.com/reference/kotlin/androidx/room/package-summary#(androidx.room.RoomDatabase).withTransaction(kotlin.coroutines.SuspendFunction0))
- [Now in Android — offline-first sync](https://github.com/android/nowinandroid/blob/main/docs/ArchitectureLearningJourney.md)
- [Idempotency keys (IETF draft)](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)
