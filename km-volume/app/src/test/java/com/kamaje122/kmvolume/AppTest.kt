package com.kamaje122.kmvolume

import android.Manifest
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.AudioAttributes
import android.media.AudioManager
import androidx.activity.ComponentActivity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.kamaje122.kmvolume.audio.Mode
import com.kamaje122.kmvolume.audio.SoundKind
import com.kamaje122.kmvolume.audio.TapProfile
import com.kamaje122.kmvolume.service.LevelerService
import com.kamaje122.kmvolume.service.LiveState
import com.kamaje122.kmvolume.service.Sample
import com.kamaje122.kmvolume.service.Status
import com.kamaje122.kmvolume.ui.Actions
import com.kamaje122.kmvolume.ui.AppFrame
import com.kamaje122.kmvolume.ui.HomeScreen
import com.kamaje122.kmvolume.ui.KmTheme
import com.kamaje122.kmvolume.ui.SettingsScreen
import com.kamaje122.kmvolume.update.UpdateManager
import org.json.JSONException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h1500dp-xhdpi")
class AppTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    private val live = LiveState(
        status = Status.ACTIVE, sourceLufs = -27.0, gainDb = 8.6, routeType = 2, routeLabel = "手機喇叭",
        history = List(60) { i ->
            val src = if (i < 25) -10f - i % 3 else -27f + i % 4
            val out = when (i) { 25 -> -28f; 26 -> -24f; 27 -> -21f; else -> -18f + (i % 3) * 0.5f }
            Sample(src, out)
        },
    )

    private fun shot(name: String) {
        val dir = System.getenv("KM_SHOTS") ?: return
        ui.waitForIdle()
        val view = ui.activity.window.decorView
        val bmp = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        ui.runOnUiThread { view.draw(Canvas(bmp)) }
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test fun `首頁顯示調整量並可切換風格`() {
        var s = Settings(enabled = true)
        ui.setContent { KmTheme { AppFrame { HomeScreen(s, live, true, Actions(update = { f -> s = f(s) }), null) } } }
        ui.onNodeWithText("原本偏小聲，幫你調大 9 dB").assertExists()
        shot("home")
        ui.onNodeWithText("夜間").performScrollTo().performClick()
        assertEquals(Mode.NIGHT, s.mode)
    }

    @Test fun `沒校正時首頁提醒，校正過就不顯示`() {
        var count = 0
        var s by mutableStateOf(Settings(enabled = true))
        ui.setContent { KmTheme { AppFrame { HomeScreen(s, live, true, Actions(calibrate = { count++ }), null) } } }
        shot("home-calibrate")
        ui.onNodeWithText("開始校正").performClick()
        assertEquals(1, count)
        s = s.copy(profiles = mapOf(2 to TapProfile(true, false, true)))
        ui.onNodeWithText("開始校正").assertDoesNotExist()
        s = Settings(enabled = true)
        ui.onNodeWithText("稍後").performClick()
        ui.onNodeWithText("開始校正").assertDoesNotExist()
    }

    @Config(sdk = [35], qualifiers = "w360dp-h1500dp-night-xhdpi", fontScale = 1.3f)
    @Test fun `深色與大字體首頁未授權`() {
        ui.setContent { KmTheme { AppFrame { HomeScreen(Settings(), LiveState(), false, Actions(), null) } } }
        ui.onNodeWithText("還差一步：允許響度偵測").assertExists()
        shot("home-dark")
    }

    @Config(sdk = [35], qualifiers = "w411dp-h2300dp-xhdpi")
    @Test fun `設定頁有總覽與各區塊`() {
        ui.setContent {
            KmTheme { AppFrame(1) { SettingsScreen(Settings(enabled = true), live, true, Actions()) {} } }
        }
        listOf("📋 功能總覽", "🎚️ 音量調整", "🎯 校正", "🔐 權限與啟動", "🔄 程式內更新", "ℹ️ 關於與限制")
            .forEach { ui.onNodeWithText(it).assertExists() }
        shot("settings")
    }

    @Test fun `四種聲音可以個別開關`() {
        var s by mutableStateOf(Settings(enabled = true))
        ui.setContent { KmTheme { AppFrame { HomeScreen(s, live, true, Actions(update = { f -> s = f(s) }), null) } } }
        assertEquals(setOf(SoundKind.ALARM, SoundKind.CALL), s.offKinds)
        for (k in SoundKind.entries) {
            val before = k in s.offKinds
            repeat(2) { i ->
                ui.onNodeWithText("${k.emoji} ${k.label}").performScrollTo().performClick()
                ui.waitForIdle()
                assertEquals(if (i == 0) !before else before, k in s.offKinds)
            }
        }
    }

    @Config(sdk = [35], qualifiers = "w320dp-h2600dp-night-xhdpi", fontScale = 1.8f)
    @Test fun `鬧鐘響時首頁說明保持原音，深色大字體`() {
        val l = LiveState(status = Status.EXEMPT, offKind = SoundKind.ALARM, routeType = 2, routeLabel = "手機喇叭")
        ui.setContent { KmTheme { AppFrame { HomeScreen(Settings(true), l, true, Actions(), null) } } }
        ui.onNodeWithText("鬧鐘播放中：保持原本音量").assertExists()
        shot("home-alarm-dark")
    }

    @Test fun `判斷正在播放的是不是關掉的類型`() {
        val media = AudioAttributes.USAGE_MEDIA
        val off = SoundKind.DEFAULTS_OFF
        assertEquals(SoundKind.ALARM, SoundKind.playingOff(off, setOf(media, AudioAttributes.USAGE_ALARM), false))
        assertEquals(SoundKind.CALL, SoundKind.playingOff(off, setOf(AudioAttributes.USAGE_NOTIFICATION_RINGTONE), false))
        assertEquals(SoundKind.CALL, SoundKind.playingOff(off, emptySet(), true))
        assertEquals(null, SoundKind.playingOff(off, setOf(media, AudioAttributes.USAGE_NOTIFICATION), false))
        assertEquals(SoundKind.MEDIA, SoundKind.playingOff(setOf(SoundKind.MEDIA), setOf(media), false))
        assertEquals(null, SoundKind.playingOff(emptySet(), setOf(AudioAttributes.USAGE_ALARM), true))
    }

    @Test fun `聲音開關會保存，舊版升級沿用預設`() {
        val c = RuntimeEnvironment.getApplication()
        fun reopen(): SettingsStore { // 等於關掉 App 再打開：重新從手機讀設定
            SettingsStore::class.java.getDeclaredField("instance").apply { isAccessible = true }.set(null, null)
            return SettingsStore.get(c)
        }
        c.getSharedPreferences("settings", 0).edit().clear().putBoolean("enabled", true).commit()
        assertEquals(SoundKind.DEFAULTS_OFF, reopen().value.offKinds)
        SettingsStore.get(c).update { it.copy(offKinds = emptySet()) }
        assertEquals(emptySet<SoundKind>(), reopen().value.offKinds)
        SettingsStore.get(c).update { it.copy(offKinds = setOf(SoundKind.MEDIA)) }
        assertEquals(setOf(SoundKind.MEDIA), reopen().value.offKinds)
    }

    @Test fun `鬧鐘一響背景服務就放手，停了恢復，打開鬧鐘開關則不放手`() {
        val c = RuntimeEnvironment.getApplication()
        val store = SettingsStore.get(c)
        store.update { Settings(enabled = true) }
        val am = shadowOf(c.getSystemService(AudioManager::class.java))
        val service = Robolectric.buildService(LevelerService::class.java, Intent()).create().startCommand(0, 1)
        fun play(vararg usage: Int) = am.setActivePlaybackConfigurationsFor(
            usage.map { AudioAttributes.Builder().setUsage(it).build() }, true,
        )
        fun waitKind(k: SoundKind?) {
            val end = System.currentTimeMillis() + 7000
            while (LiveState.flow.value.let { it.status == Status.OFF || it.offKind != k } && System.currentTimeMillis() < end) {
                shadowOf(android.os.Looper.getMainLooper()).idle()
                Thread.sleep(20)
            }
            assertEquals(k, LiveState.flow.value.offKind)
        }
        waitKind(null)
        play(AudioAttributes.USAGE_MEDIA, AudioAttributes.USAGE_ALARM)
        waitKind(SoundKind.ALARM)
        play(AudioAttributes.USAGE_MEDIA)
        waitKind(null)
        play(AudioAttributes.USAGE_ALARM)
        waitKind(SoundKind.ALARM)
        store.update { it.copy(offKinds = emptySet()) }
        play(AudioAttributes.USAGE_ALARM, AudioAttributes.USAGE_MEDIA) // 模擬環境的時間不會自己走，用聲音變化觸發下一輪
        waitKind(null)
        service.destroy()
    }

    @Test fun `設定會保存`() {
        val c = RuntimeEnvironment.getApplication()
        SettingsStore.get(c).update { it.copy(mode = Mode.NIGHT, targetLufs = -22) }
        val sp = c.getSharedPreferences("settings", 0)
        assertEquals("NIGHT", sp.getString("mode", null))
        assertEquals(-22, sp.getInt("target", 0))
    }

    // Robolectric 沒有音效引擎（hasControl 固定 false），所以只驗證主迴圈與生命週期，不驗證音效本身
    @Test fun `背景服務可啟動、換權限重掛、關閉`() {
        val c = RuntimeEnvironment.getApplication()
        shadowOf(c).grantPermissions(Manifest.permission.RECORD_AUDIO)
        SettingsStore.get(c).update { it.copy(enabled = true) }
        val service = Robolectric.buildService(LevelerService::class.java, Intent()).create().startCommand(0, 1)
        fun waitFor(running: Boolean) {
            val end = System.currentTimeMillis() + 5000
            while ((LiveState.flow.value.status != Status.OFF) != running && System.currentTimeMillis() < end) Thread.sleep(20)
            assertEquals(running, LiveState.flow.value.status != Status.OFF)
        }
        waitFor(running = true)
        assertNotNull(shadowOf(service.get()).lastForegroundNotification)
        service.get().onStartCommand(Intent("refresh"), 0, 2)
        service.get().onStartCommand(Intent("off"), 0, 3)
        assertFalse(SettingsStore.get(c).value.enabled)
        assertTrue(shadowOf(service.get()).isStoppedBySelf)
        service.destroy()
        waitFor(running = false)
    }

    @Test fun `更新資訊解析，拒絕非 GitHub 下載點`() {
        fun json(url: String) =
            """{"versionCode":7,"versionName":"1.0.7","notes":"x","apkUrl":"$url","sha256":"ab"}"""
        assertEquals(7, UpdateManager.parse(json("https://github.com/a/b.apk")).versionCode)
        assertThrows(JSONException::class.java) { UpdateManager.parse(json("https://evil.example/b.apk")) }
    }
}
