package com.kamaje122.kmvolume.audio

import kotlin.math.abs
import kotlin.math.exp

/** 調整風格：反應多快、保留多少起伏。 */
enum class Mode(
    val label: String,
    val emoji: String,
    val hint: String,
    val upDbPerSec: Double,
    val downDbPerSec: Double,
    val deadbandDb: Double,
    val compressorRatio: Float,
    /** 瞬間爆音最多可高出目標多少（dB） */
    val peakRoomDb: Double,
) {
    GENTLE("自然", "🎵", "聽音樂：慢慢調，保留起伏", 1.5, 10.0, 2.5, 1f, 20.0),
    STANDARD("標準", "🎬", "看影片：廣告、換片馬上拉齊", 3.0, 25.0, 1.0, 1.5f, 14.0),
    NIGHT("夜間", "🌙", "怕吵人：爆炸聲壓低、人聲提高", 5.0, 40.0, 0.5, 3f, 9.0),
}

/**
 * 自動增益（Automatic Gain Control）：看原始響度，決定要加或減幾 dB。
 * 變大聲要快壓、變小聲要慢抬，聽起來才不會忽大忽小。
 */
class LevelController {
    var gainDb = 0.0
        private set

    /** 平滑後的原始響度；沒有聲音時為 null。 */
    var sourceLufs: Double? = null
        private set

    private var silenceSec = 0.0
    private var chasing = false

    fun reset() {
        gainDb = 0.0
        sourceLufs = null
        silenceSec = 0.0
        chasing = false
    }

    /** @param rawLufs 這一刻的原始響度，沒訊號請傳 null */
    fun step(
        rawLufs: Double?,
        dtSec: Double,
        targetLufs: Double,
        maxBoostDb: Double,
        maxCutDb: Double,
        mode: Mode,
    ): Double {
        if (dtSec <= 0) return gainDb
        if (rawLufs == null || rawLufs.isNaN() || rawLufs < GATE_LUFS) {
            // 安靜時不要一直往上加；安靜太久就把加成收回，避免下一個聲音爆出來
            silenceSec += dtSec
            if (silenceSec > SILENCE_HOLD_SEC) {
                sourceLufs = null
                chasing = false
                if (gainDb > 0) gainDb = maxOf(0.0, gainDb - SILENCE_RETURN_DB_PER_SEC * dtSec)
            }
            return gainDb
        }
        silenceSec = 0.0

        val prev = sourceLufs
        val smooth = if (prev == null) {
            rawLufs
        } else {
            val tau = if (rawLufs > prev) RISE_TAU_SEC else FALL_TAU_SEC
            prev + (rawLufs - prev) * (1 - exp(-dtSec / tau))
        }
        sourceLufs = smooth

        val desired = (targetLufs - smooth).coerceIn(-maxCutDb, maxBoostDb)
        val diff = desired - gainDb
        // 誤差超過死區才開始追，追到幾乎一致才停，避免細碎抖動
        if (abs(diff) > mode.deadbandDb) chasing = true
        if (abs(diff) < 0.2) chasing = false
        if (chasing) {
            gainDb += diff.coerceIn(-mode.downDbPerSec * dtSec, mode.upDbPerSec * dtSec)
        }
        gainDb = gainDb.coerceIn(-maxCutDb, maxBoostDb)
        return gainDb
    }

    companion object {
        const val GATE_LUFS = -52.0
        const val SILENCE_HOLD_SEC = 3.0
        const val SILENCE_RETURN_DB_PER_SEC = 6.0
        const val RISE_TAU_SEC = 0.25
        const val FALL_TAU_SEC = 1.5
    }
}
