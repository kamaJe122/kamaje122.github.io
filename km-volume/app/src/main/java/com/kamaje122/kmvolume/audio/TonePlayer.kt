package com.kamaje122.kmvolume.audio

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.sin
import kotlin.math.sqrt

/** 校正用的 1 kHz 測試音（頭尾淡入淡出，避免啪聲）。 */
object TonePlayer {
    val ATTRS: AudioAttributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build()

    private const val RATE = 48_000

    fun create(seconds: Double): AudioTrack {
        val frames = (RATE * seconds).toInt()
        val fade = RATE / 50
        val amp = Loudness.dbToLinear(Calibration.TONE_RMS_DB) * sqrt(2.0) * Short.MAX_VALUE
        val pcm = ShortArray(frames * 2)
        for (i in 0 until frames) {
            val env = minOf(1.0, i.toDouble() / fade, (frames - 1 - i).toDouble() / fade)
            val s = (amp * env * sin(2 * PI * 1000 * i / RATE)).toInt().toShort()
            pcm[2 * i] = s
            pcm[2 * i + 1] = s
        }
        val track = AudioTrack.Builder()
            .setAudioAttributes(ATTRS)
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                    .build(),
            )
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(pcm.size * 2)
            .build()
        track.write(pcm, 0, pcm.size)
        return track
    }
}
