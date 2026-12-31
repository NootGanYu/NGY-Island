package com.ngyisland.mobile.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.BuildConfig
import com.ngyisland.mobile.NgyIslandApp
import com.ngyisland.mobile.shared.sample.SampleDraft
import com.ngyisland.mobile.shared.sync.MobileSyncApiClient
import com.ngyisland.mobile.ui.theme.Sunny
import kotlinx.coroutines.launch

private const val DEFAULT_SERVER_URL = "https://fbkjsj.cn/ngy-sync"

@Composable
fun LoadingScreen() {
    Surface(Modifier.fillMaxSize(), color = Sunny.Background) {
        Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
            CircularProgressIndicator(Modifier.size(30.dp), strokeWidth = 3.dp)
            Spacer(Modifier.height(16.dp))
            Heading("ngy-island", size = 20)
        }
    }
}

@Composable
fun LoginScreen(app: NgyIslandApp) {
    val account = app.account
    val locked = remember { app.sessionStore.loadSession() }
    val notice by account.status.collectAsState()
    val scope = rememberCoroutineScope()
    var customServer by remember { mutableStateOf(false) }
    var url by remember { mutableStateOf(DEFAULT_SERVER_URL) }
    var email by remember { mutableStateOf(locked?.email.orEmpty()) }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var sample by remember { mutableStateOf(false) }

    fun login() {
        if (busy) return
        busy = true
        error = ""
        scope.launch {
            try {
                val target = locked?.serverUrl ?: if (customServer) url.ifBlank { DEFAULT_SERVER_URL } else DEFAULT_SERVER_URL
                require(MobileSyncApiClient.validateServerUrl(target).isSuccess) { "请填写有效的 HTTPS 服务地址" }
                account.login(target, email, password)
            } catch (e: Exception) {
                error = e.message ?: "登录失败，请重试"
            } finally {
                busy = false
            }
        }
    }
    Surface(color = Sunny.Background) {
        Column(Modifier.fillMaxSize().systemBarsPadding().imePadding().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally) {
            SceneryHeaderBanner("", isActive = false, login = true)
            Panel(Modifier.widthIn(max = 560.dp).offset(y = (-22).dp).padding(horizontal = Sunny.Gutter)) {
                Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Heading(if (locked == null) "登录同步账号" else "重新登录", size = 22)
                    Hint("使用电脑端账号，开启扩展同步后即可同步账单、待办和项目。")
                    if (notice.isNotBlank()) Hint(notice, color = Sunny.Amber)
                    IslandField("邮箱", email, { email = it }, single = true, enabled = !busy && locked == null,
                        keyboard = KeyboardOptions(keyboardType = KeyboardType.Email))
                    IslandField("密码", password, { password = it }, single = true, enabled = !busy, secret = true,
                        keyboard = KeyboardOptions(keyboardType = KeyboardType.Password))
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Hint(when {
                            locked != null -> "使用原同步服务器"
                            customServer -> "自定义同步服务器"
                            else -> "使用内置同步服务器"
                        }, Modifier.weight(1f))
                        if (locked == null) TextButton({
                            customServer = !customServer
                            url = if (customServer) "" else DEFAULT_SERVER_URL
                            error = ""
                        }, enabled = !busy) { Text(if (customServer) "使用内置" else "自定义服务器") }
                    }
                    if (customServer && locked == null) {
                        IslandField("同步服务器地址", url, { url = it; error = "" }, single = true, enabled = !busy,
                            keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri))
                    }
                    if (error.isNotBlank()) Hint(error, color = Sunny.Red)
                    Primary("登录", enabled = email.isNotBlank() && password.isNotEmpty(), busy = busy, onClick = ::login)
                    if (BuildConfig.DEBUG && locked == null) {
                        TextButton({ sample = true }, Modifier.align(Alignment.CenterHorizontally), enabled = !busy) {
                            Text("离线存储自检")
                        }
                    }
                }
            }
        }
    }
    if (sample) SampleSheet(app) { sample = false }
}

@Composable
private fun SampleSheet(app: NgyIslandApp, close: () -> Unit) {
    val repo = app.isolatedSampleRepository
    val record by repo.latestRecord.collectAsState(initial = null)
    val scope = rememberCoroutineScope()
    var draft by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    IslandSheet("离线存储自检", close, error = error, footer = {
        TextButton({ scope.launch {
            repo.clearAll().onSuccess { error = "" }.onFailure { error = it.message.orEmpty() }
        } }) { Text("清除样例") }
        Primary("保存样例", Modifier.weight(1f)) {
            scope.launch {
                repo.save(SampleDraft(draft)).onSuccess { draft = ""; error = "" }
                    .onFailure { error = it.message.orEmpty() }
            }
        }
    }) {
        Hint("上次样例  " + (record?.title ?: "无"))
        IslandField("独立样例，不会上传", draft, { draft = it })
    }
}
