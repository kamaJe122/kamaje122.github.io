package com.kamaje122.kmvolume.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.kamaje122.kmvolume.SettingsStore

/** 開機、或程式內更新安裝完成後，自動恢復運作。 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED ->
                if (SettingsStore.get(context).value.startOnBoot) LevelerService.resume(context)
            Intent.ACTION_MY_PACKAGE_REPLACED -> LevelerService.resume(context)
        }
    }
}
