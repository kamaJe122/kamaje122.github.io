package com.kamaje122.kmvolume.service

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import com.kamaje122.kmvolume.R
import com.kamaje122.kmvolume.Settings
import com.kamaje122.kmvolume.SettingsStore
import com.kamaje122.kmvolume.audio.Calibration
import com.kamaje122.kmvolume.audio.DspEngine
import com.kamaje122.kmvolume.audio.LevelController
import com.kamaje122.kmvolume.audio.Route
import com.kamaje122.kmvolume.audio.RouteReader
import com.kamaje122.kmvolume.audio.SoundKind
import com.kamaje122.kmvolume.audio.SourceMeter
import com.kamaje122.kmvolume.audio.TapReader
import com.kamaje122.kmvolume.audio.TapState
import com.kamaje122.kmvolume.audio.TonePlayer
import com.kamaje122.kmvolume.ui.MainActivity
import kotlinx.coroutines.flow.update

/**
 * 背景服務：每 0.1 秒「量原始響度 → 算增益 → 套用」。
 * 音效、量測、校正全部在同一條工作執行緒，不會互相打架。
 */
class LevelerService : Service() {
    private lateinit var thread: HandlerThread
    private lateinit var handler: Handler
    private lateinit var store: SettingsStore
    private lateinit var audio: AudioManager
    private lateinit var routes: RouteReader

    private val engine = DspEngine()
    private val meter = SourceMeter()
    private val controller = LevelController()
    private val reader = TapReader()

    private var lastTick = 0L
    private var lastHealthCheck = 0L
    private var lastSignal = 0L
    private var lastHistory = 0L
    private var lastRouteCheck = 0L
    private var route = Route(0, "")
    private var attachError: String? = null

    private var usages: Set<Int> = emptySet()

    /** 有聲音開始或結束就馬上重算，鬧鐘一響不用等下一輪。 */
    private val playbackCallback = object : AudioManager.AudioPlaybackCallback() {
        override fun onPlaybackConfigChanged(configs: MutableList<AudioPlaybackConfiguration>) {
            val now = usagesOf(configs)
            if (now == usages) return
            usages = now
            handler.removeCallbacks(tick)
            tick.run()
        }
    }

    private fun usagesOf(configs: List<AudioPlaybackConfiguration>) = configs.map { it.audioAttributes.usage }.toSet()

    private val tick = object : Runnable {
        override fun run() {
            val playing = try {
                onTick()
            } catch (e: RuntimeException) {
                Log.e(TAG, "tick failed", e)
                false
            }
            handler.postDelayed(this, if (playing) TICK_MS else IDLE_TICK_MS)
        }
    }

    private val deviceCallback = object : AudioDeviceCallback() {
        private var primed = false
        override fun onAudioDevicesAdded(devices: Array<out AudioDeviceInfo>) {
            if (primed) scheduleReattach() // 第一次只是列出現有裝置
            primed = true
        }

        override fun onAudioDevicesRemoved(devices: Array<out AudioDeviceInfo>) = scheduleReattach()
    }

    private val reattach = Runnable { openAll() }

    /** 換耳機／喇叭後，系統可能丟掉全域音效，稍等路由穩定再重掛。 */
    private fun scheduleReattach() {
        handler.removeCallbacks(reattach)
        handler.postDelayed(reattach, 1200)
    }

    override fun onCreate() {
        super.onCreate()
        store = SettingsStore.get(this)
        audio = getSystemService(AudioManager::class.java)
        routes = RouteReader(this)
        thread = HandlerThread("km-leveler").apply { start() }
        handler = Handler(thread.looper)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!goForeground()) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_OFF) store.update { it.copy(enabled = false) }
        if (!store.value.enabled) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!started) {
            started = true
            audio.registerAudioDeviceCallback(deviceCallback, handler)
            handler.post {
                openAll()
                usages = usagesOf(audio.activePlaybackConfigurations)
                audio.registerAudioPlaybackCallback(playbackCallback, handler)
                tick.run()
            }
        } else if (intent?.action == ACTION_REFRESH) {
            handler.post(::openAll) // 例如剛取得權限
        }
        if (intent?.action == ACTION_CALIBRATE) handler.post(::calibrate)
        return START_STICKY
    }

    private var started = false

    private fun canMeter() = hasMeterPermission(this)

    private fun goForeground(): Boolean {
        val n = notification()
        // 「使用期間」能力（microphone 類型）能讓背景持續讀取響度；開機啟動時系統不給，就退回一般類型
        if (Build.VERSION.SDK_INT >= 34) {
            if (canMeter()) {
                try {
                    startForeground(
                        NOTIFICATION_ID, n,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
                    )
                    return true
                } catch (e: RuntimeException) {
                    Log.i(TAG, "no while-in-use type: ${e.message}")
                }
            }
            return tryForeground { startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) }
        }
        return tryForeground { startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_NONE) }
    }

    private fun tryForeground(block: () -> Unit): Boolean = try {
        block()
        true
    } catch (e: RuntimeException) {
        Log.w(TAG, "foreground start refused", e)
        false
    }

    private fun openAll() {
        val now = SystemClock.elapsedRealtime()
        attachError = engine.attach()
        if (canMeter()) meter.open()?.let { Log.w(TAG, it) } else meter.close()
        resetLevel()
        refreshRoute()
        lastHealthCheck = now
        lastSignal = now
    }

    private fun resetLevel() {
        controller.reset()
        reader.reset()
    }

    private fun refreshRoute() {
        val r = routes.current()
        if (r.type != route.type) resetLevel()
        route = r
        lastRouteCheck = SystemClock.elapsedRealtime()
    }

    /** @return 是否正在播放（決定下次多久後再跑） */
    private fun onTick(): Boolean {
        val now = SystemClock.elapsedRealtime()
        val s = store.value
        val playing = audio.isMusicActive
        val dt = ((now - lastTick) / 1000.0).coerceIn(0.0, 0.5)
        lastTick = now

        if (now - lastRouteCheck > 1000) refreshRoute()
        if (now - lastHealthCheck > 5000) {
            lastHealthCheck = now
            usages = usagesOf(audio.activePlaybackConfigurations) // 萬一漏接通知，5 秒內補回來
            if (!engine.healthy) attachError = engine.attach()
            // 開機時系統可能先不給讀取，或正在播卻 10 秒量不到（量測器掛在舊的輸出上）：重開
            if (playing && canMeter() && (!meter.running || now - lastSignal > 10_000)) {
                meter.open()
                lastSignal = now
            }
        }

        val inCall = audio.mode != AudioManager.MODE_NORMAL
        val offKind = SoundKind.playingOff(s.offKinds, usages, inCall)
        if (offKind != null) {
            engine.suspend(true)
            engine.setGain(0.0)
            resetLevel()
            lastSignal = now
            publish(if (attachError != null) Status.ERROR else Status.EXEMPT, null, playing, now, offKind)
            return playing
        }

        val tap = TapState(s.profileFor(route.type), routes.volumeDb(route))
        val status = when {
            attachError != null -> Status.ERROR
            inCall -> Status.CALL
            tap.muted -> Status.MUTED
            !playing -> Status.IDLE
            !meter.running -> Status.BASIC
            else -> Status.ACTIVE
        }

        if (tap.muted) {
            engine.suspend(false)
            publish(status, tap, playing, now)
            return playing
        }

        engine.setParams(params(s, tap, bypass = inCall, metered = meter.running))
        engine.suspend(false)
        when {
            inCall || !meter.running -> {
                resetLevel()
                engine.setGain(0.0)
            }
            else -> {
                val measured = if (playing) meter.lufs() else null
                if (measured != null) lastSignal = now
                val r = reader.read(measured, tap, controller.gainDb, dt)
                if (!r.hold) {
                    engine.setGain(
                        controller.step(
                            r.sourceLufs, dt, s.targetLufs.toDouble(),
                            s.maxBoostDb.toDouble(), s.maxCutDb.toDouble(), s.mode,
                        ),
                    )
                }
            }
        }
        publish(status, tap, playing, now)
        return playing
    }

    private fun publish(status: Status, tap: TapState?, playing: Boolean, now: Long, offKind: SoundKind? = null) {
        val source = controller.sourceLufs.takeIf { playing && tap?.muted == false }
        val addPoint = playing && now - lastHistory >= 500
        if (addPoint) lastHistory = now
        LiveState.flow.update { old ->
            old.copy(
                status = status,
                error = attachError,
                offKind = offKind,
                sourceLufs = source,
                gainDb = controller.gainDb,
                routeType = route.type,
                routeLabel = route.label,
                history = if (addPoint) {
                    (old.history + Sample(source?.toFloat(), source?.plus(controller.gainDb)?.toFloat()))
                        .takeLast(LiveState.HISTORY)
                } else {
                    old.history
                },
            )
        }
    }

    /** 校正：播兩段測試音，量出這支手機的量測點特性。會短暫停住其他播放。 */
    private fun calibrate() {
        fun finish(msg: String) = LiveState.flow.update { it.copy(calibration = msg) }

        if (!canMeter()) return finish("❌ 需要先允許「響度偵測」權限")
        if (!meter.running) return finish("❌ 響度偵測沒有啟動，請把「音量統一」關掉再打開")
        if (attachError != null) return finish("❌ 音效沒有掛上，無法校正")
        if (audio.mode != AudioManager.MODE_NORMAL) return finish("❌ 通話中無法校正")
        LiveState.flow.update { it.copy(status = Status.CALIBRATING, calibration = null, offKind = null) }
        engine.suspend(false)

        val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
            .setAudioAttributes(TonePlayer.ATTRS)
            .setOnAudioFocusChangeListener({ }, handler)
            .build()
        audio.requestAudioFocus(focus)
        refreshRoute()
        val originalVolume = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
        val track = TonePlayer.create(TONE_SECONDS)
        try {
            calibrationVolume()?.let { audio.setStreamVolume(AudioManager.STREAM_MUSIC, it, 0) }
            SystemClock.sleep(500)
            val volumeDb = routes.volumeDb(route)
            engine.setParams(NEUTRAL)
            engine.setGain(0.0)
            track.play()
            SystemClock.sleep(1300)
            val first = meter.rmsDb() ?: -100.0
            engine.setGain(Calibration.STEP_DB)
            SystemClock.sleep(1300)
            val second = meter.rmsDb() ?: -100.0
            Log.i(TAG, "calibration first=$first second=$second volume=$volumeDb route=$route")
            when (val r = Calibration.evaluate(first, second, volumeDb)) {
                is Calibration.Result.Ok -> {
                    store.update { it.copy(profiles = it.profiles + (route.type to r.profile)) }
                    finish("✅ ${route.label} 校正完成")
                }
                is Calibration.Result.Failed -> finish("❌ ${r.reason}")
            }
        } catch (e: RuntimeException) {
            Log.e(TAG, "calibration failed", e)
            finish("❌ 校正失敗：${e.message ?: e.javaClass.simpleName}")
        } finally {
            track.release()
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, originalVolume, 0)
            audio.abandonAudioFocusRequest(focus)
            resetLevel()
            engine.setGain(0.0)
        }
    }

    /** 找一個約 -20 dB 的音量格：夠小才能分辨「有沒有乘上音量」，又聽得到。 */
    private fun calibrationVolume(): Int? {
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        return (1..max).minByOrNull { kotlin.math.abs(routes.dbForIndex(it, route) + 20) }
    }

    override fun onDestroy() {
        audio.unregisterAudioDeviceCallback(deviceCallback)
        audio.unregisterAudioPlaybackCallback(playbackCallback)
        handler.removeCallbacksAndMessages(null)
        handler.post {
            meter.close()
            engine.release()
            LiveState.flow.value = LiveState()
        }
        thread.quitSafely()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun notification(): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL, "音量統一運作中", NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
            },
        )
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val off = PendingIntent.getService(
            this, 1, Intent(this, LevelerService::class.java).setAction(ACTION_OFF), PendingIntent.FLAG_IMMUTABLE,
        )
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_leveler)
            .setContentTitle("音量統一已開啟")
            .setContentText("點一下查看目前響度")
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, "關閉", off).build())
            .build()
    }

    companion object {
        private const val TAG = "KmVolume"
        private const val CHANNEL = "leveler"
        private const val NOTIFICATION_ID = 1
        private const val TICK_MS = 100L
        private const val IDLE_TICK_MS = 700L
        private const val TONE_SECONDS = 2.9
        private const val ACTION_OFF = "off"
        private const val ACTION_CALIBRATE = "calibrate"
        private const val ACTION_REFRESH = "refresh"
        private val NEUTRAL = DspEngine.Params(1f, 0f, 0f, -1f)

        fun hasMeterPermission(c: Context) =
            c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

        /** 壓縮器與限幅器的門檻都要跟著系統音量走，否則音量轉小就失效。 */
        fun params(s: Settings, tap: TapState, bypass: Boolean, metered: Boolean): DspEngine.Params {
            val base = tap.offsetDb
            fun db(v: Double) = v.coerceIn(-90.0, 0.0).toFloat()
            return when {
                bypass -> DspEngine.Params(1f, 0f, 0f, db(base - 1))
                metered -> DspEngine.Params(
                    ratio = s.mode.compressorRatio,
                    compThresholdDb = db(base + s.targetLufs + 2),
                    makeupDb = 0f,
                    limiterDb = db(base + minOf(-1.0, s.targetLufs + s.mode.peakRoomDb)),
                )
                else -> DspEngine.Params(4f, db(base + s.targetLufs - 8), 5f, db(base - 1))
            }
        }

        private fun send(c: Context, action: String?) {
            val i = Intent(c, LevelerService::class.java).setAction(action)
            try {
                c.startForegroundService(i)
            } catch (e: IllegalStateException) {
                Log.w(TAG, "start refused", e)
            }
        }

        fun setEnabled(c: Context, on: Boolean) {
            SettingsStore.get(c).update { it.copy(enabled = on) }
            if (on) send(c, null) else c.stopService(Intent(c, LevelerService::class.java))
        }

        /** 依設定恢復服務（打開 App、開機、更新後、剛給權限） */
        fun resume(c: Context) {
            if (SettingsStore.get(c).value.enabled) send(c, null)
        }

        fun refresh(c: Context) {
            if (SettingsStore.get(c).value.enabled) send(c, ACTION_REFRESH)
        }

        fun calibrate(c: Context) = send(c, ACTION_CALIBRATE)
    }
}
