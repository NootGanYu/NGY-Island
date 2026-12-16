export type GoldPriceText = {
  unit: string;
  low: string;
  high: string;
  previous: string;
  source: string;
  refresh: string;
  loading: string;
  unavailable: string;
  delayed: string;
  offline: string;
  alerts: string;
  alertsActive: string;
  upper: string;
  lower: string;
  distance: (gap: string) => string;
  reached: string;
  intraday: string;
  trendSource: string;
  trendLoading: string;
  trendUnavailable: string;
  trendInspect: string;
  retry: string;
  optional: string;
  channels: string;
  popup: string;
  sound: string;
  current: string;
  hint: string;
  pause: string;
  save: string;
  enable: string;
  cancel: string;
  dismiss: string;
  invalidPrice: string;
  missingPrice: string;
  invalidRange: string;
  missingChannel: string;
  saveFailed: string;
};

export const zhCN: GoldPriceText = {
  unit: "元/克", low: "最低", high: "最高", previous: "昨收", source: "新浪财经",
  refresh: "刷新金价", loading: "正在获取金价", unavailable: "暂时无法获取金价",
  delayed: "最近报价", offline: "更新失败，显示上次报价",
  alerts: "价格提醒",
  alertsActive: "已设预警",
  upper: "涨到",
  lower: "跌到",
  distance: (gap) => `距 ${gap}`,
  reached: "已达标",
  intraday: "当日分时",
  trendSource: "东方财富",
  trendLoading: "正在获取当日走势",
  trendUnavailable: "当日走势暂不可用",
  trendInspect: "移动指针或按左右方向键查看分时价格",
  retry: "重试",
  optional: "选填",
  channels: "提醒方式",
  popup: "岛上弹出",
  sound: "提示音",
  current: "现价",
  hint: "已达标会立即提醒，回到区间后再触发。",
  pause: "关闭提醒",
  save: "保存",
  enable: "开启提醒",
  cancel: "取消",
  dismiss: "关闭提示",
  invalidPrice: "价格须大于 0，最多两位小数，上限 100000。",
  missingPrice: "请至少填写一个价格。",
  invalidRange: "涨到的价格须高于跌到的价格。",
  missingChannel: "请至少选择一种提醒方式。",
  saveFailed: "保存失败，请重试。",
};

export const en: GoldPriceText = {
  unit: "CNY/g", low: "Low", high: "High", previous: "Prev.", source: "Sina Finance",
  refresh: "Refresh gold price", loading: "Loading quote", unavailable: "Quote unavailable",
  delayed: "Last quote", offline: "Update failed · Last quote",
  alerts: "Price alert",
  alertsActive: "Alert on",
  upper: "At or above",
  lower: "At or below",
  distance: (gap) => `${gap} away`,
  reached: "Reached",
  intraday: "Today",
  trendSource: "EastMoney",
  trendLoading: "Loading intraday trend",
  trendUnavailable: "Intraday trend unavailable",
  trendInspect: "Move pointer or press Left/Right to inspect prices",
  retry: "Retry",
  optional: "Optional",
  channels: "Notify via",
  popup: "Island pop-up",
  sound: "Sound",
  current: "Now",
  hint: "Alerts immediately if met. Resets back in range.",
  pause: "Turn off",
  save: "Save",
  enable: "Enable",
  cancel: "Cancel",
  dismiss: "Dismiss",
  invalidPrice: "Enter a price over 0 up to 100000, with at most two decimals.",
  missingPrice: "Enter at least one price.",
  invalidRange: "The upper price must exceed the lower price.",
  missingChannel: "Select at least one method.",
  saveFailed: "Could not save. Try again.",
};

export const es: GoldPriceText = {
  unit: "CNY/g", low: "Mín.", high: "Máx.", previous: "Cierre ant.", source: "Sina Finance",
  refresh: "Actualizar precio", loading: "Cargando precio", unavailable: "Precio no disponible",
  delayed: "Último precio", offline: "Sin conexión · Último precio",
  alerts: "Alerta de precio",
  alertsActive: "Activa",
  upper: "Sube a",
  lower: "Baja a",
  distance: (gap) => `a ${gap}`,
  reached: "Alcanzado",
  intraday: "Hoy",
  trendSource: "EastMoney",
  trendLoading: "Cargando tendencia",
  trendUnavailable: "Tendencia no disponible",
  trendInspect: "Mueve el puntero o pulsa Izquierda/Derecha para ver precios",
  retry: "Reintentar",
  optional: "Opcional",
  channels: "Aviso",
  popup: "En la isla",
  sound: "Sonido",
  current: "Actual",
  hint: "Aviso inmediato al alcanzar el límite. Se rearma dentro del rango.",
  pause: "Desactivar",
  save: "Guardar",
  enable: "Activar",
  cancel: "Cancelar",
  dismiss: "Cerrar",
  invalidPrice: "Precio mayor que 0 y hasta 100000, con dos decimales como máximo.",
  missingPrice: "Introduce al menos un precio.",
  invalidRange: "El límite superior debe ser mayor que el inferior.",
  missingChannel: "Elige al menos un aviso.",
  saveFailed: "No se pudo guardar. Inténtalo de nuevo.",
};

export const ja: GoldPriceText = {
  unit: "人民元/g", low: "安値", high: "高値", previous: "前日終値", source: "新浪財経",
  refresh: "金価格を更新", loading: "金価格を取得中", unavailable: "金価格を取得できません",
  delayed: "最終価格", offline: "更新失敗 · 前回の価格",
  alerts: "価格通知",
  alertsActive: "通知中",
  upper: "以上",
  lower: "以下",
  distance: (gap) => `あと ${gap}`,
  reached: "到達",
  intraday: "日中推移",
  trendSource: "東方財富",
  trendLoading: "日中推移を取得中",
  trendUnavailable: "日中推移を取得できません",
  trendInspect: "ポインタ移動または左右キーで推移を確認",
  retry: "再試行",
  optional: "任意",
  channels: "通知方法",
  popup: "島に表示",
  sound: "通知音",
  current: "現在値",
  hint: "到達済みならすぐ通知します。範囲内に戻ると再設定されます。",
  pause: "通知オフ",
  save: "保存",
  enable: "通知オン",
  cancel: "キャンセル",
  dismiss: "閉じる",
  invalidPrice: "0 より大きく 100000 以下、小数第 2 位まで入力してください。",
  missingPrice: "価格を 1 つ以上入力してください。",
  invalidRange: "上限は下限より高く設定してください。",
  missingChannel: "通知方法を選択してください。",
  saveFailed: "保存できません。再試行してください。",
};

export const ko: GoldPriceText = {
  unit: "위안/g", low: "저가", high: "고가", previous: "전일 종가", source: "시나 금융",
  refresh: "금 시세 새로고침", loading: "금 시세 확인 중", unavailable: "시세를 가져올 수 없습니다",
  delayed: "최근 시세", offline: "업데이트 실패 · 이전 시세",
  alerts: "가격 알림",
  alertsActive: "알림 켜짐",
  upper: "이상",
  lower: "이하",
  distance: (gap) => `${gap} 남음`,
  reached: "도달",
  intraday: "일중 추이",
  trendSource: "동방재부",
  trendLoading: "일중 추이 불러오는 중",
  trendUnavailable: "일중 추이를 불러올 수 없습니다",
  trendInspect: "포인터 이동 또는 좌우 키로 시세 확인",
  retry: "재시도",
  optional: "선택",
  channels: "알림 방식",
  popup: "섬에 표시",
  sound: "알림음",
  current: "현재가",
  hint: "도달 시 바로 알리고 범위 안으로 돌아오면 다시 활성화됩니다.",
  pause: "알림 끄기",
  save: "저장",
  enable: "알림 켜기",
  cancel: "취소",
  dismiss: "닫기",
  invalidPrice: "0 초과 100000 이하, 소수점 둘째 자리까지 입력하세요.",
  missingPrice: "가격을 하나 이상 입력하세요.",
  invalidRange: "상한가는 하한가보다 높아야 합니다.",
  missingChannel: "알림 방식을 선택하세요.",
  saveFailed: "저장할 수 없습니다. 다시 시도하세요.",
};
