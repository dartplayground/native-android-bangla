# অধ্যায় 3: OOP ও object design

## 🎯 শেখার লক্ষ্য

- Class, constructor, property, method লিখতে
- `object`, `companion object`, `interface`, `abstract class` ও inheritance-এর পার্থক্য বুঝতে
- Encapsulation ও visibility modifier দিয়ে ভেতরের data রক্ষা করতে
- Inheritance-এর চেয়ে composition/delegation বেছে নেওয়ার কারণ বুঝতে
- `data class`, `enum`, `sealed` ও `value class` দিয়ে domain model বানাতে
- Interface দিয়ে implementation আলাদা করে test-এর জন্য **fake** লিখতে

## 📋 পূর্বশর্ত

- অধ্যায় ২: function, lambda, collection

## 💡 মূল ধারণা

### Class ও constructor

```kotlin
class StudyTimer(val subject: String, private var elapsedSeconds: Int = 0) {
    init {
        require(subject.isNotBlank()) { "subject খালি হতে পারে না" }
    }

    val elapsedMinutes: Int
        get() = elapsedSeconds / 60      // computed property — জমা থাকে না

    fun tick(seconds: Int = 1) {
        elapsedSeconds += seconds
    }
}

val t = StudyTimer("Physics")
t.tick(125)
println(t.elapsedMinutes) // 2
// t.elapsedSeconds = 0    // ❌ private
```

- Primary constructor-এ `val`/`var` দিলে সেটা property হয়ে যায়।
- `init` block constructor চলার সময় চলে — validation-এর জায়গা।
- `get()` দিয়ে computed property।

### Visibility

| Modifier | কে দেখতে পায় |
|---|---|
| `public` (default) | সবাই |
| `internal` | একই module (যেমন `:app`) |
| `protected` | নিজে ও subclass |
| `private` | একই class (বা top-level হলে একই file) |

**Encapsulation:** ভেতরের mutable জিনিস `private` রাখো, বাইরে শুধু নিরাপদ উপায় (method/read-only property) দাও। পরে Compose-এ `private val _state = MutableStateFlow(...)` / `val state = _state.asStateFlow()` pattern ঠিক এটাই।

### Inheritance

Kotlin-এ class default-এ **final** — inherit করতে `open` লাগে:

```kotlin
open class Content(val title: String) {
    open fun describe() = "কনটেন্ট: $title"
}

class Video(title: String, val seconds: Int) : Content(title) {
    override fun describe() = "ভিডিও: $title (${seconds / 60} মিনিট)"
}
```

### Abstract class বনাম interface

```kotlin
interface Searchable {
    fun matches(query: String): Boolean
    val priority: Int get() = 0   // default implementation দেওয়া যায়, কিন্তু state রাখা যায় না
}

abstract class Shape {
    abstract fun area(): Double
    fun describe() = "ক্ষেত্রফল ${"%.1f".format(area())}" // common code
}
```

| | `interface` | `abstract class` |
|---|---|---|
| একাধিক implement | ✅ যত খুশি | ❌ একটাই parent |
| State (backing field) | ❌ | ✅ |
| Constructor | ❌ | ✅ |
| কখন | "কী করতে পারে" চুক্তি (contract) | কাছাকাছি class-এর common code |

### `object` ও `companion object`

```kotlin
object AppConfig {                     // singleton — একটাই instance
    const val MAX_TITLE = 80
}

class Note private constructor(val title: String) {
    companion object {                 // class-এর সঙ্গে যুক্ত static-এর মতো
        fun create(raw: String): Note? =
            raw.trim().takeIf { it.isNotEmpty() && it.length <= AppConfig.MAX_TITLE }?.let(::Note)
    }
}

val n = Note.create("  Kotlin  ") // factory দিয়ে বানানো, ভুল input-এ null
```

### Composition ও delegation

"**is-a**" (inheritance) এর চেয়ে "**has-a**" (composition) সাধারণত ভালো — কম coupling, সহজ test।

```kotlin
interface Logger { fun log(msg: String) }
class ConsoleLogger : Logger { override fun log(msg: String) = println("LOG: $msg") }

// Composition: logger ভেতরে আছে
class NoteSaver(private val logger: Logger) {
    fun save(title: String) { logger.log("saved $title") }
}

// Delegation: `by` দিয়ে interface-এর সব method অন্য object-এ পাঠানো
class TimestampLogger(private val inner: Logger) : Logger by inner {
    override fun log(msg: String) = inner.log("${System.currentTimeMillis()} $msg")
}
```

Property delegation-ও আছে — `by lazy { }` (প্রথম ব্যবহারে একবার হিসাব), পরে Compose-এ `by remember { mutableStateOf() }` দেখবে।

### Data class

Data রাখার জন্য — `equals`, `hashCode`, `toString`, `copy`, destructuring নিজে থেকে তৈরি হয়:

```kotlin
data class Note(
    val id: Long,
    val title: String,
    val body: String = "",
    val pinned: Boolean = false,
)

val a = Note(1, "Kotlin")
val b = a.copy(pinned = true)       // immutable update — a বদলায়নি
println(a == Note(1, "Kotlin"))     // true (content তুলনা)
val (id, title) = a                 // destructuring
```

### Enum

নির্দিষ্ট কয়েকটা মানের একটা — প্রতিটা মান একই আকারের:

```kotlin
enum class Priority(val label: String) {
    LOW("কম"), MEDIUM("মাঝারি"), HIGH("জরুরি");
    fun isUrgent() = this == HIGH
}
```

### Sealed class / interface

নির্দিষ্ট কয়েকটা **ধরন**, কিন্তু প্রতিটার ভেতরে আলাদা data থাকতে পারে। `when` সব case handle করেছে কি না compiler যাচাই করে (**exhaustive**):

```kotlin
sealed interface SaveResult {
    data class Saved(val id: Long) : SaveResult
    data class Invalid(val reason: String) : SaveResult
    data object Duplicate : SaveResult
}

fun message(r: SaveResult): String = when (r) {
    is SaveResult.Saved -> "সংরক্ষিত (#${r.id})"   // smart cast — r.id সরাসরি
    is SaveResult.Invalid -> "ভুল: ${r.reason}"
    SaveResult.Duplicate -> "আগেই আছে"
    // else লাগবে না; নতুন case যোগ করলে compiler এখানে error দেবে ✅
}
```

### Value class

একটা মানকে আলাদা type দেয় — runtime-এ অতিরিক্ত object খরচ (প্রায়) নেই:

```kotlin
@JvmInline value class NoteId(val value: Long)
@JvmInline value class UserId(val value: Long)

fun open(id: NoteId) { /* ... */ }
// open(UserId(5))  // ❌ compile error — ভুল ID পাঠানো আটকে গেল
```

## ❓ কেন ব্যবহার করব

- **Data class + `copy`** = immutable state; Compose ঠিক এটাই পছন্দ করে (অধ্যায় ৮)
- **Sealed** = UI state (`Loading/Success/Error`) ও result model-এ "ভুলে কোনো case বাদ পড়া" অসম্ভব
- **Interface** = আসল database/network-এর বদলে test-এ fake বসানো যায় (অধ্যায় ১৫-এ Hilt দিয়ে স্বয়ংক্রিয়)
- **Value class** = `Long` ID গুলিয়ে ফেলার bug compile time-এ ধরা

## ⚖️ কখন কোনটা

| প্রয়োজন | বেছে নাও |
|---|---|
| শুধু data, তুলনা/copy লাগবে | `data class` |
| নির্দিষ্ট মান, সব একই আকার | `enum class` |
| নির্দিষ্ট ধরন, প্রতিটার আলাদা data | `sealed interface` + `data class`/`data object` |
| একটা primitive-কে আলাদা অর্থ দেওয়া | `value class` |
| পুরো app-এ একটাই, state-হীন | `object` |
| Behavior-এর চুক্তি, একাধিক implementation | `interface` |
| Shared code + state, কাছাকাছি class | `abstract class` (কম ব্যবহার করো) |
| অন্য class-এর ক্ষমতা ধার নেওয়া | Composition/`by` delegation, inheritance না |

> ⚠️ **Singleton `object`-এ mutable state** রাখা বিপজ্জনক — test-এ এক test-এর state আরেকটায় চলে যায়। Dependency injection (অধ্যায় ১৫) দিয়ে instance পাঠানো ভালো।

## 🛠️ ধাপে ধাপে উদাহরণ: StudyNotes-এর domain model ও repository interface

```kotlin
// ফাইল: core/model/Note.kt
package com.example.studynotes.core.model

@JvmInline
value class NoteId(val value: Long)

enum class Priority { LOW, MEDIUM, HIGH }

data class Note(
    val id: NoteId,
    val title: String,
    val body: String = "",
    val priority: Priority = Priority.MEDIUM,
    val pinned: Boolean = false,
) {
    init {
        require(title.isNotBlank()) { "title খালি" }
    }
}
```

```kotlin
// ফাইল: core/data/NoteRepository.kt
package com.example.studynotes.core.data

import com.example.studynotes.core.model.Note
import com.example.studynotes.core.model.NoteId

sealed interface SaveResult {
    data class Saved(val id: NoteId) : SaveResult
    data class Invalid(val reason: String) : SaveResult
}

/** UI জানে না data কোথায় থাকে — memory, Room, না server। শুধু এই চুক্তি জানে। */
interface NoteRepository {
    fun all(): List<Note>
    fun find(id: NoteId): Note?
    fun save(title: String, body: String): SaveResult
    fun togglePin(id: NoteId)
}
```

```kotlin
// ফাইল: core/data/InMemoryNoteRepository.kt
package com.example.studynotes.core.data

import com.example.studynotes.core.model.Note
import com.example.studynotes.core.model.NoteId

class InMemoryNoteRepository : NoteRepository {
    private val notes = mutableListOf<Note>()   // encapsulated — বাইরে থেকে সরাসরি বদলানো যায় না
    private var nextId = 1L

    override fun all(): List<Note> =
        notes.sortedWith(compareByDescending<Note> { it.pinned }.thenBy { it.title })

    override fun find(id: NoteId): Note? = notes.firstOrNull { it.id == id }

    override fun save(title: String, body: String): SaveResult {
        val clean = title.trim()
        if (clean.isEmpty()) return SaveResult.Invalid("শিরোনাম দাও")
        if (clean.length > 80) return SaveResult.Invalid("শিরোনাম ৮০ অক্ষরের বেশি")
        val note = Note(NoteId(nextId++), clean, body.trim())
        notes += note
        return SaveResult.Saved(note.id)
    }

    override fun togglePin(id: NoteId) {
        val index = notes.indexOfFirst { it.id == id }
        if (index >= 0) notes[index] = notes[index].copy(pinned = !notes[index].pinned)
    }
}
```

### Fake implementation দিয়ে test

UI-র কোনো logic test করতে আসল storage লাগবে না — একটা fake বানাই যেটা আমরা নিয়ন্ত্রণ করি:

```kotlin
// ফাইল: app/src/test/.../FakeNoteRepository.kt
class FakeNoteRepository(initial: List<Note> = emptyList()) : NoteRepository {
    val saved = mutableListOf<Pair<String, String>>()   // test-এ যাচাই করার জন্য
    private val notes = initial.toMutableList()
    var nextResult: SaveResult = SaveResult.Saved(NoteId(99))

    override fun all() = notes.toList()
    override fun find(id: NoteId) = notes.firstOrNull { it.id == id }
    override fun save(title: String, body: String): SaveResult {
        saved += title to body
        return nextResult
    }
    override fun togglePin(id: NoteId) = Unit
}
```

```kotlin
// যে class-টা test করব — repository interface-এর ওপর নির্ভর করে, আসল class-এর ওপর না
class NoteEditor(private val repo: NoteRepository) {
    fun submit(title: String, body: String): String = when (val r = repo.save(title, body)) {
        is SaveResult.Saved -> "সংরক্ষিত"
        is SaveResult.Invalid -> r.reason
    }
}

class NoteEditorTest {
    @Test fun `invalid হলে কারণ দেখায়`() {
        val fake = FakeNoteRepository().apply { nextResult = SaveResult.Invalid("শিরোনাম দাও") }
        assertEquals("শিরোনাম দাও", NoteEditor(fake).submit("", ""))
        assertEquals(listOf("" to ""), fake.saved)
    }
}
```

## 🔍 Code walkthrough

- `NoteRepository` interface → `InMemoryNoteRepository` (এখন) → `RoomNoteRepository` (অধ্যায় ১৭)। UI code একবারও বদলাতে হবে না।
- `compareByDescending { it.pinned }.thenBy { it.title }` — pinned আগে, তারপর বর্ণানুক্রমে।
- `notes[index].copy(pinned = ...)` — পুরোনো object বদলাইনি, নতুনটা বসিয়েছি।
- `NoteEditor(repo: NoteRepository)` — dependency constructor-এ আসছে (**constructor injection**)। Test-এ fake, app-এ আসল।

```mermaid
classDiagram
  class NoteRepository {
    <<interface>>
    +all() List~Note~
    +save(title, body) SaveResult
  }
  NoteRepository <|.. InMemoryNoteRepository
  NoteRepository <|.. FakeNoteRepository
  NoteRepository <|.. RoomNoteRepository : অধ্যায় ১৭
  NoteEditor --> NoteRepository : ব্যবহার করে
```

## 🐞 Common mistakes

| ভুল | সমস্যা | সমাধান |
|---|---|---|
| `open` ছাড়া inherit করার চেষ্টা | "This type is final" | `open` দাও — অথবা composition ভাবো |
| data class-এ `var` property | `copy`-র সুবিধা নষ্ট, shared mutation bug | সব `val` |
| `enum`-এ আলাদা data রাখার চেষ্টা | প্রতিটা মানে একই field | `sealed` ব্যবহার করো |
| `when`-এ sealed-এর সাথে `else` | নতুন case যোগে compiler সতর্ক করে না | `else` বাদ দাও |
| Singleton-এ mutable list | test পরস্পরকে নষ্ট করে, thread-unsafe | Instance inject করো |
| গভীর inheritance tree | এক জায়গায় বদলে সবখানে ভাঙে | Interface + composition |
| `data class`-এ বড় mutable list রাখা | `equals` ভুল/ধীর | `List` (read-only) ও immutable update |

## 🏋️ অনুশীলন

1. **সহজ:** `Note`-এ `tags: Set<String> = emptySet()` যোগ করো; `copy` দিয়ে একটা tag যোগ করো। *প্রত্যাশিত:* পুরোনো note-এর tag অপরিবর্তিত।
2. **মাঝারি:** `sealed interface StudyItem` বানাও: `Reading(pages: Int)`, `Video(minutes: Int)`, `Quiz(questions: Int)`। `fun estimateMinutes(item: StudyItem)` লেখো (পৃষ্ঠা×২, ভিডিও=মিনিট, প্রশ্ন×1.5)।
3. **মাঝারি:** `InMemoryNoteRepository`-তে `delete(id)` যোগ করো। Interface বদলাতে হবে — fake-ও compile হবে না যতক্ষণ না যোগ করো। এটা ভালো কেন, এক লাইনে লেখো।
4. **কঠিন:** `Logger` interface-এর জন্য `class FilteringLogger(inner: Logger, val minLevel: Int) : Logger by inner` বানাও যেটা শুধু level ≥ minLevel হলে log করে। Test লেখো একটা `RecordingLogger` fake দিয়ে।

```quiz
`SaveResult` sealed হলে `when`-এ `else` না দেওয়ার সুবিধা কী?
- Code ছোট হয়
+ নতুন subtype যোগ করলে compiler সব অসম্পূর্ণ `when` দেখিয়ে দেয়
- Runtime-এ দ্রুত চলে
> Exhaustive `when` হলো compile-time safety net। `else` দিলে নতুন case চুপচাপ else-এ পড়ে যায়।
```

## ✅ Checkpoint

- [ ] Class, `init`, computed property, visibility সহ লিখতে পারো
- [ ] Interface বনাম abstract class কখন — বলতে পারো
- [ ] `data class`, `enum`, `sealed`, `value class` থেকে সঠিকটা বাছতে পারো
- [ ] একটা interface-এর আসল ও fake implementation লিখে test করতে পারো
- [ ] Composition কেন inheritance-এর চেয়ে প্রায়ই ভালো — ব্যাখ্যা করতে পারো

## 📚 Official references

- [Classes](https://kotlinlang.org/docs/classes.html) · [Inheritance](https://kotlinlang.org/docs/inheritance.html)
- [Interfaces](https://kotlinlang.org/docs/interfaces.html) · [Visibility modifiers](https://kotlinlang.org/docs/visibility-modifiers.html)
- [Data classes](https://kotlinlang.org/docs/data-classes.html) · [Sealed classes](https://kotlinlang.org/docs/sealed-classes.html)
- [Enum classes](https://kotlinlang.org/docs/enum-classes.html) · [Inline value classes](https://kotlinlang.org/docs/inline-classes.html)
- [Object declarations](https://kotlinlang.org/docs/object-declarations.html) · [Delegation](https://kotlinlang.org/docs/delegation.html)
- [Use test doubles in Android](https://developer.android.com/training/testing/fundamentals/test-doubles)
