package com.kamaje122.kmvolume.permission

import android.app.NotificationManager
import android.content.Context
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** 更新後的權限面板：缺的都列出來、每個「開啟」都到對的地方、每一版只檢查一次。 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h1500dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PermissionTest {
    private val app: Context get() = RuntimeEnvironment.getApplication()

    @get:Rule(order = 0) val allOff = object : ExternalResource() {
        override fun before() {
            shadowOf(app.getSystemService(NotificationManager::class.java)).setNotificationsEnabled(false)
            shadowOf(app.packageManager).setCanRequestPackageInstalls(false)
        }
    }
    @get:Rule(order = 1) val ui = createAndroidComposeRule<PermissionActivity>()

    private fun tap(item: AppPermissions.Item) {
        ui.onNodeWithContentDescription("開啟：${item.title}").performScrollTo().performClick()
        ui.waitForIdle()
    }

    @Test fun `缺的都列出來，開啟會到對的地方`() {
        val missing = AppPermissions.missing(app)
        assertEquals(listOf("microphone", "notifications", "install"), missing.map { it.key })
        ui.onNodeWithText("🔐 有 ${missing.size} 個權限要開啟").assertExists()
        missing.filter { it.ask.isEmpty() }.forEach { item ->
            tap(item)
            assertEquals(item.key, item.settings.action, shadowOf(ui.activity).nextStartedActivity?.action)
        }
        val ask = missing.first { it.ask.isNotEmpty() }
        tap(ask)
        assertEquals(ask.ask, shadowOf(ui.activity).lastRequestedPermission.requestedPermissions.toList())
    }

    @Test fun `說不需要的，以後不再提醒`() {
        repeat(AppPermissions.missing(app).size) {
            ui.onAllNodesWithText("我不需要，以後不用提醒").onFirst().performScrollTo().performClick()
        }
        ui.onNodeWithText("✅ 需要的權限都開好了").assertExists()
        assertTrue(AppPermissions.missing(app).isEmpty())
    }

    @Test fun `看過的版本不再跳，換版本才再檢查`() {
        assertEquals(0, AppPermissions.due(app))
        app.getSharedPreferences("app_permissions", Context.MODE_PRIVATE).edit().putLong("checkedVersion", -1).commit()
        assertEquals(AppPermissions.missing(app).size, AppPermissions.due(app))
    }
}
