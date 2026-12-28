export type DianguanjiaText = {
  title: string;
  tabs: {
    overview: string;
    reminders: string;
  };
  status: {
    live: string;
    connecting: string;
    reconnecting: string;
    expired: string;
    signedOut: string;
    credentialRequired: string;
    forbidden: string;
    disabledOnServer: string;
    disabled: string;
    error: string;
  };
  overview: {
    emptyTitle: string;
    emptyHint: string;
    loadingTitle: string;
    signedOutTitle: string;
    signedOutHint: string;
    credentialHint: string;
    goSignIn: string;
    forbiddenTitle: string;
    forbiddenHint: string;
    disabledOnServerTitle: string;
    disabledOnServerHint: string;
    reconnectingTitle: string;
    reconnectingHint: string;
    reconnect: string;
    expiredBanner: string;
    updatedAt: (time: string) => string;
    openLink: string;
  };
  reminders: {
    filterAll: string;
    filterImportant: string;
    markAllRead: string;
    markRead: string;
    read: string;
    emptyTitle: string;
    emptyHint: string;
    openDetail: string;
    justNow: string;
    minutesAgo: (n: number) => string;
    hoursAgo: (n: number) => string;
    daysAgo: (n: number) => string;
    levels: {
      info: string;
      warning: string;
      critical: string;
    };
  };
  preview: {
    sample: string;
    alertCount: (count: number) => string;
    openReminder: (count: number) => string;
  };
  collapsed: {
    label: (count: number) => string;
  };
  settings: {
    title: string;
    accountGroup: string;
    accountTitle: string;
    accountSignedOut: string;
    accountDescription: string;
    openSyncSettings: string;
    connectionTitle: string;
    reconnect: string;
    displayGroup: string;
    collapsedHintTitle: string;
    collapsedHintDescription: string;
    contractGroup: string;
    contractHint: string;
    copyContract: string;
    copied: string;
  };
};

export const zhCN: DianguanjiaText = {
  title: "店管家",
  tabs: {
    overview: "概览",
    reminders: "提醒",
  },
  status: {
    live: "SSE 实时",
    connecting: "连接中…",
    reconnecting: "重连中…",
    expired: "数据已过期",
    signedOut: "未登录",
    credentialRequired: "请重新登录",
    forbidden: "未授权通道",
    disabledOnServer: "服务端未启用",
    disabled: "已停用",
    error: "连接异常",
  },
  overview: {
    emptyTitle: "等待店管家推送数据",
    emptyHint: "连接已建立，店管家上报状态快照后会在这里实时展示。",
    loadingTitle: "正在连接店管家通道…",
    signedOutTitle: "请先登录统一邮箱账号",
    signedOutHint: "店管家复用跨设备同步账号身份，无需开启待办或笔记同步开关。",
    credentialHint: "请在「跨设备同步」登录小岛，店管家会自动连接。",
    goSignIn: "前往账号登录",
    forbiddenTitle: "当前邮箱尚未加入通道白名单",
    forbiddenHint: "请检查服务端 NGY_SYNC_DGJ_ALLOWED_EMAILS 配置后重试。",
    disabledOnServerTitle: "服务端尚未开启店管家推送",
    disabledOnServerHint: "请在同步服务端启用 NGY_SYNC_DGJ_ENABLED 并配置推送令牌。",
    reconnectingTitle: "与店管家推送通道断开",
    reconnectingHint: "正在按退避策略自动重连，你也可以手动立即重连。",
    reconnect: "立即重连",
    expiredBanner: "快照已超过有效期，请检查下游店管家推送任务。",
    updatedAt: (time) => `更新于 ${time}`,
    openLink: "在浏览器打开",
  },
  reminders: {
    filterAll: "全部",
    filterImportant: "仅重要",
    markAllRead: "全部标已读",
    markRead: "标为已读",
    read: "已读",
    emptyTitle: "暂无未解决提醒",
    emptyHint: "店管家推送新的异常或简报提醒后会实时显示在这里。",
    openDetail: "查看详情",
    justNow: "刚刚",
    minutesAgo: (n) => `${n} 分钟前`,
    hoursAgo: (n) => `${n} 小时前`,
    daysAgo: (n) => `${n} 天前`,
    levels: {
      info: "通知",
      warning: "预警",
      critical: "严重",
    },
  },
  preview: {
    sample: "示例 3 条",
    alertCount: (count) => `${count} 条报警`,
    openReminder: (count) => `店管家有 ${count} 条未读报警，点击查看提醒`,
  },
  collapsed: {
    label: (count) => `店管家有 ${count} 条待处理异常，查看提醒`,
  },
  settings: {
    title: "店管家",
    accountGroup: "账号与通道",
    accountTitle: "统一邮箱账号",
    accountSignedOut: "尚未登录同步账号",
    accountDescription: "店管家共用小岛的登录状态。关闭待办和笔记同步后仍可接收推送。",
    openSyncSettings: "打开账号设置",
    connectionTitle: "实时订阅状态",
    reconnect: "重新连接",
    displayGroup: "展示与提醒",
    collapsedHintTitle: "收起时显示报警数",
    collapsedHintDescription: "新预警或严重报警会显示未读报警数，1 秒后收回。平时仅在有待处理异常且空间充足时显示图标和数量。点击可查看提醒。",
    contractGroup: "下游推送契约（只读）",
    contractHint: "店管家后端通过同机内网 127.0.0.1:18091 推送，公网仅暴露 HTTPS 订阅流。",
    copyContract: "复制示例",
    copied: "已复制",
  },
};

export const en: DianguanjiaText = {
  title: "Dianguanjia",
  tabs: {
    overview: "Overview",
    reminders: "Alerts",
  },
  status: {
    live: "SSE Live",
    connecting: "Connecting…",
    reconnecting: "Reconnecting…",
    expired: "Data stale",
    signedOut: "Signed out",
    credentialRequired: "Sign in again",
    forbidden: "Unauthorized",
    disabledOnServer: "Disabled on server",
    disabled: "Disabled",
    error: "Connection error",
  },
  overview: {
    emptyTitle: "Waiting for store snapshot",
    emptyHint: "Connected. Live metrics and status rows will appear once pushed.",
    loadingTitle: "Connecting to Dianguanjia stream…",
    signedOutTitle: "Sign in with your account first",
    signedOutHint: "Reuses your sync email session without enabling todo or note sync.",
    credentialHint: "Sign in under Cross-device sync. Dianguanjia will connect automatically.",
    goSignIn: "Open account settings",
    forbiddenTitle: "Email not in channel allowlist",
    forbiddenHint: "Check NGY_SYNC_DGJ_ALLOWED_EMAILS on your sync server and retry.",
    disabledOnServerTitle: "Dianguanjia push is disabled on server",
    disabledOnServerHint: "Enable NGY_SYNC_DGJ_ENABLED and set the push token on your sync server.",
    reconnectingTitle: "Disconnected from stream",
    reconnectingHint: "Reconnecting automatically with backoff, or retry now.",
    reconnect: "Reconnect",
    expiredBanner: "Snapshot exceeded TTL. Check the downstream push job.",
    updatedAt: (time) => `Updated ${time}`,
    openLink: "Open in browser",
  },
  reminders: {
    filterAll: "All",
    filterImportant: "Important",
    markAllRead: "Mark all read",
    markRead: "Mark read",
    read: "Read",
    emptyTitle: "No unresolved alerts",
    emptyHint: "Incoming alerts from Dianguanjia will appear here in real time.",
    openDetail: "Open link",
    justNow: "Just now",
    minutesAgo: (n) => `${n}m ago`,
    hoursAgo: (n) => `${n}h ago`,
    daysAgo: (n) => `${n}d ago`,
    levels: {
      info: "Info",
      warning: "Warning",
      critical: "Critical",
    },
  },
  preview: {
    sample: "3 (demo)",
    alertCount: (count) => `${count} ${count === 1 ? "alert" : "alerts"}`,
    openReminder: (count) => `Open Dianguanjia alerts (${count} unread)`,
  },
  collapsed: {
    label: (count) => `Open Dianguanjia alerts (${count} pending)`,
  },
  settings: {
    title: "Dianguanjia",
    accountGroup: "Account & channel",
    accountTitle: "Shared email account",
    accountSignedOut: "Not signed in",
    accountDescription: "Dianguanjia shares your island sign-in. Notifications work even when todo and note sync is off.",
    openSyncSettings: "Account settings",
    connectionTitle: "Stream status",
    reconnect: "Reconnect",
    displayGroup: "Display & alerts",
    collapsedHintTitle: "Show alerts on the collapsed island",
    collapsedHintDescription: "New warnings and critical alerts show the unread alert count for one second. When space allows, an icon shows the pending count. Click to view alerts.",
    contractGroup: "Push contract (read-only)",
    contractHint: "Downstream pushes over loopback 127.0.0.1:18091; desktop subscribes via HTTPS SSE.",
    copyContract: "Copy sample",
    copied: "Copied",
  },
};

export const es: DianguanjiaText = {
  title: "Dianguanjia",
  tabs: { overview: "Resumen", reminders: "Alertas" },
  status: {
    live: "SSE en vivo",
    connecting: "Conectando…",
    reconnecting: "Reconectando…",
    expired: "Datos vencidos",
    signedOut: "Sin sesión",
    credentialRequired: "Vuelve a iniciar sesión",
    forbidden: "No autorizado",
    disabledOnServer: "Desactivado en servidor",
    disabled: "Desactivado",
    error: "Error de conexión",
  },
  overview: {
    emptyTitle: "Esperando datos de la tienda",
    emptyHint: "Conectado. Las métricas aparecerán cuando el servicio envíe el estado.",
    loadingTitle: "Conectando con el canal de Dianguanjia…",
    signedOutTitle: "Inicia sesión con tu cuenta de correo",
    signedOutHint: "Reutiliza la sesión de correo sin activar la sincronización de tareas.",
    credentialHint: "Inicia sesión en Sincronización entre dispositivos. Dianguanjia se conectará automáticamente.",
    goSignIn: "Abrir ajustes de cuenta",
    forbiddenTitle: "Correo fuera de la lista permitida",
    forbiddenHint: "Revisa NGY_SYNC_DGJ_ALLOWED_EMAILS en el servidor e inténtalo de nuevo.",
    disabledOnServerTitle: "Push de Dianguanjia desactivado",
    disabledOnServerHint: "Activa NGY_SYNC_DGJ_ENABLED y configura el token en el servidor.",
    reconnectingTitle: "Canal desconectado",
    reconnectingHint: "Reconectando automáticamente o pulsa para reintentar ahora.",
    reconnect: "Reconectar",
    expiredBanner: "El estado superó su TTL. Revisa el proceso de envío.",
    updatedAt: (time) => `Actualizado ${time}`,
    openLink: "Abrir en el navegador",
  },
  reminders: {
    filterAll: "Todas",
    filterImportant: "Importantes",
    markAllRead: "Marcar todo leído",
    markRead: "Marcar leído",
    read: "Leído",
    emptyTitle: "Sin alertas pendientes",
    emptyHint: "Las nuevas alertas aparecerán aquí en tiempo real.",
    openDetail: "Abrir enlace",
    justNow: "Ahora",
    minutesAgo: (n) => `hace ${n} min`,
    hoursAgo: (n) => `hace ${n} h`,
    daysAgo: (n) => `hace ${n} d`,
    levels: { info: "Info", warning: "Aviso", critical: "Crítico" },
  },
  preview: {
    sample: "3 (demo)",
    alertCount: (count) => `${count} ${count === 1 ? "alerta" : "alertas"}`,
    openReminder: (count) => `Abrir alertas de Dianguanjia (${count} sin leer)`,
  },
  collapsed: { label: (count) => `Ver alertas de Dianguanjia (${count} pendientes)` },
  settings: {
    title: "Dianguanjia",
    accountGroup: "Cuenta y canal",
    accountTitle: "Correo compartido",
    accountSignedOut: "Sesión no iniciada",
    accountDescription: "Dianguanjia usa la misma sesión de la isla. Las notificaciones funcionan aunque la sincronización de tareas y notas esté desactivada.",
    openSyncSettings: "Ajustes de cuenta",
    connectionTitle: "Estado del flujo",
    reconnect: "Reconectar",
    displayGroup: "Visualización y alertas",
    collapsedHintTitle: "Mostrar alertas en la isla contraída",
    collapsedHintDescription: "Los avisos y las alertas críticas muestran el total sin leer durante un segundo. Si hay espacio, un icono indica cuántas alertas siguen pendientes. Pulsa para verlas.",
    contractGroup: "Contrato de envío (solo lectura)",
    contractHint: "El backend envía por 127.0.0.1:18091; el escritorio se suscribe por HTTPS SSE.",
    copyContract: "Copiar ejemplo",
    copied: "Copiado",
  },
};

export const ja: DianguanjiaText = {
  title: "店管家",
  tabs: { overview: "概要", reminders: "通知" },
  status: {
    live: "SSE リアルタイム",
    connecting: "接続中…",
    reconnecting: "再接続中…",
    expired: "データ期限切れ",
    signedOut: "未ログイン",
    credentialRequired: "再ログインが必要です",
    forbidden: "権限なし",
    disabledOnServer: "サーバー側無効",
    disabled: "無効",
    error: "接続エラー",
  },
  overview: {
    emptyTitle: "店舗データの受信待ち",
    emptyHint: "接続済みです。スナップショットが送信されるとここに表示されます。",
    loadingTitle: "店管家チャンネルへ接続中…",
    signedOutTitle: "共通メールアカウントでログインしてください",
    signedOutHint: "クロスデバイス同期のログイン状態を共有します（同期スイッチは不要）。",
    credentialHint: "「クロスデバイス同期」でログインすると、店管家が自動で接続します。",
    goSignIn: "アカウント設定を開く",
    forbiddenTitle: "許可リストにないメールアドレスです",
    forbiddenHint: "サーバーの NGY_SYNC_DGJ_ALLOWED_EMAILS を確認して再試行してください。",
    disabledOnServerTitle: "サーバーで店管家プッシュが無効です",
    disabledOnServerHint: "同期サーバーで NGY_SYNC_DGJ_ENABLED とトークンを設定してください。",
    reconnectingTitle: "ストリームから切断されました",
    reconnectingHint: "自動で再接続を試行しています。手動ですぐに再接続もできます。",
    reconnect: "再接続",
    expiredBanner: "スナップショットの有効期限を超過しました。送信タスクを確認してください。",
    updatedAt: (time) => `更新: ${time}`,
    openLink: "ブラウザで開く",
  },
  reminders: {
    filterAll: "すべて",
    filterImportant: "重要のみ",
    markAllRead: "すべて既読",
    markRead: "既読にする",
    read: "既読",
    emptyTitle: "未解決の通知はありません",
    emptyHint: "新しい異常やレポート通知が届くとリアルタイムで表示されます。",
    openDetail: "詳細を開く",
    justNow: "たった今",
    minutesAgo: (n) => `${n}分前`,
    hoursAgo: (n) => `${n}時間前`,
    daysAgo: (n) => `${n}日前`,
    levels: { info: "情報", warning: "警告", critical: "重大" },
  },
  preview: {
    sample: "表示例 3件",
    alertCount: (count) => `警告 ${count} 件`,
    openReminder: (count) => `店管家の未読の警告 ${count} 件を表示`,
  },
  collapsed: { label: (count) => `店管家の通知を表示（未対応 ${count} 件）` },
  settings: {
    title: "店管家",
    accountGroup: "アカウントとチャンネル",
    accountTitle: "共通メールアカウント",
    accountSignedOut: "未ログイン",
    accountDescription: "店管家はアイランドとログイン状態を共有します。タスクやメモの同期がオフでも通知を受け取れます。",
    openSyncSettings: "アカウント設定",
    connectionTitle: "SSE 接続状態",
    reconnect: "再接続",
    displayGroup: "表示と通知",
    collapsedHintTitle: "折りたたみ時に警告数を表示",
    collapsedHintDescription: "新しい警告や重大な通知を受信すると、未読の警告数を1秒間表示します。スペースに余裕があれば、未対応件数をアイコンとともに表示します。クリックで通知を確認できます。",
    contractGroup: "プッシュ契約（読み取り専用）",
    contractHint: "同一ホストの 127.0.0.1:18091 へ送信し、デスクトップは HTTPS SSE で購読します。",
    copyContract: "サンプルをコピー",
    copied: "コピーしました",
  },
};

export const ko: DianguanjiaText = {
  title: "점관가",
  tabs: { overview: "개요", reminders: "알림" },
  status: {
    live: "SSE 실시간",
    connecting: "연결 중…",
    reconnecting: "재연결 중…",
    expired: "데이터 만료",
    signedOut: "로그인 필요",
    credentialRequired: "다시 로그인하세요",
    forbidden: "권한 없음",
    disabledOnServer: "서버 비활성화",
    disabled: "비활성화",
    error: "연결 오류",
  },
  overview: {
    emptyTitle: "매장 데이터 수신 대기 중",
    emptyHint: "연결되었습니다. 스냅샷이 전송되면 이곳에 실시간으로 표시됩니다.",
    loadingTitle: "점관가 채널에 연결 중…",
    signedOutTitle: "공용 이메일 계정으로 로그인하세요",
    signedOutHint: "기기 간 동기화 계정을 공유하며 할 일 동기화 스위치는 켜지 않아도 됩니다.",
    credentialHint: "기기 간 동기화에서 로그인하면 점관가가 자동으로 연결됩니다.",
    goSignIn: "계정 설정 열기",
    forbiddenTitle: "허용 목록에 없는 이메일입니다",
    forbiddenHint: "서버의 NGY_SYNC_DGJ_ALLOWED_EMAILS 설정을 확인한 뒤 다시 시도하세요.",
    disabledOnServerTitle: "서버에서 점관가 푸시가 비활성화됨",
    disabledOnServerHint: "동기화 서버에서 NGY_SYNC_DGJ_ENABLED와 토큰을 설정하세요.",
    reconnectingTitle: "스트림 연결이 끊어졌습니다",
    reconnectingHint: "자동으로 재연결 중이며 지금 수동 재연결할 수도 있습니다.",
    reconnect: "다시 연결",
    expiredBanner: "스냅샷 유효 시간이 지났습니다. 하위 푸시 작업을 확인하세요.",
    updatedAt: (time) => `업데이트 ${time}`,
    openLink: "브라우저에서 열기",
  },
  reminders: {
    filterAll: "전체",
    filterImportant: "중요만",
    markAllRead: "모두 읽음",
    markRead: "읽음 표시",
    read: "읽음",
    emptyTitle: "미해결 알림이 없습니다",
    emptyHint: "새 알림이 도착하면 이곳에 실시간으로 표시됩니다.",
    openDetail: "링크 열기",
    justNow: "방금",
    minutesAgo: (n) => `${n}분 전`,
    hoursAgo: (n) => `${n}시간 전`,
    daysAgo: (n) => `${n}일 전`,
    levels: { info: "정보", warning: "주의", critical: "심각" },
  },
  preview: {
    sample: "예시 3건",
    alertCount: (count) => `경보 ${count}건`,
    openReminder: (count) => `점관가의 읽지 않은 경보 ${count}건 보기`,
  },
  collapsed: { label: (count) => `점관가 알림 보기 (미처리 ${count}건)` },
  settings: {
    title: "점관가",
    accountGroup: "계정 및 채널",
    accountTitle: "공용 이메일 계정",
    accountSignedOut: "로그인되지 않음",
    accountDescription: "점관가는 아일랜드의 로그인 상태를 공유합니다. 할 일과 노트 동기화를 꺼도 알림을 받을 수 있습니다.",
    openSyncSettings: "계정 설정",
    connectionTitle: "실시간 연결 상태",
    reconnect: "다시 연결",
    displayGroup: "표시 및 알림",
    collapsedHintTitle: "접힌 섬에 경보 수 표시",
    collapsedHintDescription: "새 경고나 심각한 알림을 받으면 읽지 않은 경보 수를 1초간 표시합니다. 공간이 충분하면 미처리 건수와 아이콘이 표시됩니다. 클릭하면 알림이 열립니다.",
    contractGroup: "푸시 계약 (읽기 전용)",
    contractHint: "동일 호스트 127.0.0.1:18091로 푸시하며 데스크톱은 HTTPS SSE로 구독합니다.",
    copyContract: "예시 복사",
    copied: "복사됨",
  },
};
