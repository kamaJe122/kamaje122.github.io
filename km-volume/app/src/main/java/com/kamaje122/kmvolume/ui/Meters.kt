package com.kamaje122.kmvolume.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.kamaje122.kmvolume.service.LiveState
import com.kamaje122.kmvolume.service.Sample
import kotlin.math.roundToInt

private const val MIN_LUFS = -45f
private const val MAX_LUFS = -5f
private fun fraction(v: Float) = ((v - MIN_LUFS) / (MAX_LUFS - MIN_LUFS)).coerceIn(0f, 1f)

/** 一條響度尺：填滿＝目前響度，直線＝目標。 */
@Composable
fun LevelBar(label: String, lufs: Double?, target: Int, color: Color) {
    val track = MaterialTheme.colorScheme.surfaceContainerHighest
    val ink = MaterialTheme.colorScheme.onSurface
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = MaterialTheme.typography.bodyMedium)
            Text(
                lufs?.let { "${it.roundToInt()} LUFS" } ?: "—",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Canvas(Modifier.fillMaxWidth().height(22.dp)) {
            val r = CornerRadius(4.dp.toPx())
            val inset = 4.dp.toPx()
            val h = size.height - 2 * inset
            drawRoundRect(track, Offset(0f, inset), Size(size.width, h), r)
            if (lufs != null) {
                drawRoundRect(color, Offset(0f, inset), Size(size.width * fraction(lufs.toFloat()), h), r)
            }
            val x = size.width * fraction(target.toFloat())
            drawLine(ink, Offset(x, 0f), Offset(x, size.height), 2.dp.toPx(), StrokeCap.Round)
        }
    }
}

/** 最近 30 秒：原本忽大忽小、統一後貼著目標線。 */
@Composable
fun HistoryChart(history: List<Sample>, target: Int, colors: SeriesColors) {
    val grid = MaterialTheme.colorScheme.surfaceContainerHighest
    val ink = MaterialTheme.colorScheme.onSurfaceVariant
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            LegendDot(colors.source, "原本")
            LegendDot(colors.output, "統一後")
            Text("┄ 目標", style = MaterialTheme.typography.labelMedium, color = ink)
        }
        Canvas(
            Modifier.fillMaxWidth().height(120.dp)
                .semantics { contentDescription = "最近 30 秒的響度變化圖，目標 $target LUFS" },
        ) {
            fun y(v: Float) = size.height * (1 - fraction(v))
            for (g in listOf(-40f, -30f, -20f, -10f)) {
                drawLine(grid, Offset(0f, y(g)), Offset(size.width, y(g)), 1.dp.toPx())
            }
            drawLine(
                ink, Offset(0f, y(target.toFloat())), Offset(size.width, y(target.toFloat())), 1.5.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx())),
            )
            val step = size.width / (LiveState.HISTORY - 1)
            val start = LiveState.HISTORY - history.size
            fun series(pick: (Sample) -> Float?, color: Color) {
                val path = Path()
                var drawing = false
                history.forEachIndexed { i, s ->
                    val v = pick(s)
                    if (v == null) {
                        drawing = false
                    } else {
                        val x = (start + i) * step
                        if (drawing) path.lineTo(x, y(v)) else path.moveTo(x, y(v))
                        drawing = true
                    }
                }
                drawPath(path, color, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            series({ it.sourceLufs }, colors.source)
            series({ it.outputLufs }, colors.output)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("30 秒前（越高越大聲）", style = MaterialTheme.typography.labelSmall, color = ink)
            Text("現在", style = MaterialTheme.typography.labelSmall, color = ink)
        }
    }
}
