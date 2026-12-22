package com.kamaje122.kmvolume.audio

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.sin

/**
 * 響度（Loudness）計算，接近 ITU-R BS.1770 的 LUFS。
 *
 * 系統給兩種資料：
 *  - RMS（dB，高精度但沒考慮人耳）
 *  - FFT（8 位元，形狀準但沒有絕對音量）
 * 所以用 FFT 算「人耳權重修正值」，再加到 RMS 上。
 */
object Loudness {
    // BS.1770-4 K-weighting（48 kHz）：高頻架式濾波 + 高通濾波
    private val B1 = doubleArrayOf(1.53512485958697, -2.69169618940638, 1.19839281085285)
    private val A1 = doubleArrayOf(1.0, -1.69065929318241, 0.73248077421585)
    private val B2 = doubleArrayOf(1.0, -2.0, 1.0)
    private val A2 = doubleArrayOf(1.0, -1.99004745483398, 0.99007225036621)

    private fun power(c: DoubleArray, w: Double): Double {
        val re = c[0] + c[1] * cos(w) + c[2] * cos(2 * w)
        val im = c[1] * sin(w) + c[2] * sin(2 * w)
        return re * re + im * im
    }

    /** 某頻率的 K 權重（功率倍率）。 */
    fun kWeight(freqHz: Double): Double {
        val w = 2 * PI * minOf(freqHz, 23_900.0) / 48_000.0
        return power(B1, w) / power(A1, w) * power(B2, w) / power(A2, w)
    }

    /**
     * Visualizer FFT → 修正值（dB）。格式：[Re0, Re(n/2), Re1, Im1, Re2, Im2, …]。
     * 沒有訊號時回傳 null。
     */
    fun kCorrectionDb(fft: ByteArray, sampleRateHz: Double): Double? {
        val n = fft.size
        var plain = 0.0
        var weighted = 0.0
        for (k in 1 until n / 2) {
            val re = fft[2 * k].toDouble()
            val im = fft[2 * k + 1].toDouble()
            val p = re * re + im * im
            if (p == 0.0) continue
            plain += p
            weighted += p * kWeight(k * sampleRateHz / n)
        }
        if (plain <= 0.0 || weighted <= 0.0) return null
        return (10 * log10(weighted / plain)).coerceIn(-15.0, 5.0)
    }

    /** 雙聲道平均 RMS（dBFS）＋修正值 → LUFS（兩聲道功率相加 +3.01 dB，標準偏移 -0.691）。 */
    fun lufs(rmsDb: Double, kCorrectionDb: Double): Double = rmsDb + kCorrectionDb + 3.01 - 0.691

    fun dbToLinear(db: Double): Double = 10.0.pow(db / 20)
}
