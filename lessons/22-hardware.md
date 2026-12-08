# অধ্যায় 22: Camera, NFC, Bluetooth, Wi‑Fi, print ও share

## 🎯 শেখার লক্ষ্য

- Hardware capability check, runtime permission (rationale, denial, "আর জিজ্ঞেস কোরো না"), lifecycle ও recovery সামলাতে
- CameraX দিয়ে preview, capture, image analysis, output URI ও lifecycle binding করতে
- Camera Intent বনাম in-app CameraX — বাছতে
- NFC NDEF/tag পড়া, reader mode, intent dispatch বুঝতে
- Bluetooth Low Energy: scan, connect, GATT, callback → Flow, reconnect ও security
- Wi‑Fi/network capability, Wi‑Fi Direct ও local network বুঝতে
- Android Print Framework/PDF বনাম Bluetooth/TCP ESC/POS thermal printer — বাছতে ও calibration করতে
- Sharesheet, `ACTION_SEND`, FileProvider, Content URI, Quick Share দিয়ে শেয়ার করতে
- Location, sensor, USB Host, biometrics, media projection-এর পরিচিতি পেতে
- API-level পরিবর্তন, বাস্তব device test ও emulator-এর সীমা জানতে

## 📋 পূর্বশর্ত

- অধ্যায় ১০ (DisposableEffect, lifecycle effect), ১২ (`callbackFlow`), ১৪ (Intent, FileProvider), ২০ (threading)

## 💡 সব hardware feature-এর সাধারণ কাঠামো

```mermaid
flowchart TD
  A[Feature দরকার] --> B{Device-এ hardware আছে?}
  B -- না --> X[Feature লুকাও / বিকল্প দাও]
  B -- হ্যাঁ --> C{Permission আছে?}
  C -- না --> D{Rationale দেখানো উচিত?}
  D -- হ্যাঁ --> E[ব্যাখ্যা দেখাও → অনুরোধ]
  D -- না --> F[সরাসরি অনুরোধ]
  E --> G{দিল?}
  F --> G
  G -- না, স্থায়ীভাবে --> H[Settings-এ পাঠানোর বাটন]
  G -- না --> X2[Feature ছাড়া চলো, পরে আবার]
  G -- হ্যাঁ --> I{Hardware চালু?<br/>BT/NFC/Location on?}
  C -- হ্যাঁ --> I
  I -- না --> J[চালু করতে বলো]
  I -- হ্যাঁ --> K[Lifecycle-এ বেঁধে ব্যবহার<br/>STOP-এ ছাড়ো]
```

### Capability check

```kotlin
val pm = context.packageManager
val hasCamera = pm.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
val hasNfc = pm.hasSystemFeature(PackageManager.FEATURE_NFC)
val hasBle = pm.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
```

Manifest-এ feature ঐচ্ছিক বলো, নইলে Play Store সেই device-এ app দেখাবে না:

```xml
<uses-feature android:name="android.hardware.camera.any" android:required="false" />
<uses-feature android:name="android.hardware.nfc" android:required="false" />
<uses-feature android:name="android.hardware.bluetooth_le" android:required="false" />
```

### Runtime permission — Compose-এ

```kotlin
@Composable
fun rememberPermissionGate(
    permission: String,
    onGranted: () -> Unit,
): PermissionGate {
    val context = LocalContext.current
    val activity = context.findActivity()
    var showRationale by remember { mutableStateOf(false) }
    var permanentlyDenied by rememberSaveable { mutableStateOf(false) }

    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) onGranted()
        else permanentlyDenied = !ActivityCompat.shouldShowRequestPermissionRationale(activity, permission)
    }

    return PermissionGate(
        showRationale = showRationale,
        permanentlyDenied = permanentlyDenied,
        request = {
            when {
                ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED -> onGranted()
                ActivityCompat.shouldShowRequestPermissionRationale(activity, permission) -> showRationale = true
                else -> launcher.launch(permission)
            }
        },
        confirmRationale = { showRationale = false; launcher.launch(permission) },
        dismissRationale = { showRationale = false },
        openSettings = {
            context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
        },
    )
}

/** UI এটা দেখে rationale dialog বা "Settings খোলো" বাটন দেখায়। */
data class PermissionGate(
    val showRationale: Boolean,
    val permanentlyDenied: Boolean,
    val request: () -> Unit,
    val confirmRationale: () -> Unit,
    val dismissRationale: () -> Unit,
    val openSettings: () -> Unit,
)

fun Context.findActivity(): Activity = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> error("Activity পাওয়া যায়নি")
}
```

(Accompanist-এর permissions library-ও আছে; তবে experimental — status যাচাই করো।)

নিয়ম:
- Permission চাও **feature ব্যবহারের মুহূর্তে**, app খোলার সাথে সাথে না
- Rationale-এ **কেন** লাগবে সহজ বাংলায়
- Deny করলেও app ভাঙবে না — feature ছাড়া চলবে
- দুইবার deny-এর পর system আর dialog দেখায় না — Settings-এ পাঠাও
- User পরে Settings থেকে permission কেড়ে নিতে পারেন → `onResume`-এ আবার check; Android 11+ এ অব্যবহৃত app-এর permission auto-reset হয়

## 📷 CameraX

### Intent বনাম CameraX

| | Camera Intent (`TakePicture`) | CameraX (in-app) |
|---|---|---|
| CAMERA permission | লাগে না* | লাগে |
| Code | ৫ লাইন | অনেক বেশি |
| UI নিয়ন্ত্রণ | System camera app-এর | সম্পূর্ণ তোমার |
| Live analysis (QR, OCR) | ❌ | ✅ |
| কখন | "একটা ছবি তুলে দাও" | Custom UI, scanning, burst, filter |

\* Manifest-এ CAMERA declare থাকলে Intent-এর জন্যও runtime permission দিতে হয়।

### Setup

```kotlin
// dependency: androidx.camera:camera-core, camera-camera2, camera-lifecycle, camera-view (বা camera-compose)
// manifest: <uses-permission android:name="android.permission.CAMERA" />
```

### Preview + capture + analysis

```kotlin
@Composable
fun NoteCameraScreen(onPhotoSaved: (Uri) -> Unit, onBarcode: (String) -> Unit) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val previewView = remember { PreviewView(context).apply { scaleType = PreviewView.ScaleType.FILL_CENTER } }
    val imageCapture = remember {
        ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build()
    }
    val analysisExecutor = remember { Executors.newSingleThreadExecutor() }
    val currentOnBarcode by rememberUpdatedState(onBarcode)

    DisposableEffect(lifecycleOwner) {
        val providerFuture = ProcessCameraProvider.getInstance(context)
        providerFuture.addListener({
            val provider = providerFuture.get()
            val preview = Preview.Builder().build().also { it.surfaceProvider = previewView.surfaceProvider }
            val analysis = ImageAnalysis.Builder()
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)   // ধীর হলে পুরোনো frame বাদ
                .build()
                .also { it.setAnalyzer(analysisExecutor, BarcodeAnalyzer { code -> currentOnBarcode(code) }) }
            provider.unbindAll()
            provider.bindToLifecycle(                 // lifecycle অনুযায়ী camera নিজে খোলে/বন্ধ করে
                lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, imageCapture, analysis,
            )
        }, ContextCompat.getMainExecutor(context))

        onDispose {
            ProcessCameraProvider.getInstance(context).get().unbindAll()
            analysisExecutor.shutdown()
        }
    }

    Box(Modifier.fillMaxSize()) {
        AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
        FilledIconButton(
            onClick = { takePhoto(context, imageCapture, onPhotoSaved) },
            modifier = Modifier.align(Alignment.BottomCenter).padding(32.dp).size(72.dp),
        ) { Icon(Icons.Default.PhotoCamera, contentDescription = "ছবি তোলো") }
    }
}

private fun takePhoto(context: Context, capture: ImageCapture, onSaved: (Uri) -> Unit) {
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "note_${System.currentTimeMillis()}.jpg")
        put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
        put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/StudyNotes")
    }
    val output = ImageCapture.OutputFileOptions.Builder(
        context.contentResolver, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values,
    ).build()
    // gallery-তে না রেখে app-private চাইলে: OutputFileOptions.Builder(File(context.filesDir, "photo.jpg"))
    capture.takePicture(output, ContextCompat.getMainExecutor(context), object : ImageCapture.OnImageSavedCallback {
        override fun onImageSaved(result: ImageCapture.OutputFileResults) { result.savedUri?.let(onSaved) }
        override fun onError(e: ImageCaptureException) { Log.e("Camera", "capture failed", e) }
    })
}

private class BarcodeAnalyzer(private val onCode: (String) -> Unit) : ImageAnalysis.Analyzer {
    override fun analyze(image: ImageProxy) {
        try {
            // ML Kit barcode scanner বা ZXing এখানে; উদাহরণে বাদ
        } finally {
            image.close()                              // ⚠️ না করলে পরের frame আসবে না
        }
    }
}
```

`bindToLifecycle` — Activity STOPPED হলে camera বন্ধ, STARTED হলে আবার খোলে। নিজে `open/close` লিখতে হয় না।

## 📶 NFC

NFC কাছাকাছি (~৪ সেমি) tag/card পড়ে। **NDEF** হলো standard data format (URL, text)।

### Intent dispatch

Tag ছোঁয়ালে system প্রাধান্য অনুযায়ী app খোঁজে: `ACTION_NDEF_DISCOVERED` → `ACTION_TECH_DISCOVERED` → `ACTION_TAG_DISCOVERED`।

```xml
<uses-permission android:name="android.permission.NFC" />  <!-- normal permission, runtime লাগে না -->
<activity android:name=".MainActivity" android:exported="true" android:launchMode="singleTop">
    <intent-filter>
        <action android:name="android.nfc.action.NDEF_DISCOVERED" />
        <category android:name="android.intent.category.DEFAULT" />
        <data android:scheme="https" android:host="studynotes.example.com" />
    </intent-filter>
</activity>
```

### Reader mode — app খোলা থাকলে নিশ্চিতভাবে আমরাই পাব

```kotlin
@Composable
fun NfcReaderEffect(onText: (String) -> Unit) {
    val activity = LocalContext.current.findActivity()
    val currentOnText by rememberUpdatedState(onText)
    LifecycleResumeEffect(activity) {
        val adapter = NfcAdapter.getDefaultAdapter(activity)
        adapter?.enableReaderMode(
            activity,
            { tag ->                                                // binder thread-এ আসে
                val ndef = Ndef.get(tag) ?: return@enableReaderMode
                try {
                    ndef.connect()
                    val text = ndef.ndefMessage?.records?.firstNotNullOfOrNull { it.toUri()?.toString() ?: it.readText() }
                    if (text != null) activity.runOnUiThread { currentOnText(text.take(500)) }   // অবিশ্বস্ত input
                } catch (e: IOException) {
                    // tag সরিয়ে নেওয়া হয়েছে — স্বাভাবিক
                } finally {
                    runCatching { ndef.close() }
                }
            },
            NfcAdapter.FLAG_READER_NFC_A or NfcAdapter.FLAG_READER_NFC_B,
            null,
        )
        onPauseOrDispose { adapter?.disableReaderMode(activity) }   // resume-এ চালু, pause-এ বন্ধ
    }
}

private fun NdefRecord.readText(): String? =
    if (tnf == NdefRecord.TNF_WELL_KNOWN && type.contentEquals(NdefRecord.RTD_TEXT)) {
        val langLen = payload[0].toInt() and 0x3F
        String(payload, 1 + langLen, payload.size - 1 - langLen, Charsets.UTF_8)
    } else null
```

ব্যবহার: পড়ার টেবিলে NFC tag — ছোঁয়ালেই নির্দিষ্ট subject-এর নোট খোলে। NFC বন্ধ থাকলে `adapter.isEnabled == false` → `Settings.ACTION_NFC_SETTINGS` এ পাঠাও। Emulator-এ NFC নেই — বাস্তব device লাগবে।

## 🔵 Bluetooth Low Energy (BLE)

### Permission (API level অনুযায়ী — গুরুত্বপূর্ণ!)

```xml
<!-- Android 12 (API 31)+ -->
<uses-permission android:name="android.permission.BLUETOOTH_SCAN"
    android:usesPermissionFlags="neverForLocation" />          <!-- location বের করি না, তাই location permission লাগে না -->
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
<!-- Android 11 ও নিচে -->
<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30" />
```

### Scan → Flow

```kotlin
@SuppressLint("MissingPermission")   // caller আগে permission নিশ্চিত করে
fun BluetoothLeScanner.scanFlow(serviceUuid: UUID): Flow<ScanResult> = callbackFlow {
    val callback = object : ScanCallback() {
        override fun onScanResult(type: Int, result: ScanResult) { trySend(result) }
        override fun onScanFailed(errorCode: Int) { close(IllegalStateException("scan failed: $errorCode")) }
    }
    val filters = listOf(ScanFilter.Builder().setServiceUuid(ParcelUuid(serviceUuid)).build())   // filter দাও — battery
    val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
    startScan(filters, settings, callback)
    awaitClose { stopScan(callback) }
}.distinctUntilChangedBy { it.device.address }
```

Scan সীমিত সময়ের জন্য চালাও (`withTimeoutOrNull(10_000) { ... }`) — Android ৩০ সেকেন্ডে ৫ বারের বেশি scan শুরু করলে throttle করে।

### Connect ও GATT

```mermaid
sequenceDiagram
  participant App
  participant Dev as BLE device (যেমন heart-rate / study timer button)
  App->>Dev: connectGatt()
  Dev-->>App: onConnectionStateChange(CONNECTED)
  App->>Dev: discoverServices()
  Dev-->>App: onServicesDiscovered
  App->>Dev: setCharacteristicNotification + CCCD write
  loop notify
    Dev-->>App: onCharacteristicChanged(value)
  end
  Dev-->>App: DISCONNECTED (দূরে গেলে)
  App->>App: backoff সহ reconnect
```

```kotlin
sealed interface BleState {
    data object Connecting : BleState
    data class Connected(val gatt: BluetoothGatt) : BleState
    data class Value(val bytes: ByteArray) : BleState
    data class Disconnected(val status: Int) : BleState
}

@SuppressLint("MissingPermission")
fun BluetoothDevice.connectFlow(context: Context, service: UUID, characteristic: UUID): Flow<BleState> = callbackFlow {
    trySend(BleState.Connecting)
    val callback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            when (newState) {
                BluetoothProfile.STATE_CONNECTED -> { trySend(BleState.Connected(gatt)); gatt.discoverServices() }
                BluetoothProfile.STATE_DISCONNECTED -> { trySend(BleState.Disconnected(status)); close() }
            }
        }
        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            val ch = gatt.getService(service)?.getCharacteristic(characteristic) ?: return
            gatt.setCharacteristicNotification(ch, true)
            val cccd = ch.getDescriptor(UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"))
            gatt.writeDescriptor(cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)   // API 33+ signature
        }
        override fun onCharacteristicChanged(gatt: BluetoothGatt, ch: BluetoothGattCharacteristic, value: ByteArray) {
            trySend(BleState.Value(value.copyOf()))                                         // API 33+ signature
        }
    }
    val gatt = connectGatt(context, false, callback, BluetoothDevice.TRANSPORT_LE)
    awaitClose { gatt.disconnect(); gatt.close() }        // close() না করলে GATT client leak (সীমিত সংখ্যা)
}

// Reconnect backoff সহ
fun BluetoothDevice.resilientConnection(ctx: Context, s: UUID, c: UUID): Flow<BleState> =
    connectFlow(ctx, s, c)
        .onCompletion { if (it == null) throw IOException("disconnected") }   // স্বাভাবিক disconnect-কেও retry করাতে
        .retryWhen { cause, attempt ->
            (cause is IOException && attempt < 5).also { if (it) delay(1000L shl attempt.toInt()) }
        }
```

BLE সতর্কতা:
- GATT অপারেশন **একটা একটা করে** — আগেরটার callback না আসা পর্যন্ত পরেরটা না (queue বানাও)
- Callback binder thread-এ — UI আপডেট `trySend` দিয়ে Flow-তে, তারপর collect main-এ
- API 33-এ `writeDescriptor`/`onCharacteristicChanged`-এর নতুন signature; পুরোনোগুলো deprecated — দুটো API level-ই handle করো
- **Security:** sensitive data হলে bonding/encryption (`createBond()`), নিজের protocol-এ authentication; শুধু MAC address দিয়ে device বিশ্বাস করো না
- Background-এ দীর্ঘ connection → Companion Device Manager / foreground service (`connectedDevice` type)

## 📡 Wi‑Fi ও network

### Connectivity ও capability

```kotlin
fun Context.networkStatusFlow(): Flow<NetworkStatus> = callbackFlow {
    val cm = getSystemService(ConnectivityManager::class.java)
    val cb = object : ConnectivityManager.NetworkCallback() {
        override fun onCapabilitiesChanged(n: Network, caps: NetworkCapabilities) {
            trySend(
                NetworkStatus(
                    online = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED),   // সত্যিই internet আছে
                    unmetered = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),
                    wifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI),
                ),
            )
        }
        override fun onLost(n: Network) { trySend(NetworkStatus(false, false, false)) }
    }
    cm.registerDefaultNetworkCallback(cb)
    awaitClose { cm.unregisterNetworkCallback(cb) }
}.distinctUntilChanged()

data class NetworkStatus(val online: Boolean, val unmetered: Boolean, val wifi: Boolean)
```

`VALIDATED` গুরুত্বপূর্ণ — Wi‑Fi-তে যুক্ত কিন্তু captive portal (hotel login) হলে internet নেই।

### Wi‑Fi-র অন্যান্য

| প্রয়োজন | API |
|---|---|
| নির্দিষ্ট Wi‑Fi-তে (IoT device setup) সংযোগ | `WifiNetworkSpecifier` + `requestNetwork` (Android 10+); app নিজে আর system Wi‑Fi বদলাতে পারে না |
| Internet Wi‑Fi প্রস্তাব | `WifiNetworkSuggestion` |
| দুই phone সরাসরি (router ছাড়া) | Wi‑Fi Direct (`WifiP2pManager`) — Android 13+ এ `NEARBY_WIFI_DEVICES` permission |
| একই LAN-এ device খোঁজা (printer, TV) | Network Service Discovery (`NsdManager`, mDNS) |
| Local network-এ TCP | সাধারণ `Socket` — IO dispatcher-এ; ভবিষ্যৎ Android version-এ local network access-এর জন্য নতুন permission আসছে — release-এর দিন যাচাই করো |

## 🖨️ Print

### পথ ১: Android Print Framework / PDF

A4/Letter-এর সাধারণ printer (Wi‑Fi/cloud), বা PDF save:

```kotlin
fun printNote(context: Context, note: Note) {
    val webView = WebView(context)
    webView.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String) {
            val pm = context.getSystemService(PrintManager::class.java)
            pm.print("note-${note.id.value}", view.createPrintDocumentAdapter(note.title), PrintAttributes.Builder().build())
        }
    }
    val html = """
        <html><head><meta charset="utf-8"><style>body{font-family:'Noto Sans Bengali',sans-serif;}</style></head>
        <body><h1>${Html.escapeHtml(note.title)}</h1><p>${Html.escapeHtml(note.body).replace("\n", "<br>")}</p></body></html>
    """.trimIndent()
    webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
}
```

WebView বাংলা shaping (যুক্তাক্ষর) সঠিকভাবে করে; system print dialog-এ "Save as PDF"-ও থাকে। নিজে PDF বানাতে: `PdfDocument` + `Canvas` (বাংলা text-এর জন্য `StaticLayout`)।

### পথ ২: Thermal receipt printer (ESC/POS)

দোকান/POS-এর ৫৮mm/৮০mm printer — Bluetooth Classic (SPP) বা TCP port 9100।

```kotlin
object EscPos {
    val INIT = byteArrayOf(0x1B, 0x40)
    fun align(center: Boolean) = byteArrayOf(0x1B, 0x61, if (center) 1 else 0)
    fun bold(on: Boolean) = byteArrayOf(0x1B, 0x45, if (on) 1 else 0)
    fun codePage(n: Int) = byteArrayOf(0x1B, 0x74, n.toByte())     // printer-এর manual দেখে
    fun feed(lines: Int) = byteArrayOf(0x1B, 0x64, lines.toByte())
    val CUT = byteArrayOf(0x1D, 0x56, 0x42, 0x00)                    // partial cut (model ভেদে আলাদা)
}

data class PrinterProfile(
    val charsPerLine: Int,                 // 58mm ≈ 32, 80mm ≈ 48 (font A)
    val codePage: Int,                     // ASCII-এর বাইরে লাগলে
    val supportsCut: Boolean,
    val leftMarginDots: Int = 0,           // calibration — বাস্তবে মেপে ঠিক করো
)

suspend fun printReceiptTcp(host: String, profile: PrinterProfile, lines: List<String>) = withContext(Dispatchers.IO) {
    Socket().use { socket ->
        socket.connect(InetSocketAddress(host, 9100), 3_000)
        socket.soTimeout = 5_000
        socket.getOutputStream().buffered().use { out ->
            out.write(EscPos.INIT)
            out.write(EscPos.codePage(profile.codePage))
            out.write(EscPos.align(center = true)); out.write(EscPos.bold(true))
            out.write("STUDY NOTES\n".toByteArray(Charsets.US_ASCII))
            out.write(EscPos.bold(false)); out.write(EscPos.align(center = false))
            lines.flatMap { it.chunked(profile.charsPerLine) }.forEach {
                out.write((it + "\n").toByteArray(Charsets.US_ASCII))
            }
            out.write(EscPos.feed(3))
            if (profile.supportsCut) out.write(EscPos.CUT)
            out.flush()
        }
    }
}
```

**বাংলা ও thermal printer:** বেশিরভাগ ESC/POS printer-এর built-in font-এ বাংলা নেই, এবং থাকলেও যুক্তাক্ষর shaping করে না। নির্ভরযোগ্য উপায়: Android-এ text-কে **bitmap-এ render** করো (`StaticLayout`, সঠিক shaping), তারপর `GS v 0` raster command দিয়ে ছবি হিসেবে পাঠাও। Paper width (৩৮৪ dot = 58mm, ৫৭৬ dot = 80mm @203dpi) অনুযায়ী bitmap চওড়া করো।

| বিষয় | Calibration |
|---|---|
| Charset/code page | Printer-এর self-test page প্রিন্ট করে দেখো কোন code page কোন নম্বর |
| Paper width | Chars per line ও raster width মেপে `PrinterProfile`-এ |
| Margin | কিছু printer বাঁ দিকে কয়েক dot কেটে ফেলে — `leftMarginDots` |
| Cut | সব model-এ cutter নেই; command-ও ভিন্ন |
| Density/speed | Model-specific command — manual দেখো |

`PrinterProfile` user-এর কাছে settings হিসেবে রাখো ("টেস্ট প্রিন্ট" বাটন সহ) — বাস্তব printer প্রতিটা একটু আলাদা।

| | Print Framework/PDF | ESC/POS thermal |
|---|---|---|
| Paper | A4/Letter | 58/80mm roll |
| বাংলা | WebView/PDF দিয়ে সঠিক | Bitmap raster লাগে |
| সংযোগ | System print service | নিজে BT/TCP socket |
| কখন | Document, report | Receipt, token, label |

## 📤 Share

```kotlin
fun shareNoteWithImage(context: Context, note: Note, imageFile: File) {
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", imageFile)
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "image/jpeg"
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_TEXT, "${note.title}\n${note.body}")
        clipData = ClipData.newRawUri(null, uri)                 // Sharesheet preview-তে ছবি দেখায়
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)          // সাময়িক অনুমতি
    }
    context.startActivity(Intent.createChooser(send, "নোট শেয়ার করো"))
}
```

- একাধিক file: `ACTION_SEND_MULTIPLE` + `EXTRA_STREAM` হিসেবে `ArrayList<Uri>`
- **Quick Share** (আগে Nearby Share) — Sharesheet-এ আপনা থেকে আসে; আলাদা code লাগে না
- Direct Share target (নির্দিষ্ট contact/group) — `ShortcutManagerCompat` দিয়ে sharing shortcut
- নিজে share গ্রহণ: অধ্যায় ১৪-এর `ShareReceiverActivity`

## 🧭 অন্যান্য hardware — পরিচিতি

| Feature | API | Permission / নোট |
|---|---|---|
| **Location** | Fused Location Provider (Play services) | `ACCESS_COARSE_LOCATION`/`FINE`; background-এ `ACCESS_BACKGROUND_LOCATION` আলাদাভাবে, কঠোর Play policy। সম্ভব হলে coarse |
| **Sensor** | `SensorManager` (accelerometer, step counter) | Step counter-এ `ACTIVITY_RECOGNITION` (API 29+); `callbackFlow` (অধ্যায় ২০) |
| **USB Host** | `UsbManager` | Device attach intent filter, user-এর অনুমতি dialog; serial adapter, barcode scanner |
| **Biometrics** | `androidx.biometric.BiometricPrompt` | Permission লাগে না; `BIOMETRIC_STRONG` + `CryptoObject` দিয়ে key unlock করলে সত্যিকারের নিরাপত্তা |
| **Media projection** | `MediaProjectionManager` (screen capture/record) | প্রতিবার user-এর সম্মতি; foreground service `mediaProjection` type; Android 14+ এ প্রতি session-এ নতুন সম্মতি |

Biometric উদাহরণ (নোট lock):

```kotlin
fun FragmentActivity.unlockNotes(onSuccess: () -> Unit) {
    val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onSuccess()
    })
    prompt.authenticate(
        BiometricPrompt.PromptInfo.Builder()
            .setTitle("ব্যক্তিগত নোট খোলো")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
            .build(),
    )
}
```

(`BiometricPrompt`-এর জন্য `FragmentActivity` লাগে — `MainActivity : FragmentActivity()` বা `AppCompatActivity`।)

## ⚖️ API-level পরিবর্তন সারাংশ

| Android | পরিবর্তন |
|---|---|
| 6 (23) | Runtime permission |
| 10 (29) | Scoped storage; background location আলাদা |
| 11 (30) | Permission auto-reset; one-time permission; package visibility |
| 12 (31) | Bluetooth নতুন permission (`SCAN`/`CONNECT`); approximate location; exported বাধ্যতামূলক |
| 13 (33) | `POST_NOTIFICATIONS`; `NEARBY_WIFI_DEVICES`; granular media permission; BLE API signature বদল |
| 14 (34) | Foreground service type বাধ্যতামূলক; partial photo access; exact alarm default-এ denied |
| 15+ | FGS timeout; edge-to-edge বাধ্যতামূলক; আরও — **release-এর দিন behavior changes পেজ দেখো** |

## 🧪 বাস্তব device বনাম emulator

| Feature | Emulator | বাস্তব device লাগবেই কেন |
|---|---|---|
| Camera | Virtual scene/webcam | Autofocus, low light, বিভিন্ন sensor |
| NFC | ❌ | Hardware |
| Bluetooth/BLE | সীমিত (নতুন emulator-এ কিছুটা) | Radio, interference, pairing |
| Wi‑Fi Direct | ❌ | Hardware |
| Thermal printer | ❌ | Model-ভিত্তিক calibration |
| Location | Mock route | GPS accuracy, indoor |
| Biometric | Virtual fingerprint (`adb -e emu finger touch 1`) | আসল sensor |
| Battery/Doze | `adb` দিয়ে ভান | নির্মাতা-ভিত্তিক kill |

## 🐞 Common mistakes

| ভুল | ফল | সমাধান |
|---|---|---|
| App খোলার সাথে সব permission চাওয়া | User deny করে, uninstall | প্রয়োজনের মুহূর্তে + rationale |
| `uses-feature required=true` (default) | NFC-হীন phone-এ Play Store-এ দেখায় না | `required="false"` + runtime check |
| `ImageProxy.close()` ভুলে যাওয়া | Analysis আটকে যায় | `finally { close() }` |
| Camera নিজে open/close | Leak, অন্য app camera পায় না | `bindToLifecycle` |
| BLE scan filter ছাড়া, সীমাহীন | Battery খরচ, throttle | Filter + timeout |
| `gatt.close()` না করা | Connection সীমা ফুরায় | `awaitClose { close() }` |
| একসাথে অনেক GATT অপারেশন | নিঃশব্দে ব্যর্থ | Queue |
| Android 12+ এ শুধু location permission দিয়ে BLE | `SecurityException` | `BLUETOOTH_SCAN/CONNECT` |
| ESC/POS-এ বাংলা string সরাসরি | জঞ্জাল অক্ষর | Bitmap raster |
| Share-এ `FLAG_GRANT_READ_URI_PERMISSION` নেই | গ্রহণকারী file খুলতে পারে না | Flag + ClipData |
| NFC/BLE data বিশ্বাস করা | Malicious tag দিয়ে আক্রমণ | Validate, সীমা দাও |

## 🏋️ অনুশীলন

1. **সহজ:** Note-এ "ছবি যোগ করো" — প্রথমে `TakePicture` Intent দিয়ে। Deny/cancel সব পথ handle।
2. **মাঝারি:** CameraX screen বানাও, permission gate (rationale + Settings) সহ। Rotation ও Home-এ camera ঠিকঠাক বন্ধ/চালু হয় কি না দেখো।
3. **মাঝারি:** একটা NFC tag-এ `https://studynotes.example.com/note/3` লেখো (NFC Tools app দিয়ে), ছোঁয়ালে সেই note খোলে (অধ্যায় ১৩-এর deep link)।
4. **কঠিন:** একটা BLE heart-rate বা যেকোনো BLE device-এর notify characteristic পড়ে Compose-এ দেখাও; দূরে নিয়ে disconnect করে reconnect দেখো।
5. **কঠিন:** Note-কে PDF-এ print করো (বাংলা যুক্তাক্ষর ঠিক আছে?) এবং একটা TCP thermal printer (বা `nc -l 9100` দিয়ে ভান) এ receipt পাঠাও; byte dump যাচাই করো।

```quiz
Android 12+ এ BLE scan-এর জন্য location থেকে আসল device অবস্থান বের না করলে কোন permission যথেষ্ট?
- ACCESS_FINE_LOCATION
+ BLUETOOTH_SCAN (`neverForLocation` flag সহ) — connect করতে BLUETOOTH_CONNECT
- BLUETOOTH_ADMIN
> Android 12 থেকে Bluetooth-এর নিজস্ব runtime permission এসেছে। `neverForLocation` দিলে location permission লাগে না।
```

## ✅ Checkpoint

- [ ] Capability → permission → enable → lifecycle — সাধারণ flow লিখতে পারো
- [ ] Intent camera ও CameraX-এর মধ্যে বেছে, CameraX preview/capture/analysis করতে পারো
- [ ] NFC reader mode ও NDEF পড়তে পারো
- [ ] BLE scan/connect/notify-কে Flow বানিয়ে reconnect সহ ব্যবহার করতে পারো
- [ ] Network capability (validated, unmetered) পড়তে পারো
- [ ] Print Framework ও ESC/POS-এর পার্থক্য এবং বাংলা প্রিন্টের সমাধান জানো
- [ ] FileProvider দিয়ে ছবিসহ share করতে পারো
- [ ] কোন feature-এ বাস্তব device বাধ্যতামূলক জানো

## 📚 Official references

- [Request runtime permissions](https://developer.android.com/training/permissions/requesting)
- [CameraX overview](https://developer.android.com/media/camera/camerax)
- [NFC basics](https://developer.android.com/develop/connectivity/nfc/nfc) · [Advanced NFC (reader mode)](https://developer.android.com/develop/connectivity/nfc/advanced-nfc)
- [Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions) · [BLE overview](https://developer.android.com/develop/connectivity/bluetooth/ble/ble-overview)
- [Monitor connectivity status](https://developer.android.com/develop/connectivity/network-ops/reading-network-state)
- [Wi‑Fi Direct](https://developer.android.com/develop/connectivity/wifi/wifip2p) · [Network service discovery](https://developer.android.com/develop/connectivity/wifi/use-nsd)
- [Printing](https://developer.android.com/training/printing)
- [Sharesheet](https://developer.android.com/training/sharing/send)
- [Location](https://developer.android.com/develop/sensors-and-location/location) · [Sensors](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview)
- [USB host](https://developer.android.com/develop/connectivity/usb/host)
- [Biometric authentication](https://developer.android.com/identity/sign-in/biometric-auth)
- [Media projection](https://developer.android.com/media/grow/media-projection)
- [Behavior changes (সব version)](https://developer.android.com/about/versions)
