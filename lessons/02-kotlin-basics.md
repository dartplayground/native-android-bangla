# অধ্যায় 2: Kotlin syntax ও function

## 🎯 শেখার লক্ষ্য

- `val`/`var`, type ও type inference বুঝে variable লিখতে
- Condition, loop ও `when` দিয়ে সিদ্ধান্ত নিতে
- Default/named argument সহ function লিখতে
- Lambda ও collection operation (`filter`, `map`, `sortedBy`...) ব্যবহার করতে
- ছোট, pure, testable function চিনতে ও লিখতে

## 📋 পূর্বশর্ত

- অধ্যায় ১ (Android Studio চালু)
- Kotlin code চালানোর জন্য: Studio-তে **File → New → Scratch File → Kotlin**, অথবা [play.kotlinlang.org](https://play.kotlinlang.org)

## 💡 মূল ধারণা

### `val` বনাম `var`

```kotlin
val title = "Kotlin শিখি"   // read-only — আর বদলানো যাবে না
var minutes = 25            // mutable — বদলানো যায়
minutes += 5                // ঠিক আছে
// title = "অন্য কিছু"       // ❌ compile error: Val cannot be reassigned
```

> **নিয়ম:** সবসময় `val` দিয়ে শুরু করো। সত্যিই বদলানো লাগলে তবেই `var`। কম বদলানো data = কম bug।

### Type ও inference

Kotlin statically typed — প্রতিটা variable-এর type compile time-এ জানা। কিন্তু বেশিরভাগ সময় লিখতে হয় না, compiler **অনুমান (infer)** করে:

```kotlin
val count = 10              // Int
val price = 99.5            // Double
val ratio = 0.75f           // Float
val big = 3_000_000_000L    // Long
val ok = true               // Boolean
val letter = 'ক'            // Char
val name: String = "রিনা"   // type নিজে লিখলাম (optional)
```

Public API বা অস্পষ্ট জায়গায় type লিখে দেওয়া ভালো — পড়তে সহজ।

### String template

```kotlin
val n = 3
println("আজ $n টা note লিখেছি")
println("আগামীকাল ${n + 2} টা লিখব")
val multi = """
    শিরোনাম: Kotlin
    সময়: $n ঘণ্টা
""".trimIndent()
```

### Operators

| ধরন | উদাহরণ |
|---|---|
| গাণিতিক | `+ - * / %` (Int/Int = Int, যেমন `7 / 2 == 3`) |
| তুলনা | `== != < > <= >=` (`==` মানে content সমান; `===` মানে একই object) |
| যুক্তি | `&& \|\| !` |
| Range | `1..5` (5 সহ), `1 until 5` বা `1..<5` (5 বাদ), `10 downTo 1 step 2` |
| `in` | `x in 1..10`, `"a" in list` |

### Condition — `if` একটা expression

Kotlin-এ `if` মান ফেরত দেয়, তাই ternary (`? :`) লাগে না:

```kotlin
val minutes = 40
val label = if (minutes >= 30) "ভালো সেশন" else "ছোট সেশন"
```

### `when` — শক্তিশালী switch

```kotlin
fun grade(score: Int): String = when {
    score !in 0..100 -> "ভুল score"
    score >= 80 -> "A+"
    score >= 70 -> "A"
    score >= 60 -> "A-"
    score >= 33 -> "পাস"
    else -> "ফেল"
}

fun dayType(day: String) = when (day) {
    "শুক্র", "শনি" -> "ছুটি"
    else -> "ক্লাস"
}
```

### Loop

```kotlin
for (i in 1..3) println("পৃষ্ঠা $i")
for ((index, topic) in listOf("Kotlin", "Compose").withIndex()) println("$index: $topic")

var left = 3
while (left > 0) {
    println("বাকি $left")
    left--
}

repeat(2) { println("রিভিশন") }
```

বাস্তবে Android code-এ লম্বা `for` loop-এর চেয়ে collection operation বেশি পড়বে (নিচে)।

### Function

```kotlin
fun add(a: Int, b: Int): Int {
    return a + b
}

// Expression body — এক লাইনের function
fun square(x: Int) = x * x

// Default ও named argument
fun formatSession(topic: String, minutes: Int = 25, emoji: String = "📘"): String =
    "$emoji $topic — $minutes মিনিট"

formatSession("Kotlin")                         // 📘 Kotlin — 25 মিনিট
formatSession("Compose", minutes = 50)          // named argument
formatSession(emoji = "🔥", topic = "Flow")     // ক্রম বদলানো যায়
```

কিছু ফেরত না দিলে return type `Unit` (Java-র `void`-এর মতো), লিখতে হয় না।

### Lambda

Lambda হলো নামহীন function, যেটা value হিসেবে পাঠানো যায়:

```kotlin
val double: (Int) -> Int = { x -> x * 2 }
val greet = { name: String -> "হ্যালো $name" }
val isEven: (Int) -> Boolean = { it % 2 == 0 } // এক parameter হলে `it`

println(double(4))  // 8

// Function যেটা lambda নেয় (higher-order function)
fun repeatAction(times: Int, action: (Int) -> Unit) {
    for (i in 1..times) action(i)
}

// শেষ parameter lambda হলে বন্ধনীর বাইরে লেখা যায় — trailing lambda
repeatAction(3) { i -> println("চেষ্টা $i") }
```

Compose-এর পুরো syntax এই trailing lambda-র ওপর দাঁড়িয়ে: `Column { Text("...") }`।

### Collection operations

```kotlin
val minutes = listOf(25, 50, 10, 45, 5)

minutes.filter { it >= 25 }          // [25, 50, 45]
minutes.map { it * 60 }              // সেকেন্ডে
minutes.sum()                        // 135
minutes.sorted()                     // [5, 10, 25, 45, 50]
minutes.maxOrNull()                  // 50
minutes.any { it > 40 }              // true
minutes.all { it > 0 }               // true
minutes.count { it < 30 }            // 3
minutes.first { it > 30 }            // 50
minutes.take(2)                      // [25, 50]
minutes.sumOf { it.toLong() }        // Long sum
```

এগুলো **নতুন list ফেরত দেয়**, মূল list বদলায় না।

## ❓ কেন ব্যবহার করব

- `val` + expression (`if`, `when`) = কম mutable state, কম bug
- Default/named argument = overload-এর জঙ্গল লাগে না; Compose-এর `Modifier = Modifier` pattern এটাই
- Lambda = UI callback (`onClick = { ... }`), Flow operator, coroutine — সবখানে
- Collection operation = উদ্দেশ্য পরিষ্কার: "filter করো, তারপর map" — loop-এর ভেতরের details পড়তে হয় না

## ⚖️ কখন ব্যবহার করব / কখন করব না

| পরিস্থিতি | ভালো | এড়াও |
|---|---|---|
| বদলায় না এমন মান | `val` | `var` |
| ২-৩ ভাগে সিদ্ধান্ত | `if` expression | গভীর nested `if` |
| অনেক ভাগে সিদ্ধান্ত / sealed type | `when` | `if-else if` এর লম্বা চেইন |
| list থেকে নতুন list | `filter`/`map` | হাতে `for` + `mutableList.add` |
| বিশাল list-এ অনেক ধাপ | `asSequence()` | প্রতিধাপে নতুন বড় list |
| Index-based জটিল algorithm | সাধারণ `for` | জোর করে chain |

## 🛠️ ধাপে ধাপে উদাহরণ: StudyNotes-এর প্রথম logic

আমাদের app-এর জন্য study session হিসাব করার ছোট ছোট function বানাই। এটা Android ছাড়াই চলে — তাই সহজে test করা যায়।

```kotlin
// ফাইল: app/src/main/java/com/example/studynotes/core/StudyMath.kt
package com.example.studynotes.core

/** মিনিটকে "১ ঘণ্টা ২০ মিনিট" রূপে লেখে। Pure function: একই input-এ একই output। */
fun formatDuration(totalMinutes: Int): String {
    require(totalMinutes >= 0) { "মিনিট ঋণাত্মক হতে পারে না: $totalMinutes" }
    val hours = totalMinutes / 60
    val minutes = totalMinutes % 60
    return when {
        hours == 0 -> "$minutes মিনিট"
        minutes == 0 -> "$hours ঘণ্টা"
        else -> "$hours ঘণ্টা $minutes মিনিট"
    }
}

/** দিনের লক্ষ্য কত % পূর্ণ হলো, 0..100 এর মধ্যে। */
fun progressPercent(doneMinutes: Int, goalMinutes: Int = 60): Int {
    if (goalMinutes <= 0) return 0
    return (doneMinutes * 100 / goalMinutes).coerceIn(0, 100)
}

/** শুধু বৈধ session রেখে মোট সময়। */
fun totalValidMinutes(sessions: List<Int>): Int =
    sessions.filter { it in 1..240 }.sum()

/** শিরোনাম পরিষ্কার: দুই পাশের space বাদ, ভেতরের একাধিক space এক করা। */
fun cleanTitle(raw: String): String =
    raw.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.joinToString(" ")

fun main() {
    val today = listOf(25, 50, -3, 500, 15)
    val total = totalValidMinutes(today)
    println("মোট: ${formatDuration(total)}")              // মোট: 1 ঘণ্টা 30 মিনিট
    println("লক্ষ্য: ${progressPercent(total)}%")         // লক্ষ্য: 100%
    println(cleanTitle("   Kotlin    এর   basics  "))     // Kotlin এর basics
}
```

### Unit test

```kotlin
// ফাইল: app/src/test/java/com/example/studynotes/core/StudyMathTest.kt
package com.example.studynotes.core

import org.junit.Assert.assertEquals
import org.junit.Test

class StudyMathTest {
    @Test fun `শুধু মিনিট`() = assertEquals("45 মিনিট", formatDuration(45))
    @Test fun `ঘণ্টা ও মিনিট`() = assertEquals("1 ঘণ্টা 5 মিনিট", formatDuration(65))
    @Test fun `ঠিক ঘণ্টা`() = assertEquals("2 ঘণ্টা", formatDuration(120))
    @Test fun `progress 100 এর বেশি হয় না`() = assertEquals(100, progressPercent(200, 60))
    @Test fun `goal শূন্য হলে 0`() = assertEquals(0, progressPercent(10, 0))
    @Test fun `অবৈধ session বাদ`() = assertEquals(40, totalValidMinutes(listOf(10, 0, -5, 30, 999)))
}
```

Test ফাইলের পাশে ▶️ চাপলেই JVM-এ চলবে — phone লাগবে না। Template-এ `testImplementation(libs.junit)` আগে থেকেই থাকে।

## 🔍 Code walkthrough

- `require(...)` — শর্ত না মিললে `IllegalArgumentException` ছোড়ে। ভুল input প্রথমেই ধরা পড়ে।
- `coerceIn(0, 100)` — মানকে সীমার মধ্যে আটকায়; `if` দিয়ে দুইবার তুলনা লাগে না।
- `it in 1..240` — range check, পড়তে ইংরেজি বাক্যের মতো।
- সবগুলো function **pure**: বাইরের কিছু পড়ে না, বদলায় না (no I/O, no global var)। তাই test-এ শুধু input দিয়ে output মেলালেই হয়।

```mermaid
flowchart LR
  A["listOf(25, 50, -3, 500, 15)"] -- filter 1..240 --> B["[25, 50, 15]"]
  B -- sum --> C[90]
  C -- formatDuration --> D["1 ঘণ্টা 30 মিনিট"]
  C -- progressPercent --> E[100]
```

## 🐞 Common mistakes

| ভুল | কেন সমস্যা | ঠিক উপায় |
|---|---|---|
| `7 / 2` থেকে 3.5 আশা করা | Int ভাগে দশমিক কেটে যায় | `7 / 2.0` বা `7.toDouble() / 2` |
| সব জায়গায় `var` | কে কখন বদলাল খুঁজে পাওয়া কঠিন | `val` default |
| `==` দিয়ে reference তুলনা ভাবা | Kotlin-এ `==` হলো `equals()` | Reference চাইলে `===` |
| `list.filter {}` ডেকে ভাবা list বদলেছে | Operation নতুন list দেয় | ফলাফল নতুন `val`-এ রাখো |
| বিশাল function | test ও পড়া কঠিন | ছোট pure function-এ ভাগ করো |
| `first {}` খালি হলে crash | `NoSuchElementException` | `firstOrNull {}` |
| Bangla text-এ `length` দিয়ে অক্ষর গোনা | যুক্তাক্ষর অনেক `Char` | UI-তে দেখানোর জন্য grapheme-কে আলাদা ভাবতে হয় (অধ্যায় ২৩) |

## 🏋️ অনুশীলন

1. **সহজ:** `fun isLongSession(minutes: Int) = ...` লেখো যা ৪৫+ হলে true দেয়। *প্রত্যাশিত:* `isLongSession(45) == true`।
2. **সহজ:** `when` দিয়ে `fun emojiFor(subject: String)` — "Math" → "➗", "Physics" → "⚛️", বাকি → "📘"।
3. **মাঝারি:** `fun summary(sessions: List<Int>): String` লেখো যা "৩টি session, গড় ২৫ মিনিট, সবচেয়ে লম্বা ৫০" রকম লেখা দেয়। খালি list হলে "আজ পড়া হয়নি"। Test লেখো।
4. **মাঝারি:** Higher-order function `fun applyBonus(minutes: List<Int>, rule: (Int) -> Int): List<Int>` লেখো, এবং `{ if (it >= 50) it + 10 else it }` দিয়ে চালাও।
5. **কঠিন:** `fun streak(days: List<Boolean>): Int` — শেষ দিক থেকে পরপর কত দিন `true`। যেমন `[true, false, true, true]` → 2। Loop ও collection — দুইভাবে করো, কোনটা বেশি পড়া যায় তুলনা করো।

```quiz
`val list = listOf(3, 1, 2); list.sorted()` চালানোর পর `list` কী?
+ [3, 1, 2] — মূল list বদলায় না
- [1, 2, 3]
- Compile error
> `sorted()` নতুন list ফেরত দেয়। `listOf` immutable list, তাই in-place sort (`sort()`) এতে নেই-ই।
```

## ✅ Checkpoint

- [ ] `val`/`var`, inference, string template স্বচ্ছন্দে লিখতে পারো
- [ ] `if`/`when`-কে expression হিসেবে ব্যবহার করতে পারো
- [ ] Default ও named argument সহ function লিখতে পারো
- [ ] Trailing lambda চিনতে পারো (`foo(1) { ... }`)
- [ ] `filter`/`map`/`sum`/`firstOrNull` দিয়ে list processing করতে পারো
- [ ] একটা pure function ও তার unit test লিখতে পারো

## 📚 Official references

- [Kotlin basic syntax](https://kotlinlang.org/docs/basic-syntax.html)
- [Basic types](https://kotlinlang.org/docs/basic-types.html)
- [Control flow](https://kotlinlang.org/docs/control-flow.html)
- [Functions](https://kotlinlang.org/docs/functions.html) · [Lambdas](https://kotlinlang.org/docs/lambdas.html)
- [Collection operations overview](https://kotlinlang.org/docs/collection-operations.html)
- [Kotlin coding conventions](https://kotlinlang.org/docs/coding-conventions.html)
- [Build local unit tests (Android)](https://developer.android.com/training/testing/local-tests)
