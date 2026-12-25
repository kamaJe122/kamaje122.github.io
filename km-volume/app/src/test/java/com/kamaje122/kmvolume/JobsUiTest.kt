package com.kamaje122.kmvolume

import android.Manifest
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.AudioManager
import androidx.activity.ComponentActivity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import com.kamaje122.kmvolume.audio.*
import com.kamaje122.kmvolume.service.*
import com.kamaje122.kmvolume.ui.*
import com.kamaje122.kmvolume.update.*
import org.junit.Assert.*
import org.junit.*
import org.junit.runner.RunWith
import org.robolectric.*
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.*
import java.io.File

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xhdpi")
class JobsUiTest {
    /** 又慢又會連網，平常略過；要跑請設 KM_JOBS=輸出資料夾 */
    @org.junit.Before fun onlyOnRequest() = org.junit.Assume.assumeTrue(System.getenv("KM_JOBS") != null)
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()
    private val app get() = RuntimeEnvironment.getApplication()
    private fun live(st: Status = Status.ACTIVE, src: Double? = -30.0, g: Double = 12.0, err: String? = null) = LiveState(st, err, src, g, 2, "手機喇叭",
        List(60) { i -> Sample(src?.toFloat()?.plus(i % 4), src?.plus(g)?.toFloat()?.plus(i % 2)) })
    private fun shot(name: String) {
        ui.waitForIdle(); val v = ui.activity.window.decorView
        val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
        ui.runOnUiThread { v.draw(Canvas(b)) }
        File(System.getenv("KM_JOBS")!!, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 90, it) }
    }
    private fun log(s: String) { println("RESULT $s"); File(System.getenv("KM_JOBS")!!, "ui.txt").appendText(s + "\n") }
    private fun home(s: Settings, l: LiveState, ok: Boolean = true) = ui.setContent { KmTheme { AppFrame { HomeScreen(s, l, ok, Actions(), null) } } }

    @Test fun `第一屏看得到什麼`() { home(Settings(true), live()); shot("first-screen")
        val h = ui.onRoot().fetchSemanticsNode().size.height
        for (t in listOf("現在的音量", "調整風格", "統一到多大聲")) log("一般手機「$t」位置 ${(ui.onNodeWithText(t).fetchSemanticsNode().positionInRoot.y * 100 / h).toInt()}% 屏高") }

    @Config(qualifiers = "w320dp-h1900dp-xhdpi", fontScale = 2.0f)
    @Test fun `長輩：最大字體小螢幕`() { home(Settings(true), live()); shot("elder-font2")
        for (t in listOf("自然", "標準", "夜間")) { val b = ui.onNodeWithText(t).fetchSemanticsNode().size; log("字體2.0「$t」卡片 ${b.width}x${b.height}px") } }

    @Config(qualifiers = "w891dp-h411dp-land-xhdpi")
    @Test fun `車上橫放`() { home(Settings(true), live()); shot("landscape") }

    @Config(qualifiers = "w411dp-h1500dp-night-xhdpi")
    @Test fun `狀態畫面`() { home(Settings(true), live(Status.ERROR, null, 0.0, "音效被其他等化器 App 佔用")); shot("error-dark") }

    @Test fun `報讀器標籤`() { home(Settings(true), live())
        val sl = ui.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.SetProgress)).fetchSemanticsNodes()
        sl.forEach { log("首頁滑桿 說明=${it.config.getOrNull(SemanticsProperties.ContentDescription)} 狀態=${it.config.getOrNull(SemanticsProperties.StateDescription)} 範圍=${it.config.getOrNull(SemanticsProperties.ProgressBarRangeInfo)}") }
        for (t in listOf("夜間")) log("風格卡 role=${ui.onNodeWithText(t).fetchSemanticsNode().config.getOrNull(SemanticsProperties.Role)} selected=${ui.onNodeWithText(t).fetchSemanticsNode().config.getOrNull(SemanticsProperties.Selected)}") }

    @Test fun `到上限時畫面有沒有告知`() { home(Settings(true, targetLufs = -14), live(Status.ACTIVE, -40.0, 12.0))
        log("來源-40、+12 到頂（輸出-28，目標-14）顯示：" + listOf("原本偏小聲，幫你調大 12 dB").first { ui.onAllNodesWithText(it).fetchSemanticsNodes().isNotEmpty() } + "；含「上限」字樣=" + ui.onAllNodesWithText("上限", substring = true).fetchSemanticsNodes().isNotEmpty()) }

    @Test fun `未校正時首頁有沒有提醒`() { home(Settings(true), live()); log("首頁含「校正」字樣=" + ui.onAllNodesWithText("校正", substring = true).fetchSemanticsNodes().isNotEmpty()) }

    @Test fun `風格與滑桿操作 100 次`() {
        val store = SettingsStore.get(app); store.update { Settings(true) }
        ui.setContent { KmTheme { val s = store.flow.collectAsStateCompat(); AppFrame { HomeScreen(s, live(), true, Actions(update = store::update), null) } } }
        repeat(100) { i -> ui.onNodeWithText(Mode.entries[i % 3].label).performScrollTo().performClick(); ui.waitForIdle(); assertEquals(Mode.entries[i % 3], store.value.mode) }
        val sl = ui.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.SetProgress))
        for (v in listOf(-28f, -20f, -12f)) { sl.performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { it(v) }; ui.waitForIdle(); log("滑桿設 $v → 存檔 ${store.value.targetLufs}") } }

    @Test fun `設定頁按鈕全部點過`() { var cal = 0; var tile = 0; var appSet = 0; var s = Settings(true, targetLufs = -12, mode = Mode.NIGHT, maxBoostDb = 0, maxCutDb = 6, profiles = mapOf(2 to TapProfile(true, false, true)))
        ui.setContent { KmTheme { AppFrame(1) { SettingsScreen(s, live(), true, Actions(update = { f -> s = f(s) }, calibrate = { cal++ }, addTile = { tile++ }, openAppSettings = { appSet++ })) {} } } }
        fun tap(t: String) = ui.onAllNodesWithText(t).onLast().performScrollTo().performClick()
        tap("恢復預設值"); tap("開始校正"); tap("清除校正結果"); tap("加到快速設定面板"); tap("開啟系統的 App 設定"); tap("開機自動啟動"); tap("自動檢查更新")
        log("設定頁：恢復預設=${s.targetLufs},${s.mode},${s.maxBoostDb},${s.maxCutDb} 校正$cal 磁磚$tile 系統設定$appSet 清除=${s.profiles.size} 開機=${s.startOnBoot} 自動更新=${s.autoCheckUpdate}")
        assertEquals(-18, s.targetLufs); assertEquals(1, cal); assertTrue(s.profiles.isEmpty()) }

    private fun waitFor(ms: Long = 6000, c: () -> Boolean): Boolean { val e = System.currentTimeMillis() + ms; while (!c() && System.currentTimeMillis() < e) Thread.sleep(20); return c() }

    @Test fun `背景服務：快速開關 60 次、開機、更新後`() {
        val store = SettingsStore.get(app); shadowOf(app).grantPermissions(Manifest.permission.RECORD_AUDIO)
        repeat(60) { LevelerService.setEnabled(app, it % 2 == 0) }
        assertFalse(store.value.enabled)
        fun started(): Boolean { val x = shadowOf(app).nextStartedService; return x?.component?.className == LevelerService::class.java.name }
        while (shadowOf(app).nextStartedService != null) Unit
        fun boot(on: Boolean, b: Boolean, a: String): Boolean { store.update { it.copy(enabled = on, startOnBoot = b) }; BootReceiver().onReceive(app, Intent(a)); return started() }
        log("開機：開+自動=${boot(true, true, Intent.ACTION_BOOT_COMPLETED)} 開+不自動=${boot(true, false, Intent.ACTION_BOOT_COMPLETED)} 關=${boot(false, true, Intent.ACTION_BOOT_COMPLETED)}；更新後=${boot(true, false, Intent.ACTION_MY_PACKAGE_REPLACED)}") }

    @Test fun `重開 App 是否真的檢查更新`() {
        val store = SettingsStore.get(app); store.update { it.copy(autoCheckUpdate = true, enabled = false) }
        val u = UpdateManager.get(app); val f = UpdateManager::class.java.getDeclaredField("_state").apply { isAccessible = true }
        @Suppress("UNCHECKED_CAST") val st = f.get(u) as kotlinx.coroutines.flow.MutableStateFlow<UpdateState>
        val c = Robolectric.buildActivity(MainActivity::class.java).create().start().resume()
        val first = st.value !is UpdateState.Idle
        waitFor(40000) { st.value !is UpdateState.Checking }; log("真的連 GitHub 檢查：${st.value.toString().take(160)}")
        st.value = UpdateState.Idle
        c.pause().stop(); c.restart().start().resume() // 按 Home／返回鍵後再打開（Android 12+ 返回鍵不會結束首頁）
        log("第一次打開有檢查=$first；切出去再打開有檢查=${st.value !is UpdateState.Idle}")
        c.pause().stop().destroy() }

    @Test fun `真的下載 APK 並核對`() {
        val u = UpdateManager.get(app); val j = java.net.URL(BuildConfig.UPDATE_URL).readText(); val info = UpdateManager.parse(j)
        u.download(info); val ok = waitFor(120000) { u.state.value is UpdateState.Ready || u.state.value is UpdateState.Error }
        log("線上最新 v${info.versionName}，下載結果=$ok ${u.state.value.toString().take(120)}")
        u.download(info.copy(sha256 = "00")); waitFor(120000) { u.state.value is UpdateState.Ready || u.state.value is UpdateState.Error }
        log("檔案被竄改時=${u.state.value}") }

    @Test fun `服務在通話、靜音、權限被收回時的狀態`() {
        val am = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager; val store = SettingsStore.get(app)
        shadowOf(app).grantPermissions(Manifest.permission.RECORD_AUDIO); store.update { Settings(true) }
        val svc = Robolectric.buildService(LevelerService::class.java, Intent()).create().startCommand(0, 1)
        waitFor { LiveState.flow.value.status != Status.OFF }; log("服務啟動狀態=${LiveState.flow.value.status} err=${LiveState.flow.value.error}")
        val n = shadowOf(svc.get()).lastForegroundNotification
        log("服務有錯時通知標題=「${n.extras.getString("android.title")}」內容=「${n.extras.getString("android.text")}」 動作=${n.actions.map { it.title }}")
        svc.get().onStartCommand(Intent("calibrate"), 0, 2); waitFor { LiveState.flow.value.calibration != null }; log("音效沒掛上時校正=${LiveState.flow.value.calibration}")
        svc.destroy(); waitFor { LiveState.flow.value.status == Status.OFF } }

    @Test fun `量測換算：靜音與小音量`() { for (v in listOf(Double.NEGATIVE_INFINITY, -70.0, -65.0, -58.0, 0.0)) log("音量 $v → muted=${TapState(TapProfile(true, false), v).muted}") }

    @Test fun `所有輸出裝置名稱與預設`() { for (t in 1..31) { val l = RouteReader.label(t); if (l != "其他輸出") log("裝置$t $l 預設乘音量=${RouteReader.defaultProfile(t).volumeScaled}") } ; log("車機(AUX_LINE 19)=${RouteReader.label(19)} HDMI_ARC(10)=${RouteReader.label(10)} DOCK(13)=${RouteReader.label(13)} 助聽器(23)=${RouteReader.label(23)}") }
}

@androidx.compose.runtime.Composable
private fun <T> kotlinx.coroutines.flow.StateFlow<T>.collectAsStateCompat(): T { val v = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(value) }
    androidx.compose.runtime.LaunchedEffect(this) { collect { v.value = it } }; return v.value }
