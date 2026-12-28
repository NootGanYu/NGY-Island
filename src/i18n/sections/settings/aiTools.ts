/** Host-owned labels for the AI tools page. Manifest labels remain in the existing plugin contract. */
export type AiToolsText = {
  display: string;
  alertsApproval: string;
  title: string;
  connection: string;
  sessions: string;
  quota: string;
  reminders: string;
  quotaToggle: string;
  manual: {
    title: string; empty: string; manage: string;
    antigravity: {
      title: string; hint: string; read: string; reading: string; current: (alias: string) => string;
      missing: string; signedOut: string; noWeek: string; unavailable: string; auto: string; heading: string;
    };
    edit: string; extend: string; delete: string; confirmDelete: string; limit: (count: number) => string;
    add: string; save: string; cancel: string; alias: string; time: string; note: string;
    aliasRequired: string; timeRequired: string; saveFailed: string;
    summary: (count: number, date: string) => string;
  };
  hooks: string;
  hooksHint: string;
  hookState: Record<"current" | "outdated" | "notInstalled", string>;
  hookUnknown: string;
  statuses: Record<"running" | "interrupted" | "disconnected" | "expired", string>;
  marketplace: string;
  pluginDisabled: string;
  legacySessions: string;
  legacyConnect: string;
};

export const aiTools = {
  "zh-CN": {
    display: "显示", alertsApproval: "提醒与审批", title: "工具",
    connection: "连接", sessions: "会话", quota: "额度", reminders: "提醒",
    quotaToggle: "在 Agent 页显示额度环",
    manual: {
      antigravity: {
        title: "账号与重置时间", hint: "自动记录当前 agy 账号，按重置时间排序", read: "立即读取", reading: "正在读取 agy 当前账号…",
        current: (alias) => `当前账号 · ${alias}`, missing: "未找到 agy，请先安装 Antigravity CLI", signedOut: "请先在 agy 中登录",
        noWeek: "当前账号还没有 Gemini 周重置时间", unavailable: "未能确认账号或额度，已保留原记录", auto: "自动", heading: "周额度重置",
      },
      title: "手动账号登记", empty: "尚未登记 7 天额度重置时间", manage: "管理",
      edit: "编辑", extend: "+7 天", delete: "删除", confirmDelete: "确认删除", limit: (count) => `每个工具最多登记 ${count} 个账号。`,
      add: "新增账号", save: "保存", cancel: "取消", alias: "账号别名", time: "7 天额度重置时间", note: "备注（选填）",
      aliasRequired: "请输入账号别名。", timeRequired: "请选择有效的日期和时间。", saveFailed: "未能保存，请检查记录后重试。",
      summary: (count, date) => `${count} 条 · 最近重置 ${date}`,
    },
    hooks: "状态灯钩子", hooksHint: "同时安装或修复 Claude Code 和 Codex 的状态灯钩子。",
    hookState: { current: "钩子已安装", outdated: "钩子需更新", notInstalled: "未安装钩子" },
    hookUnknown: "正在读取钩子状态…",
    statuses: { running: "正在运行", interrupted: "可能已中断", disconnected: "未连接", expired: "登录已过期" },
    marketplace: "在插件市场获取更多 AI 工具",
    pluginDisabled: "请先在插件市场启用此插件。",
    legacySessions: "AI 会话", legacyConnect: "接入 AI 工具",
  },
  en: {
    display: "Display", alertsApproval: "Alerts and approvals", title: "Tools",
    connection: "Connection", sessions: "Sessions", quota: "Quota", reminders: "Alerts",
    quotaToggle: "Show quota rings on the Agent page",
    manual: {
      antigravity: {
        title: "Accounts & weekly resets", hint: "Automatically tracks the active agy account, soonest reset first", read: "Read now", reading: "Checking the active agy account…",
        current: (alias) => `Current account · ${alias}`, missing: "Install the Antigravity CLI to read this account", signedOut: "Sign in to agy first",
        noWeek: "No Gemini weekly reset reported yet", unavailable: "Couldn’t verify the account or quota. Saved records are unchanged.", auto: "Auto", heading: "Weekly resets",
      },
      title: "Manual accounts", empty: "No 7-day quota resets recorded", manage: "Manage",
      edit: "Edit", extend: "+7 days", delete: "Delete", confirmDelete: "Confirm deletion", limit: (count) => `Up to ${count} accounts per tool.`,
      add: "Add account", save: "Save", cancel: "Cancel", alias: "Account alias", time: "7-day quota reset time", note: "Note (optional)",
      aliasRequired: "Enter an account alias.", timeRequired: "Choose a valid date and time.", saveFailed: "Couldn’t save. Check the record and try again.",
      summary: (count, date) => `${count} ${count === 1 ? "account" : "accounts"} · Reset ${date}`,
    },
    hooks: "Status light hooks", hooksHint: "Install or repair the status light hooks for both Claude Code and Codex.",
    hookState: { current: "Hooks installed", outdated: "Hooks need updating", notInstalled: "Hooks not installed" },
    hookUnknown: "Reading hook status…",
    statuses: { running: "Running", interrupted: "Possibly interrupted", disconnected: "Not connected", expired: "Sign-in expired" },
    marketplace: "Get more AI tools in the plugin market",
    pluginDisabled: "Enable this plugin in the plugin market first.",
    legacySessions: "AI sessions", legacyConnect: "Connect AI tools",
  },
  ja: {
    display: "表示", alertsApproval: "通知と承認", title: "ツール",
    connection: "接続", sessions: "セッション", quota: "使用枠", reminders: "通知",
    quotaToggle: "Agent ページに使用枠リングを表示",
    manual: {
      antigravity: {
        title: "アカウントと週間枠", hint: "agy のアカウントを自動記録し、リセットが近い順に表示", read: "今すぐ取得", reading: "agy のアカウントを確認中…",
        current: (alias) => `現在のアカウント · ${alias}`, missing: "Antigravity CLI をインストールしてください", signedOut: "agy にログインしてください",
        noWeek: "Gemini の週間リセット日時はまだありません", unavailable: "アカウントや利用枠を確認できません。保存済みの記録を保持しました。", auto: "自動", heading: "週間リセット",
      },
      title: "アカウントの手動登録", empty: "7 日間の使用枠のリセット日時は未登録です", manage: "管理",
      edit: "編集", extend: "+7 日", delete: "削除", confirmDelete: "削除を確定", limit: (count) => `ツールごとに最大 ${count} 件まで登録できます。`,
      add: "アカウントを追加", save: "保存", cancel: "キャンセル", alias: "アカウントの別名", time: "7 日間の使用枠のリセット日時", note: "メモ（任意）",
      aliasRequired: "アカウントの別名を入力してください。", timeRequired: "有効な日時を選択してください。", saveFailed: "保存できませんでした。内容を確認して再試行してください。",
      summary: (count, date) => `${count} 件 · リセット ${date}`,
    },
    hooks: "ステータスライトのフック", hooksHint: "Claude Code と Codex のステータスライトのフックを共にインストールまたは修復します。",
    hookState: { current: "フックはインストール済み", outdated: "フックの更新が必要", notInstalled: "フックは未インストール" },
    hookUnknown: "フックの状態を読み込み中…",
    statuses: { running: "実行中", interrupted: "中断された可能性あり", disconnected: "未接続", expired: "ログイン期限切れ" },
    marketplace: "プラグインマーケットで AI ツールを追加",
    pluginDisabled: "先にプラグインマーケットでこのプラグインを有効にしてください。",
    legacySessions: "AIセッション", legacyConnect: "AIツールを接続する",
  },
  ko: {
    display: "표시", alertsApproval: "알림 및 승인", title: "도구",
    connection: "연결", sessions: "세션", quota: "사용량", reminders: "알림",
    quotaToggle: "Agent 페이지에 사용량 링 표시",
    manual: {
      antigravity: {
        title: "계정과 주간 한도", hint: "현재 agy 계정을 자동 기록하고 초기화가 가까운 순으로 표시합니다", read: "지금 읽기", reading: "현재 agy 계정 확인 중…",
        current: (alias) => `현재 계정 · ${alias}`, missing: "Antigravity CLI를 설치해 주세요", signedOut: "먼저 agy에 로그인하세요",
        noWeek: "아직 Gemini 주간 초기화 시간이 없습니다", unavailable: "계정 또는 한도를 확인하지 못해 기존 기록을 유지했습니다.", auto: "자동", heading: "주간 초기화",
      },
      title: "계정 수동 등록", empty: "등록된 7일 할당량 초기화 시간이 없습니다", manage: "관리",
      edit: "편집", extend: "+7일", delete: "삭제", confirmDelete: "삭제 확인", limit: (count) => `도구당 최대 ${count}개 계정을 등록할 수 있습니다.`,
      add: "계정 추가", save: "저장", cancel: "취소", alias: "계정 별칭", time: "7일 할당량 초기화 시간", note: "메모(선택 사항)",
      aliasRequired: "계정 별칭을 입력하세요.", timeRequired: "올바른 날짜와 시간을 선택하세요.", saveFailed: "저장할 수 없습니다. 내용을 확인하고 다시 시도하세요.",
      summary: (count, date) => `계정 ${count}개 · 초기화 ${date}`,
    },
    hooks: "상태 표시등 후크", hooksHint: "Claude Code와 Codex의 상태 표시등 후크를 함께 설치하거나 복구합니다.",
    hookState: { current: "후크 설치됨", outdated: "후크 업데이트 필요", notInstalled: "후크 미설치" },
    hookUnknown: "후크 상태 읽는 중…",
    statuses: { running: "실행 중", interrupted: "중단되었을 수 있음", disconnected: "연결 안 됨", expired: "로그인 만료" },
    marketplace: "플러그인 마켓에서 AI 도구 더 가져오기",
    pluginDisabled: "먼저 플러그인 마켓에서 이 플러그인을 활성화하세요.",
    legacySessions: "AI 세션", legacyConnect: "AI 도구 연결",
  },
  es: {
    display: "Visualización", alertsApproval: "Avisos y aprobaciones", title: "Herramientas",
    connection: "Conexión", sessions: "Sesiones", quota: "Cuota", reminders: "Avisos",
    quotaToggle: "Mostrar anillos de cuota en la página Agent",
    manual: {
      antigravity: {
        title: "Cuentas y reinicios", hint: "Registro automático de la cuenta de agy, por orden de reinicio", read: "Leer ahora", reading: "Comprobando la cuenta de agy…",
        current: (alias) => `Cuenta actual · ${alias}`, missing: "Instala la CLI de Antigravity para leer la cuenta", signedOut: "Inicia sesión en agy",
        noWeek: "Aún no hay reinicio semanal de Gemini", unavailable: "No se pudo verificar la cuenta o la cuota. Los datos no han cambiado.", auto: "Auto", heading: "Reinicios semanales",
      },
      title: "Cuentas manuales", empty: "Sin reinicios de cuota de 7 días registrados", manage: "Gestionar",
      edit: "Editar", extend: "+7 días", delete: "Eliminar", confirmDelete: "Confirmar eliminación", limit: (count) => `Máximo de ${count} cuentas por herramienta.`,
      add: "Añadir cuenta", save: "Guardar", cancel: "Cancelar", alias: "Alias de la cuenta", time: "Reinicio de la cuota de 7 días", note: "Nota (opcional)",
      aliasRequired: "Introduce un alias.", timeRequired: "Elige una fecha y hora válidas.", saveFailed: "No se pudo guardar. Revisa los datos e inténtalo de nuevo.",
      summary: (count, date) => `${count} ${count === 1 ? "cuenta" : "cuentas"} · Reinicio ${date}`,
    },
    hooks: "Ganchos de la luz de estado", hooksHint: "Instala o repara los ganchos de la luz de estado de Claude Code y Codex a la vez.",
    hookState: { current: "Ganchos instalados", outdated: "Hay que actualizar los ganchos", notInstalled: "Ganchos sin instalar" },
    hookUnknown: "Leyendo el estado de los ganchos…",
    statuses: { running: "En ejecución", interrupted: "Posiblemente interrumpido", disconnected: "Sin conexión", expired: "Sesión de inicio expirada" },
    marketplace: "Obtener más herramientas de IA en el mercado de complementos",
    pluginDisabled: "Activa primero este complemento en el mercado.",
    legacySessions: "Sesiones de IA", legacyConnect: "Conecte herramientas de IA",
  },
} satisfies Record<"zh-CN" | "en" | "ja" | "ko" | "es", AiToolsText>;
