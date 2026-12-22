package com.kamaje122.kmvolume.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.kamaje122.kmvolume.BuildConfig
import com.kamaje122.kmvolume.update.UpdateManager
import com.kamaje122.kmvolume.update.UpdateState
import kotlin.math.roundToInt

@Composable
fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceContainer,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.semantics { heading() },
            )
            content()
        }
    }
}

@Composable
fun Hint(text: String) = Text(
    text,
    style = MaterialTheme.typography.bodySmall,
    color = MaterialTheme.colorScheme.onSurfaceVariant,
)

@Composable
fun SwitchRow(title: String, hint: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().toggleable(checked, role = Role.Switch, onValueChange = onChange),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title)
            Hint(hint)
        }
        Switch(checked = checked, onCheckedChange = null)
    }
}

/** 拖曳時只更新畫面，放開才存檔。 */
@Composable
fun IntSlider(
    title: String,
    value: Int,
    range: IntRange,
    format: (Int) -> String,
    hint: String,
    onChange: (Int) -> Unit,
) {
    var drag by remember(value) { mutableFloatStateOf(value.toFloat()) }
    Column {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(title)
            Text(format(drag.roundToInt()), fontWeight = FontWeight.SemiBold)
        }
        Slider(
            value = drag,
            onValueChange = { drag = it },
            onValueChangeFinished = { onChange(drag.roundToInt()) },
            valueRange = range.first.toFloat()..range.last.toFloat(),
        )
        Hint(hint)
    }
}

@Composable
fun LegendDot(color: Color, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(10.dp).background(color, RoundedCornerShape(3.dp)))
        Text(text, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** 更新區塊：檢查 → 下載 → 安裝，首頁與設定頁共用。 */
@Composable
fun UpdateBlock(updater: UpdateManager, state: UpdateState) {
    val context = LocalContext.current
    when (state) {
        UpdateState.Idle -> OutlinedButton(onClick = updater::check) { Text("檢查更新") }
        UpdateState.Checking -> Text("檢查中…")
        UpdateState.UpToDate -> {
            Text("✅ 已是最新版 v${BuildConfig.VERSION_NAME}")
            OutlinedButton(onClick = updater::check) { Text("再檢查一次") }
        }
        is UpdateState.Available -> {
            Text("🆕 新版本 v${state.info.versionName}", fontWeight = FontWeight.SemiBold)
            if (state.info.notes.isNotBlank()) Hint(state.info.notes)
            Button(onClick = { updater.download(state.info) }) { Text("下載更新") }
        }
        is UpdateState.Downloading -> {
            Text("下載中 ${(state.progress * 100).toInt()}%")
            LinearProgressIndicator(progress = { state.progress }, modifier = Modifier.fillMaxWidth())
        }
        is UpdateState.Ready -> {
            Text("📦 v${state.info.versionName} 下載完成")
            Button(onClick = { updater.install(context, state.file) }) { Text("安裝更新") }
            if (!context.packageManager.canRequestPackageInstalls()) {
                Hint("第一次要先允許「安裝不明應用程式」。開啟後回到這裡，再按一次安裝更新。")
            }
        }
        is UpdateState.Error -> {
            Text("⚠️ ${state.message}", color = MaterialTheme.colorScheme.error)
            OutlinedButton(onClick = updater::check) { Text("再試一次") }
        }
    }
}
