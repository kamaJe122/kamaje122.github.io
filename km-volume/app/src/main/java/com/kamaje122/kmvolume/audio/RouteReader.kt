package com.kamaje122.kmvolume.audio

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build

data class Route(val type: Int, val label: String)

/** 目前媒體從哪裡出聲、系統音量是幾 dB。 */
class RouteReader(context: Context) {
    private val audio = context.getSystemService(AudioManager::class.java)

    fun current(): Route {
        val type = if (Build.VERSION.SDK_INT >= 33) {
            audio.getAudioDevicesForAttributes(TonePlayer.ATTRS).firstOrNull()?.type
        } else {
            val outs = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).map { it.type }
            LEGACY_PRIORITY.firstOrNull { it in outs }
        } ?: AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
        return Route(type, label(type))
    }

    fun volumeDb(route: Route): Double {
        if (audio.isStreamMute(AudioManager.STREAM_MUSIC)) return Double.NEGATIVE_INFINITY
        val index = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
        return dbForIndex(index, route)
    }

    fun dbForIndex(index: Int, route: Route): Double = try {
        audio.getStreamVolumeDb(AudioManager.STREAM_MUSIC, index, route.type).toDouble()
    } catch (_: IllegalArgumentException) {
        audio.getStreamVolumeDb(AudioManager.STREAM_MUSIC, index, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER).toDouble()
    }

    companion object {
        private val LEGACY_PRIORITY = listOf(
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLE_HEADSET,
            AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE,
            AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET,
        )

        fun label(type: Int): String = when (type) {
            AudioDeviceInfo.TYPE_BUILTIN_SPEAKER, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER_SAFE -> "手機喇叭"
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "藍牙"
            AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLE_SPEAKER,
            AudioDeviceInfo.TYPE_BLE_BROADCAST -> "藍牙 LE Audio"
            AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE,
            AudioDeviceInfo.TYPE_USB_ACCESSORY -> "USB 耳機"
            AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET -> "有線耳機"
            AudioDeviceInfo.TYPE_HDMI -> "HDMI"
            else -> "其他輸出"
        }

        /** 還沒校正時的預設：藍牙多半由耳機自己調音量，訊號是全音量；其他輸出由系統先乘上音量。 */
        fun defaultProfile(type: Int): TapProfile = TapProfile(
            volumeScaled = type !in setOf(
                AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLE_HEADSET,
                AudioDeviceInfo.TYPE_BLE_SPEAKER, AudioDeviceInfo.TYPE_BLE_BROADCAST,
                AudioDeviceInfo.TYPE_HDMI,
            ),
            postGain = false,
        )
    }
}
