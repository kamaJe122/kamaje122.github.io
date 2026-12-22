package com.kamaje122.kmvolume.service

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.kamaje122.kmvolume.SettingsStore

/** 快速設定面板的開關磁磚。 */
class LevelerTileService : TileService() {
    override fun onStartListening() = render()

    override fun onClick() {
        LevelerService.setEnabled(this, !SettingsStore.get(this).value.enabled)
        render()
    }

    private fun render() {
        val on = SettingsStore.get(this).value.enabled
        qsTile?.apply {
            state = if (on) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
            subtitle = if (on) "開啟" else "關閉"
            updateTile()
        }
    }
}
