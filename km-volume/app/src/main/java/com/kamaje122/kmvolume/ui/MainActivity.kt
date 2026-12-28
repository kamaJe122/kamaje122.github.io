package com.kamaje122.kmvolume.ui

import android.Manifest
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings as SystemSettings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kamaje122.kmvolume.R
import com.kamaje122.kmvolume.SettingsStore
import com.kamaje122.kmvolume.permission.AppPermissions
import com.kamaje122.kmvolume.service.LevelerService
import com.kamaje122.kmvolume.service.LevelerTileService
import com.kamaje122.kmvolume.service.LiveState
import com.kamaje122.kmvolume.update.UpdateManager
import com.kamaje122.kmvolume.update.UpdateState

class MainActivity : ComponentActivity() {
    private var meterAllowed by mutableStateOf(false)

    private val askPermissions =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
            val had = meterAllowed
            meterAllowed = LevelerService.hasMeterPermission(this)
            if (meterAllowed && !had) LevelerService.refresh(this)
            // 拒絕兩次後系統不再跳視窗，直接帶去設定頁
            if (result[Manifest.permission.RECORD_AUDIO] == false &&
                !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)
            ) {
                Toast.makeText(this, "請在「權限 → 麥克風」選擇允許", Toast.LENGTH_LONG).show()
                openAppSettings()
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val store = SettingsStore.get(this)
        val updater = UpdateManager.get(this)
        if (savedInstanceState == null && store.value.autoCheckUpdate) updater.check()

        val actions = Actions(
            setEnabled = { on ->
                LevelerService.setEnabled(this, on)
                if (on) requestMissing()
            },
            update = store::update,
            askMeter = ::requestMissing,
            calibrate = { LevelerService.calibrate(this) },
            openAppSettings = ::openAppSettings,
            addTile = ::addTile,
        )
        setContent {
            KmTheme {
                val s by store.flow.collectAsStateWithLifecycle()
                val live by LiveState.flow.collectAsStateWithLifecycle()
                val update by updater.state.collectAsStateWithLifecycle()
                val block: @Composable () -> Unit = { UpdateBlock(updater, update) }
                val showOnHome = update is UpdateState.Available || update is UpdateState.Downloading ||
                    update is UpdateState.Ready
                AppFrame { tab ->
                    if (tab == 0) {
                        HomeScreen(s, live, meterAllowed, actions, block.takeIf { showOnHome })
                    } else {
                        SettingsScreen(s, live, meterAllowed, actions, block)
                    }
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        meterAllowed = LevelerService.hasMeterPermission(this)
        LevelerService.resume(this) // 順便讓服務取得「使用期間」能力
    }

    override fun onResume() {
        super.onResume()
        // 在權限面板允許的，回來時馬上開始量
        if (!meterAllowed && LevelerService.hasMeterPermission(this)) {
            meterAllowed = true
            LevelerService.refresh(this)
        }
        // 每一版第一次打開時，把還沒開的權限一次列出來
        if (AppPermissions.due(this) > 0) AppPermissions.open(this)
    }

    private fun requestMissing() {
        val wanted = buildList {
            add(Manifest.permission.RECORD_AUDIO)
            if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (!meterAllowed) askPermissions.launch(wanted.toTypedArray())
    }

    private fun openAppSettings() = startActivity(
        Intent(SystemSettings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")),
    )

    private fun addTile() {
        if (Build.VERSION.SDK_INT >= 33) {
            getSystemService(StatusBarManager::class.java).requestAddTileService(
                ComponentName(this, LevelerTileService::class.java),
                getString(R.string.app_name),
                Icon.createWithResource(this, R.drawable.ic_leveler),
                mainExecutor,
            ) { }
        } else {
            Toast.makeText(this, "請下拉快速設定 → 編輯，把「KM 音量統一」拖進去", Toast.LENGTH_LONG).show()
        }
    }
}

@Composable
fun AppFrame(initialTab: Int = 0, content: @Composable (Int) -> Unit) {
    var tab by rememberSaveable { mutableIntStateOf(initialTab) }
    Scaffold(
        topBar = {
            TabRow(tab, modifier = Modifier.statusBarsPadding()) {
                listOf("首頁", "設定").forEachIndexed { i, t ->
                    Tab(selected = tab == i, onClick = { tab = i }, text = { Text(t) })
                }
            }
        },
    ) { pad ->
        androidx.compose.runtime.key(tab) {
            Column(
                Modifier.fillMaxSize().padding(pad).verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) { content(tab) }
        }
    }
}
