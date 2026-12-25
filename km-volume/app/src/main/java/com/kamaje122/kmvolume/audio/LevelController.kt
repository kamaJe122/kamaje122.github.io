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
    /** 同一段內容裡，上下幾 dB 以內的強弱變化保留不動；0＝全部拉齊 */
    val keepDynamicsDb: Double = 0.0,
) {
    GENTLE("自然", "🎵", "聽音樂：慢慢調，保留起伏", 1.5, 10.0, 2.5, 1f, 20.0, 6.0),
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

    /** 這段內容播了多久；安靜約 1 秒（含量測視窗）就當成換了一段內容 */
    private var contentSec = 0.0

    /** 連續偏小聲多久；講話換氣很短，不會累積起來 */
    private var lowSec = 0.0

    /** 只剩背景雜音持續多久 */
    private var noiseSec = 0.0

    fun reset() {
        gainDb = 0.0
        sourceLufs = null
        silenceSec = 0.0
        chasing = false
        contentSec = 0.0
        lowSec = 0.0
        noiseSec = 0.0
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
            silent(dtSec)
        } else {
            silenceSec = 0.0
            if (isPauseNoise(rawLufs, dtSec)) {
                // 雜音不放大；但前面若是大聲內容留下的壓低，還是要慢慢放掉
                if (noiseSec > SILENCE_HOLD_SEC && gainDb < 0) release(dtSec)
            } else {
                follow(rawLufs, dtSec, targetLufs, maxBoostDb, maxCutDb, mode)
            }
        }
        gainDb = gainDb.coerceIn(-maxCutDb, maxBoostDb)
        return gainDb
    }

    /** 安靜太久就把增益歸零：不會讓下一個聲音爆出來，也不會把下一支小聲影片壓得聽不到。 */
    private fun silent(dtSec: Double) {
        silenceSec += dtSec
        if (silenceSec > NEW_CONTENT_SEC) contentSec = 0.0
        if (silenceSec > SILENCE_HOLD_SEC) {
            sourceLufs = null
            chasing = false
            noiseSec = 0.0
            release(dtSec)
        }
    }

    private fun release(dtSec: Double) {
        val d = SILENCE_RETURN_DB_PER_SEC * dtSec
        gainDb -= gainDb.coerceIn(-d, d)
    }

    /**
     * 講話停頓時只剩底噪：比剛才的內容小很多，而且本身也很小聲。
     * 持續太久就不是停頓，改當成真的很小聲的內容。
     */
    private fun isPauseNoise(rawLufs: Double, dtSec: Double): Boolean {
        val before = sourceLufs ?: return false
        if (rawLufs > NOISE_MAX_LUFS || rawLufs > before - NOISE_DROP_DB) {
            noiseSec = 0.0
            return false
        }
        noiseSec += dtSec
        if (noiseSec <= NOISE_HOLD_SEC) return true
        sourceLufs = rawLufs
        noiseSec = 0.0
        contentSec = 0.0
        return false
    }

    private fun follow(
        rawLufs: Double,
        dtSec: Double,
        targetLufs: Double,
        maxBoostDb: Double,
        maxCutDb: Double,
        mode: Mode,
    ) {
        contentSec += dtSec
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
        if (mode.keepDynamicsDb > 0 && contentSec > SETTLE_SEC) {
            // 保留起伏：開頭先對齊，之後在範圍內的強弱變化幾乎不動，超出才拉回範圍邊緣
            val over = diff - diff.coerceIn(-mode.keepDynamicsDb, mode.keepDynamicsDb)
            gainDb += if (over != 0.0) {
                over.coerceIn(-mode.downDbPerSec * dtSec, mode.upDbPerSec * dtSec)
            } else {
                diff.coerceIn(-DRIFT_DB_PER_SEC * dtSec, DRIFT_DB_PER_SEC * dtSec)
            }
            return
        }
        // 誤差超過死區才開始追，追到幾乎一致才停，避免細碎抖動
        if (abs(diff) > mode.deadbandDb) chasing = true
        if (abs(diff) < 0.2) chasing = false
        if (!chasing) return
        val up = when {
            contentSec < WARMUP_SEC -> 0.0 // 量測視窗還混著前面的安靜，先別急著加大
            contentSec < FAST_START_SEC -> mode.upDbPerSec * FAST_START_RATE
            else -> mode.upDbPerSec
        }
        // 確定換成小聲內容後，放掉「壓低」不會比原音大聲，可以快一點
        lowSec = if (targetLufs - rawLufs - gainDb > LOW_DB) lowSec + dtSec else 0.0
        val undo = if (gainDb < 0 && lowSec > LOW_HOLD_SEC) maxOf(up, UNDO_CUT_DB_PER_SEC) else up
        gainDb += diff.coerceIn(-mode.downDbPerSec * dtSec, undo * dtSec)
    }

    companion object {
        const val GATE_LUFS = -52.0
        const val SILENCE_HOLD_SEC = 3.0
        const val SILENCE_RETURN_DB_PER_SEC = 6.0
        const val RISE_TAU_SEC = 0.25
        const val FALL_TAU_SEC = 1.5
        const val NEW_CONTENT_SEC = 0.5
        const val NOISE_MAX_LUFS = -42.0
        const val NOISE_DROP_DB = 10.0
        const val NOISE_HOLD_SEC = 15.0
        const val SETTLE_SEC = 8.0
        const val DRIFT_DB_PER_SEC = 0.1
        const val WARMUP_SEC = 0.5
        const val FAST_START_SEC = 4.0
        const val FAST_START_RATE = 3.0
        const val LOW_DB = 3.0
        const val LOW_HOLD_SEC = 1.2
        const val UNDO_CUT_DB_PER_SEC = 12.0
    }
}
