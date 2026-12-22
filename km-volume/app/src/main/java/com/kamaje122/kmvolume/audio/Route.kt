package com.kamaje122.kmvolume.audio

/** 量測點的特性：每支手機、每種輸出都可能不同，用「校正」量出來。 */
data class TapProfile(
    /** true＝量到的訊號已經乘上系統音量 */
    val volumeScaled: Boolean,
    /** true＝量到的訊號已經包含本 App 的增益 */
    val postGain: Boolean,
    val calibrated: Boolean = false,
)

/** 某一刻的訊號換算基準。 */
data class TapState(val profile: TapProfile, val volumeDb: Double) {
    /** 訊號裡已含的系統音量（dB） */
    val offsetDb: Double get() = if (profile.volumeScaled) volumeDb else 0.0

    /** 音量幾乎是靜音：沒東西可量 */
    val muted: Boolean get() = !volumeDb.isFinite() || volumeDb < -65

    /** 量到的響度 → 影片原本的響度 */
    fun toSource(measuredLufs: Double, appliedGainDb: Double): Double =
        measuredLufs - offsetDb - (if (profile.postGain) appliedGainDb else 0.0)
}

object Calibration {
    /** 測試音 RMS（dBFS），以及第二段要降的幅度 */
    const val TONE_RMS_DB = -20.0
    const val STEP_DB = -12.0

    sealed interface Result {
        data class Ok(val profile: TapProfile) : Result
        data class Failed(val reason: String) : Result
    }

    /**
     * @param first  第一段（增益 0）量到的 RMS
     * @param second 第二段（增益 -12）量到的 RMS
     * @param volumeDb 測試時的系統音量（dB，需明顯小於 0 才能分辨）
     */
    fun evaluate(first: Double, second: Double, volumeDb: Double): Result {
        if (first < -90) return Result.Failed("量不到聲音：這個輸出裝置可能繞過系統混音")
        val errScaled = kotlin.math.abs(first - (TONE_RMS_DB + volumeDb))
        val errFull = kotlin.math.abs(first - TONE_RMS_DB)
        if (minOf(errScaled, errFull) > 5) return Result.Failed("測試音被其他聲音或音效干擾，請先停止播放再試一次")
        if (kotlin.math.abs(errScaled - errFull) < 3) return Result.Failed("系統音量太大，無法分辨，請調到一半再試")
        val drop = first - second
        val post = when {
            drop in -3.0..3.0 -> false
            drop in 9.0..15.0 -> true
            else -> return Result.Failed("兩段測試音差異不穩定，請再試一次")
        }
        return Result.Ok(TapProfile(volumeScaled = errScaled < errFull, postGain = post, calibrated = true))
    }
}
