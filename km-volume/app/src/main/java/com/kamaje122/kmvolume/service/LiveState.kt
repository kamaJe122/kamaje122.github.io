package com.kamaje122.kmvolume.service

import com.kamaje122.kmvolume.audio.SoundKind
import kotlinx.coroutines.flow.MutableStateFlow

enum class Status(val text: String) {
    OFF("已關閉"),
    IDLE("待命中：播放影片或音樂就會開始"),
    ACTIVE("正在統一音量"),
    BASIC("簡易模式：讀不到響度，只壓縮大小聲"),
    CALL("通話中：暫停調整"),
    MUTED("系統音量是靜音"),
    EXEMPT("保持原本音量"),
    CALIBRATING("校正中：會聽到兩段測試音"),
    ERROR("無法運作"),
}

data class Sample(val sourceLufs: Float?, val outputLufs: Float?)

/** 畫面用的即時狀態，由背景服務更新。 */
data class LiveState(
    val status: Status = Status.OFF,
    val error: String? = null,
    val sourceLufs: Double? = null,
    val gainDb: Double = 0.0,
    val routeType: Int = 0,
    val routeLabel: String = "",
    val history: List<Sample> = emptyList(),
    val calibration: String? = null,
    /** 正在播放、而且被關掉的聲音類型 */
    val offKind: SoundKind? = null,
) {
    val outputLufs: Double? get() = sourceLufs?.plus(gainDb)

    companion object {
        /** 每 0.5 秒一點，共 30 秒 */
        const val HISTORY = 60
        val flow = MutableStateFlow(LiveState())
    }
}
