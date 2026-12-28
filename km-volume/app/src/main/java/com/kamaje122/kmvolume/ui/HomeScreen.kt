package com.kamaje122.kmvolume.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.kamaje122.kmvolume.Settings
import com.kamaje122.kmvolume.audio.Mode
import com.kamaje122.kmvolume.audio.SoundKind
import com.kamaje122.kmvolume.service.LiveState
import com.kamaje122.kmvolume.service.Status
import kotlin.math.abs
import kotlin.math.roundToInt

/** 畫面能觸發的動作；抽成介面方便預覽與測試。 */
class Actions(
    val setEnabled: (Boolean) -> Unit = {},
    val update: ((Settings) -> Settings) -> Unit = {},
    val askMeter: () -> Unit = {},
    val calibrate: () -> Unit = {},
    val openAppSettings: () -> Unit = {},
    val addTile: () -> Unit = {},
)

@Composable
fun HomeScreen(
    s: Settings,
    live: LiveState,
    meterAllowed: Boolean,
    actions: Actions,
    updateBlock: (@Composable () -> Unit)?,
) {
    PowerCard(s.enabled, live, actions.setEnabled)

    if (!meterAllowed) {
        Section("還差一步：允許響度偵測") {
            Text("Android 規定，讀取「正在播放的聲音有多大」要有麥克風權限。App 不會打開麥克風，也不錄音、不上傳。")
            Button(onClick = actions.askMeter) { Text("允許") }
        }
    }

    CalibrationCard(s, live, meterAllowed, actions.calibrate)

    updateBlock?.let { Section("程式內更新") { it() } }

    val colors = seriesColors()
    Section("現在的音量") {
        LevelBar("原本影音", live.sourceLufs, s.targetLufs, colors.source)
        LevelBar("統一後", live.outputLufs, s.targetLufs, colors.output)
        Text(gainText(live), fontWeight = FontWeight.SemiBold)
        HistoryChart(live.history, s.targetLufs, colors)
    }

    Section("要統一哪些聲音") {
        SoundKind.entries.forEach { k ->
            SwitchRow("${k.emoji} ${k.label}", k.hint, k !in s.offKinds) { on ->
                actions.update { it.copy(offKinds = if (on) it.offKinds - k else it.offKinds + k) }
            }
        }
        Hint("關閉的聲音一播放，整支手機就先不調整，播完自動恢復。")
    }

    Section("調整風格") {
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Mode.entries.forEach { m ->
                ModeCard(m, m == s.mode, Modifier.weight(1f)) { actions.update { it.copy(mode = m) } }
            }
        }
    }

    Section("統一到多大聲") {
        IntSlider(
            "目標響度", s.targetLufs, Settings.TARGET_RANGE, { "$it LUFS" },
            "往右比較大聲。實際大小仍用手機音量鍵控制，這裡決定每支影片要對齊的基準。",
        ) { v -> actions.update { it.copy(targetLufs = v) } }
    }
}

/** 沒校正時用猜的，可能差到十幾 dB，所以在首頁提醒；按「稍後」這次先收起來。 */
@Composable
private fun CalibrationCard(s: Settings, live: LiveState, meterAllowed: Boolean, calibrate: () -> Unit) {
    var hiddenFor by rememberSaveable { mutableIntStateOf(0) }
    var asked by rememberSaveable { mutableStateOf(false) }
    val ready = s.enabled && meterAllowed && live.routeType != 0
    if (!ready || live.status == Status.ERROR) return
    if (s.profiles.containsKey(live.routeType)) {
        if (asked) live.calibration?.let { Text(it, Modifier.padding(horizontal = 4.dp)) }
        return
    }
    if (hiddenFor == live.routeType) return
    val busy = live.status == Status.CALIBRATING
    Section("🎯 先校正「${live.routeLabel}」") {
        Text("還沒校正時只能用猜的，音量可能差很多。播約 3 秒測試音就好，會先暫停正在播放的內容。")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { asked = true; calibrate() }, enabled = !busy) { Text(if (busy) "校正中…" else "開始校正") }
            TextButton(onClick = { hiddenFor = live.routeType }, enabled = !busy) { Text("稍後") }
        }
        if (asked) live.calibration?.let { Text(it) }
    }
}

fun gainText(live: LiveState): String {
    val g = live.gainDb.roundToInt()
    return when {
        live.offKind != null -> "${live.offKind.label}已關閉統一，保持原本音量"
        live.sourceLufs == null -> "播放影片後，這裡會顯示調了多少"
        abs(g) < 1 -> "音量剛好，不用調整"
        g > 0 -> "原本偏小聲，幫你調大 $g dB"
        else -> "原本偏大聲，幫你壓低 ${-g} dB"
    }
}

@Composable
private fun PowerCard(on: Boolean, live: LiveState, onChange: (Boolean) -> Unit) {
    val scheme = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(24.dp),
        color = if (on) scheme.primary else scheme.surfaceContainer,
        contentColor = if (on) scheme.onPrimary else scheme.onSurface,
    ) {
        Row(
            Modifier.fillMaxWidth().toggleable(on, role = Role.Switch, onValueChange = onChange).padding(20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f).padding(end = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    if (on) "音量統一：開" else "音量統一：關",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold,
                )
                Text(statusText(on, live), style = MaterialTheme.typography.bodyMedium)
            }
            Switch(
                checked = on,
                onCheckedChange = null,
                colors = SwitchDefaults.colors(
                    checkedTrackColor = scheme.onPrimary,
                    checkedThumbColor = scheme.primary,
                ),
            )
        }
    }
}

private fun statusText(on: Boolean, live: LiveState): String = when {
    !on -> "打開後，所有 App 的影片和音樂會變成差不多大聲"
    live.status == Status.OFF -> "啟動中…"
    live.status == Status.ERROR -> "${Status.ERROR.text}：${live.error.orEmpty()}"
    live.offKind != null -> "${live.offKind.label}播放中：${live.status.text}"
    live.routeLabel.isBlank() -> live.status.text
    else -> "${live.status.text}（${live.routeLabel}）"
}

@Composable
private fun ModeCard(m: Mode, chosen: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(14.dp),
        color = if (chosen) scheme.primaryContainer else scheme.surfaceContainer,
        contentColor = if (chosen) scheme.onPrimaryContainer else scheme.onSurface,
        border = BorderStroke(if (chosen) 2.dp else 1.dp, if (chosen) scheme.primary else scheme.surfaceVariant),
        modifier = modifier.fillMaxHeight().semantics { selected = chosen },
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(m.emoji, style = MaterialTheme.typography.titleLarge)
            Text(m.label, fontWeight = FontWeight.SemiBold)
            Text(m.hint, style = MaterialTheme.typography.bodySmall)
        }
    }
}
