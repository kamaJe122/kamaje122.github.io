package com.kamaje122.kmvolume.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings as SystemSettings
import androidx.core.content.FileProvider
import com.kamaje122.kmvolume.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class UpdateInfo(
    val versionCode: Int,
    val versionName: String,
    val notes: String,
    val apkUrl: String,
    val sha256: String,
)

sealed interface UpdateState {
    data object Idle : UpdateState
    data object Checking : UpdateState
    data object UpToDate : UpdateState
    data class Available(val info: UpdateInfo) : UpdateState
    data class Downloading(val info: UpdateInfo, val progress: Float) : UpdateState
    data class Ready(val info: UpdateInfo, val file: File) : UpdateState
    data class Error(val message: String) : UpdateState
}

/** 程式內更新：查 latest.json → 下載 APK → 核對 SHA-256 → 系統安裝畫面。 */
class UpdateManager private constructor(private val context: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val _state = MutableStateFlow<UpdateState>(UpdateState.Idle)
    val state: StateFlow<UpdateState> = _state

    private val busy get() = _state.value.let { it is UpdateState.Checking || it is UpdateState.Downloading }

    fun check() {
        if (busy || _state.value is UpdateState.Ready) return
        _state.value = UpdateState.Checking
        scope.launch {
            _state.value = try {
                val json = open(BuildConfig.UPDATE_URL).run {
                    try {
                        inputStream.bufferedReader().readText()
                    } finally {
                        disconnect()
                    }
                }
                val info = parse(json)
                if (info.versionCode > BuildConfig.VERSION_CODE) UpdateState.Available(info) else UpdateState.UpToDate
            } catch (e: IOException) {
                UpdateState.Error("連不上 GitHub：${e.message}")
            } catch (_: JSONException) {
                UpdateState.Error("更新資訊格式不正確")
            }
        }
    }

    fun download(info: UpdateInfo) {
        if (busy) return
        _state.value = UpdateState.Downloading(info, 0f)
        scope.launch {
            _state.value = try {
                UpdateState.Ready(info, fetch(info))
            } catch (e: IOException) {
                UpdateState.Error("下載失敗：${e.message}")
            }
        }
    }

    private fun fetch(info: UpdateInfo): File {
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val file = File(dir, "KM-Volume-${info.versionCode}.apk")
        val digest = MessageDigest.getInstance("SHA-256")
        val conn = open(info.apkUrl)
        try {
            val total = conn.contentLengthLong
            conn.inputStream.use { input ->
                file.outputStream().use { output ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        output.write(buf, 0, n)
                        digest.update(buf, 0, n)
                        done += n
                        if (total > 0) _state.value = UpdateState.Downloading(info, done.toFloat() / total)
                    }
                }
            }
        } finally {
            conn.disconnect()
        }
        val actual = digest.digest().joinToString("") { "%02x".format(it) }
        if (!actual.equals(info.sha256, ignoreCase = true)) {
            file.delete()
            throw IOException("檔案不完整，請再試一次")
        }
        return file
    }

    private fun open(url: String): HttpURLConnection {
        val conn = URL(url).openConnection() as HttpURLConnection // GitHub 的轉址全程 https，會自動跟隨
        conn.connectTimeout = 15_000
        conn.readTimeout = 20_000
        conn.useCaches = false
        conn.setRequestProperty("User-Agent", "KM-Volume-Updater")
        val code = conn.responseCode
        if (code != 200) {
            conn.disconnect()
            throw IOException(if (code == 404) "還沒有發佈版本" else "伺服器回應 $code")
        }
        return conn
    }

    /** 開啟系統安裝畫面；第一次會先帶去允許「安裝不明應用程式」。 */
    fun install(activity: Context, file: File) {
        if (!context.packageManager.canRequestPackageInstalls()) {
            activity.startActivity(
                Intent(SystemSettings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")),
            )
            return
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        activity.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
        )
    }

    companion object {
        @Volatile private var instance: UpdateManager? = null

        fun get(c: Context) = instance ?: synchronized(this) {
            instance ?: UpdateManager(c.applicationContext).also { instance = it }
        }

        fun parse(json: String): UpdateInfo {
            val o = JSONObject(json)
            val url = o.getString("apkUrl")
            if (!url.startsWith("https://github.com/")) throw JSONException("unexpected host")
            return UpdateInfo(
                o.getInt("versionCode"), o.getString("versionName"), o.optString("notes"), url, o.getString("sha256"),
            )
        }
    }
}
