# Native Android বাংলায়

বাংলায় শূন্য থেকে দক্ষ Native Android developer হওয়ার বই-ধাঁচের সাইট — Kotlin, Jetpack Compose, Flow, Navigation, Hilt, Retrofit, Room, offline-first, WorkManager, hardware, testing, release এবং শেষে Kotlin Multiplatform ও Compose Multiplatform।

**সাইট:** https://dartplayground.github.io/native-android-bangla/

## যা আছে

- ২৪টা অধ্যায় + রোডম্যাপ, ৬টা অংশে ভাগ করা
- প্রতি অধ্যায়ে: শেখার লক্ষ্য, পূর্বশর্ত, মূল ধারণা, কখন ব্যবহার করব/করব না, ধাপে ধাপে Kotlin/Compose উদাহরণ, code walkthrough, common mistakes, অনুশীলন, checkpoint ও official references
- একটাই sample app (StudyNotes) ধাপে ধাপে বড় হয়
- Mermaid ডায়াগ্রাম, কুইজ, কপি-যোগ্য code, light/dark থিম, অগ্রগতি ট্র্যাকিং

## লোকালি চালানো

```bash
python3 -m http.server 8000
# http://localhost:8000
```

Build step নেই।

## অবদান রাখো

- অধ্যায়: `lessons/*.md` (Markdown)। ক্রম ও শিরোনাম: `app.js`-এর `LESSONS`
- কুইজ: ` ```quiz ` ব্লকে প্রথম লাইন প্রশ্ন, `+` সঠিক, `-` ভুল, `>` ব্যাখ্যা
- ডায়াগ্রাম: ` ```mermaid ` ব্লক
- Version number স্থায়ী ধরে নিও না — dependency যোগের দিন official release page দেখো
