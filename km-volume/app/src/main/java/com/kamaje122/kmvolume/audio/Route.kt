package com.kamaje122.kmvolume.audio

import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.pow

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

/**
 * 把量到的響度還原成影片原本的響度。
 * 量測器給的是「最近約半秒的平均」，所以要扣的也是那段時間的平均增益，不能只扣現在的增益。
 */
class TapReader {
    /** @param hold true＝剛按過音量鍵，量到的還混著舊音量，這次先不要調整 */
    data class Reading(val sourceLufs: Double?, val hold: Boolean = false)

    private val gains = ArrayDeque<Pair<Double, Double>>() // 功率倍率、持續秒數
    private var lastVolumeDb = Double.NaN
    private var holdSec = 0.0

    fun reset() {
        gains.clear()
        lastVolumeDb = Double.NaN
        holdSec = 0.0
    }

    /** @param gainDb 過去 dtSec 秒套用中的增益 */
    fun read(measuredLufs: Double?, tap: TapState, gainDb: Double, dtSec: Double): Reading {
        gains.addLast(10.0.pow(gainDb / 10) to dtSec)
        while (gains.size > 1 && gains.sumOf { it.second } - gains.first().second >= WINDOW_SEC - 1e-6) gains.removeFirst()

        holdSec = maxOf(0.0, holdSec - dtSec)
        if (tap.profile.volumeScaled && abs(tap.volumeDb - lastVolumeDb) > 0.1) holdSec = VOLUME_HOLD_SEC
        lastVolumeDb = tap.volumeDb
        if (holdSec > 0) return Reading(null, hold = true)

        val total = gains.sumOf { it.second }
        val average = if (total > 0) 10 * log10(gains.sumOf { it.first * it.second } / total) else gainDb
        return Reading(measuredLufs?.let { tap.toSource(it, average) })
    }

    private companion object {
        /** Android 內建量測器保留 25 個緩衝，約 0.5 秒 */
        const val WINDOW_SEC = 0.5
        const val VOLUME_HOLD_SEC = 1.0
    }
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
        val errScaled = abs(first - (TONE_RMS_DB + volumeDb))
        val errFull = abs(first - TONE_RMS_DB)
        if (minOf(errScaled, errFull) > 5) return Result.Failed("測試音被其他聲音或音效干擾，請先停止播放再試一次")
        if (abs(errScaled - errFull) < 3) return Result.Failed("系統音量太大，無法分辨，請調到一半再試")
        val drop = first - second
        val post = when {
            drop in -3.0..3.0 -> false
            drop in 9.0..15.0 -> true
            else -> return Result.Failed("兩段測試音差異不穩定，請再試一次")
        }
        return Result.Ok(TapProfile(volumeScaled = errScaled < errFull, postGain = post, calibrated = true))
    }
}
