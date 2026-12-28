package com.kamaje122.kmvolume.audio

import android.media.audiofx.DynamicsProcessing
import android.util.Log

/**
 * 把 DynamicsProcessing 音效掛在全域輸出（audio session 0），所有經過系統混音的 App 都會套用。
 * 處理順序：輸入增益 → 單頻段壓縮器 → 限幅器（防爆音）。
 */
class DspEngine {
    data class Params(
        val ratio: Float,
        val compThresholdDb: Float,
        val makeupDb: Float,
        val limiterDb: Float,
    )

    private var dp: DynamicsProcessing? = null
    private var applied: Params? = null
    private var appliedGain = 0f
    private var suspended = false

    val healthy: Boolean
        get() = try {
            dp?.let { it.hasControl() && (it.enabled || suspended) } ?: false
        } catch (_: RuntimeException) {
            false
        }

    /** @return 錯誤訊息；成功為 null */
    fun attach(): String? {
        release()
        return try {
            val config = DynamicsProcessing.Config.Builder(
                DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION, 2,
                false, 0,
                true, 1,
                false, 0,
                true,
            ).setPreferredFrameDuration(10f).build()
            val fx = DynamicsProcessing(Int.MAX_VALUE, 0, config)
            dp = fx
            fx.setInputGainAllChannelsTo(0f)
            fx.enabled = true
            if (healthy) null else "音效被其他等化器 App 佔用"
        } catch (e: RuntimeException) {
            Log.e(TAG, "attach failed", e)
            release()
            "這支手機拒絕全域音效（${e.message ?: e.javaClass.simpleName}）"
        }
    }

    /** 播放的是關掉的聲音類型：整個音效關掉，聲音一點都不動。 */
    fun suspend(on: Boolean) {
        if (on == suspended) return
        runFx {
            it.enabled = !on
            suspended = on
        }
    }

    fun setGain(db: Double) {
        val g = db.toFloat()
        if (kotlin.math.abs(g - appliedGain) < 0.05f) return
        runFx {
            it.setInputGainAllChannelsTo(g)
            appliedGain = g
        }
    }

    fun setParams(p: Params) {
        if (p == applied) return
        runFx {
            it.setMbcAllChannelsTo(
                DynamicsProcessing.Mbc(true, true, 1).apply {
                    setBand(
                        0,
                        DynamicsProcessing.MbcBand(
                            true, 20_000f, 5f, 150f, p.ratio, p.compThresholdDb,
                            6f, -90f, 1f, 0f, p.makeupDb,
                        ),
                    )
                },
            )
            // 左右聲道連動（linkGroup 相同），音像才不會飄
            it.setLimiterAllChannelsTo(
                DynamicsProcessing.Limiter(true, true, 0, 1f, 60f, 10f, p.limiterDb, 0f),
            )
            applied = p
        }
    }

    private inline fun runFx(block: (DynamicsProcessing) -> Unit) {
        val fx = dp ?: return
        try {
            block(fx)
        } catch (e: RuntimeException) {
            Log.w(TAG, "effect call failed", e) // 下一次健康檢查會重新掛載
        }
    }

    fun release() {
        dp?.let {
            try {
                it.enabled = false
            } catch (_: RuntimeException) {
            }
            it.release()
        }
        dp = null
        applied = null
        appliedGain = 0f
        suspended = false
    }

    private companion object {
        const val TAG = "KmVolume"
    }
}
