package com.ngyisland.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.sample.IsolatedSampleRecord
import com.ngyisland.mobile.shared.sample.IsolatedSampleRepository
import com.ngyisland.mobile.shared.sample.SampleDraft
import com.ngyisland.mobile.ui.theme.AmberTodo
import com.ngyisland.mobile.ui.theme.CardSurface
import com.ngyisland.mobile.ui.theme.IndigoProject
import com.ngyisland.mobile.ui.theme.MutedText
import com.ngyisland.mobile.ui.theme.NgyIslandTheme
import com.ngyisland.mobile.ui.theme.SeaGreen
import com.ngyisland.mobile.ui.theme.SurfaceBackground
import kotlinx.coroutines.launch

enum class RootTab(val label: String) {
    HOME("首页"),
    MINE("我的"),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as NgyIslandApp
        setContent {
            NgyIslandTheme {
                NgyIslandRootScreen(sampleRepository = app.isolatedSampleRepository)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NgyIslandRootScreen(sampleRepository: IsolatedSampleRepository) {
    var selectedTab by rememberSaveable { mutableStateOf(RootTab.HOME) }
    val sampleRecords by sampleRepository.records.collectAsState(initial = emptyList())
    val scope = rememberCoroutineScope()

    var draftTitle by rememberSaveable { mutableStateOf("") }
    var draftNote by rememberSaveable { mutableStateOf("") }
    var saveFeedback by remember { mutableStateOf<String?>(null) }
    var isError by remember { mutableStateOf(false) }

    BackHandler(enabled = selectedTab != RootTab.HOME) {
        selectedTab = RootTab.HOME
    }

    Scaffold(
        containerColor = SurfaceBackground,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "ngy-island",
                        fontWeight = FontWeight.SemiBold,
                    )
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = CardSurface,
                ),
            )
        },
        bottomBar = {
            NavigationBar(containerColor = CardSurface) {
                NavigationBarItem(
                    selected = selectedTab == RootTab.HOME,
                    onClick = { selectedTab = RootTab.HOME },
                    icon = { Icon(Icons.Outlined.Home, contentDescription = "首页") },
                    label = { Text("首页") },
                )
                NavigationBarItem(
                    selected = selectedTab == RootTab.MINE,
                    onClick = { selectedTab = RootTab.MINE },
                    icon = { Icon(Icons.Outlined.Person, contentDescription = "我的") },
                    label = { Text("我的") },
                )
            }
        },
    ) { innerPadding ->
        when (selectedTab) {
            RootTab.HOME -> HomeTabContent(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                records = sampleRecords,
                draftTitle = draftTitle,
                draftNote = draftNote,
                saveFeedback = saveFeedback,
                isError = isError,
                onTitleChange = { draftTitle = it },
                onNoteChange = { draftNote = it },
                onSaveSample = {
                    scope.launch {
                        val result = sampleRepository.save(
                            SampleDraft(title = draftTitle, note = draftNote),
                        )
                        result.onSuccess { saved ->
                            draftTitle = ""
                            draftNote = ""
                            isError = false
                            saveFeedback = "已写入本地库：${saved.title}"
                        }.onFailure { err ->
                            // 失败时保留 draftTitle 和 draftNote，不产生虚假成功
                            isError = true
                            saveFeedback = err.message ?: "本地写入失败，请重试"
                        }
                    }
                },
                onClearSamples = {
                    scope.launch {
                        sampleRepository.clearAll()
                            .onSuccess {
                                isError = false
                                saveFeedback = "已清理全部隔离样例"
                            }
                            .onFailure { err ->
                                isError = true
                                saveFeedback = err.message ?: "清理失败"
                            }
                    }
                },
            )

            RootTab.MINE -> MineTabContent(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                sampleCount = sampleRecords.size,
            )
        }
    }
}

@Composable
private fun HomeTabContent(
    modifier: Modifier,
    records: List<IsolatedSampleRecord>,
    draftTitle: String,
    draftNote: String,
    saveFeedback: String?,
    isError: Boolean,
    onTitleChange: (String) -> Unit,
    onNoteChange: (String) -> Unit,
    onSaveSample: () -> Unit,
    onClearSamples: () -> Unit,
) {
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SummaryCard(title = "本月支出", accent = SeaGreen, body = "离线模式就绪 · 登录后同步账单摘要")
        SummaryCard(title = "今日待办", accent = AmberTodo, body = "离线模式就绪 · 后续接入原生提醒与待办")
        SummaryCard(title = "项目推进", accent = IndigoProject, body = "离线模式就绪 · 后续接入项目与四态事项")

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = CardSurface),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "隔离样例验证（仅本地存储，不进入正式账号）",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                )
                OutlinedTextField(
                    value = draftTitle,
                    onValueChange = onTitleChange,
                    label = { Text("样例标题（必填）") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = draftNote,
                    onValueChange = onNoteChange,
                    label = { Text("备注（可选）") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = onSaveSample) {
                        Text("保存本地样例")
                    }
                    OutlinedButton(onClick = onClearSamples, enabled = records.isNotEmpty()) {
                        Text("清理样例")
                    }
                }
                if (saveFeedback != null) {
                    Text(
                        text = saveFeedback,
                        color = if (isError) MaterialTheme.colorScheme.error else SeaGreen,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "已持久化记录（${records.size}）",
                    style = MaterialTheme.typography.labelLarge,
                    color = MutedText,
                )
                if (records.isEmpty()) {
                    Text(
                        text = "暂无隔离样例记录",
                        style = MaterialTheme.typography.bodySmall,
                        color = MutedText,
                    )
                } else {
                    records.forEach { rec ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(SurfaceBackground, RoundedCornerShape(10.dp))
                                .padding(10.dp),
                        ) {
                            Text(text = rec.title, fontWeight = FontWeight.Medium)
                            if (rec.note.isNotEmpty()) {
                                Text(
                                    text = rec.note,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MutedText,
                                )
                            }
                            Text(
                                text = "ID: ${rec.id}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MutedText,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MineTabContent(
    modifier: Modifier,
    sampleCount: Int,
) {
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SummaryCard(
            title = "账号与同步",
            accent = SeaGreen,
            body = "未登录（离线启动）· 独立邮箱登录与同步将在 P2 接入",
        )
        SummaryCard(
            title = "提醒与系统权限",
            accent = AmberTodo,
            body = "系统提醒设置、权限诊断与测试通知将在 P1 接入",
        )
        SummaryCard(
            title = "关于 ngy-island",
            accent = IndigoProject,
            body = "版本 ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE}) · 本地隔离样例 $sampleCount 条",
        )
    }
}

@Composable
private fun SummaryCard(title: String, accent: Color, body: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = CardSurface),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = title,
                color = accent,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = body,
                style = MaterialTheme.typography.bodyMedium,
                color = MutedText,
            )
        }
    }
}
