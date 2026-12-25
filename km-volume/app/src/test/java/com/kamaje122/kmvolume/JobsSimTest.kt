package com.kamaje122.kmvolume

import com.kamaje122.kmvolume.audio.*
import com.kamaje122.kmvolume.service.LevelerService
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import java.io.File
import java.util.Random
import kotlin.math.*

/** 以真實波形模擬：合成聲音 → 模擬 Visualizer → App 真正的演算法 → 模擬 DynamicsProcessing → 獨立 BS.1770 量測。 */
const val FS = 48_000

enum class Snd { SPEECH, NOISY_SPEECH, MUSIC, BASS, CLASSIC, STEADY, AMBIENT, BLAST, ROOM, SILENCE }
data class Seg(val name: String, val snd: Snd, val lufs: Double, val sec: Double)

class Biquad(private val b: DoubleArray, private val a: DoubleArray) {
    private var x1 = 0.0; private var x2 = 0.0; private var y1 = 0.0; private var y2 = 0.0
    fun f(x: Double): Double {
        val y = b[0] * x + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2
        x2 = x1; x1 = x; y2 = y1; y1 = y
        return y
    }
}

object Dsp {
    // 測試自己帶一份 K 權重，獨立於 App
    fun k(x: DoubleArray): DoubleArray {
        val p = Biquad(doubleArrayOf(1.53512485958697, -2.69169618940638, 1.19839281085285), doubleArrayOf(1.0, -1.69065929318241, 0.73248077421585))
        val h = Biquad(doubleArrayOf(1.0, -2.0, 1.0), doubleArrayOf(1.0, -1.99004745483398, 0.99007225036621))
        return DoubleArray(x.size) { h.f(p.f(x[it])) }
    }
    fun db(p: Double) = 10 * log10(max(p, 1e-14))
    /** 雙聲道相同內容 → +3.01 */
    fun momentary(kx: DoubleArray, from: Int, to: Int): Double {
        var s = 0.0; for (i in max(0, from) until min(kx.size, to)) s += kx[i] * kx[i]
        return -0.691 + 3.01 + db(s / max(1, min(kx.size, to) - max(0, from)))
    }
    fun integrated(kx: DoubleArray, from: Int, to: Int): Double {
        val w = FS * 4 / 10; val hop = FS / 10
        val bl = (from..max(from, to - w) step hop).map { momentary(kx, it, it + w) }.filter { it > -70 }
        if (bl.isEmpty()) return -100.0
        fun mean(l: List<Double>) = 10 * log10(l.map { 10.0.pow(it / 10) }.average())
        val g = mean(bl) - 10
        return mean(bl.filter { it > g })
    }
    fun fft8(x: DoubleArray): ByteArray { // 模擬 Visualizer：正規化 8 位元
        val n = x.size; val mx = x.maxOf { abs(it) }.coerceAtLeast(1e-9)
        val re = DoubleArray(n) { (x[it] / mx * 127).roundToInt().toDouble() / 128 }; val im = DoubleArray(n)
        var j = 0
        for (i in 1 until n) { var bit = n shr 1; while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }; j = j xor bit
            if (i < j) { val t = re[i]; re[i] = re[j]; re[j] = t } }
        var len = 2
        while (len <= n) { val a = -2 * PI / len
            for (i in 0 until n step len) for (q in 0 until len / 2) { val c = cos(a * q); val s = sin(a * q)
                val u = i + q; val v = u + len / 2; val tr = re[v] * c - im[v] * s; val ti = re[v] * s + im[v] * c
                re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti }
            len *= 2 }
        val out = ByteArray(n)
        val sc = 128.0 / n * 4
        for (q in 1 until n / 2) { out[2 * q] = (re[q] * sc).roundToInt().coerceIn(-128, 127).toByte(); out[2 * q + 1] = (im[q] * sc).roundToInt().coerceIn(-128, 127).toByte() }
        return out
    }
}

fun synth(s: Seg, seed: Long): DoubleArray {
    val r = Random(seed); val n = (s.sec * FS).toInt(); val x = DoubleArray(n)
    if (s.snd == Snd.SILENCE) return x
    var pink = 0.0; var lp = 0.0; var hp = 0.0; var env = 0.0; var target = 0.0
    val notes = doubleArrayOf(220.0, 277.2, 329.6, 440.0, 554.4)
    var ph = 0.0
    for (i in 0 until n) {
        val t = i.toDouble() / FS; val w = r.nextGaussian()
        pink = 0.98 * pink + 0.2 * w
        x[i] = when (s.snd) {
            Snd.SPEECH, Snd.NOISY_SPEECH -> {
                if (i % (FS / 5) == 0) target = if (t % 4.0 > 3.2) 0.0 else 0.25 + r.nextDouble()
                env += (target - env) / (FS * 0.03)
                lp += (w - lp) * 0.25; hp += (lp - hp) * 0.03
                ph += 2 * PI * (130 + 30 * sin(2 * PI * 0.7 * t)) / FS
                val v = (sin(ph) + 0.5 * sin(3 * ph) + 0.3 * sin(7 * ph)) * 0.6 + (lp - hp) * 1.2
                env * v + (if (s.snd == Snd.NOISY_SPEECH) 0.12 * pink else 0.0008 * w)
            }
            Snd.MUSIC -> { val b = exp(-((t * 2) % 1.0) * 4); notes.sumOf { sin(2 * PI * it * t) } * (0.5 + 0.08 * sin(2 * PI * t / 8)) + b * 2 * sin(2 * PI * 80 * t) + 0.3 * w * b }
            Snd.BASS -> { val b = exp(-((t * 2.2) % 1.0) * 5); 4 * b * sin(2 * PI * 55 * t) + 0.5 * notes.sumOf { sin(2 * PI * it * t) } * 0.4 + 0.1 * w * b }
            Snd.CLASSIC -> notes.sumOf { sin(2 * PI * it * t) + 0.4 * sin(4 * PI * it * t) } * (0.6 + 0.2 * sin(2 * PI * t / 11))
            Snd.STEADY -> notes.sumOf { sin(2 * PI * it * t) }
            Snd.AMBIENT -> pink
            Snd.ROOM -> pink
            Snd.BLAST -> pink * exp(-t * 1.2) * 3 + 0.05 * w
            Snd.SILENCE -> 0.0
        }
    }
    val g = Loudness.dbToLinear(s.lufs - Dsp.integrated(Dsp.k(x), 0, n))
    for (i in x.indices) x[i] *= g
    // 節目母帶不會超過滿刻度
    for (i in x.indices) x[i] = x[i].coerceIn(-0.99, 0.99)
    return x
}

class SimOut(val inp: DoubleArray, val out: DoubleArray, val gain: List<Double>, val src: List<Double?>, val bounds: List<Int>)

/** @param win Visualizer 量測視窗秒數（AOSP 為最近 25 個緩衝） */
fun simulate(segs: List<Seg>, s: Settings, tapP: TapProfile, volDb: (Double) -> Double, win: Double = 0.4, assumed: TapProfile = tapP): SimOut {
    val parts = segs.mapIndexed { i, g -> synth(g, 100L + i) }
    val x = DoubleArray(parts.sumOf { it.size }); val bounds = mutableListOf(0); var o = 0
    parts.forEach { it.copyInto(x, o); o += it.size; bounds += o }
    val c = LevelController(); val rd = TapReader(); val out = DoubleArray(x.size); val tapSig = DoubleArray(x.size)
    val gains = ArrayList<Double>(); val srcs = ArrayList<Double?>()
    var kc = 0.0; var g = 0.0; var cEnv = -120.0; var lEnv = -120.0
    val hop = FS / 10; val w = (win * FS).toInt()
    val aC = exp(-1.0 / (FS * 0.005)); val rC = exp(-1.0 / (FS * 0.150)); val aL = exp(-1.0 / (FS * 0.001)); val rL = exp(-1.0 / (FS * 0.060))
    var i = 0
    while (i < x.size) {
        val v = volDb(i.toDouble() / FS); val tap = TapState(assumed, v)
        val p = LevelerService.params(s, tap, bypass = false, metered = true)
        val gl = Loudness.dbToLinear(g); val vl = Loudness.dbToLinear(v)
        for (j in i until min(i + hop, x.size)) {
            // 效果器輸入：volumeScaled 時訊號已乘音量，限幅門檻相對於它
            var y = x[j] * gl * (if (tapP.volumeScaled) vl else 1.0)
            val lv = 20 * log10(max(abs(y), 1e-7))
            cEnv = if (lv > cEnv) aC * cEnv + (1 - aC) * lv else rC * cEnv + (1 - rC) * lv
            val d = cEnv - p.compThresholdDb; val sl = 1 - 1 / p.ratio
            val cr = if (d < -3) 0.0 else if (d > 3) d * sl else sl * (d + 3).pow(2) / 12
            y *= Loudness.dbToLinear(-cr + p.makeupDb)
            val l2 = 20 * log10(max(abs(y), 1e-7))
            lEnv = if (l2 > lEnv) aL * lEnv + (1 - aL) * l2 else rL * lEnv + (1 - rL) * l2
            val e = lEnv - p.limiterDb
            if (e > 0) y *= Loudness.dbToLinear(-e * 0.9)
            y = y.coerceIn(-1.0, 1.0)
            out[j] = if (tapP.volumeScaled) y / vl else y
            tapSig[j] = (if (tapP.volumeScaled) vl else 1.0) * (if (tapP.postGain) out[j] else x[j])
        }
        val e = min(i + hop, x.size)
        var sum = 0.0; val b = max(0, e - w); for (j in b until e) sum += tapSig[j] * tapSig[j]
        val rms = (Dsp.db(sum / (e - b)) * 100).toInt() / 100.0
        val lufs = if (rms > -95 && e >= 1024) {
            Loudness.kCorrectionDb(Dsp.fft8(tapSig.copyOfRange(e - 1024, e)), FS.toDouble())?.let { kc += (it - kc) * 0.2 }
            Loudness.lufs(rms, kc)
        } else null
        val m = rd.read(lufs, tap, c.gainDb, 0.1)
        if (!m.hold) g = c.step(m.sourceLufs, 0.1, s.targetLufs.toDouble(), s.maxBoostDb.toDouble(), s.maxCutDb.toDouble(), s.mode)
        gains += g; srcs += c.sourceLufs
        i += hop
    }
    return SimOut(x, out, gains, srcs, bounds)
}

data class Job(val name: String, val s: Settings, val tap: TapProfile, val vol: Double, val segs: List<Seg>)

@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner::class)
@org.robolectric.annotation.Config(sdk = [35])
class JobsSimTest {
    /** 又慢又會連網，平常略過；要跑請設 KM_JOBS=輸出資料夾 */
    @org.junit.Before fun onlyOnRequest() = org.junit.Assume.assumeTrue(System.getenv("KM_JOBS") != null)
    private val dir = File(System.getenv("KM_JOBS") ?: "build")
    private val spk = TapProfile(true, false, true); private val bt = TapProfile(false, false, true)
    private fun set(m: Mode, t: Int = -18, b: Int = 12, c: Int = 24) = Settings(true, t, m, b, c)
    private val G = Mode.GENTLE; private val S = Mode.STANDARD; private val N = Mode.NIGHT

    private val jobs = listOf(
        Job("夜班護理師", set(N, -24), bt, -30.0, listOf(Seg("韓劇對白", Snd.SPEECH, -29.0, 25.0), Seg("廣告", Snd.MUSIC, -9.0, 15.0), Seg("韓劇對白", Snd.SPEECH, -29.0, 25.0))),
        Job("計程車司機", set(S), bt, -12.0, listOf(Seg("Podcast", Snd.SPEECH, -20.0, 20.0), Seg("流行歌", Snd.MUSIC, -8.0, 20.0), Seg("路況廣播", Snd.NOISY_SPEECH, -26.0, 25.0))),
        Job("國小老師", set(S), spk, -10.0, listOf(Seg("教學影片", Snd.SPEECH, -27.0, 20.0), Seg("講解停頓（底噪）", Snd.ROOM, -48.0, 10.0), Seg("兒歌", Snd.MUSIC, -9.0, 20.0))),
        Job("影片剪輯師", set(G, -14), bt, -8.0, listOf(Seg("YouTube 成片", Snd.MUSIC, -14.0, 25.0), Seg("電視規格成片", Snd.SPEECH, -23.0, 30.0))),
        Job("咖啡廳老闆", set(G, -20), spk, -15.0, listOf(Seg("爵士", Snd.CLASSIC, -22.0, 25.0), Seg("流行歌", Snd.MUSIC, -8.0, 25.0), Seg("民謠", Snd.CLASSIC, -18.0, 25.0))),
        Job("工地主任", set(S, -12, 18), spk, -3.0, listOf(Seg("施工教學", Snd.NOISY_SPEECH, -30.0, 25.0), Seg("短影音", Snd.MUSIC, -8.0, 15.0), Seg("LINE 語音", Snd.SPEECH, -24.0, 20.0))),
        Job("聽力師", set(S), bt, -20.0, listOf(Seg("輕聲說話", Snd.SPEECH, -36.0, 25.0), Seg("正常說話", Snd.SPEECH, -23.0, 25.0))),
        Job("客服人員", set(S), bt, -18.0, listOf(Seg("教育訓練影片", Snd.SPEECH, -25.0, 20.0), Seg("安靜", Snd.SILENCE, -90.0, 8.0), Seg("錄音抽查", Snd.NOISY_SPEECH, -33.0, 25.0))),
        Job("健身教練", set(S, -14), spk, -4.0, listOf(Seg("電音", Snd.BASS, -7.0, 25.0), Seg("動作示範", Snd.SPEECH, -26.0, 20.0), Seg("電音", Snd.BASS, -7.0, 20.0))),
        Job("夜班保全", set(N, -26), spk, -40.0, listOf(Seg("新聞", Snd.SPEECH, -24.0, 20.0), Seg("片頭爆音", Snd.BLAST, -8.0, 4.0), Seg("新聞", Snd.SPEECH, -24.0, 20.0))),
        Job("果農", set(S, -14, 18), spk, -2.0, listOf(Seg("老電台廣播", Snd.NOISY_SPEECH, -32.0, 25.0), Seg("賣藥廣告", Snd.SPEECH, -10.0, 15.0), Seg("老電台廣播", Snd.NOISY_SPEECH, -32.0, 20.0))),
        Job("外送員", set(S), bt, -14.0, listOf(Seg("歌曲", Snd.MUSIC, -10.0, 20.0), Seg("接單提示", Snd.BLAST, -6.0, 3.0), Seg("歌曲", Snd.MUSIC, -10.0, 15.0))),
        Job("軟體工程師", set(G, -22), bt, -22.0, listOf(Seg("Lo-fi 音樂", Snd.CLASSIC, -16.0, 25.0), Seg("技術演講", Snd.SPEECH, -30.0, 30.0))),
        Job("古典音樂老師", set(G, -20), bt, -14.0, listOf(Seg("弱奏", Snd.CLASSIC, -38.0, 30.0), Seg("強奏", Snd.CLASSIC, -14.0, 20.0), Seg("弱奏", Snd.CLASSIC, -38.0, 20.0))),
        Job("牙醫師", set(S, -22), spk, -18.0, listOf(Seg("衛教影片", Snd.SPEECH, -28.0, 20.0), Seg("候診音樂", Snd.CLASSIC, -13.0, 20.0))),
        Job("律師", set(S, -16, 18), bt, -10.0, listOf(Seg("微弱蒐證錄音", Snd.NOISY_SPEECH, -42.0, 30.0), Seg("開庭影片", Snd.SPEECH, -24.0, 20.0))),
        Job("新聞記者", set(S), bt, -14.0, listOf(Seg("街訪", Snd.NOISY_SPEECH, -22.0, 20.0), Seg("現場喇叭聲", Snd.BLAST, -6.0, 3.0), Seg("電話訪問", Snd.SPEECH, -34.0, 25.0))),
        Job("民宿老闆", set(G, -24), spk, -25.0, listOf(Seg("自然音", Snd.AMBIENT, -30.0, 25.0), Seg("鋼琴", Snd.CLASSIC, -18.0, 25.0))),
        Job("幼教老師", set(N, -26), spk, -28.0, listOf(Seg("搖籃曲", Snd.CLASSIC, -26.0, 25.0), Seg("卡通廣告", Snd.MUSIC, -8.0, 12.0), Seg("搖籃曲", Snd.CLASSIC, -26.0, 20.0))),
        Job("遊戲實況主", set(N, -18), bt, -10.0, listOf(Seg("腳步聲與對話", Snd.SPEECH, -32.0, 25.0), Seg("爆炸", Snd.BLAST, -5.0, 4.0), Seg("腳步聲與對話", Snd.SPEECH, -32.0, 20.0))),
        Job("夜市攤販", set(S, -12, 18), spk, 0.0, listOf(Seg("直播", Snd.NOISY_SPEECH, -28.0, 20.0), Seg("台語歌", Snd.MUSIC, -9.0, 20.0))),
        Job("SPA 按摩師", set(G, -28), spk, -30.0, listOf(Seg("水聲", Snd.AMBIENT, -40.0, 25.0), Seg("引導冥想（長停頓）", Snd.SPEECH, -34.0, 20.0), Seg("安靜", Snd.SILENCE, -90.0, 6.0), Seg("頌缽", Snd.CLASSIC, -20.0, 20.0))),
        Job("居家照服員", set(S, -14, 18), spk, -5.0, listOf(Seg("鄉土劇對白", Snd.SPEECH, -27.0, 20.0), Seg("廣告", Snd.MUSIC, -9.0, 15.0), Seg("鄉土劇對白", Snd.SPEECH, -27.0, 20.0))),
        Job("建築師", set(S), bt, -20.0, listOf(Seg("線上課程", Snd.SPEECH, -23.0, 20.0), Seg("示範影片", Snd.AMBIENT, -15.0, 15.0), Seg("會議錄影", Snd.NOISY_SPEECH, -36.0, 25.0))),
    )

    private fun report(j: Job, r: SimOut): JSONObject {
        val ki = Dsp.k(r.inp); val ko = Dsp.k(r.out); val rows = JSONArray(); val t = j.s.targetLufs.toDouble()
        j.segs.forEachIndexed { i, sg ->
            val a = r.bounds[i]; val b = r.bounds[i + 1]; val inL = Dsp.integrated(ki, a, b)
            val half = a + (b - a) / 2
            val want = (t - inL).coerceIn(-j.s.maxCutDb.toDouble(), j.s.maxBoostDb.toDouble())
            val gs = r.gain.subList(a / 4800, min(b / 4800, r.gain.size))
            // 之後一直留在 ±3 dB 內的起點
            val last = gs.indexOfLast { abs(it - want) > 3 }
            var mx = -100.0; for (p in a until b - 19200 step 4800) mx = max(mx, Dsp.momentary(ko, p, p + 19200))
            rows.put(JSONObject().put("name", sg.name).put("snd", sg.snd.name).put("sec", sg.sec).put("in", inL).put("out", Dsp.integrated(ko, half, b))
                .put("outAll", Dsp.integrated(ko, a, b)).put("max", mx).put("settle", if (last == gs.size - 1) -1.0 else (last + 1) * 0.1).put("want", want))
        }
        fun env(k: DoubleArray) = JSONArray((0 until k.size step 24000).map { (Dsp.momentary(k, it, it + 24000).coerceAtLeast(-60.0) * 10).roundToInt() / 10.0 })
        return JSONObject().put("job", j.name).put("mode", j.s.mode.label).put("target", t).put("vol", j.vol).put("bt", !j.tap.volumeScaled).put("segs", rows)
            .put("i", env(ki)).put("o", env(ko)).put("g", JSONArray(r.gain.filterIndexed { i, _ -> i % 5 == 0 }.map { (it * 10).roundToInt() / 10.0 }))
    }

    @Test fun `24 種職業`() {
        val res = jobs.parallelStream().map { report(it, simulate(it.segs, it.s, it.tap, { _ -> it.vol })) }.toList()
        File(dir, "jobs.json").writeText(JSONArray(res).toString(1))
        for (r in res) { println("== ${r["job"]} ${r["mode"]} 目標${r["target"]}")
            val a = r.getJSONArray("segs"); for (i in 0 until a.length()) a.getJSONObject(i).let { println("   %-14s 原%6.1f → 後半%6.1f 整段%6.1f 最大%6.1f 追上%5.1fs 需%5.1f".format(it["name"], it["in"], it["out"], it["outAll"], it["max"], it["settle"], it["want"])) } }
    }

    @Test fun `極端狀況`() {
        val p = StringBuilder()
        val swing = listOf(Seg("小聲", Snd.STEADY, -28.0, 20.0), Seg("大聲", Snd.STEADY, -8.0, 20.0), Seg("小聲", Snd.STEADY, -28.0, 20.0))
        p.append("\n[A] 量測點在增益之後，回授穩定度（視窗秒數）\n")
        for (post in listOf(false, true)) for (m in Mode.entries) for (w in listOf(0.1, 0.25, 0.5, 1.0)) {
            val r = simulate(swing, set(m), TapProfile(false, post, true), { 0.0 }, w)
            val g2 = r.gain.subList(200, 400); val g3 = r.gain.subList(400, r.gain.size); val tail = r.gain.subList(320, 400)
            p.append("post=%b %s win=%.1f 大聲段最低%.1f 後段擺盪%.1f 理想-10 | 小聲段最高%.1f 末%.1f\n".format(post, m.label, w, g2.min(), tail.max() - tail.min(), g3.max(), g3.last()))
        }
        p.append("\n[B] 播放中按音量鍵 -30→-10→-30 dB（音樂 -18 穩定，理想增益 0）\n")
        for (w in listOf(0.1, 0.4, 1.0)) { val r = simulate(listOf(Seg("m", Snd.STEADY, -18.0, 30.0)), set(S), spk, { t -> if (t in 10.0..20.0) -10.0 else -30.0 }, w)
            p.append("win=%.1f 調大後增益 max %.1f min %.1f；調小後 max %.1f min %.1f\n".format(w, r.gain.subList(100, 130).max(), r.gain.subList(100, 130).min(), r.gain.subList(200, 230).max(), r.gain.subList(200, 230).min())) }
        p.append("\n[C] 說話停頓時背景雜音被抬高\n")
        for (m in Mode.entries) for (room in listOf(-55.0, -50.0, -45.0)) { val r = simulate(listOf(Seg("講話", Snd.SPEECH, -24.0, 15.0), Seg("底噪", Snd.ROOM, room, 8.0), Seg("講話", Snd.SPEECH, -24.0, 8.0)), set(m), bt, { 0.0 })
            val k = Dsp.k(r.out); p.append("%s 底噪%.0f：增益 %.1f→%.1f，雜音末 %.1f，下一句前2秒 %.1f（目標-18）\n".format(m.label, room, r.gain[149], r.gain[229], Dsp.momentary(k, 22 * FS, 23 * FS), Dsp.integrated(k, 23 * FS, 25 * FS))) }
        p.append("\n[D] 大聲影片結束 → 安靜 5/30 秒 → 小聲影片：多久聽得清楚\n")
        for (m in Mode.entries) for (q in listOf(1.0, 5.0, 30.0)) { val r = simulate(listOf(Seg("大", Snd.MUSIC, -8.0, 15.0), Seg("靜", Snd.SILENCE, -90.0, q), Seg("小", Snd.SPEECH, -28.0, 25.0)), set(m), bt, { 0.0 })
            val st = ((15 + q) * 10).toInt(); val g = r.gain.drop(st); p.append("%s 安靜%.0f秒：開始增益%.1f，到 +7dB 要 %.1f 秒\n".format(m.label, q, g.first(), g.indexOfFirst { it > 7 } * 0.1)) }
        p.append("\n[E] 校正設定錯誤（實際 vs App 以為）的誤差，音量 -20 dB，來源 -18\n")
        for (real in listOf(spk, bt)) for (as_ in listOf(spk, bt)) { val r = simulate(listOf(Seg("m", Snd.STEADY, -18.0, 20.0)), set(S), real, { -20.0 }, assumed = as_)
            p.append("實際乘音量=%b 以為=%b：增益 %.1f 輸出 %.1f\n".format(real.volumeScaled, as_.volumeScaled, r.gain.last(), Dsp.integrated(Dsp.k(r.out), 10 * FS, 20 * FS))) }
        p.append("\n[F] 極小音量 -60 dB：\n")
        for (v in listOf(-40.0, -50.0, -60.0, -64.0)) { val r = simulate(listOf(Seg("m", Snd.SPEECH, -26.0, 20.0)), set(S), spk, { v }); p.append("vol %.0f 增益 %.1f\n".format(v, r.gain.last())) }
        p.append("\n[G] 交響樂 強弱差保留：\n")
        for (m in Mode.entries) { val r = simulate(listOf(Seg("弱", Snd.STEADY, -36.0, 30.0), Seg("強", Snd.STEADY, -14.0, 30.0)), set(m), bt, { 0.0 }); val k = Dsp.k(r.out)
            p.append("%s 原差22 → %.1f dB\n".format(m.label, Dsp.integrated(k, 45 * FS, 60 * FS) - Dsp.integrated(k, 15 * FS, 30 * FS))) }
        p.append("\n[H] 夜間爆炸：安靜對話後突然 -5 LUFS，前 0.4 秒輸出\n")
        for (m in Mode.entries) { val r = simulate(listOf(Seg("對話", Snd.SPEECH, -32.0, 20.0), Seg("爆", Snd.BLAST, -5.0, 4.0)), set(m), bt, { 0.0 }); val k = Dsp.k(r.out)
            p.append("%s 前0.4秒 %.1f，之後1秒 %.1f（目標-18），峰值 %.1f dBFS\n".format(m.label, Dsp.momentary(k, 20 * FS, 20 * FS + 19200), Dsp.momentary(k, 21 * FS, 22 * FS), 20 * log10(r.out.drop(20 * FS).maxOf { abs(it) }))) }
        File(dir, "edge.txt").writeText(p.toString()); println(p)
    }

    @Test fun `亂數十萬步，增益永遠在範圍內`() {
        val r = Random(1); var bad = 0; var jump = 0.0
        repeat(200) { val c = LevelController(); val m = Mode.entries[r.nextInt(3)]; var b = 12.0; var cut = 24.0; var last = 0.0
            repeat(500) { if (r.nextInt(50) == 0) { b = r.nextInt(19).toDouble(); cut = 6.0 + r.nextInt(25) }
                val raw = when (r.nextInt(20)) { 0 -> null; 1 -> Double.NaN; 2 -> Double.NEGATIVE_INFINITY; else -> -60 + 60 * r.nextDouble() }
                val g = c.step(raw, r.nextDouble() * 0.5, -28.0 + r.nextInt(17), b, cut, m)
                if (g.isNaN() || g > b + 1e-9 && raw != null && raw > -52 || g < -cut - 1e-9 && raw != null && raw > -52) bad++
                jump = max(jump, abs(g - last)); last = g } }
        println("fuzz bad=$bad maxJump=$jump"); assert(bad == 0)
    }
}
