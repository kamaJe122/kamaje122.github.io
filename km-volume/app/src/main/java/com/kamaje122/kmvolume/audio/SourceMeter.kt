package com.kamaje122.kmvolume.audio

import android.media.audiofx.Visualizer
import android.util.Log

/** 用 Visualizer 讀全域輸出的音量數值。只算數字，不保存、不上傳任何聲音。 */
class SourceMeter {
    private var viz: Visualizer? = null
    private val peakRms = Visualizer.MeasurementPeakRms()
    private var fft = ByteArray(0)
    private var kCorr = 0.0

    val running: Boolean get() = viz != null

    fun open(): String? {
        close()
        return try {
            val v = Visualizer(0)
            viz = v
            v.enabled = false
            v.captureSize = Visualizer.getCaptureSizeRange()[1].coerceAtMost(1024)
            v.scalingMode = Visualizer.SCALING_MODE_NORMALIZED // 小聲時 FFT 才有足夠解析度
            v.measurementMode = Visualizer.MEASUREMENT_MODE_PEAK_RMS
            fft = ByteArray(v.captureSize)
            check(v.setEnabled(true) == Visualizer.SUCCESS) { "無法啟用" }
            null
        } catch (e: RuntimeException) {
            Log.e(TAG, "visualizer failed", e)
            close()
            "無法讀取響度（${e.message ?: e.javaClass.simpleName}）"
        }
    }

    /** 原始 RMS（dBFS）；沒有聲音回傳 null。 */
    fun rmsDb(): Double? {
        val v = viz ?: return null
        return try {
            if (v.getMeasurementPeakRms(peakRms) != Visualizer.SUCCESS) return null
            (peakRms.mRms / 100.0).takeIf { it > -95 }
        } catch (_: RuntimeException) {
            null
        }
    }

    /** 近似 LUFS；沒有聲音回傳 null。 */
    fun lufs(): Double? {
        val rms = rmsDb() ?: return null
        val v = viz ?: return null
        try {
            if (v.getFft(fft) == Visualizer.SUCCESS) {
                Loudness.kCorrectionDb(fft, v.samplingRate / 1000.0)?.let { kCorr += (it - kCorr) * 0.2 }
            }
        } catch (_: RuntimeException) {
        }
        return Loudness.lufs(rms, kCorr)
    }

    fun close() {
        viz?.let {
            try {
                it.enabled = false
            } catch (_: RuntimeException) {
            }
            it.release()
        }
        viz = null
        kCorr = 0.0
    }

    private companion object {
        const val TAG = "KmVolume"
    }
}
