# অধ্যায় 17: Room ও schema migration

## 🎯 শেখার লক্ষ্য

- SQLite/SQL-এর মৌলিক বিষয় — table, primary key, query, insert/update/delete — বুঝতে
- Room-এর Entity, DAO, Database, Flow query, relation ও transaction লিখতে
- Index দিয়ে query দ্রুত করতে এবং Database Inspector ব্যবহার করতে
- Schema version, migration, exported schema ও auto-migration বুঝতে
- Destructive migration-এর data-loss ঝুঁকি জানতে
- In-memory DAO test ও পুরোনো schema থেকে upgrade test লিখতে

## 📋 পূর্বশর্ত

- অধ্যায় ১২ (Flow), ১৫ (repository, Hilt)
- Dependency: `androidx.room:room-runtime`, `room-ktx`, `room-compiler` (KSP), `room-testing`; Room Gradle plugin (`androidx.room`) schema export-এর জন্য। [Room releases](https://developer.android.com/jetpack/androidx/releases/room) যাচাই করো।

## 💡 মূল ধারণা

### SQL এক নজরে

```sql
CREATE TABLE notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,   -- প্রতিটা row-এর অনন্য পরিচয়
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,      -- SQLite-এ boolean = 0/1
    updated_at INTEGER NOT NULL             -- epoch millis
);

INSERT INTO notes (title, updated_at) VALUES ('Kotlin', 1767225600000);
SELECT * FROM notes WHERE pinned = 1 ORDER BY updated_at DESC LIMIT 20;
UPDATE notes SET pinned = 1 WHERE id = 7;
DELETE FROM notes WHERE id = 7;
SELECT subject, COUNT(*) FROM notes GROUP BY subject;
```

- **Primary key:** row খোঁজার চাবি, অনন্য
- **Foreign key:** অন্য table-এর primary key-র reference — সম্পর্ক
- **Index:** বই-এর সূচিপত্রের মতো; `WHERE`/`ORDER BY`-এর column-এ খোঁজা দ্রুত
- **Transaction:** কয়েকটা কাজ "সব বা কিছুই না"

### Room কী দেয়

Room = SQLite-এর ওপর একটা স্তর:
- **Compile time-এ SQL যাচাই** — ভুল column নাম build-এ ধরা পড়ে
- Kotlin object ↔ row mapping
- `suspend` ও `Flow` support — data বদলালে Flow নতুন মান দেয়
- Migration ও schema version ব্যবস্থাপনা

```mermaid
flowchart LR
  R[Repository] --> DAO["@Dao NoteDao"]
  DAO --> DB["@Database NoteDatabase"]
  DB --> SQL[(SQLite file<br/>notes.db)]
  E["@Entity NoteEntity"] -.table.-> SQL
```

## ❓ কেন Room

- Offline-first-এর ভিত্তি (অধ্যায় ১৮) — local DB = source of truth
- Structured, query-যোগ্য, relation-সহ data
- Flow query → reactive UI বিনা চেষ্টায়

## ⚖️ কখন কোনটা

| Data | কোথায় |
|---|---|
| অনেক structured record, query, relation (notes, messages) | **Room** |
| ছোট key-value setting (theme, last sync time) | DataStore (অধ্যায় ১৯) |
| বড় binary (ছবি, PDF) | File system; DB-তে শুধু path/URI |
| Cache যা হারালে সমস্যা নেই | Room বা OkHttp cache |
| গোপন token | Encrypted storage |

## 🛠️ ধাপে ধাপে উদাহরণ

### ধাপ ১: Setup

```kotlin
// app/build.gradle.kts
plugins {
    alias(libs.plugins.ksp)
    alias(libs.plugins.room)
}
room {
    schemaDirectory("$projectDir/schemas")     // প্রতিটা version-এর schema JSON — git-এ commit করো
}
dependencies {
    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)
    testImplementation(libs.androidx.room.testing)
    androidTestImplementation(libs.androidx.room.testing)
}
```

### ধাপ ২: Entity

```kotlin
// ফাইল: data/local/NoteEntity.kt
@Entity(
    tableName = "notes",
    indices = [
        Index(value = ["updated_at"]),                    // ORDER BY updated_at দ্রুত
        Index(value = ["subject_id"]),                    // foreign key column-এ index সবসময়
        Index(value = ["client_id"], unique = true),      // duplicate আটকাতে (অধ্যায় ১৮)
    ],
    foreignKeys = [
        ForeignKey(
            entity = SubjectEntity::class,
            parentColumns = ["id"],
            childColumns = ["subject_id"],
            onDelete = ForeignKey.SET_NULL,               // subject মুছলে note থাকবে, subject null
        ),
    ],
)
data class NoteEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    @ColumnInfo(name = "client_id") val clientId: String,
    val title: String,
    val body: String = "",
    val pinned: Boolean = false,
    val priority: Priority = Priority.MEDIUM,             // TypeConverter লাগবে
    @ColumnInfo(name = "subject_id") val subjectId: Long? = null,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
)

@Entity(tableName = "subjects")
data class SubjectEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
)
```

### ধাপ ৩: TypeConverter

```kotlin
class Converters {
    @TypeConverter fun priorityToString(p: Priority): String = p.name
    @TypeConverter fun stringToPriority(s: String): Priority =
        Priority.entries.firstOrNull { it.name == s } ?: Priority.MEDIUM
}
```

Enum-কে **name** হিসেবে রাখো, `ordinal` না — enum-এর ক্রম বদলালে ordinal ভুল data দেবে।

### ধাপ ৪: DAO

```kotlin
// ফাইল: data/local/NoteDao.kt
@Dao
interface NoteDao {
    // Flow query — table বদলালেই নতুন list
    @Query("SELECT * FROM notes ORDER BY pinned DESC, updated_at DESC")
    fun observeAll(): Flow<List<NoteEntity>>

    @Query("SELECT * FROM notes WHERE id = :id")
    fun observeById(id: Long): Flow<NoteEntity?>

    @Query("SELECT * FROM notes WHERE title LIKE '%' || :q || '%' ORDER BY updated_at DESC LIMIT :limit")
    suspend fun search(q: String, limit: Int = 50): List<NoteEntity>

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(note: NoteEntity): Long          // নতুন id ফেরত

    @Upsert
    suspend fun upsertAll(notes: List<NoteEntity>)

    @Update
    suspend fun update(note: NoteEntity): Int           // কয়টা row বদলাল

    @Query("UPDATE notes SET pinned = NOT pinned, updated_at = :now WHERE id = :id")
    suspend fun togglePin(id: Long, now: Long)

    @Query("DELETE FROM notes WHERE id = :id")
    suspend fun deleteById(id: Long)

    @Query("SELECT COUNT(*) FROM notes")
    fun observeCount(): Flow<Int>

    // Transaction — সব বা কিছুই না
    @Transaction
    suspend fun replaceAll(notes: List<NoteEntity>) {
        deleteAll()
        upsertAll(notes)
    }

    @Query("DELETE FROM notes")
    suspend fun deleteAll()
}
```

`:id` — bound parameter; SQL injection নিরাপদ। কখনো string জুড়ে query বানাবে না।

### ধাপ ৫: Relation

```kotlin
data class SubjectWithNotes(
    @Embedded val subject: SubjectEntity,
    @Relation(parentColumn = "id", entityColumn = "subject_id")
    val notes: List<NoteEntity>,
)

@Dao
interface SubjectDao {
    @Transaction                                       // relation দুটো query চালায় — consistent রাখতে
    @Query("SELECT * FROM subjects ORDER BY name")
    fun observeSubjectsWithNotes(): Flow<List<SubjectWithNotes>>
}
```

Many-to-many (note ↔ tag) হলে junction table (`NoteTagCrossRef`) + `@Relation(associateBy = Junction(...))`।

### ধাপ ৬: Database

```kotlin
@Database(
    entities = [NoteEntity::class, SubjectEntity::class],
    version = 1,
    exportSchema = true,
)
@TypeConverters(Converters::class)
abstract class NoteDatabase : RoomDatabase() {
    abstract fun noteDao(): NoteDao
    abstract fun subjectDao(): SubjectDao
}
```

Hilt-এ `@Singleton` হিসেবে (অধ্যায় ১৫-এর `DatabaseModule`)।

### ধাপ ৭: Repository-তে mapping

```kotlin
fun NoteEntity.toDomain() = Note(NoteId(id), title, body, priority, pinned, Instant.ofEpochMilli(updatedAt))

class RoomNoteRepository @Inject constructor(
    private val dao: NoteDao,
    private val clock: Clock,
) : NoteRepository {
    override fun observeNotes(): Flow<List<Note>> = dao.observeAll().map { list -> list.map { it.toDomain() } }
    override fun observeNote(id: NoteId): Flow<Note?> = dao.observeById(id.value).map { it?.toDomain() }
    override suspend fun togglePin(id: NoteId) = dao.togglePin(id.value, clock.millis())
    // ...
}
```

Room-এর suspend/Flow API নিজেই background থ্রেডে চলে — `withContext(IO)` লাগে না।

## 🔍 Index, performance ও Database Inspector

- `WHERE`, `ORDER BY`, `JOIN`-এ যে column — সেখানে index
- Foreign key column-এ index না দিলে Room build-এ সতর্ক করে
- Index-এর খরচ: insert/update একটু ধীর, disk বেশি — অপ্রয়োজনীয় index দিও না
- `LIKE '%q%'` index ব্যবহার করতে পারে না; বড় text search-এ **FTS** (`@Fts4` entity)
- একসাথে অনেক insert → এক transaction-এ (`upsertAll(list)`) — আলাদা আলাদা হাজার insert অনেক ধীর

**Database Inspector:** App চালু অবস্থায় **View → Tool Windows → App Inspection → Database Inspector**। Table দেখো, নিজে SQL চালাও, "Live updates" চালু করলে Flow কীভাবে আপডেট হয় দেখো। `EXPLAIN QUERY PLAN SELECT ...` দিয়ে index ব্যবহার হচ্ছে কি না দেখো (`USING INDEX` লেখা আসবে)।

## 🔄 Schema migration

App release-এর পর entity বদলালে (column যোগ, table নতুন), user-এর phone-এ **পুরোনো schema-র DB** আছে। Room-কে বলতে হবে কীভাবে পুরোনো থেকে নতুনে যাবে — না বললে app crash: `IllegalStateException: A migration from 1 to 2 was required but not found`।

```mermaid
flowchart LR
  V1[(v1<br/>notes)] -->|MIGRATION_1_2<br/>color column যোগ| V2[(v2)]
  V2 -->|AutoMigration 2→3<br/>tags table যোগ| V3[(v3)]
  V1 -.->|Room চেইন করে<br/>1→2→3| V3
```

### Manual migration

```kotlin
// v2: notes-এ color column যোগ
val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE notes ADD COLUMN color TEXT DEFAULT NULL")
    }
}
```

```kotlin
data class NoteEntity(
    // ...
    val color: String? = null,          // নতুন field
)
@Database(entities = [...], version = 2, exportSchema = true)
```

জটিল বদল (column rename/type বদল) — SQLite-এ প্রায়ই "নতুন table বানাও → data কপি → পুরোনো মুছো → rename":

```kotlin
val MIGRATION_2_3 = object : Migration(2, 3) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE notes_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
                client_id TEXT NOT NULL,
                title TEXT NOT NULL,
                content TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                priority TEXT NOT NULL DEFAULT 'MEDIUM',
                subject_id INTEGER,
                updated_at INTEGER NOT NULL,
                color TEXT,
                FOREIGN KEY(subject_id) REFERENCES subjects(id) ON DELETE SET NULL
            )
        """.trimIndent())
        db.execSQL("""
            INSERT INTO notes_new (id, client_id, title, content, pinned, priority, subject_id, updated_at, color)
            SELECT id, client_id, title, body, pinned, priority, subject_id, updated_at, color FROM notes
        """.trimIndent())
        db.execSQL("DROP TABLE notes")
        db.execSQL("ALTER TABLE notes_new RENAME TO notes")
        db.execSQL("CREATE INDEX IF NOT EXISTS index_notes_updated_at ON notes(updated_at)")
        db.execSQL("CREATE INDEX IF NOT EXISTS index_notes_subject_id ON notes(subject_id)")
        db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS index_notes_client_id ON notes(client_id)")
    }
}
```

> SQL হাতে লেখার আগে `schemas/…/3.json` ফাইলে Room-এর তৈরি `createSql` দেখে হুবহু মেলাও — migration test এটাই যাচাই করবে।

### Auto-migration

সরল বদল (column/table যোগ) Room নিজে করতে পারে, শর্ত — exported schema:

```kotlin
@Database(
    version = 4,
    entities = [...],
    autoMigrations = [
        AutoMigration(from = 3, to = 4),
        // rename/delete-এর জন্য spec লাগে:
        // AutoMigration(from = 4, to = 5, spec = Migration4To5::class)
    ],
)
abstract class NoteDatabase : RoomDatabase()

@RenameColumn(tableName = "notes", fromColumnName = "content", toColumnName = "body")
class Migration4To5 : AutoMigrationSpec
```

### Destructive migration ⚠️

```kotlin
Room.databaseBuilder(...)
    .fallbackToDestructiveMigration(dropAllTables = true)   // ⚠️ migration না পেলে সব data মুছে দাও
```

**User-এর সব offline note চিরতরে হারাবে**, বিশেষত যেগুলো এখনো server-এ sync হয়নি। শুধু ব্যবহার করো যখন DB পুরোটা server থেকে আবার আনা যায় এমন **cache** এবং unsynced data নেই। Production-এ সাধারণত সত্যিকারের migration লেখো।

## 🧪 Test

### In-memory DAO test

```kotlin
@RunWith(AndroidJUnit4::class)          // Robolectric দিয়ে JVM-এ, বা androidTest-এ device-এ
class NoteDaoTest {
    private lateinit var db: NoteDatabase
    private lateinit var dao: NoteDao

    @Before fun setUp() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), NoteDatabase::class.java)
            .allowMainThreadQueries()       // শুধু test-এ
            .build()
        dao = db.noteDao()
    }
    @After fun tearDown() = db.close()

    @Test fun pinnedFirst() = runTest {
        dao.insert(entity("A", pinned = false, updatedAt = 3))
        dao.insert(entity("B", pinned = true, updatedAt = 1))
        assertEquals(listOf("B", "A"), dao.observeAll().first().map { it.title })
    }

    @Test fun flowEmitsOnChange() = runTest {
        dao.observeAll().test {                              // Turbine
            assertEquals(emptyList<NoteEntity>(), awaitItem())
            val id = dao.insert(entity("Kotlin"))
            assertEquals(listOf("Kotlin"), awaitItem().map { it.title })
            dao.togglePin(id, now = 99)
            assertTrue(awaitItem().single().pinned)
        }
    }

    @Test(expected = SQLiteConstraintException::class)
    fun duplicateClientIdRejected() = runTest {
        dao.insert(entity("A", clientId = "x"))
        dao.insert(entity("B", clientId = "x"))
    }

    private fun entity(title: String, pinned: Boolean = false, updatedAt: Long = 0, clientId: String = UUID.randomUUID().toString()) =
        NoteEntity(clientId = clientId, title = title, pinned = pinned, updatedAt = updatedAt)
}
```

### Migration test

```kotlin
@RunWith(AndroidJUnit4::class)
class MigrationTest {
    @get:Rule
    val helper = MigrationTestHelper(
        InstrumentationRegistry.getInstrumentation(),
        NoteDatabase::class.java,
    )

    @Test fun migrate1To2_keepsData() {
        // পুরোনো v1 schema দিয়ে DB বানিয়ে raw SQL-এ data রাখো
        helper.createDatabase(TEST_DB, 1).use { db ->
            db.execSQL("INSERT INTO subjects (id, name) VALUES (1, 'Math')")
            db.execSQL("INSERT INTO notes (client_id, title, body, pinned, priority, subject_id, updated_at) VALUES ('c1', 'Kotlin', 'b', 1, 'HIGH', 1, 10)")
        }
        // Migration চালাও এবং exported v2 schema-র সাথে মিলিয়ে যাচাই
        helper.runMigrationsAndValidate(TEST_DB, 2, true, MIGRATION_1_2).use { db ->
            db.query("SELECT title, color FROM notes").use { c ->
                assertTrue(c.moveToFirst())
                assertEquals("Kotlin", c.getString(0))
                assertTrue(c.isNull(1))
            }
        }
    }

    @Test fun migrateAll_fromOldestToLatest() {
        helper.createDatabase(TEST_DB, 1).close()
        Room.databaseBuilder(ApplicationProvider.getApplicationContext(), NoteDatabase::class.java, TEST_DB)
            .addMigrations(MIGRATION_1_2, MIGRATION_2_3)
            .build().apply { openHelper.writableDatabase.close() }   // খুলতে গিয়ে সব migration চলে
    }

    companion object { const val TEST_DB = "migration-test" }
}
```

`runMigrationsAndValidate`-এর শেষ `true` মানে schema পুরোপুরি মেলাতে হবে (column, type, index, foreign key) — হাতে লেখা SQL-এর ভুল ধরে।

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| Entity বদলে version না বাড়ানো | "Room cannot verify the data integrity" crash | Version বাড়াও + migration |
| Migration না লিখে release | Upgrade-এ crash | Migration + test |
| `fallbackToDestructiveMigration` production-এ | User data হারায় | সত্যিকারের migration |
| `schemas/` git-এ নেই | পুরোনো schema হারিয়ে migration test অসম্ভব | Commit করো |
| Enum `ordinal` store | Enum ক্রম বদলালে ভুল data | `name` |
| Main thread-এ query | `IllegalStateException` | suspend/Flow |
| String জুড়ে SQL | SQL injection | `:param` |
| হাজার আলাদা insert | খুব ধীর | Batch + `@Transaction` |
| বড় ছবি BLOB হিসেবে | `CursorWindow` সীমা, ধীর | File + path |
| Relation query-তে `@Transaction` নেই | অসামঞ্জস্য data | `@Transaction` |

## 🏋️ অনুশীলন

1. **সহজ:** `observeCount()` দিয়ে top bar-এ "১২টা নোট" দেখাও; নতুন note যোগ করলে নিজে বাড়ে।
2. **মাঝারি:** Database Inspector-এ `EXPLAIN QUERY PLAN` চালিয়ে `ORDER BY updated_at` index ব্যবহার করছে কি না দেখো; index সরিয়ে তুলনা।
3. **মাঝারি:** `TagEntity` ও `NoteTagCrossRef` দিয়ে many-to-many বানাও; `NoteWithTags` relation।
4. **কঠিন:** v2→v3 migration (body → content rename) লেখো, migration test পাস করাও, তারপর একই কাজ `AutoMigration` + `@RenameColumn` দিয়ে করে তুলনা করো।
5. **কঠিন:** একটা পুরোনো app version (v1) install করো, কিছু note লেখো, তারপর নতুন version (v3) install করো (`adb install -r`) — data টিকেছে?

```quiz
`fallbackToDestructiveMigration()` দিলে migration না পেলে কী হয়?
- App crash করে
+ সব table মুছে নতুন করে বানায় — সব local data হারায়
- পুরোনো schema রেখে দেয়
> শুধু নিরাপদ যখন DB পুরোটা server থেকে আবার আনা যায় এবং কোনো unsynced data নেই।
```

## ✅ Checkpoint

- [ ] মৌলিক SQL (SELECT/INSERT/UPDATE/DELETE, primary key, index) পড়তে-লিখতে পারো
- [ ] Entity, DAO, Database, TypeConverter, relation লিখতে পারো
- [ ] Flow query কেন UI-কে নিজে আপডেট করে বোঝাতে পারো
- [ ] Manual ও auto migration লিখতে পারো
- [ ] Destructive migration-এর ঝুঁকি বোঝাতে পারো
- [ ] In-memory DAO test ও migration test লিখতে পারো

## 📚 Official references

- [Save data in a local database using Room](https://developer.android.com/training/data-storage/room)
- [Accessing data using Room DAOs](https://developer.android.com/training/data-storage/room/accessing-data)
- [Define relationships between objects](https://developer.android.com/training/data-storage/room/relationships)
- [Migrating Room databases](https://developer.android.com/training/data-storage/room/migrating-db-versions)
- [Test and debug your database](https://developer.android.com/training/data-storage/room/testing-db)
- [Database Inspector](https://developer.android.com/studio/inspect/database)
- [SQLite query planner](https://www.sqlite.org/queryplanner.html)
- [Room releases](https://developer.android.com/jetpack/androidx/releases/room)
