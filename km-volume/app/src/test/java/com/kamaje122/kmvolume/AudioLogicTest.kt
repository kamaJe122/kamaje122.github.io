package com.kamaje122.kmvolume

import com.kamaje122.kmvolume.audio.Calibration
import com.kamaje122.kmvolume.audio.LevelController
import com.kamaje122.kmvolume.audio.Loudness
import com.kamaje122.kmvolume.audio.Mode
import com.kamaje122.kmvolume.audio.TapProfile
import com.kamaje122.kmvolume.audio.TapReader
import com.kamaje122.kmvolume.audio.TapState
import com.kamaje122.kmvolume.service.LevelerService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.log10

class AudioLogicTest {
    private fun LevelController.run(lufs: Double?, sec: Double, mode: Mode = Mode.STANDARD): Double {
        repeat((sec * 10).toInt()) { step(lufs, 0.1, -18.0, 12.0, 24.0, mode) }
        return gainDb
    }

    @Test fun `不同大小聲的來源最後都落在目標`() {
        for (src in listOf(-29.0, -24.0, -14.0, -6.0)) for (m in Mode.entries) {
            val out = src + LevelController().run(src, 20.0, m)
            assertEquals("$src $m", -18.0, out, 0.3)
        }
    }

    @Test fun `小聲影片切到大聲廣告，一秒半內壓下來`() {
        val c = LevelController()
        c.run(-28.0, 20.0)
        assertEquals(-18.0, -8.0 + c.run(-8.0, 1.5), 1.5)
    }

    @Test fun `增益不超過上下限`() {
        assertEquals(12.0, LevelController().run(-48.0, 60.0), 0.01)
        assertEquals(-24.0, LevelController().run(10.0, 60.0), 0.01)
    }

    @Test fun `短暫停頓維持增益，長時間安靜收回加成`() {
        val c = LevelController()
        val g = c.run(-28.0, 20.0)
        assertEquals(g, c.run(null, 2.0), 0.001)
        assertEquals(0.0, c.run(null, 10.0), 0.001)
        assertNull(c.sourceLufs)
    }

    @Test fun `量測換算還原原始響度，不受音量鍵與自身增益影響`() {
        val scaledPost = TapState(TapProfile(volumeScaled = true, postGain = true), -20.0)
        assertEquals(-14.0, scaledPost.toSource(-14.0 - 20 - 6, -6.0), 1e-9)
        val fullPre = TapState(TapProfile(volumeScaled = false, postGain = false), -20.0)
        assertEquals(-14.0, fullPre.toSource(-14.0, -6.0), 1e-9)
    }

    @Test fun `量測點在增益之後也會收斂`() {
        val c = LevelController()
        val tap = TapState(TapProfile(true, true), -20.0)
        repeat(300) {
            val measured = -26.0 - 20 + c.gainDb
            c.step(tap.toSource(measured, c.gainDb), 0.1, -18.0, 12.0, 24.0, Mode.STANDARD)
        }
        assertEquals(8.0, c.gainDb, 0.3)
    }

    @Test fun `校正能分辨四種量測點`() {
        for (scaled in listOf(true, false)) for (post in listOf(true, false)) {
            val first = -20.0 + if (scaled) -20 else 0
            val r = Calibration.evaluate(first + 1, first + 1 - if (post) 12 else 0, -20.0)
            assertEquals(TapProfile(scaled, post, true), (r as Calibration.Result.Ok).profile)
        }
    }

    @Test fun `校正遇到干擾、沒訊號、音量太大會拒絕`() {
        fun bad(a: Double, b: Double, v: Double) = Calibration.evaluate(a, b, v) is Calibration.Result.Failed
        assertTrue(bad(-100.0, -100.0, -20.0))
        assertTrue(bad(-10.0, -10.0, -20.0))
        assertTrue(bad(-20.0, -20.0, -1.0))
        assertTrue(bad(-20.0, -26.0, -20.0))
    }

    @Test fun `K 權重符合 BS1770`() {
        // 1 kHz 約 +0.69 dB、低音被削弱、高頻約 +4 dB
        assertEquals(0.69, 10 * log10(Loudness.kWeight(997.0)), 0.05)
        assertTrue(10 * log10(Loudness.kWeight(30.0)) < -8)
        assertEquals(4.0, 10 * log10(Loudness.kWeight(10_000.0)), 0.2)
    }

    @Test fun `標準正弦波讀到 -20 LUFS`() {
        // 雙聲道 1 kHz、峰值 -20 dBFS（RMS -23.01）→ -20 LUFS
        val fft = ByteArray(1024).also { it[2 * 21] = 100 }
        val corr = Loudness.kCorrectionDb(fft, 48_000.0)!!
        assertEquals(-20.0, Loudness.lufs(-23.01, corr), 0.1)
        assertNull(Loudness.kCorrectionDb(ByteArray(1024), 48_000.0))
    }

    @Test fun `限幅門檻跟著系統音量走`() {
        val s = Settings()
        val quiet = TapState(TapProfile(true, false), -30.0)
        val p = LevelerService.params(s, quiet, bypass = false, metered = true)
        assertEquals(-30f + s.targetLufs + 14, p.limiterDb, 0.01f)
        assertTrue(p.limiterDb < LevelerService.params(s, quiet, bypass = true, metered = true).limiterDb)
    }

    @Test fun `校正結果可存取還原`() {
        val p = TapProfile(true, false, true)
        assertEquals(8 to p, SettingsStore.decode(SettingsStore.encode(8, p)))
        assertNull(SettingsStore.decode("壞掉的資料"))
    }

    @Test fun `大聲內容結束後安靜，下一支小聲影片很快聽得到`() {
        val c = LevelController()
        assertEquals(-10.0, c.run(-8.0, 15.0), 0.3)
        assertEquals(0.0, c.run(null, 6.0), 0.001)
        assertTrue(c.run(-28.0, 2.0) > 7)
    }

    @Test fun `講話停頓不放大底噪，太久才當成小聲內容`() {
        for (m in Mode.entries) {
            val c = LevelController()
            val g = c.run(-24.0, 15.0, m)
            assertEquals(g, c.run(-48.0, 10.0, m), 0.001)
            assertTrue(c.run(-48.0, 25.0, m) > g + 4)
        }
    }

    @Test fun `自然風格保留強弱，標準風格拉齊`() {
        fun spread(m: Mode): Double {
            val c = LevelController()
            val soft = -30.0 + c.run(-30.0, 20.0, m)
            return -14.0 + c.run(-14.0, 5.0, m) - soft
        }
        assertTrue(spread(Mode.GENTLE) > 4.5)
        assertEquals(0.0, spread(Mode.STANDARD), 0.5)
    }

    @Test fun `按音量鍵後先等舊音量離開量測視窗`() {
        val r = TapReader()
        val p = TapProfile(volumeScaled = true, postGain = false)
        repeat(20) { r.read(-28.0, TapState(p, -10.0), 0.0, 0.1) }
        assertEquals(-18.0, r.read(-28.0, TapState(p, -10.0), 0.0, 0.1).sourceLufs!!, 1e-9)
        assertTrue(r.read(-28.0, TapState(p, -30.0), 0.0, 0.1).hold)
        repeat(10) { r.read(-48.0, TapState(p, -30.0), 0.0, 0.1) }
        assertEquals(-18.0, r.read(-48.0, TapState(p, -30.0), 0.0, 0.1).sourceLufs!!, 1e-9)
        // 藍牙訊號沒乘上音量，不用等
        val bt = TapProfile(volumeScaled = false, postGain = false)
        assertEquals(-18.0, r.read(-18.0, TapState(bt, -5.0), 0.0, 0.1).sourceLufs!!, 1e-9)
    }
}
