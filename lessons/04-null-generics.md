# অধ্যায় 4: Null safety, generics ও collections

## 🎯 শেখার লক্ষ্য

- Nullable type, safe-call `?.`, Elvis `?:`, smart cast ব্যবহার করতে এবং `!!` এড়াতে
- `List`/`Set`/`Map`, read-only বনাম mutable, immutable update করতে
- Generic function/class লিখতে এবং `in`/`out` variance বুঝতে
- Type-safe `Result` model বানাতে
- "Missing", "empty", "loading", "failure" — এই চারটা অবস্থাকে আলাদা করে model করতে

## 📋 পূর্বশর্ত

- অধ্যায় ২ (collection operation), অধ্যায় ৩ (sealed, data class)

## 💡 মূল ধারণা

### Nullable type

Kotlin-এ `String` কখনো null হতে পারে না। null রাখতে চাইলে স্পষ্ট করে `String?` লিখতে হয়:

```kotlin
var title: String = "Kotlin"
// title = null              // ❌ compile error
var subtitle: String? = null  // ✅
```

এতে **NullPointerException** compile time-এই বেশিরভাগ ধরা পড়ে।

### Null-এর সাথে কাজ করার উপায়

```kotlin
val subtitle: String? = readSubtitle()

// 1. Safe call — null হলে পুরো expression null
val len: Int? = subtitle?.length

// 2. Elvis — null হলে বিকল্প মান
val shown: String = subtitle ?: "(উপশিরোনাম নেই)"
val n: Int = subtitle?.length ?: 0

// 3. Elvis দিয়ে early return / throw
fun render(s: String?): String {
    val safe = s ?: return "খালি"
    return safe.uppercase()
}

// 4. Smart cast — null check-এর পরে compiler নিজেই non-null ধরে
if (subtitle != null) {
    println(subtitle.length) // এখানে subtitle: String
}

// 5. let — null না হলে block চালাও
subtitle?.let { println("উপশিরোনাম: $it") }

// 6. !! — "আমি নিশ্চিত null না"; ভুল হলে crash
val risky = subtitle!!.length  // ⚠️ এড়াও
```

> **নিয়ম:** `!!` দেখলেই প্রশ্ন করো: "null হলে কী হওয়া উচিত?" — সেই উত্তরটা Elvis বা `if` দিয়ে লেখো।

### Platform type (Java থেকে আসা মান)

Android-এর অনেক API Java-তে লেখা। Annotation না থাকলে Kotlin জানে না null হবে কি না — type দেখায় `String!`। এগুলোকে নিজে nullable ধরে নিরাপদে handle করো:

```kotlin
val extra: String? = intent.getStringExtra("note_id") // সবসময় nullable ধরো
```

### Collections: read-only বনাম mutable

| Read-only | Mutable | বৈশিষ্ট্য |
|---|---|---|
| `List<T>` | `MutableList<T>` | ক্রম আছে, duplicate চলে |
| `Set<T>` | `MutableSet<T>` | duplicate নেই |
| `Map<K, V>` | `MutableMap<K, V>` | key → value |

```kotlin
val tags = setOf("kotlin", "android", "kotlin")      // [kotlin, android]
val byId = mapOf(1L to "Kotlin", 2L to "Compose")
println(byId[1L])            // Kotlin
println(byId[3L])            // null — Map lookup সবসময় nullable
println(byId.getOrDefault(3L, "?"))
```

### Immutable update

State বদলাতে mutable list-এ add না করে **নতুন collection** বানাও:

```kotlin
val old = listOf("A", "B")
val added = old + "C"                       // [A, B, C]
val removed = old - "A"                     // [B]
val replaced = old.map { if (it == "B") "B2" else it }

val oldMap = mapOf("a" to 1)
val newMap = oldMap + ("b" to 2)            // নতুন map
val updated = oldMap.toMutableMap().apply { this["a"] = 10 }.toMap()
```

কেন? কারণ Compose ও StateFlow **নতুন reference** দেখে বোঝে state বদলেছে (অধ্যায় ৮, ১২)। একই list-এ add করলে UI আপডেট নাও হতে পারে।

### আরও কিছু দরকারি operator

```kotlin
data class Note(val id: Long, val subject: String, val minutes: Int)
val notes = listOf(Note(1, "Math", 30), Note(2, "Physics", 20), Note(3, "Math", 45))

notes.groupBy { it.subject }                  // Map<String, List<Note>>
notes.associateBy { it.id }                   // Map<Long, Note> — id দিয়ে দ্রুত খোঁজা
notes.sumOf { it.minutes }                    // 95
notes.partition { it.minutes >= 30 }          // Pair(>=30, <30)
notes.distinctBy { it.subject }               // প্রতি subject-এর প্রথমটা
notes.sortedByDescending { it.minutes }
notes.mapNotNull { it.subject.takeIf { s -> s.startsWith("M") } } // null বাদ দিয়ে map
notes.flatMap { listOf(it.subject, it.subject.lowercase()) }
notes.fold(0) { acc, n -> acc + n.minutes }   // নিজে accumulate
```

### Generics

একই logic বিভিন্ন type-এর জন্য:

```kotlin
fun <T> List<T>.secondOrNull(): T? = if (size >= 2) this[1] else null

class Box<T>(val value: T)

// Constraint: T অবশ্যই Comparable
fun <T : Comparable<T>> maxOf3(a: T, b: T, c: T): T = maxOf(a, maxOf(b, c))
```

### Variance: `out` ও `in`

প্রশ্ন: `List<String>` কি `List<Any>`-এর জায়গায় দেওয়া যাবে? হ্যাঁ — কারণ Kotlin-এর `List<out E>`। `out` মানে এই type শুধু **বের করে দেয় (produce)**, কখনো নেয় না, তাই subtype নিরাপদ।

```kotlin
interface Source<out T> { fun next(): T }        // producer — covariant
interface Sink<in T> { fun put(item: T) }        // consumer — contravariant

val strings: Source<String> = object : Source<String> { override fun next() = "hi" }
val anys: Source<Any> = strings                  // ✅ out

val anySink: Sink<Any> = object : Sink<Any> { override fun put(item: Any) = println(item) }
val stringSink: Sink<String> = anySink           // ✅ in — যে Any নিতে পারে সে String-ও নিতে পারে
```

মনে রাখার কৌশল: **P**roducer **o**ut, **C**onsumer **in**।

`MutableList<T>` invariant — কারণ সে নেয়ও, দেয়ও। তাই `MutableList<String>` কে `MutableList<Any>` হিসেবে দেওয়া যায় না (দিলে কেউ ভেতরে `Int` ঢুকিয়ে দিত)।

### Type-safe result model

Exception ছুড়ে দেওয়ার বদলে ফলাফলকেই type বানাই:

```kotlin
sealed interface Outcome<out T> {
    data class Success<T>(val data: T) : Outcome<T>
    data class Failure(val error: AppError) : Outcome<Nothing>
}

sealed interface AppError {
    data object Network : AppError
    data object NotFound : AppError
    data class Server(val code: Int) : AppError
}
```

- `out T` + `Outcome<Nothing>` এর জন্য `Failure` যেকোনো `Outcome<Note>`, `Outcome<List<Note>>` হিসেবে চলে। `Nothing` সব type-এর subtype।
- Kotlin stdlib-এ `Result<T>` আছে (`runCatching { }`), কিন্তু তার error type শুধু `Throwable` — domain-এর আলাদা error (NotFound, Unauthorized) প্রকাশ করতে নিজের sealed type পরিষ্কার।

## ❓ কেন ব্যবহার করব

- Null safety = Android-এর সবচেয়ে সাধারণ crash (NPE) প্রায় নির্মূল
- Read-only collection + immutable update = Compose/StateFlow ঠিকমতো পরিবর্তন ধরে
- Generic `Outcome<T>` = সব repository একই ভাষায় সফল/ব্যর্থ জানায়
- আলাদা state model = "খালি list" আর "এখনো load হয়নি" গুলিয়ে ভুল UI দেখানো বন্ধ

## ⚖️ কখন কোনটা

| পরিস্থিতি | ব্যবহার করো | এড়াও |
|---|---|---|
| মান সত্যিই না থাকতে পারে | `T?` | Empty string `""` দিয়ে "নেই" বোঝানো |
| Null হলে default | `?:` | `if (x != null) x else ...` লম্বা করে |
| Null হলে কাজ থামাও | `?: return` | Nested `if` |
| "নিশ্চিত" null না | আগে check/`requireNotNull(x) { "কেন" }` | `!!` |
| ID দিয়ে বারবার খোঁজা | `associateBy` → Map | List-এ বারবার `first {}` |
| Error-এর ধরন UI-তে আলাদা দেখাতে হবে | Sealed error type | শুধু `Throwable` |
| Bug/অসম্ভব অবস্থা | Exception (`check`, `error()`) | Result-এ মুড়ে লুকানো |

## 🛠️ ধাপে ধাপে উদাহরণ: চার অবস্থা আলাদা করা

একটা নতুন developer প্রায়ই লেখে:

```kotlin
var notes: List<Note>? = null  // null = loading? না error? না নেই?
var error: String? = null
var isLoading = false
```

এখানে `isLoading = true` আর `error != null` একসাথে হতে পারে — অসম্ভব অবস্থা! সমাধান — sealed type:

```kotlin
// ফাইল: ui/notes/NotesUiState.kt
package com.example.studynotes.ui.notes

import com.example.studynotes.core.model.Note

sealed interface NotesUiState {
    /** প্রথমবার data আনছি, এখনো কিছু নেই */
    data object Loading : NotesUiState

    /** সফল, কিন্তু কোনো note নেই — "প্রথম note লেখো" দেখাব */
    data object Empty : NotesUiState

    /** সফল, note আছে */
    data class Content(val notes: List<Note>, val isRefreshing: Boolean = false) : NotesUiState

    /** ব্যর্থ — কেন এবং আবার চেষ্টা করা যাবে কি না */
    data class Failure(val message: String, val canRetry: Boolean) : NotesUiState
}
```

এবং "missing" (নির্দিষ্ট একটা note খুঁজে না পাওয়া) আলাদা:

```kotlin
sealed interface NoteDetailState {
    data object Loading : NoteDetailState
    data class Found(val note: Note) : NoteDetailState
    data object Missing : NoteDetailState     // delete হয়ে গেছে / ভুল ID
    data class Failure(val message: String) : NoteDetailState
}
```

Repository result → UI state:

```kotlin
fun Outcome<List<Note>>.toUiState(): NotesUiState = when (this) {
    is Outcome.Success -> if (data.isEmpty()) NotesUiState.Empty else NotesUiState.Content(data)
    is Outcome.Failure -> when (error) {
        AppError.Network -> NotesUiState.Failure("ইন্টারনেট সংযোগ নেই", canRetry = true)
        AppError.NotFound -> NotesUiState.Empty
        is AppError.Server -> NotesUiState.Failure("সার্ভার সমস্যা (${error.code})", canRetry = error.code >= 500)
    }
}
```

Generic helper:

```kotlin
inline fun <T, R> Outcome<T>.map(transform: (T) -> R): Outcome<R> = when (this) {
    is Outcome.Success -> Outcome.Success(transform(data))
    is Outcome.Failure -> this   // Outcome<Nothing> তাই Outcome<R> হিসেবে চলে
}

inline fun <T> Outcome<T>.getOrElse(fallback: (AppError) -> T): T = when (this) {
    is Outcome.Success -> data
    is Outcome.Failure -> fallback(error)
}
```

Test:

```kotlin
class NotesUiStateTest {
    @Test fun `খালি list হলে Empty`() {
        assertEquals(NotesUiState.Empty, Outcome.Success(emptyList<Note>()).toUiState())
    }
    @Test fun `4xx server error retry করা যায় না`() {
        val s = Outcome.Failure(AppError.Server(403)).toUiState() as NotesUiState.Failure
        assertFalse(s.canRetry)
    }
    @Test fun `map failure কে অপরিবর্তিত রাখে`() {
        val f: Outcome<Int> = Outcome.Failure(AppError.Network)
        assertEquals(f, f.map { it * 2 })
    }
}
```

## 🔍 Code walkthrough

- `data object Loading` — একটাই instance, `toString()` সুন্দর ("Loading"); state-হীন case-এর জন্য।
- `Content(notes, isRefreshing)` — পুরোনো data দেখিয়ে ওপরে refresh indicator: "loading" মানে সবসময় খালি screen না।
- `is Outcome.Failure -> this` — variance-এর জন্য cast লাগল না।
- `when (error)`-এর ভেতরে `error.code` — smart cast।

```mermaid
stateDiagram-v2
  [*] --> Loading
  Loading --> Content: data আছে
  Loading --> Empty: data নেই
  Loading --> Failure: error
  Failure --> Loading: retry
  Content --> Content: refresh (isRefreshing)
  Empty --> Content: প্রথম note
```

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| `!!` সর্বত্র | Production-এ NPE crash | `?:`, `let`, early return |
| Java API-র মান non-null ধরা | হঠাৎ crash | `String?` ধরে নাও |
| `mutableListOf` public রাখা | বাইরে থেকে বদলায়, UI জানে না | `private` mutable, বাইরে `List` |
| `list.add()` করে StateFlow-এ একই list | UI আপডেট হয় না | `list + item` নতুন list |
| Loading/error/data আলাদা boolean | অসম্ভব combination | Sealed UI state |
| Empty আর Missing গুলানো | ভুল বার্তা | আলাদা case |
| `Map[key]!!` | key না থাকলে crash | `getValue` (স্পষ্ট error) বা `?:` |

## 🏋️ অনুশীলন

1. **সহজ:** `fun initials(name: String?): String` — null/blank হলে "?" , নইলে প্রথম অক্ষর। `!!` ছাড়া।
2. **মাঝারি:** Note list থেকে `Map<Priority, Int>` বানাও — প্রতিটা priority-তে কয়টা note। (`groupingBy { }.eachCount()` খুঁজে দেখো।)
3. **মাঝারি:** `fun <T> List<T>.replaceFirst(predicate: (T) -> Boolean, new: T): List<T>` generic extension লেখো — immutable। Test করো।
4. **কঠিন:** `Outcome`-এ `flatMap` লেখো: `inline fun <T, R> Outcome<T>.flatMap(f: (T) -> Outcome<R>): Outcome<R>`। তারপর `findNote(id).flatMap { validate(it) }` চেইন বানিয়ে test করো।
5. **কঠিন:** একটা search screen-এর state model আঁকো যেখানে আছে: query খালি (idle), খুঁজছে, ফলাফল আছে, ফলাফল নেই, error। Sealed interface লেখো।

```quiz
`sealed interface Outcome<out T>`-এ `Failure` কেন `Outcome<Nothing>`?
- Failure-এ কোনো data থাকে না বলে compile-এর নিয়ম
+ `Nothing` সব type-এর subtype, তাই `out` variance-এর কারণে Failure যেকোনো `Outcome<T>` হিসেবে চলে
- Performance ভালো
> এতে `Failure`-এর জন্য generic parameter লিখতে হয় না, আর `map`-এ cast ছাড়াই `this` ফেরত দেওয়া যায়।
```

## ✅ Checkpoint

- [ ] `?.`, `?:`, smart cast, `let` দিয়ে `!!` ছাড়া null handle করতে পারো
- [ ] Immutable update (`+`, `-`, `map`, `copy`) করতে পারো
- [ ] `groupBy`, `associateBy`, `partition`, `mapNotNull` কখন — জানো
- [ ] `in`/`out` variance এক বাক্যে বোঝাতে পারো
- [ ] Loading/Empty/Content/Failure/Missing আলাদা করে sealed model লিখতে পারো

## 📚 Official references

- [Null safety](https://kotlinlang.org/docs/null-safety.html)
- [Collections overview](https://kotlinlang.org/docs/collections-overview.html) · [Grouping](https://kotlinlang.org/docs/collection-grouping.html)
- [Generics: in, out, where](https://kotlinlang.org/docs/generics.html)
- [Java interop: null safety and platform types](https://kotlinlang.org/docs/java-interop.html#null-safety-and-platform-types)
- [UI layer — UI state](https://developer.android.com/topic/architecture/ui-layer#define-ui-state)
