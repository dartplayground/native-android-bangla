# অধ্যায় 16: Retrofit ও API error model

## 🎯 শেখার লক্ষ্য

- HTTP/REST-এর মৌলিক বিষয় — method, status, header, timeout, pagination — বুঝতে
- Retrofit service, Kotlin Serialization converter ও DTO লিখতে
- DTO → domain model mapping করতে
- HTTP error বনাম network/transport error আলাদা করে একটা পরিষ্কার error model বানাতে
- Authentication interceptor, timeout, retry ও exponential backoff যোগ করতে
- 401, 429, 5xx, malformed response ও offline অবস্থা handle করতে
- Secret/PII log না করতে এবং MockWebServer দিয়ে test করতে

## 📋 পূর্বশর্ত

- অধ্যায় ৪ (`Outcome`, `AppError`), ৫ (coroutine), ১৫ (repository, Hilt)
- Dependency: `com.squareup.retrofit2:retrofit`, Kotlin Serialization converter (Retrofit-এর নিজস্ব `converter-kotlinx-serialization`), `com.squareup.okhttp3:okhttp`, `logging-interceptor`, test-এ `mockwebserver`। Version: [Retrofit](https://github.com/square/retrofit/releases), [OkHttp](https://square.github.io/okhttp/changelogs/changelog/)।
- Manifest: `<uses-permission android:name="android.permission.INTERNET" />`

## 💡 মূল ধারণা

### HTTP এক নজরে

```text
GET /v1/notes?page=2&limit=20 HTTP/1.1         ← method, path, query
Host: api.studynotes.example.com
Authorization: Bearer eyJhbGciOi...            ← header
Accept: application/json

HTTP/1.1 200 OK                                 ← status
Content-Type: application/json

{"items":[{"id":7,"title":"Kotlin"}],"next_cursor":"abc"}   ← body
```

| Method | কাজ | Idempotent? |
|---|---|---|
| `GET` | পড়া | ✅ |
| `POST` | নতুন তৈরি | ❌ (idempotency key ছাড়া) |
| `PUT` | পুরোটা প্রতিস্থাপন | ✅ |
| `PATCH` | আংশিক বদল | সাধারণত ❌ |
| `DELETE` | মুছে ফেলা | ✅ |

**Idempotent** মানে একই অনুরোধ দুইবার পাঠালেও ফল একই — retry নিরাপদ।

| Status | অর্থ | App কী করবে |
|---|---|---|
| 2xx | সফল | — |
| 400 | ভুল অনুরোধ | Bug/validation বার্তা; retry না |
| 401 | Authentication নেই/মেয়াদোত্তীর্ণ | Token refresh, না হলে logout |
| 403 | অনুমতি নেই | বার্তা; retry না |
| 404 | পাওয়া যায়নি | Missing state |
| 409 | Conflict (version মেলে না) | Conflict resolution (অধ্যায় ১৮) |
| 422 | Validation error | Field-ভিত্তিক বার্তা |
| 429 | অতিরিক্ত অনুরোধ | `Retry-After` মেনে অপেক্ষা |
| 5xx | Server সমস্যা | Backoff সহ retry |

### Timeout

| Timeout | মানে |
|---|---|
| connect | Server-এর সাথে সংযোগ স্থাপন |
| read | দুটো data packet-এর মাঝে সর্বোচ্চ বিরতি |
| write | পাঠানোর সময় |
| call | পুরো call-এর মোট সীমা |

### Pagination

- **Offset:** `?page=3&limit=20` — সহজ, কিন্তু মাঝে item যোগ/মুছলে duplicate/বাদ পড়ে
- **Cursor:** `?cursor=abc&limit=20` — server পরের পৃষ্ঠার চাবি দেয়; পরিবর্তনশীল data-য় নির্ভরযোগ্য
- বড় list-এ Jetpack **Paging 3** ব্যবহার করো (Room + network `RemoteMediator`)

## ❓ কেন Retrofit

- Interface লিখলেই HTTP client — URL, query, body, header annotation দিয়ে
- `suspend fun` সরাসরি — main-safe, cancellation-aware (coroutine cancel → HTTP call cancel)
- OkHttp-এর ওপর — connection pool, HTTP/2, cache, interceptor

## ⚖️ কখন কোনটা

| পরিস্থিতি | সিদ্ধান্ত |
|---|---|
| REST/JSON API | Retrofit + kotlinx.serialization |
| KMP-তে shared network code | Ktor client (অধ্যায় ২৪) |
| GraphQL | Apollo Kotlin |
| Real-time | WebSocket (OkHttp) / FCM push |
| ছবি লোড | Coil — নিজে Retrofit দিয়ে না |

## 🛠️ ধাপে ধাপে উদাহরণ

### ধাপ ১: DTO

DTO (Data Transfer Object) = server-এর JSON-এর হুবহু আকার। Domain model (`Note`) = app-এর নিজের আকার। আলাদা রাখো — server field নাম বদলালে শুধু DTO ও mapper বদলাবে।

```kotlin
// ফাইল: data/remote/dto/NoteDto.kt
@Serializable
data class NoteDto(
    val id: Long,
    val title: String,
    val body: String? = null,                         // server null দিতে পারে
    @SerialName("is_pinned") val isPinned: Boolean = false,
    val priority: String = "medium",
    @SerialName("updated_at") val updatedAt: String,  // ISO-8601
    val version: Int = 0,
)

@Serializable
data class NotesPageDto(
    val items: List<NoteDto>,
    @SerialName("next_cursor") val nextCursor: String? = null,
)

@Serializable
data class CreateNoteRequest(
    val title: String,
    val body: String,
    @SerialName("client_id") val clientId: String,    // idempotency (অধ্যায় ১৮)
)

@Serializable
data class ApiErrorDto(val code: String, val message: String)
```

### ধাপ ২: Mapper

```kotlin
// ফাইল: data/remote/dto/NoteMappers.kt
fun NoteDto.toDomain(): Note? {
    if (title.isBlank()) return null                   // অবৈধ data বাদ — crash না
    return Note(
        id = NoteId(id),
        title = title.trim(),
        body = body.orEmpty(),
        priority = when (priority.lowercase()) {
            "high" -> Priority.HIGH
            "low" -> Priority.LOW
            else -> Priority.MEDIUM                     // অজানা মান → default (server নতুন মান যোগ করলেও চলবে)
        },
        pinned = isPinned,
        updatedAt = runCatching { Instant.parse(updatedAt) }.getOrElse { Instant.EPOCH },
    )
}
```

### ধাপ ৩: Retrofit service

```kotlin
// ফাইল: data/remote/NoteApi.kt
interface NoteApi {
    @GET("v1/notes")
    suspend fun getNotes(
        @Query("cursor") cursor: String? = null,       // null হলে query param বাদ
        @Query("limit") limit: Int = 50,
    ): NotesPageDto

    @GET("v1/notes/{id}")
    suspend fun getNote(@Path("id") id: Long): NoteDto

    @POST("v1/notes")
    suspend fun create(@Body request: CreateNoteRequest): NoteDto

    @PATCH("v1/notes/{id}")
    suspend fun update(@Path("id") id: Long, @Header("If-Match") version: String, @Body body: Map<String, String>): NoteDto

    @DELETE("v1/notes/{id}")
    suspend fun delete(@Path("id") id: Long): Response<Unit>   // body নেই, status দেখতে Response
}
```

### ধাপ ৪: Error model

```mermaid
flowchart TD
  E[Exception] --> H{HttpException?}
  H -- হ্যাঁ --> S{status}
  S -- 401 --> U[AppError.Unauthorized]
  S -- 403 --> F[AppError.Forbidden]
  S -- 404 --> N[AppError.NotFound]
  S -- 409 --> C[AppError.Conflict]
  S -- 429 --> R["AppError.RateLimited(retryAfter)"]
  S -- 5xx --> SV["AppError.Server(code)"]
  S -- অন্য 4xx --> CL["AppError.Client(code, message)"]
  H -- না --> IO{IOException?}
  IO -- "UnknownHost / ConnectException" --> OFF[AppError.Offline]
  IO -- SocketTimeout --> TO[AppError.Timeout]
  IO -- অন্য --> NW[AppError.Network]
  E --> SE{SerializationException?}
  SE -- হ্যাঁ --> M[AppError.MalformedResponse]
```

```kotlin
// ফাইল: core/model/AppError.kt
sealed interface AppError {
    // Transport — server পর্যন্ত পৌঁছায়নি বা উত্তর আসেনি
    data object Offline : AppError
    data object Timeout : AppError
    data object Network : AppError
    // HTTP — server উত্তর দিয়েছে কিন্তু সফল না
    data object Unauthorized : AppError
    data object Forbidden : AppError
    data object NotFound : AppError
    data object Conflict : AppError
    data class RateLimited(val retryAfterSeconds: Long?) : AppError
    data class Server(val code: Int) : AppError
    data class Client(val code: Int, val message: String?) : AppError
    // Data
    data object MalformedResponse : AppError
    data class Unknown(val cause: Throwable) : AppError
}

val AppError.isRetryable: Boolean
    get() = this is AppError.Offline || this is AppError.Timeout || this is AppError.Network ||
        this is AppError.Server || this is AppError.RateLimited
```

```kotlin
// ফাইল: data/remote/SafeApiCall.kt
private val json = Json { ignoreUnknownKeys = true }

suspend fun <T> safeApiCall(block: suspend () -> T): Outcome<T> = try {
    Outcome.Success(block())
} catch (e: CancellationException) {
    throw e                                            // কখনো গিলবে না
} catch (e: HttpException) {
    Outcome.Failure(e.toAppError())
} catch (e: SerializationException) {
    Outcome.Failure(AppError.MalformedResponse)
} catch (e: UnknownHostException) {
    Outcome.Failure(AppError.Offline)
} catch (e: ConnectException) {
    Outcome.Failure(AppError.Offline)
} catch (e: SocketTimeoutException) {
    Outcome.Failure(AppError.Timeout)
} catch (e: IOException) {
    Outcome.Failure(AppError.Network)
}

private fun HttpException.toAppError(): AppError {
    val code = code()
    return when {
        code == 401 -> AppError.Unauthorized
        code == 403 -> AppError.Forbidden
        code == 404 -> AppError.NotFound
        code == 409 || code == 412 -> AppError.Conflict
        code == 429 -> AppError.RateLimited(response()?.headers()?.get("Retry-After")?.toLongOrNull())
        code in 500..599 -> AppError.Server(code)
        else -> {
            val msg = response()?.errorBody()?.string()
                ?.let { runCatching { json.decodeFromString<ApiErrorDto>(it).message }.getOrNull() }
            AppError.Client(code, msg)
        }
    }
}
```

> `SocketTimeoutException` হলো `IOException`-এর subclass, তাই ক্রম গুরুত্বপূর্ণ — নির্দিষ্টটা আগে।

### ধাপ ৫: Auth interceptor ও 401

```kotlin
class AuthInterceptor @Inject constructor(private val tokens: TokenStore) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val token = tokens.accessToken()                       // memory cache; disk-এ encrypted
        val request = chain.request().newBuilder().apply {
            if (token != null) header("Authorization", "Bearer $token")
        }.build()
        return chain.proceed(request)
    }
}

/** 401 এলে OkHttp এটা ডাকে — একবার refresh করে আবার চেষ্টা */
class TokenAuthenticator @Inject constructor(
    private val tokens: TokenStore,
    private val refresher: Provider<AuthApi>,     // Provider — circular dependency এড়াতে
) : Authenticator {
    override fun authenticate(route: Route?, response: Response): Request? {
        if (responseCount(response) >= 2) return null           // অসীম loop না
        synchronized(this) {
            val current = tokens.accessToken()
            val sent = response.request.header("Authorization")?.removePrefix("Bearer ")
            if (current != null && current != sent) {           // অন্য থ্রেড ইতিমধ্যে refresh করেছে
                return response.request.newBuilder().header("Authorization", "Bearer $current").build()
            }
            val newToken = runBlocking { tokens.refreshWith(refresher.get()) } ?: run {
                tokens.clear()                                   // refresh-ও ব্যর্থ → logout
                return null
            }
            return response.request.newBuilder().header("Authorization", "Bearer $newToken").build()
        }
    }
    private fun responseCount(r: Response): Int = generateSequence(r) { it.priorResponse }.count()
}
```

(`Authenticator` OkHttp-এর background থ্রেডে চলে, তাই এখানে `runBlocking` গ্রহণযোগ্য — UI থ্রেডে না।)

### ধাপ ৬: Retry ও backoff

```kotlin
suspend fun <T> retryWithBackoff(
    maxAttempts: Int = 3,
    initialDelayMs: Long = 500,
    maxDelayMs: Long = 8_000,
    block: suspend () -> Outcome<T>,
): Outcome<T> {
    var delayMs = initialDelayMs
    repeat(maxAttempts - 1) {
        val result = block()
        val error = (result as? Outcome.Failure)?.error ?: return result
        if (!error.isRetryable) return result
        val wait = (error as? AppError.RateLimited)?.retryAfterSeconds?.times(1000) ?: delayMs
        delay(wait + Random.nextLong(0, wait / 4 + 1))          // jitter — সবাই একসাথে retry না করে
        delayMs = (delayMs * 2).coerceAtMost(maxDelayMs)
    }
    return block()
}
```

⚠️ শুধু **idempotent** অনুরোধ (GET, PUT, DELETE, বা idempotency key সহ POST) retry করো।

### ধাপ ৭: Hilt module

```kotlin
@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {
    @Provides @Singleton
    fun provideJson() = Json { ignoreUnknownKeys = true; explicitNulls = false }

    @Provides @Singleton
    fun provideOkHttp(auth: AuthInterceptor, authenticator: TokenAuthenticator): OkHttpClient =
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .callTimeout(30, TimeUnit.SECONDS)
            .addInterceptor(auth)
            .authenticator(authenticator)
            .apply {
                if (BuildConfig.DEBUG) {
                    addInterceptor(HttpLoggingInterceptor().apply {
                        level = HttpLoggingInterceptor.Level.BASIC      // BODY না — PII
                        redactHeader("Authorization")
                        redactHeader("Cookie")
                    })
                }
            }
            .build()

    @Provides @Singleton
    fun provideRetrofit(client: OkHttpClient, json: Json): Retrofit = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL)                              // "/" দিয়ে শেষ হতে হবে
        .client(client)
        .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
        .build()

    @Provides @Singleton
    fun provideNoteApi(retrofit: Retrofit): NoteApi = retrofit.create(NoteApi::class.java)
}
```

`BuildConfig.API_BASE_URL` build variant অনুযায়ী (`buildConfigField` — staging/prod)।

### ধাপ ৮: Remote data source

```kotlin
class NoteRemoteDataSource @Inject constructor(private val api: NoteApi) {
    suspend fun fetchAll(): Outcome<List<Note>> = retryWithBackoff {
        safeApiCall {
            val all = mutableListOf<Note>()
            var cursor: String? = null
            do {
                val page = api.getNotes(cursor)
                all += page.items.mapNotNull { it.toDomain() }
                cursor = page.nextCursor
            } while (cursor != null && all.size < 5_000)           // safety cap
            all
        }
    }
}
```

### ধাপ ৯: UI বার্তা

```kotlin
fun AppError.toUserMessage(): String = when (this) {
    AppError.Offline -> "ইন্টারনেট সংযোগ নেই। অফলাইন ডেটা দেখানো হচ্ছে।"
    AppError.Timeout -> "সার্ভার সাড়া দিতে দেরি করছে। আবার চেষ্টা করো।"
    AppError.Network -> "নেটওয়ার্ক সমস্যা।"
    AppError.Unauthorized -> "আবার লগইন করো।"
    AppError.Forbidden -> "এটা দেখার অনুমতি নেই।"
    AppError.NotFound -> "পাওয়া যায়নি।"
    AppError.Conflict -> "অন্য ডিভাইসে বদলানো হয়েছে।"
    is AppError.RateLimited -> "একটু পরে চেষ্টা করো।"
    is AppError.Server -> "সার্ভারে সমস্যা ($code)।"
    is AppError.Client -> message ?: "অনুরোধে ভুল ($code)।"
    AppError.MalformedResponse -> "অপ্রত্যাশিত উত্তর। app আপডেট করো।"
    is AppError.Unknown -> "কিছু একটা ভুল হয়েছে।"
}
```

## 🔐 Secret ও PII

- **API key app-এ রাখলে সেটা গোপন না** — APK decompile করে পাওয়া যায়। সত্যিকারের secret server-এ রাখো; client শুধু user token।
- Token: memory + encrypted storage; log-এ কখনো না
- Logging: release build-এ HTTP logging বন্ধ; debug-এও `BODY` level-এ password, ইমেইল, ফোন নম্বর দেখা যায় — `BASIC`/`HEADERS` + `redactHeader`
- Crash report-এ URL-এর query-তে PII (ইমেইল) পাঠিও না
- `usesCleartextTraffic="false"` (API 28+ এ default) — শুধু HTTPS

## 🧪 MockWebServer দিয়ে test

```kotlin
class NoteRemoteDataSourceTest {
    private val server = MockWebServer()
    private lateinit var api: NoteApi

    @Before fun setUp() {
        server.start()
        api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .addConverterFactory(Json { ignoreUnknownKeys = true }.asConverterFactory("application/json".toMediaType()))
            .build().create(NoteApi::class.java)
    }
    @After fun tearDown() = server.shutdown()

    @Test fun `সফল response map হয়`() = runTest {
        server.enqueue(MockResponse().setBody("""{"items":[{"id":1,"title":"Kotlin","updated_at":"2026-01-01T00:00:00Z","extra":"x"}]}"""))
        val result = NoteRemoteDataSource(api).fetchAll()
        assertEquals("Kotlin", (result as Outcome.Success).data.single().title)
        assertEquals("/v1/notes?limit=50", server.takeRequest().path)
    }

    @Test fun `500 এর পর retry সফল`() = runTest {
        server.enqueue(MockResponse().setResponseCode(500))
        server.enqueue(MockResponse().setBody("""{"items":[]}"""))
        assertTrue(NoteRemoteDataSource(api).fetchAll() is Outcome.Success)
        assertEquals(2, server.requestCount)
    }

    @Test fun `404 retry হয় না`() = runTest {
        server.enqueue(MockResponse().setResponseCode(404))
        assertEquals(Outcome.Failure(AppError.NotFound), NoteRemoteDataSource(api).fetchAll())
        assertEquals(1, server.requestCount)
    }

    @Test fun `ভাঙা JSON`() = runTest {
        repeat(3) { server.enqueue(MockResponse().setBody("""{"items": [ {"id": "abc" """)) }
        assertEquals(Outcome.Failure(AppError.MalformedResponse), NoteRemoteDataSource(api).fetchAll())
    }

    @Test fun `429 Retry-After মানে`() = runTest {
        server.enqueue(MockResponse().setResponseCode(429).addHeader("Retry-After", "2"))
        server.enqueue(MockResponse().setBody("""{"items":[]}"""))
        val start = currentTime
        NoteRemoteDataSource(api).fetchAll()
        assertTrue(currentTime - start >= 2_000)               // virtual time
    }
}
```

## 🔍 Code walkthrough

- DTO-তে default মান (`body: String? = null`, `priority = "medium"`) + `ignoreUnknownKeys` — server field যোগ/বাদ দিলেও parse ভাঙে না।
- `toDomain()` অবৈধ item-কে `null` করে `mapNotNull` দিয়ে বাদ — একটা খারাপ item-এ পুরো list হারায় না।
- `safeApiCall`-এ `CancellationException` আগে re-throw — screen বন্ধ হলে call ঠিকই cancel।
- `TokenAuthenticator` — একসাথে অনেক 401 এলে একবারই refresh (synchronized + token তুলনা)।
- Retry শুধু `isRetryable` error-এ, jitter সহ, `Retry-After` মেনে।

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| DTO-কেই UI-তে ব্যবহার | Server বদলালে পুরো app বদলায় | Domain model + mapper |
| `ignoreUnknownKeys` নেই | Server নতুন field যোগ করলেই crash | চালু করো |
| `catch (e: Exception)` | Cancel ভাঙে, bug লুকায় | নির্দিষ্ট exception, `CancellationException` re-throw |
| সব error-এ retry | 400/404-এ অপ্রয়োজনীয় load | `isRetryable` |
| POST blind retry | Duplicate note | Idempotency key |
| Release-এ `Level.BODY` log | Token/PII logcat-এ | Debug-only, `BASIC`, redact |
| Base URL `/` ছাড়া | `IllegalArgumentException` | `.../` দিয়ে শেষ |
| প্রতি call-এ নতুন `OkHttpClient` | Connection pool নষ্ট, ধীর | `@Singleton` |
| API key app-এ hard-code | চুরি হয় | Server proxy |

## 🏋️ অনুশীলন

1. **সহজ:** `NoteDto.toDomain()`-এর জন্য test: অজানা priority → MEDIUM, ফাঁকা title → null, ভাঙা তারিখ → EPOCH।
2. **মাঝারি:** `safeApiCall`-এর প্রতিটা শাখার test MockWebServer দিয়ে (`SocketPolicy.DISCONNECT_AT_START` দিয়ে network error)।
3. **মাঝারি:** Emulator-এ airplane mode চালু করে refresh — UI-তে "ইন্টারনেট সংযোগ নেই" দেখাচ্ছে কি না।
4. **কঠিন:** `TokenAuthenticator`-এর test: একসাথে ৩টা call-এ 401 → refresh endpoint একবারই ডাকা হয়।
5. **কঠিন:** 422 response `{"errors":{"title":"too long"}}` parse করে field-ভিত্তিক validation error UI-তে দেখাও।

```quiz
`UnknownHostException` কোন ধরনের error?
- HTTP 404
+ Transport/network error — server-এ পৌঁছানোই যায়নি (প্রায়ই offline বা DNS)
- Serialization error
> HTTP error মানে server উত্তর দিয়েছে কিন্তু সফল না। Transport error মানে উত্তরই আসেনি। UI ও retry নীতি দুটোয় আলাদা।
```

## ✅ Checkpoint

- [ ] HTTP status অনুযায়ী app-এর আচরণ ঠিক করতে পারো
- [ ] Retrofit service, DTO, mapper লিখতে পারো
- [ ] Transport ও HTTP error আলাদা করে sealed error model বানাতে পারো
- [ ] Auth interceptor, authenticator, timeout, backoff যোগ করতে পারো
- [ ] PII/secret log না করার নিয়ম মানতে পারো
- [ ] MockWebServer দিয়ে success/error/retry test লিখতে পারো

## 📚 Official references

- [Connect to the network](https://developer.android.com/develop/connectivity/network-ops/connecting)
- [Retrofit](https://square.github.io/retrofit/) · [OkHttp](https://square.github.io/okhttp/)
- [Kotlin serialization guide](https://kotlinlang.org/docs/serialization.html)
- [Data layer — error handling](https://developer.android.com/topic/architecture/data-layer#expose-errors)
- [Network security configuration](https://developer.android.com/privacy-and-security/security-config)
- [Paging library](https://developer.android.com/topic/libraries/architecture/paging/v3-overview)
- [MockWebServer](https://github.com/square/okhttp/tree/master/mockwebserver)
- [HTTP status codes (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Status)
