package com.ngyisland.mobile.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.NgyIslandApp
import com.ngyisland.mobile.shared.sync.MobileSyncApiClient
import kotlinx.coroutines.launch

private const val DEFAULT_SERVER_URL = "https://fbkjsj.cn/ngy-sync"

@Composable
fun LoadingScreen() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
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
    Column(Modifier.fillMaxSize().systemBarsPadding().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Spacer(Modifier.height(32.dp))
        Text("ngy-island", style = MaterialTheme.typography.headlineLarge)
        Text("使用电脑端的同步账号登录")
        if (notice.isNotBlank()) Text(notice)
        OutlinedTextField(email, { email = it }, Modifier.fillMaxWidth(), enabled = !busy && locked == null,
            label = { Text("邮箱") }, singleLine = true)
        OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), enabled = !busy,
            label = { Text("密码") }, singleLine = true, visualTransformation = PasswordVisualTransformation())
        // Keep the built-in address hidden until the user opts into a custom server.
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                when {
                    locked != null -> "使用原同步服务器"
                    customServer -> "自定义同步服务器"
                    else -> "使用内置同步服务器"
                },
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.bodyMedium,
            )
            if (locked == null) TextButton(onClick = {
                customServer = !customServer
                url = if (customServer) "" else DEFAULT_SERVER_URL
                error = ""
            }, enabled = !busy) { Text(if (customServer) "使用内置" else "自定义服务器") }
        }
        if (customServer && locked == null) {
            OutlinedTextField(url, { url = it; error = "" }, Modifier.fillMaxWidth(), enabled = !busy,
                label = { Text("同步服务器地址") }, placeholder = { Text("https://example.com/ngy-sync") }, singleLine = true)
        }
        if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
        Button(onClick = {
            busy = true
            scope.launch {
                try {
                    val target = when {
                        locked != null -> locked.serverUrl
                        customServer -> url.ifBlank { DEFAULT_SERVER_URL }
                        else -> DEFAULT_SERVER_URL
                    }
                    require(MobileSyncApiClient.validateServerUrl(target).isSuccess) { "请填写有效的 HTTPS 服务地址" }
                    account.login(target, email, password)
                } catch (e: Exception) {
                    error = e.message ?: "登录失败，请重试"
                } finally { busy = false }
            }
        }, enabled = !busy && email.isNotBlank() && password.isNotEmpty(), modifier = Modifier.fillMaxWidth()) {
            Text(if (busy) "正在登录…" else "登录")
        }
        if (com.ngyisland.mobile.BuildConfig.DEBUG && locked == null) {
            Text("离线存储自检", style = MaterialTheme.typography.titleMedium)
            val repo = app.isolatedSampleRepository
            val record by repo.latestRecord.collectAsState(initial = null)
            var draft by remember { mutableStateOf("") }
            Text("上次样例  " + (record?.title ?: "无"))
            OutlinedTextField(draft, { draft = it }, label = { Text("独立样例，不会上传") })
            Row {
                TextButton({ scope.launch {
                    repo.save(com.ngyisland.mobile.shared.sample.SampleDraft(draft))
                        .onSuccess { draft = ""; error = "" }.onFailure { error = it.message.orEmpty() }
                } }) { Text("保存样例") }
                TextButton({ scope.launch { repo.clearAll().onFailure { error = it.message.orEmpty() } } }) { Text("清除样例") }
            }
        }
        Text("仅同步账单、待办和项目。请先在电脑端启用扩展同步。", style = MaterialTheme.typography.bodySmall)
    }
}
