package com.kamaje122.kmvolume.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import com.kamaje122.kmvolume.BuildConfig
import com.kamaje122.kmvolume.Settings
import com.kamaje122.kmvolume.audio.SoundKind
import com.kamaje122.kmvolume.permission.AppPermissions
import com.kamaje122.kmvolume.service.LiveState
import com.kamaje122.kmvolume.service.Status

@Composable
fun SettingsScreen(
    s: Settings,
    live: LiveState,
    meterAllowed: Boolean,
    actions: Actions,
    updateBlock: @Composable () -> Unit,
) {
    val calibrated = s.profiles.containsKey(live.routeType)

    Section("📋 功能總覽") {
        Overview("音量統一", if (s.enabled) "✅ 開啟" else "⚪ 關閉")
        Overview("響度偵測權限", if (meterAllowed) "✅ 已允許" else "⚠️ 未允許")
        Overview("調整風格", "${s.mode.emoji} ${s.mode.label}")
        Overview("目標響度", "${s.targetLufs} LUFS")
        Overview("調整範圍", "+${s.maxBoostDb}／-${s.maxCutDb} dB")
        Overview("校正", if (calibrated) "✅ ${live.routeLabel}已校正" else "⚪ 使用預設值")
        Overview("統一的聲音", (SoundKind.entries - s.offKinds).joinToString("、") { it.label }.ifEmpty { "全部關閉" })
        Overview("開機自動啟動", if (s.startOnBoot) "✅ 開啟" else "⚪ 關閉")
        Overview("版本", "v${BuildConfig.VERSION_NAME}")
    }

    Section("🎚️ 音量調整") {
        IntSlider(
            "小聲最多調大", s.maxBoostDb, Settings.BOOST_RANGE, { "+$it dB" },
            "調太大會連背景雜音一起變大。",
        ) { v -> actions.update { it.copy(maxBoostDb = v) } }
        IntSlider(
            "大聲最多壓低", s.maxCutDb, Settings.CUT_RANGE, { "-$it dB" },
            "數字越大，廣告和爆炸聲壓得越徹底。",
        ) { v -> actions.update { it.copy(maxCutDb = v) } }
        OutlinedButton(onClick = {
            actions.update {
                val d = Settings()
                it.copy(targetLufs = d.targetLufs, mode = d.mode, maxBoostDb = d.maxBoostDb, maxCutDb = d.maxCutDb)
            }
        }) { Text("恢復預設值") }
    }

    Section("🎯 校正") {
        Text("播約 3 秒測試音，讓 App 學會這支手機的量測方式。喇叭、藍牙、有線耳機各做一次最準。")
        Hint("會暫停正在播放的內容，並暫時改變音量，結束後自動還原。第二段聲音應該明顯變小，代表音效真的有作用。")
        Button(
            onClick = actions.calibrate,
            enabled = s.enabled && meterAllowed && live.status != Status.CALIBRATING,
        ) { Text(if (live.status == Status.CALIBRATING) "校正中…" else "開始校正") }
        if (!s.enabled) Hint("要先在首頁打開「音量統一」。")
        live.calibration?.let { Text(it) }
        if (s.profiles.isNotEmpty()) {
            OutlinedButton(onClick = { actions.update { it.copy(profiles = emptyMap()) } }) { Text("清除校正結果") }
        }
    }

    Section("🔐 權限與啟動") {
        if (!meterAllowed) Button(onClick = actions.askMeter) { Text("允許響度偵測") }
        val context = LocalContext.current
        OutlinedButton(onClick = { AppPermissions.open(context) }) { Text("查看全部權限") }
        SwitchRow("開機自動啟動", "重開機後自動恢復運作", s.startOnBoot) { v ->
            actions.update { it.copy(startOnBoot = v) }
        }
        OutlinedButton(onClick = actions.addTile) { Text("加到快速設定面板") }
        OutlinedButton(onClick = actions.openAppSettings) { Text("開啟系統的 App 設定") }
    }

    Section("🔄 程式內更新") {
        SwitchRow("自動檢查更新", "每次打開 App 時檢查", s.autoCheckUpdate) { v ->
            actions.update { it.copy(autoCheckUpdate = v) }
        }
        updateBlock()
    }

    Section("ℹ️ 關於與限制") {
        Text("KM 音量統一 v${BuildConfig.VERSION_NAME}")
        Hint("LUFS（響度單位）：接近人耳感覺的大小聲。數字越接近 0 越大聲，例如 -14 比 -24 大聲。")
        Hint("dB（分貝）：大小聲的差距。多 10 dB，聽起來大約是兩倍大聲。")
        Hint("調不到的聲音：投放到電視的內容、部分低延遲遊戲，以及走硬體直通的音訊，因為它們不經過系統混音。")
        Hint("請關掉其他等化器或音量增強 App，兩個一起開會互相干擾。")
        Hint("隱私：只在手機上計算音量數字，不錄音、不上傳。網路只用來檢查更新。")
    }
}

@Composable
private fun Overview(name: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(name, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontWeight = FontWeight.Medium)
    }
}
