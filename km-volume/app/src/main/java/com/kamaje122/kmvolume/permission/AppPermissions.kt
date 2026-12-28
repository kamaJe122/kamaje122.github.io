package com.kamaje122.kmvolume.permission

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.pm.PackageInfoCompat
import com.kamaje122.kmvolume.service.LevelerService

/**
 * 需要手機允許的全部項目。每次更新後第一次打開 App 時檢查一次，缺的一次列出來（[PermissionActivity]）。
 * 只列有在用的功能；以後新功能要用手機權限，一定要在 [all] 加一項。
 */
object AppPermissions {
    data class Item(
        val key: String,
        /** 和系統設定頁上的名稱接近，才找得到 */
        val title: String,
        val why: String,
        val on: Boolean,
        /** 手機會跳視窗問的；空的 = 只能到設定頁打開開關 */
        val ask: List<String>,
        val settings: Intent,
        /** 使用者說不需要，不用再提醒 */
        val ignored: Boolean,
    )

    fun all(context: Context): List<Item> {
        val prefs = prefs(context)
        val pkg = Uri.parse("package:${context.packageName}")
        return buildList {
            fun item(
                key: String, title: String, why: String, on: Boolean, ask: List<String> = emptyList(),
                page: Intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg),
            ) = add(Item(key, title, why, on, ask, page, prefs.getBoolean("ignored_$key", false)))

            item("microphone", "麥克風", "量現在的聲音有多大，才能自動調整。只算數字，不錄音",
                LevelerService.hasMeterPermission(context), listOf(Manifest.permission.RECORD_AUDIO))
            item("notifications", "通知", "看得到目前的運作狀態，也能直接關閉", NotificationManagerCompat.from(context).areNotificationsEnabled(),
                if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.POST_NOTIFICATIONS) else emptyList(),
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
            item("install", "安裝不明應用程式", "直接在 App 裡更新到新版", context.packageManager.canRequestPackageInstalls(),
                page = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg))
        }
    }

    /** 沒開的，不含使用者說不需要的 */
    fun missing(context: Context) = all(context).filter { !it.on && !it.ignored }

    /** 這一版還沒看過的話，回傳缺幾個；看過了、或都開好了 = 0 */
    fun due(context: Context): Int {
        if (prefs(context).getLong("checkedVersion", 0) == version(context)) return 0
        return missing(context).size.also { if (it == 0) markSeen(context) }
    }

    fun markSeen(context: Context) = prefs(context).edit().putLong("checkedVersion", version(context)).apply()

    fun setIgnored(context: Context, key: String, ignored: Boolean) =
        prefs(context).edit().putBoolean("ignored_$key", ignored).apply()

    fun open(context: Context) = context.startActivity(Intent(context, PermissionActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))

    private fun prefs(context: Context) = context.getSharedPreferences("app_permissions", Context.MODE_PRIVATE)

    private fun version(context: Context): Long =
        PackageInfoCompat.getLongVersionCode(context.packageManager.getPackageInfo(context.packageName, 0))
}
