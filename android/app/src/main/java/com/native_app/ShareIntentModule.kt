package com.native_app

import android.app.Activity
import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Log
import androidx.core.content.FileProvider
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.util.regex.Pattern

data class SharedFileInfo(
    val uri: String,
    val name: String,
    val mimeType: String,
    val size: Double
) {
    fun toWritableMap(): WritableMap {
        val map = Arguments.createMap()
        map.putString("uri", uri)
        map.putString("name", name)
        map.putString("mimeType", mimeType)
        map.putDouble("size", size)
        return map
    }
}

data class SharePayloadData(
    val type: String,
    val text: String? = null,
    val subject: String? = null,
    val url: String? = null,
    val files: List<SharedFileInfo> = emptyList()
) {
    fun toWritableMap(): WritableMap {
        val map = Arguments.createMap()
        map.putString("type", type)
        if (!text.isNullOrBlank()) map.putString("text", text)
        if (!subject.isNullOrBlank()) map.putString("subject", subject)
        if (!url.isNullOrBlank()) map.putString("url", url)

        val arr = Arguments.createArray()
        for (f in files) {
            arr.pushMap(f.toWritableMap())
        }
        map.putArray("files", arr)
        return map
    }
}

class ShareIntentModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    init {
        instance = this
    }

    companion object {
        const val NAME = "ShareIntentModule"
        private const val TAG = "ShareIntentModule"
        private var pendingData: SharePayloadData? = null
        private var instance: ShareIntentModule? = null

        fun handleActivityIntent(intent: Intent?, activity: Activity) {
            if (intent == null) return
            val action = intent.action ?: return

            if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) {
                return
            }

            Log.d(TAG, "handleActivityIntent: action=$action, type=${intent.type}")

            // Parse intent payload
            val data = parseIntent(intent, activity.applicationContext)
            if (data != null) {
                pendingData = data
                Log.d(TAG, "Captured share intent: type=${data.type}, url=${data.url}, files=${data.files.size}")

                // Neutralize activity intent so it can never be processed again on re-entry
                try {
                    intent.action = Intent.ACTION_MAIN
                } catch (e: Exception) {
                    // ignore
                }

                // 1. Try emitting via active module instance reactContext
                var emitted = false
                val instCtx = instance?.reactContext
                if (instCtx != null && instCtx.hasActiveReactInstance()) {
                    try {
                        instCtx
                            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                            ?.emit("onShareIntentReceived", data.toWritableMap())
                        Log.d(TAG, "Emitted onShareIntentReceived to instance reactContext")
                        emitted = true
                    } catch (e: Exception) {
                        Log.e(TAG, "Error emitting via instance reactContext", e)
                    }
                }

                // 2. Fallback to MainApplication reactContext
                if (!emitted) {
                    val app = activity.application as? MainApplication
                    val rContext = app?.reactNativeHost?.reactInstanceManager?.currentReactContext
                    if (rContext != null && rContext.hasActiveReactInstance()) {
                        try {
                            rContext
                                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                ?.emit("onShareIntentReceived", data.toWritableMap())
                            Log.d(TAG, "Emitted onShareIntentReceived to MainApplication rContext")
                        } catch (e: Exception) {
                            Log.e(TAG, "Error emitting onShareIntentReceived", e)
                        }
                    }
                }
            }
        }

        fun parseIntent(intent: Intent?, context: Context): SharePayloadData? {
            if (intent == null) return null
            val action = intent.action ?: return null

            if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) {
                return null
            }

            val text = intent.getStringExtra(Intent.EXTRA_TEXT)
            val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
            var extractedUrl: String? = null
            var detectedType: String? = null

            if (!text.isNullOrBlank()) {
                val urlPattern = Pattern.compile("https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%]+")
                val matcher = urlPattern.matcher(text)
                if (matcher.find()) {
                    var u = matcher.group(0)
                    u = u.replace("[.,;:!)]+$".toRegex(), "")
                    extractedUrl = u
                    detectedType = "link"
                } else if (text.trim().startsWith("http://") || text.trim().startsWith("https://")) {
                    extractedUrl = text.trim()
                    detectedType = "link"
                } else if (text.trim().startsWith("www.")) {
                    extractedUrl = "https://" + text.trim()
                    detectedType = "link"
                }
            }

            val fileList = mutableListOf<SharedFileInfo>()

            if (action == Intent.ACTION_SEND) {
                // 1. Check EXTRA_STREAM
                val streamUri = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_STREAM)
                }

                if (streamUri != null) {
                    val info = processUri(streamUri, context, intent.type)
                    if (info != null) fileList.add(info)
                }

                // 2. Check clipData (modern Android 10+ standard)
                if (intent.clipData != null && detectedType == null) {
                    val clipData = intent.clipData!!
                    for (i in 0 until clipData.itemCount) {
                        val item = clipData.getItemAt(i)
                        val itemUri = item.uri
                        if (itemUri != null && (itemUri.scheme == "http" || itemUri.scheme == "https")) {
                            extractedUrl = itemUri.toString()
                            detectedType = "link"
                            break
                        }
                        val itemText = item.text?.toString()
                        if (!itemText.isNullOrBlank()) {
                            val urlMatcher = Pattern.compile("https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%]+").matcher(itemText)
                            if (urlMatcher.find()) {
                                extractedUrl = urlMatcher.group(0).replace("[.,;:!)]+$".toRegex(), "")
                                detectedType = "link"
                                break
                            }
                        }
                    }
                }

                if (fileList.isEmpty() && intent.clipData != null && detectedType != "link") {
                    val clipData = intent.clipData!!
                    for (i in 0 until clipData.itemCount) {
                        val itemUri = clipData.getItemAt(i).uri
                        if (itemUri != null) {
                            val info = processUri(itemUri, context, intent.type)
                            if (info != null) fileList.add(info)
                        }
                    }
                }

                if (fileList.isNotEmpty() && detectedType != "link") {
                    val first = fileList[0]
                    detectedType = if (first.mimeType.startsWith("image/")) "image" else "document"
                }
            } else if (action == Intent.ACTION_SEND_MULTIPLE) {
                val uris = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
                }

                if (!uris.isNullOrEmpty()) {
                    var hasImage = false
                    for (u in uris) {
                        val info = processUri(u, context, intent.type)
                        if (info != null) {
                            fileList.add(info)
                            if (info.mimeType.startsWith("image/")) hasImage = true
                        }
                    }
                    if (fileList.isNotEmpty()) {
                        detectedType = if (hasImage) "image" else "document"
                    }
                }
            }

            if (detectedType == null && !text.isNullOrBlank()) {
                detectedType = "text"
            }

            if (detectedType == null) return null

            return SharePayloadData(
                type = detectedType,
                text = text,
                subject = subject,
                url = extractedUrl,
                files = fileList
            )
        }

        private fun processUri(uri: Uri, context: Context, fallbackMime: String?): SharedFileInfo? {
            try {
                val resolver: ContentResolver = context.contentResolver
                var displayName = "shared_file_${System.currentTimeMillis()}"
                var size: Long = 0
                val mimeType = resolver.getType(uri) ?: fallbackMime ?: "application/octet-stream"

                try {
                    resolver.query(uri, null, null, null, null)?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                            if (nameIndex != -1) {
                                val name = cursor.getString(nameIndex)
                                if (!name.isNullOrBlank()) displayName = name
                            }
                            if (sizeIndex != -1) {
                                size = cursor.getLong(sizeIndex)
                            }
                        }
                    }
                } catch (e: Exception) {
                    Log.w(TAG, "Could not query cursor for URI: $uri", e)
                }

                // If displayName still has default name, try extracting from URI path
                if (displayName.startsWith("shared_file_")) {
                    val lastSeg = uri.lastPathSegment
                    if (!lastSeg.isNullOrBlank()) {
                        displayName = File(lastSeg).name
                    }
                }

                if (!displayName.contains(".")) {
                    when {
                        mimeType.contains("pdf") -> displayName += ".pdf"
                        mimeType.contains("png") -> displayName += ".png"
                        mimeType.contains("jpeg") || mimeType.contains("jpg") -> displayName += ".jpg"
                        mimeType.contains("wordprocessingml") || mimeType.contains("docx") -> displayName += ".docx"
                        mimeType.contains("msword") || mimeType.contains("doc") -> displayName += ".doc"
                    }
                }

                val targetDir = File(context.cacheDir, "shared_files")
                if (!targetDir.exists()) {
                    targetDir.mkdirs()
                }

                val safeFileName = "${System.currentTimeMillis()}_${displayName.replace("[^a-zA-Z0-9._-]".toRegex(), "_")}"
                val targetFile = File(targetDir, safeFileName)

                var inputStream: InputStream? = null
                try {
                    inputStream = resolver.openInputStream(uri)
                } catch (e: Exception) {
                    if (uri.scheme == "file" && uri.path != null) {
                        try {
                            val srcFile = File(uri.path!!)
                            if (srcFile.exists()) {
                                inputStream = java.io.FileInputStream(srcFile)
                            }
                        } catch (e2: Exception) {
                            Log.e(TAG, "Failed direct file access: ${uri.path}", e2)
                        }
                    }
                }

                if (inputStream != null) {
                    inputStream.use { input ->
                        FileOutputStream(targetFile).use { output ->
                            input.copyTo(output)
                        }
                    }
                } else if (uri.scheme == "file" && uri.path != null) {
                    val srcFile = File(uri.path!!)
                    if (srcFile.exists()) {
                        srcFile.copyTo(targetFile, overwrite = true)
                    }
                }

                val finalSize = if (targetFile.exists()) targetFile.length().toDouble() else size.toDouble()
                return SharedFileInfo(
                    uri = Uri.fromFile(targetFile).toString(),
                    name = displayName,
                    mimeType = mimeType,
                    size = finalSize
                )
            } catch (e: Exception) {
                Log.e(TAG, "Error processing shared URI: $uri", e)
                return null
            }
        }
    }

    override fun getName(): String = NAME

    @ReactMethod
    fun getInitialShareIntent(promise: Promise) {
        try {
            if (pendingData != null) {
                val data = pendingData!!
                // Single-use: once retrieved, clear it so it never fires again
                pendingData = null
                try {
                    currentActivity?.intent?.action = Intent.ACTION_MAIN
                } catch (e: Exception) {
                    // ignore
                }
                promise.resolve(data.toWritableMap())
                return
            }

            val activity: Activity? = currentActivity
            if (activity != null && activity.intent != null) {
                val action = activity.intent.action
                if (action == Intent.ACTION_SEND || action == Intent.ACTION_SEND_MULTIPLE) {
                    val data = parseIntent(activity.intent, activity.applicationContext)
                    try {
                        activity.intent.action = Intent.ACTION_MAIN
                    } catch (e: Exception) {
                        // ignore
                    }
                    if (data != null) {
                        promise.resolve(data.toWritableMap())
                        return
                    }
                }
            }
            promise.resolve(null)
        } catch (e: Exception) {
            Log.e(TAG, "Error in getInitialShareIntent", e)
            promise.reject("SHARE_INTENT_ERROR", e.message)
        }
    }

    @ReactMethod
    fun clearShareIntent() {
        pendingData = null
        try {
            currentActivity?.intent?.action = Intent.ACTION_MAIN
        } catch (e: Exception) {
            // ignore
        }
    }

    @ReactMethod
    fun savePdfToDownloads(base64Data: String, fileName: String, promise: Promise) {
        try {
            val bytes = android.util.Base64.decode(base64Data, android.util.Base64.DEFAULT)
            var cleanFileName = fileName.trim()
            if (!cleanFileName.endsWith(".pdf", ignoreCase = true)) {
                cleanFileName += ".pdf"
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val contentValues = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, cleanFileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }

                val resolver = reactContext.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, contentValues)
                    ?: throw Exception("Could not create MediaStore entry in Downloads")

                resolver.openOutputStream(uri)?.use { outputStream ->
                    outputStream.write(bytes)
                    outputStream.flush()
                } ?: throw Exception("Could not open output stream for Downloads URI")

                contentValues.clear()
                contentValues.put(MediaStore.MediaColumns.IS_PENDING, 0)
                resolver.update(uri, contentValues, null, null)

                Log.d(TAG, "Successfully saved PDF to MediaStore.Downloads: $uri")
                val result = Arguments.createMap().apply {
                    putString("uri", uri.toString())
                    putString("path", Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS).absolutePath + "/" + cleanFileName)
                    putString("name", cleanFileName)
                    putBoolean("success", true)
                }
                promise.resolve(result)
            } else {
                val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!downloadsDir.exists()) {
                    downloadsDir.mkdirs()
                }
                val destFile = File(downloadsDir, cleanFileName)
                FileOutputStream(destFile).use { output ->
                    output.write(bytes)
                    output.flush()
                }
                android.media.MediaScannerConnection.scanFile(
                    reactContext.applicationContext,
                    arrayOf(destFile.absolutePath),
                    arrayOf("application/pdf"),
                    null
                )
                Log.d(TAG, "Successfully saved PDF to legacy Downloads: ${destFile.absolutePath}")
                val result = Arguments.createMap().apply {
                    putString("uri", Uri.fromFile(destFile).toString())
                    putString("path", destFile.absolutePath)
                    putString("name", cleanFileName)
                    putBoolean("success", true)
                }
                promise.resolve(result)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error in savePdfToDownloads", e)
            promise.reject("SAVE_PDF_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openPdf(uriOrPath: String, title: String?, promise: Promise) {
        try {
            val activity = currentActivity ?: throw Exception("Activity not available")
            val targetUri: Uri = if (uriOrPath.startsWith("content://")) {
                Uri.parse(uriOrPath)
            } else {
                val cleanPath = uriOrPath.replace("file://", "")
                val file = File(cleanPath)
                if (!file.exists()) {
                    throw Exception("File does not exist at: $cleanPath")
                }
                FileProvider.getUriForFile(
                    activity,
                    "${activity.packageName}.provider",
                    file
                )
            }

            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(targetUri, "application/pdf")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            val chooser = Intent.createChooser(intent, title ?: "Open PDF Document").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(chooser)
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(TAG, "Error opening PDF", e)
            promise.reject("OPEN_PDF_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for RN built in Event Emitter Calls.
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for RN built in Event Emitter Calls.
    }
}
