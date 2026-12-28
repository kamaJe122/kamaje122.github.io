package com.kamaje122.kmvolume.audio

import android.media.AudioAttributes

/**
 * 聲音類型。播放端會標明自己的用途，系統不需要任何權限就會告訴我們（但會隱藏是哪個 App）。
 * 關掉的類型就是白名單：它一播放，整個音效就先放手。
 */
enum class SoundKind(
    val label: String,
    val emoji: String,
    val hint: String,
    val onByDefault: Boolean,
    private val usages: Set<Int>,
) {
    MEDIA(
        "媒體", "🎬", "影片、音樂、遊戲、導航", true,
        setOf(
            AudioAttributes.USAGE_MEDIA, AudioAttributes.USAGE_GAME, AudioAttributes.USAGE_UNKNOWN,
            AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE,
        ),
    ),
    ALARM("鬧鐘", "⏰", "鬧鐘、計時器。建議關閉，才不會被壓小聲", false, setOf(AudioAttributes.USAGE_ALARM)),
    CALL(
        "通話", "📞", "來電鈴聲、電話、網路通話。打開也只防爆音，不會調大", false,
        setOf(
            AudioAttributes.USAGE_NOTIFICATION_RINGTONE, AudioAttributes.USAGE_VOICE_COMMUNICATION,
            AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING,
        ),
    ),
    NOTIFICATION(
        "通知", "🔔", "訊息提示聲。關閉後，看影片時跳通知，影片音量會跟著變一下", true,
        setOf(AudioAttributes.USAGE_NOTIFICATION, AudioAttributes.USAGE_NOTIFICATION_EVENT),
    ),
    ;

    companion object {
        val DEFAULTS_OFF = entries.filter { !it.onByDefault }.toSet()

        /** @return 正在播放、而且被關掉的類型；沒有就是 null */
        fun playingOff(off: Set<SoundKind>, usages: Set<Int>, inCall: Boolean): SoundKind? =
            off.sorted().firstOrNull { k -> (k == CALL && inCall) || k.usages.any(usages::contains) }
    }
}
