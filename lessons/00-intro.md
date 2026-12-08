# শুরু করার আগে: রোডম্যাপ

এই সাইটটা একটা **বাংলা বই**-এর মতো সাজানো। লক্ষ্য একটাই — শূন্য থেকে শুরু করে **production-minded Native Android developer** হওয়া। প্রথমে Kotlin, তারপর Android fundamentals ও Jetpack Compose, তারপর architecture, data, background work, hardware, testing আর release। একদম শেষে Kotlin Multiplatform (KMP) ও Compose Multiplatform।

এটা topic-এর checklist না। প্রতিটা অধ্যায়ে ব্যাখ্যা আছে, "কখন ব্যবহার করব / কখন করব না" — এই সিদ্ধান্ত নেওয়ার নিয়ম আছে, চালানো যায় এমন code আছে, আর শেষে অনুশীলন ও checkpoint আছে।

## পুরো পথের মানচিত্র

```mermaid
flowchart LR
  A[Part 1<br/>Kotlin foundation] --> B[Part 2<br/>Compose ও Flow]
  B --> C[Part 3<br/>Navigation ও architecture]
  C --> D[Part 4<br/>Network, Room, offline-first]
  D --> E[Part 5<br/>Threading, WorkManager, hardware]
  E --> F[Part 6<br/>Testing, release, capstone]
  F --> G[KMP ও<br/>Compose Multiplatform]
```

## প্রতিটা অধ্যায় কীভাবে সাজানো

| অংশ | কী থাকবে |
|---|---|
| 🎯 শেখার লক্ষ্য | অধ্যায় শেষে তুমি কী করতে পারবে |
| 📋 পূর্বশর্ত | আগে কোন ধারণা জানা দরকার |
| 💡 মূল ধারণা | সহজ বাংলায় — কী এবং কীভাবে কাজ করে |
| ❓ কেন ব্যবহার করব | কোন সমস্যা সমাধান করে |
| ⚖️ কখন করব / কখন না | বিকল্প API বা pattern-এর সঙ্গে তুলনা |
| 🛠️ ধাপে ধাপে উদাহরণ | ছোট, সম্পূর্ণ, ব্যাখ্যাসহ Kotlin/Compose code |
| 🔍 Code walkthrough | গুরুত্বপূর্ণ লাইন ও data/lifecycle flow |
| 🐞 Common mistakes | ভুল ধারণা, bug ও debugging-এর উপায় |
| 🏋️ অনুশীলন | সহজ থেকে কঠিন, প্রত্যাশিত ফলসহ |
| ✅ Checkpoint | পরের অধ্যায়ে যাওয়ার আগে কী পারতে হবে |
| 📚 Official references | Android/Kotlin-এর primary documentation |

## একটাই sample app: **"পড়াশোনা" (StudyNotes)**

বইয়ের code উদাহরণগুলো একই ছোট app-কে ধাপে ধাপে বড় করবে — একটা **offline-first Notes/Study app**:

- অধ্যায় ২–৫: `Note` model, validation, coroutine দিয়ে fake loading
- অধ্যায় ৬–১১: Compose দিয়ে note list, editor, animation
- অধ্যায় ১২–১৫: Flow, search, navigation, ViewModel, Hilt
- অধ্যায় ১৬–১৯: Retrofit API, Room database, sync, settings
- অধ্যায় ২০–২৩: WorkManager sync, camera দিয়ে ছবি, print/share, test ও release
- অধ্যায় ২৪: পুরোটা জোড়া লাগানো + KMP-তে shared code

> **Code নিয়ে নিয়ম:** snippet-এ যদি import বা setup বাদ দেওয়া হয়, সেটা উল্লেখ করা থাকবে। Package name সবখানে `com.example.studynotes`।

## Version নিয়ে নিয়ম

Android-এর library খুব দ্রুত বদলায়। তাই:

- কোনো version number **স্থায়ী ধরে নিও না**। নতুন dependency যোগ করার দিনে official release page দেখো।
- **Stable**, **RC (release candidate)**, **beta**, **alpha** — আলাদা করে চেনো। Production-এ সাধারণত stable।
- পুরোনো (legacy) API দেখালে আমরা বলে দেব আধুনিক বিকল্প কী।
- Permission, background execution, target SDK — এগুলো API level অনুযায়ী বদলায়; প্রতিবার উল্লেখ থাকবে।

## সাইট ব্যবহারের টিপস

- বাঁ দিকের মেনুতে ✓ চিহ্ন মানে অধ্যায়টা তুমি খুলেছ। অগ্রগতি browser-এ save থাকে।
- Code block-এর ওপর mouse নিলে **কপি** বাটন আসবে।
- ◐ বাটনে light/dark থিম।
- প্রতিটা অধ্যায়ে ছোট কুইজ আছে — উত্তরে ক্লিক করে যাচাই করো।

```quiz
এই বইয়ে sample app-এর code কীভাবে এগোবে?
- প্রতিটা অধ্যায়ে নতুন আলাদা app
+ একই StudyNotes app ধাপে ধাপে উন্নত হবে
- শুধু শেষ অধ্যায়ে পুরো app
> একটাই app বারবার উন্নত করলে বোঝা যায় নতুন concept আগের code-এর কোন সমস্যা সমাধান করছে।
```

## Official course references

- [Android Basics with Compose](https://developer.android.com/courses/android-basics-compose/course)
- [Jetpack Compose for Android Developers](https://developer.android.com/courses/jetpack-compose/course)
- [Modern Android App Architecture](https://developer.android.com/courses/pathways/android-architecture)
- [Make your Android app more accessible](https://developer.android.com/courses/pathways/make-your-android-app-accessible)
- [Basics of Kotlin Multiplatform](https://developer.android.com/courses/pathways/kotlin-multiplatform)
- [Kotlin documentation](https://kotlinlang.org/docs/home.html)
