export type BookkeepingText = {
  title: string;
  expense: string;
  income: string;
  todayExpense: string;
  todayIncome: string;
  monthExpense: string;
  monthIncome: string;
  balance: string;
  amount: string;
  amountPlaceholder: string;
  category: string;
  manageCategories: string;
  back: string;
  kind: string;
  note: string;
  notePlaceholder: string;
  occurredAt: string;
  entryTime: string;
  newEntry: string;
  confirmDelete: string;
  addRecord: string;
  description: string;
  emptyDay: string;
  emptyMonth: string;
  calendarHint: string;
  yearHint: string;
  monthView: string;
  yearView: string;
  thisYear: string;
  yearExpense: string;
  yearIncome: string;
  viewDetails: string;
  prevYear: string;
  nextYear: string;
  yearLabel: (year: number) => string;
  recentRecords: string;
  loadMoreRecords: (shown: number, total: number) => string;
  noRecords: string;
  noCategoriesHint: string;
  collapsedLabel: (amount: string) => string;
  errors: {
    amountEmpty: string;
    amountInvalid: string;
    amountNonPositive: string;
    amountTooManyDecimals: string;
    amountTooLarge: string;
    categoryRequired: string;
    dateInvalid: string;
    categoryEmpty: string;
    categoryDuplicate: string;
    conflict: string;
    saveFailed: string;
  };
  settings: {
    displayTitle: string;
    showInCollapsed: string;
    showInCollapsedHint: string;
    statsTitle: string;
    prevMonth: string;
    nextMonth: string;
    monthLabel: (year: number, month: number) => string;
    noMonthRecords: string;
    expenseByCategory: string;
    incomeByCategory: string;
    categoriesTitle: string;
    expenseCategories: string;
    incomeCategories: string;
    newCategoryPlaceholder: string;
    addCategory: string;
    rename: string;
    save: string;
    cancel: string;
    delete: string;
    noCategories: string;
    noCategoriesHint: string;
    recordsTitle: string;
    edit: string;
  };
};

export const zhCN: BookkeepingText = {
  title: "记账",
  expense: "支出",
  income: "收入",
  todayExpense: "今日支出",
  todayIncome: "今日收入",
  monthExpense: "本月支出",
  monthIncome: "本月收入",
  balance: "结余",
  amount: "金额",
  amountPlaceholder: "0.00",
  category: "分类",
  manageCategories: "管理分类",
  back: "返回",
  kind: "类型",
  note: "备注",
  notePlaceholder: "选填备注",
  occurredAt: "时间",
  entryTime: "时间",
  newEntry: "新增",
  confirmDelete: "确认删除",
  addRecord: "记一笔",
  description: "描述（选填）",
  emptyDay: "当天暂无记录",
  emptyMonth: "该月暂无记录",
  calendarHint: "悬停查看，点击固定日期",
  yearHint: "悬停查看，点击固定，双击进入该月",
  monthView: "月",
  yearView: "年",
  thisYear: "今年",
  yearExpense: "本年支出",
  yearIncome: "本年收入",
  viewDetails: "明细",
  prevYear: "上一年",
  nextYear: "下一年",
  yearLabel: (year) => `${year}年`,
  recentRecords: "最近记录",
  loadMoreRecords: (shown, total) => `加载更多（${shown}/${total}）`,
  noRecords: "还没有记账记录",
  noCategoriesHint: "当前类型暂无分类，请先到设置页添加分类",
  collapsedLabel: (amount) => `今日支出 ${amount}`,
  errors: {
    amountEmpty: "请输入金额",
    amountInvalid: "请输入有效数字金额",
    amountNonPositive: "金额须大于 0",
    amountTooManyDecimals: "金额最多两位小数",
    amountTooLarge: "金额超出上限",
    categoryRequired: "请先选择分类",
    dateInvalid: "请输入有效的日期和时间",
    categoryEmpty: "分类名称不能为空",
    categoryDuplicate: "该类型下已存在同名分类",
    conflict: "该记录已更改，请重新打开后再操作",
    saveFailed: "保存失败，请检查本地存储空间后重试",
  },
  settings: {
    displayTitle: "显示",
    showInCollapsed: "在收起岛显示今日支出",
    showInCollapsedHint: "关闭后收起岛不显示今日支出；也可在外观中调整位置或隐藏",
    statsTitle: "月度统计",
    prevMonth: "上个月",
    nextMonth: "下个月",
    monthLabel: (year, month) => `${year}年${month}月`,
    noMonthRecords: "该月暂无记录",
    expenseByCategory: "支出分类统计",
    incomeByCategory: "收入分类统计",
    categoriesTitle: "分类管理",
    expenseCategories: "支出分类",
    incomeCategories: "收入分类",
    newCategoryPlaceholder: "输入新分类名称",
    addCategory: "添加",
    rename: "重命名",
    save: "保存",
    cancel: "取消",
    delete: "删除",
    noCategories: "暂无分类",
    noCategoriesHint: "暂无分类，请先在上方添加分类",
    recordsTitle: "记录管理",
    edit: "编辑",
  },
};

export const en: BookkeepingText = {
  title: "Bookkeeping",
  expense: "Expense",
  income: "Income",
  todayExpense: "Today's expense",
  todayIncome: "Today's income",
  monthExpense: "Monthly expense",
  monthIncome: "Monthly income",
  balance: "Balance",
  amount: "Amount",
  amountPlaceholder: "0.00",
  category: "Category",
  manageCategories: "Manage categories",
  back: "Back",
  kind: "Type",
  note: "Note",
  notePlaceholder: "Optional note",
  occurredAt: "Date & time",
  entryTime: "Time",
  newEntry: "Add",
  confirmDelete: "Confirm delete",
  addRecord: "Record",
  description: "Description (optional)",
  emptyDay: "No records for this day",
  emptyMonth: "No records for this month",
  calendarHint: "Hover to preview, click to pin",
  yearHint: "Hover to preview, click to pin, double-click to open",
  monthView: "Month",
  yearView: "Year",
  thisYear: "This year",
  yearExpense: "Yearly expense",
  yearIncome: "Yearly income",
  viewDetails: "Details",
  prevYear: "Previous year",
  nextYear: "Next year",
  yearLabel: (year) => `${year}`,
  recentRecords: "Recent records",
  loadMoreRecords: (shown, total) => `Load more (${shown}/${total})`,
  noRecords: "No records yet",
  noCategoriesHint: "No categories for this type. Add one in Settings first.",
  collapsedLabel: (amount) => `Today's expense ${amount}`,
  errors: {
    amountEmpty: "Enter an amount",
    amountInvalid: "Enter a valid numeric amount",
    amountNonPositive: "Amount must be greater than 0",
    amountTooManyDecimals: "Use at most 2 decimal places",
    amountTooLarge: "Amount is too large",
    categoryRequired: "Select a category first",
    dateInvalid: "Enter a valid date and time",
    categoryEmpty: "Category name cannot be empty",
    categoryDuplicate: "Category already exists in this type",
    conflict: "This entry changed. Reopen it and try again.",
    saveFailed: "Could not save. Check local storage and try again.",
  },
  settings: {
    displayTitle: "Display",
    showInCollapsed: "Show today's expense on collapsed island",
    showInCollapsedHint: "Hide today's expense when off; position and visibility can also be set in Appearance",
    statsTitle: "Monthly summary",
    prevMonth: "Previous month",
    nextMonth: "Next month",
    monthLabel: (year, month) => `${year}-${String(month).padStart(2, "0")}`,
    noMonthRecords: "No records for the selected month",
    expenseByCategory: "Expenses by category",
    incomeByCategory: "Income by category",
    categoriesTitle: "Categories",
    expenseCategories: "Expense categories",
    incomeCategories: "Income categories",
    newCategoryPlaceholder: "New category name",
    addCategory: "Add",
    rename: "Rename",
    save: "Save",
    cancel: "Cancel",
    delete: "Delete",
    noCategories: "No categories",
    noCategoriesHint: "No categories yet. Add one above first.",
    recordsTitle: "Records",
    edit: "Edit",
  },
};

export const es: BookkeepingText = {
  title: "Contabilidad",
  expense: "Gasto",
  income: "Ingreso",
  todayExpense: "Gasto de hoy",
  todayIncome: "Ingreso de hoy",
  monthExpense: "Gasto del mes",
  monthIncome: "Ingreso del mes",
  balance: "Saldo",
  amount: "Importe",
  amountPlaceholder: "0.00",
  category: "Categoría",
  manageCategories: "Gestionar categorías",
  back: "Volver",
  kind: "Tipo",
  note: "Nota",
  notePlaceholder: "Nota opcional",
  occurredAt: "Fecha y hora",
  entryTime: "Hora",
  newEntry: "Añadir",
  confirmDelete: "Confirmar",
  addRecord: "Registrar",
  description: "Descripción (opcional)",
  emptyDay: "Sin registros este día",
  emptyMonth: "Sin registros este mes",
  calendarHint: "Pasa el cursor para ver y haz clic para fijar",
  yearHint: "Pasa para ver, clic para fijar, doble clic para abrir",
  monthView: "Mes",
  yearView: "Año",
  thisYear: "Este año",
  yearExpense: "Gasto anual",
  yearIncome: "Ingreso anual",
  viewDetails: "Detalles",
  prevYear: "Año anterior",
  nextYear: "Año siguiente",
  yearLabel: (year) => `${year}`,
  recentRecords: "Registros recientes",
  loadMoreRecords: (shown, total) => `Cargar más (${shown}/${total})`,
  noRecords: "Aún no hay registros",
  noCategoriesHint: "No hay categorías para este tipo. Añade una en Ajustes.",
  collapsedLabel: (amount) => `Gasto de hoy ${amount}`,
  errors: {
    amountEmpty: "Introduce un importe",
    amountInvalid: "Introduce un importe numérico válido",
    amountNonPositive: "El importe debe ser mayor que 0",
    amountTooManyDecimals: "Usa como máximo 2 decimales",
    amountTooLarge: "El importe supera el límite",
    categoryRequired: "Selecciona primero una categoría",
    dateInvalid: "Introduce una fecha y hora válidas",
    categoryEmpty: "El nombre de la categoría no puede estar vacío",
    categoryDuplicate: "Ya existe esa categoría en este tipo",
    conflict: "El registro cambió. Vuelve a abrirlo.",
    saveFailed: "No se pudo guardar. Comprueba el almacenamiento local e inténtalo de nuevo.",
  },
  settings: {
    displayTitle: "Visualización",
    showInCollapsed: "Mostrar el gasto de hoy en la isla contraída",
    showInCollapsedHint: "Oculta el gasto de hoy al desactivarlo; también puedes ordenarlo u ocultarlo en Apariencia",
    statsTitle: "Resumen mensual",
    prevMonth: "Mes anterior",
    nextMonth: "Mes siguiente",
    monthLabel: (year, month) => `${year}-${String(month).padStart(2, "0")}`,
    noMonthRecords: "No hay registros en el mes seleccionado",
    expenseByCategory: "Gastos por categoría",
    incomeByCategory: "Ingresos por categoría",
    categoriesTitle: "Categorías",
    expenseCategories: "Categorías de gasto",
    incomeCategories: "Categorías de ingreso",
    newCategoryPlaceholder: "Nombre de la nueva categoría",
    addCategory: "Añadir",
    rename: "Renombrar",
    save: "Guardar",
    cancel: "Cancelar",
    delete: "Eliminar",
    noCategories: "Sin categorías",
    noCategoriesHint: "Aún no hay categorías. Añade una arriba primero.",
    recordsTitle: "Registros",
    edit: "Editar",
  },
};

export const ja: BookkeepingText = {
  title: "家計簿",
  expense: "支出",
  income: "収入",
  todayExpense: "今日の支出",
  todayIncome: "今日の収入",
  monthExpense: "今月の支出",
  monthIncome: "今月の収入",
  balance: "収支差額",
  amount: "金額",
  amountPlaceholder: "0.00",
  category: "カテゴリ",
  manageCategories: "カテゴリ管理",
  back: "戻る",
  kind: "種別",
  note: "メモ",
  notePlaceholder: "任意のメモ",
  occurredAt: "日時",
  entryTime: "時刻",
  newEntry: "追加",
  confirmDelete: "削除する",
  addRecord: "記録する",
  description: "説明（任意）",
  emptyDay: "この日の記録はありません",
  emptyMonth: "この月の記録はありません",
  calendarHint: "カーソルを合わせて確認、クリックで固定",
  yearHint: "ホバーで確認、クリックで固定、ダブルクリックで開く",
  monthView: "月",
  yearView: "年",
  thisYear: "今年",
  yearExpense: "今年の支出",
  yearIncome: "今年の収入",
  viewDetails: "詳細",
  prevYear: "前年",
  nextYear: "翌年",
  yearLabel: (year) => `${year}年`,
  recentRecords: "最近の記録",
  loadMoreRecords: (shown, total) => `さらに読み込む（${shown}/${total}）`,
  noRecords: "まだ記録がありません",
  noCategoriesHint: "この種別にカテゴリがありません。設定画面で追加してください。",
  collapsedLabel: (amount) => `今日の支出 ${amount}`,
  errors: {
    amountEmpty: "金額を入力してください",
    amountInvalid: "有効な数値の金額を入力してください",
    amountNonPositive: "金額は 0 より大きい値を入力してください",
    amountTooManyDecimals: "小数点以下は 2 桁までです",
    amountTooLarge: "金額が上限を超えています",
    categoryRequired: "カテゴリを選択してください",
    dateInvalid: "有効な日時を入力してください",
    categoryEmpty: "カテゴリ名を入力してください",
    categoryDuplicate: "同じ種別に同名のカテゴリがあります",
    conflict: "記録が変更されました。開き直してください。",
    saveFailed: "保存に失敗しました。ローカルストレージを確認して再試行してください。",
  },
  settings: {
    displayTitle: "表示",
    showInCollapsed: "折りたたみ島に今日の支出を表示",
    showInCollapsedHint: "オフにすると今日の支出を非表示にします。外観でも配置や非表示を設定できます",
    statsTitle: "月次集計",
    prevMonth: "前月",
    nextMonth: "翌月",
    monthLabel: (year, month) => `${year}年${month}月`,
    noMonthRecords: "この月の記録はありません",
    expenseByCategory: "支出カテゴリ別",
    incomeByCategory: "収入カテゴリ別",
    categoriesTitle: "カテゴリ管理",
    expenseCategories: "支出カテゴリ",
    incomeCategories: "収入カテゴリ",
    newCategoryPlaceholder: "新しいカテゴリ名",
    addCategory: "追加",
    rename: "名前変更",
    save: "保存",
    cancel: "キャンセル",
    delete: "削除",
    noCategories: "カテゴリなし",
    noCategoriesHint: "カテゴリがありません。上の欄から追加してください。",
    recordsTitle: "記録管理",
    edit: "編集",
  },
};

export const ko: BookkeepingText = {
  title: "가계부",
  expense: "지출",
  income: "수입",
  todayExpense: "오늘 지출",
  todayIncome: "오늘 수입",
  monthExpense: "이번 달 지출",
  monthIncome: "이번 달 수입",
  balance: "잔액",
  amount: "금액",
  amountPlaceholder: "0.00",
  category: "카테고리",
  manageCategories: "카테고리 관리",
  back: "뒤로",
  kind: "유형",
  note: "메모",
  notePlaceholder: "선택 메모",
  occurredAt: "날짜 및 시간",
  entryTime: "시간",
  newEntry: "추가",
  confirmDelete: "삭제 확인",
  addRecord: "기록하기",
  description: "설명 (선택)",
  emptyDay: "이 날의 기록이 없습니다",
  emptyMonth: "이 달의 기록이 없습니다",
  calendarHint: "마우스를 올려 확인하고 클릭해 고정하세요",
  yearHint: "올려서 보기, 클릭으로 고정, 더블클릭으로 열기",
  monthView: "월",
  yearView: "년",
  thisYear: "올해",
  yearExpense: "올해 지출",
  yearIncome: "올해 수입",
  viewDetails: "상세",
  prevYear: "이전 연도",
  nextYear: "다음 연도",
  yearLabel: (year) => `${year}년`,
  recentRecords: "최근 기록",
  loadMoreRecords: (shown, total) => `더 보기 (${shown}/${total})`,
  noRecords: "아직 기록이 없습니다",
  noCategoriesHint: "이 유형에 카테고리가 없습니다. 설정에서 먼저 추가하세요.",
  collapsedLabel: (amount) => `오늘 지출 ${amount}`,
  errors: {
    amountEmpty: "금액을 입력하세요",
    amountInvalid: "올바른 숫자 금액을 입력하세요",
    amountNonPositive: "금액은 0보다 커야 합니다",
    amountTooManyDecimals: "소수점은 최대 2자리까지 입력할 수 있습니다",
    amountTooLarge: "금액이 한도를 초과했습니다",
    categoryRequired: "카테고리를 먼저 선택하세요",
    dateInvalid: "올바른 날짜와 시간을 입력하세요",
    categoryEmpty: "카테고리 이름을 입력하세요",
    categoryDuplicate: "이 유형에 같은 이름의 카테고리가 이미 있습니다",
    conflict: "기록이 변경되었습니다. 다시 열어 주세요.",
    saveFailed: "저장에 실패했습니다. 로컬 저장소를 확인한 뒤 다시 시도하세요.",
  },
  settings: {
    displayTitle: "표시",
    showInCollapsed: "접힌 아일랜드에 오늘 지출 표시",
    showInCollapsedHint: "끄면 접힌 아일랜드에서 오늘 지출을 숨깁니다. 모양에서도 위치와 숨김을 설정할 수 있습니다",
    statsTitle: "월별 통계",
    prevMonth: "이전 달",
    nextMonth: "다음 달",
    monthLabel: (year, month) => `${year}년 ${month}월`,
    noMonthRecords: "이 달의 기록이 없습니다",
    expenseByCategory: "지출 카테고리별",
    incomeByCategory: "수입 카테고리별",
    categoriesTitle: "카테고리 관리",
    expenseCategories: "지출 카테고리",
    incomeCategories: "수입 카테고리",
    newCategoryPlaceholder: "새 카테고리 이름",
    addCategory: "추가",
    rename: "이름 변경",
    save: "저장",
    cancel: "취소",
    delete: "삭제",
    noCategories: "카테고리 없음",
    noCategoriesHint: "카테고리가 없습니다. 위에서 먼저 추가하세요.",
    recordsTitle: "기록 관리",
    edit: "편집",
  },
};
