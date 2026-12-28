package com.kamaje122.kmvolume

import android.content.Context
import android.content.SharedPreferences
import com.kamaje122.kmvolume.audio.Mode
import com.kamaje122.kmvolume.audio.RouteReader
import com.kamaje122.kmvolume.audio.SoundKind
import com.kamaje122.kmvolume.audio.TapProfile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

data class Settings(
    val enabled: Boolean = false,
    val targetLufs: Int = DEFAULT_TARGET,
    val mode: Mode = Mode.STANDARD,
    val maxBoostDb: Int = 12,
    val maxCutDb: Int = 24,
    val startOnBoot: Boolean = true,
    val autoCheckUpdate: Boolean = true,
    /** 輸出裝置類型 → 校正結果 */
    val profiles: Map<Int, TapProfile> = emptyMap(),
    /** 關掉的聲音類型：播放時完全不調整 */
    val offKinds: Set<SoundKind> = SoundKind.DEFAULTS_OFF,
) {
    fun profileFor(deviceType: Int): TapProfile =
        profiles[deviceType] ?: RouteReader.defaultProfile(deviceType)

    companion object {
        const val DEFAULT_TARGET = -18
        val TARGET_RANGE = -28..-12
        val BOOST_RANGE = 0..18
        val CUT_RANGE = 6..30
    }
}

/** 設定存在手機本機，重開 App／重開機都會保留。 */
class SettingsStore private constructor(private val sp: SharedPreferences) {
    private val _flow = MutableStateFlow(load())
    val flow: StateFlow<Settings> = _flow
    val value: Settings get() = _flow.value

    @Synchronized
    fun update(change: (Settings) -> Settings) {
        val s = change(_flow.value)
        sp.edit()
            .putBoolean("enabled", s.enabled)
            .putInt("target", s.targetLufs)
            .putString("mode", s.mode.name)
            .putInt("boost", s.maxBoostDb)
            .putInt("cut", s.maxCutDb)
            .putBoolean("boot", s.startOnBoot)
            .putBoolean("autoUpdate", s.autoCheckUpdate)
            .putStringSet("profiles", s.profiles.map { (t, p) -> encode(t, p) }.toSet())
            .putStringSet("offKinds", s.offKinds.map { it.name }.toSet())
            .apply()
        _flow.value = s
    }

    private fun load(): Settings {
        val d = Settings()
        return Settings(
            enabled = sp.getBoolean("enabled", d.enabled),
            targetLufs = sp.getInt("target", d.targetLufs).coerceIn(Settings.TARGET_RANGE),
            mode = Mode.entries.find { it.name == sp.getString("mode", null) } ?: d.mode,
            maxBoostDb = sp.getInt("boost", d.maxBoostDb).coerceIn(Settings.BOOST_RANGE),
            maxCutDb = sp.getInt("cut", d.maxCutDb).coerceIn(Settings.CUT_RANGE),
            startOnBoot = sp.getBoolean("boot", d.startOnBoot),
            autoCheckUpdate = sp.getBoolean("autoUpdate", d.autoCheckUpdate),
            profiles = sp.getStringSet("profiles", emptySet()).orEmpty().mapNotNull(::decode).toMap(),
            offKinds = sp.getStringSet("offKinds", null)
                ?.let { names -> SoundKind.entries.filter { it.name in names }.toSet() } ?: d.offKinds,
        )
    }

    companion object {
        @Volatile private var instance: SettingsStore? = null

        fun get(context: Context): SettingsStore = instance ?: synchronized(this) {
            instance ?: SettingsStore(
                context.applicationContext.getSharedPreferences("settings", Context.MODE_PRIVATE),
            ).also { instance = it }
        }

        fun encode(type: Int, p: TapProfile) = "$type,${p.volumeScaled},${p.postGain}"

        fun decode(s: String): Pair<Int, TapProfile>? {
            val f = s.split(',')
            if (f.size != 3) return null
            val type = f[0].toIntOrNull() ?: return null
            return type to TapProfile(f[1].toBoolean(), f[2].toBoolean(), calibrated = true)
        }
    }
}
