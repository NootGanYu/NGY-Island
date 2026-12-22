export type ProjectsStatusText = {
  todo: string;
  inProgress: string;
  verify: string;
  done: string;
};

export type ProjectsText = {
  title: string;
  itemsTitle: string;
  addProject: string;
  createProject: string;
  projectName: string;
  projectNamePlaceholder: string;
  projectDescription: string;
  projectDescriptionPlaceholder: string;
  save: string;
  cancel: string;
  close: string;
  edit: string;
  delete: string;
  confirmDelete: string;
  editProject: string;
  deleteProject: string;
  scrollProjectsLeft: string;
  scrollProjectsRight: string;
  deleteProjectWarning: (name: string) => string;
  addItem: string;
  itemTitle: string;
  itemTitlePlaceholder: string;
  itemNote: string;
  itemNotePlaceholder: string;
  status: string;
  statuses: ProjectsStatusText;
  selectItem: string;
  clearSelection: string;
  deleteSelected: (count: number) => string;
  deleteSelectedWarning: (count: number) => string;
  selectionChanged: string;
  itemDetails: string;
  viewItemDetails: string;
  editItem: string;
  deleteItem: string;
  deleteItemWarning: (title: string) => string;
  filterLabel: string;
  all: string;
  progressLabel: string;
  progress: (completed: number, total: number) => string;
  remaining: (count: number) => string;
  noProjects: string;
  noProjectsHint: string;
  noItems: string;
  noMatchingItems: (status: string) => string;
  noItemsHint: string;
  errors: {
    projectNameEmpty: string;
    itemTitleEmpty: string;
    projectNotFound: string;
    itemNotFound: string;
    conflict: string;
    saveFailed: string;
  };
  settings: {
    projectsTitle: string;
    projectsHint: string;
    dataTitle: string;
    dataHint: string;
    export: string;
    exporting: string;
    exported: string;
    tooLarge: string;
    exportFailed: string;
    import: string;
    importing: string;
    importConfirmTitle: string;
    importSummary: (projects: number, items: number, exportedAt: string) => string;
    importConfirmAction: string;
    importSuccess: string;
    importFailed: string;
    importInvalidJson: string;
    importWrongApp: string;
    importUnsupportedVersion: string;
    importInvalidStructure: string;
    importReadFailed: string;
    dismiss: string;
  };
};

export const zhCN: ProjectsText = {
  title: "项目",
  itemsTitle: "事项",
  addProject: "新增项目",
  createProject: "添加项目",
  projectName: "项目名称",
  projectNamePlaceholder: "输入项目名称",
  projectDescription: "项目描述",
  projectDescriptionPlaceholder: "选填项目描述",
  save: "保存",
  cancel: "取消",
  close: "关闭",
  edit: "编辑",
  delete: "删除",
  confirmDelete: "确认删除",
  editProject: "编辑项目",
  deleteProject: "删除项目",
  scrollProjectsLeft: "向左查看项目",
  scrollProjectsRight: "向右查看项目",
  deleteProjectWarning: (name) => `删除项目「${name}」及其下所有事项？`,
  addItem: "添加事项",
  itemTitle: "事项标题",
  itemTitlePlaceholder: "输入要做的事项",
  itemNote: "备注",
  itemNotePlaceholder: "选填备注",
  status: "状态",
  statuses: { todo: "待办", inProgress: "进行中", verify: "验证", done: "已完成" },
  selectItem: "选择事项",
  clearSelection: "清空选择",
  deleteSelected: (count) => count ? `删除所选的 ${count} 项` : "删除所选事项",
  deleteSelectedWarning: (count) => `删除选中的 ${count} 项？`,
  selectionChanged: "所选事项已变更，本次未删除，请重新选择。",
  itemDetails: "事项详情",
  viewItemDetails: "查看事项详情",
  editItem: "编辑事项",
  deleteItem: "删除事项",
  deleteItemWarning: (title) => `删除事项「${title}」？`,
  filterLabel: "按状态筛选事项",
  all: "全部",
  progressLabel: "进度",
  progress: (completed, total) => `已完成 ${completed} / ${total}`,
  remaining: (count) => `${count} 项未完成`,
  noProjects: "还没有项目",
  noProjectsHint: "新增一个项目，开始管理它的事项。",
  noItems: "该项目还没有事项",
  noMatchingItems: (status) => `暂无「${status}」事项`,
  noItemsHint: "在上方添加第一条事项。",
  errors: {
    projectNameEmpty: "请输入项目名称",
    itemTitleEmpty: "请输入事项标题",
    projectNotFound: "项目不存在",
    itemNotFound: "事项不存在",
    conflict: "数据已在其他窗口更改，请取消后重新编辑",
    saveFailed: "保存失败，请检查本地存储空间后重试",
  },
  settings: {
    projectsTitle: "项目管理",
    projectsHint: "管理全部项目与事项，包括已完成事项；修改会同步到展开岛项目页。",
    dataTitle: "数据",
    dataHint: "导出全部项目与事项为 JSON 文件，或选择导出的 JSON 文件覆盖当前数据。",
    export: "导出 JSON",
    exporting: "正在导出…",
    exported: "已导出全部项目与事项",
    tooLarge: "JSON 文件不能超过 5 MiB，请减少数据量后重试。",
    exportFailed: "导出失败，请重试",
    import: "导入 JSON",
    importing: "正在读取…",
    importConfirmTitle: "确认覆盖现有数据",
    importSummary: (projects, items, exportedAt) => `文件包含 ${projects} 个项目、${items} 条事项（导出于 ${exportedAt}）。导入将覆盖当前全部项目与事项。`,
    importConfirmAction: "确认覆盖",
    importSuccess: "已导入项目数据",
    importFailed: "导入失败，请重试",
    importInvalidJson: "文件不是有效的 JSON",
    importWrongApp: "所选文件不是项目插件导出的数据",
    importUnsupportedVersion: "不支持该导出文件的版本",
    importInvalidStructure: "导出文件结构不完整或包含无效数据",
    importReadFailed: "无法读取所选文件，请重试",
    dismiss: "关闭",
  },
};

export const en: ProjectsText = {
  title: "Projects",
  itemsTitle: "Items",
  addProject: "New project",
  createProject: "Add project",
  projectName: "Project name",
  projectNamePlaceholder: "Project name",
  projectDescription: "Description",
  projectDescriptionPlaceholder: "Optional description",
  save: "Save",
  cancel: "Cancel",
  close: "Close",
  edit: "Edit",
  delete: "Delete",
  confirmDelete: "Confirm delete",
  editProject: "Edit project",
  deleteProject: "Delete project",
  scrollProjectsLeft: "Scroll projects left",
  scrollProjectsRight: "Scroll projects right",
  deleteProjectWarning: (name) => `Delete project "${name}" and all its items?`,
  addItem: "Add item",
  itemTitle: "Item title",
  itemTitlePlaceholder: "What needs to be done?",
  itemNote: "Note",
  itemNotePlaceholder: "Optional note",
  status: "Status",
  statuses: { todo: "To do", inProgress: "In progress", verify: "Verify", done: "Done" },
  selectItem: "Select item",
  clearSelection: "Clear selection",
  deleteSelected: (count) => count ? `Delete selected items (${count})` : "Delete selected items",
  deleteSelectedWarning: (count) => `Delete selected items (${count})?`,
  selectionChanged: "The selection changed. Nothing was deleted. Select items again.",
  itemDetails: "Item details",
  viewItemDetails: "View item details",
  editItem: "Edit item",
  deleteItem: "Delete item",
  deleteItemWarning: (title) => `Delete item "${title}"?`,
  filterLabel: "Filter items by status",
  all: "All",
  progressLabel: "Progress",
  progress: (completed, total) => `${completed} of ${total} done`,
  remaining: (count) => (count === 1 ? "1 item left" : `${count} items left`),
  noProjects: "No projects yet",
  noProjectsHint: "Create a project to start managing its items.",
  noItems: "No items in this project",
  noMatchingItems: (status) => `No items with status “${status}”`,
  noItemsHint: "Add the first item above.",
  errors: {
    projectNameEmpty: "Enter a project name",
    itemTitleEmpty: "Enter an item title",
    projectNotFound: "Project not found",
    itemNotFound: "Item not found",
    conflict: "Data changed in another window. Cancel and edit again.",
    saveFailed: "Could not save. Check local storage and try again.",
  },
  settings: {
    projectsTitle: "Projects",
    projectsHint: "Manage every project and item, including completed items. Changes sync with the island's Projects page.",
    dataTitle: "Data",
    dataHint: "Export all projects and items as a JSON file, or replace the current data with a previously exported JSON file.",
    export: "Export JSON",
    exporting: "Exporting…",
    exported: "Exported all projects and items",
    tooLarge: "The JSON file must be 5 MiB or smaller. Reduce the data and try again.",
    exportFailed: "Export failed. Please try again.",
    import: "Import JSON",
    importing: "Reading…",
    importConfirmTitle: "Replace existing data",
    importSummary: (projects, items, exportedAt) => `The file contains ${projects} projects and ${items} items (exported ${exportedAt}). Importing will replace all current projects and items.`,
    importConfirmAction: "Replace data",
    importSuccess: "Project data imported",
    importFailed: "Import failed. Please try again.",
    importInvalidJson: "The file is not valid JSON",
    importWrongApp: "This file was not exported by the Projects plugin",
    importUnsupportedVersion: "Unsupported export file version",
    importInvalidStructure: "The export file is incomplete or contains invalid data",
    importReadFailed: "Could not read the selected file. Please try again.",
    dismiss: "Close",
  },
};

export const es: ProjectsText = {
  title: "Proyectos",
  itemsTitle: "Tareas",
  addProject: "Nuevo proyecto",
  createProject: "Añadir proyecto",
  projectName: "Nombre del proyecto",
  projectNamePlaceholder: "Nombre del proyecto",
  projectDescription: "Descripción",
  projectDescriptionPlaceholder: "Descripción opcional",
  save: "Guardar",
  cancel: "Cancelar",
  close: "Cerrar",
  edit: "Editar",
  delete: "Eliminar",
  confirmDelete: "Confirmar eliminación",
  editProject: "Editar proyecto",
  deleteProject: "Eliminar proyecto",
  scrollProjectsLeft: "Desplazar proyectos a la izquierda",
  scrollProjectsRight: "Desplazar proyectos a la derecha",
  deleteProjectWarning: (name) => `¿Eliminar el proyecto «${name}» y todas sus tareas?`,
  addItem: "Añadir tarea",
  itemTitle: "Título de la tarea",
  itemTitlePlaceholder: "¿Qué hay que hacer?",
  itemNote: "Nota",
  itemNotePlaceholder: "Nota opcional",
  status: "Estado",
  statuses: { todo: "Por hacer", inProgress: "En curso", verify: "Verificar", done: "Hecho" },
  selectItem: "Seleccionar tarea",
  clearSelection: "Borrar selección",
  deleteSelected: (count) => count ? `Eliminar selección (${count})` : "Eliminar tareas seleccionadas",
  deleteSelectedWarning: (count) => `¿Eliminar la selección (${count})?`,
  selectionChanged: "La selección cambió. No se eliminó nada. Vuelve a seleccionar las tareas.",
  itemDetails: "Detalles de la tarea",
  viewItemDetails: "Ver detalles de la tarea",
  editItem: "Editar tarea",
  deleteItem: "Eliminar tarea",
  deleteItemWarning: (title) => `¿Eliminar la tarea «${title}»?`,
  filterLabel: "Filtrar tareas por estado",
  all: "Todas",
  progressLabel: "Progreso",
  progress: (completed, total) => `${completed} de ${total} hechas`,
  remaining: (count) => (count === 1 ? "1 tarea pendiente" : `${count} tareas pendientes`),
  noProjects: "Aún no hay proyectos",
  noProjectsHint: "Crea un proyecto para empezar a gestionar sus tareas.",
  noItems: "Este proyecto no tiene tareas",
  noMatchingItems: (status) => `No hay tareas con el estado «${status}»`,
  noItemsHint: "Añade la primera tarea arriba.",
  errors: {
    projectNameEmpty: "Introduce un nombre de proyecto",
    itemTitleEmpty: "Introduce un título de tarea",
    projectNotFound: "Proyecto no encontrado",
    itemNotFound: "Tarea no encontrada",
    conflict: "Los datos cambiaron en otra ventana. Cancela y vuelve a editar.",
    saveFailed: "No se pudo guardar. Comprueba el almacenamiento local e inténtalo de nuevo.",
  },
  settings: {
    projectsTitle: "Proyectos",
    projectsHint: "Gestiona todos los proyectos y tareas, incluidas las completadas. Los cambios se sincronizan con la página Proyectos de la isla.",
    dataTitle: "Datos",
    dataHint: "Exporta todos los proyectos y tareas a un archivo JSON o reemplaza los datos actuales con un archivo exportado.",
    export: "Exportar JSON",
    exporting: "Exportando…",
    exported: "Se exportaron todos los proyectos y tareas",
    tooLarge: "El archivo JSON no puede superar los 5 MiB. Reduce los datos e inténtalo de nuevo.",
    exportFailed: "No se pudo exportar. Inténtalo de nuevo.",
    import: "Importar JSON",
    importing: "Leyendo…",
    importConfirmTitle: "Reemplazar los datos actuales",
    importSummary: (projects, items, exportedAt) => `El archivo contiene ${projects} proyectos y ${items} tareas (exportado el ${exportedAt}). Importar reemplazará todos los proyectos y tareas actuales.`,
    importConfirmAction: "Reemplazar datos",
    importSuccess: "Datos de proyectos importados",
    importFailed: "No se pudo importar. Inténtalo de nuevo.",
    importInvalidJson: "El archivo no es un JSON válido",
    importWrongApp: "El archivo no se exportó desde el complemento Proyectos",
    importUnsupportedVersion: "Versión de archivo de exportación no compatible",
    importInvalidStructure: "El archivo de exportación está incompleto o contiene datos no válidos",
    importReadFailed: "No se pudo leer el archivo seleccionado. Inténtalo de nuevo.",
    dismiss: "Cerrar",
  },
};

export const ja: ProjectsText = {
  title: "プロジェクト",
  itemsTitle: "項目",
  addProject: "新しいプロジェクト",
  createProject: "プロジェクトを追加",
  projectName: "プロジェクト名",
  projectNamePlaceholder: "プロジェクト名を入力",
  projectDescription: "説明",
  projectDescriptionPlaceholder: "任意の説明",
  save: "保存",
  cancel: "キャンセル",
  close: "閉じる",
  edit: "編集",
  delete: "削除",
  confirmDelete: "削除を確認",
  editProject: "プロジェクトを編集",
  deleteProject: "プロジェクトを削除",
  scrollProjectsLeft: "プロジェクトを左へスクロール",
  scrollProjectsRight: "プロジェクトを右へスクロール",
  deleteProjectWarning: (name) => `プロジェクト「${name}」とそのすべての項目を削除しますか？`,
  addItem: "項目を追加",
  itemTitle: "項目名",
  itemTitlePlaceholder: "やることを入力",
  itemNote: "メモ",
  itemNotePlaceholder: "任意のメモ",
  status: "状態",
  statuses: { todo: "未着手", inProgress: "進行中", verify: "検証", done: "完了" },
  selectItem: "項目を選択",
  clearSelection: "選択を解除",
  deleteSelected: (count) => count ? `選択した ${count} 件を削除` : "選択した項目を削除",
  deleteSelectedWarning: (count) => `選択した ${count} 件を削除しますか？`,
  selectionChanged: "選択した項目に変更があったため削除しませんでした。選び直してください。",
  itemDetails: "項目の詳細",
  viewItemDetails: "項目の詳細を表示",
  editItem: "項目を編集",
  deleteItem: "項目を削除",
  deleteItemWarning: (title) => `項目「${title}」を削除しますか？`,
  filterLabel: "状態で絞り込む",
  all: "すべて",
  progressLabel: "進捗",
  progress: (completed, total) => `完了 ${completed} / ${total}`,
  remaining: (count) => `未完了 ${count} 件`,
  noProjects: "プロジェクトはまだありません",
  noProjectsHint: "プロジェクトを作成して項目の管理を始めましょう。",
  noItems: "このプロジェクトには項目がありません",
  noMatchingItems: (status) => `「${status}」の項目はありません`,
  noItemsHint: "上に最初の項目を追加してください。",
  errors: {
    projectNameEmpty: "プロジェクト名を入力してください",
    itemTitleEmpty: "項目名を入力してください",
    projectNotFound: "プロジェクトが見つかりません",
    itemNotFound: "項目が見つかりません",
    conflict: "別のウィンドウで変更されました。キャンセルして編集し直してください。",
    saveFailed: "保存に失敗しました。ローカルストレージを確認して再試行してください。",
  },
  settings: {
    projectsTitle: "プロジェクト管理",
    projectsHint: "完了した項目を含むすべてのプロジェクトと項目を管理します。変更は展開アイランドのプロジェクトページと同期されます。",
    dataTitle: "データ",
    dataHint: "すべてのプロジェクトと項目を JSON ファイルに書き出すか、書き出した JSON ファイルで現在のデータを上書きします。",
    export: "JSON を書き出す",
    exporting: "書き出しています…",
    exported: "すべてのプロジェクトと項目を書き出しました",
    tooLarge: "JSON ファイルは 5 MiB 以下にしてください。データを減らしてもう一度お試しください。",
    exportFailed: "書き出しに失敗しました。再試行してください。",
    import: "JSON を読み込む",
    importing: "読み込んでいます…",
    importConfirmTitle: "現在のデータを上書き",
    importSummary: (projects, items, exportedAt) => `ファイルには ${projects} 件のプロジェクトと ${items} 件の項目が含まれています（${exportedAt} に書き出し）。読み込むと現在のすべてのプロジェクトと項目が置き換えられます。`,
    importConfirmAction: "上書きする",
    importSuccess: "プロジェクトデータを読み込みました",
    importFailed: "読み込みに失敗しました。再試行してください。",
    importInvalidJson: "ファイルが有効な JSON ではありません",
    importWrongApp: "このファイルはプロジェクトプラグインから書き出されたものではありません",
    importUnsupportedVersion: "サポートされていない書き出しファイルのバージョンです",
    importInvalidStructure: "書き出しファイルが不完全か、無効なデータが含まれています",
    importReadFailed: "選択したファイルを読み込めませんでした。再試行してください。",
    dismiss: "閉じる",
  },
};

export const ko: ProjectsText = {
  title: "프로젝트",
  itemsTitle: "항목",
  addProject: "새 프로젝트",
  createProject: "프로젝트 추가",
  projectName: "프로젝트 이름",
  projectNamePlaceholder: "프로젝트 이름 입력",
  projectDescription: "설명",
  projectDescriptionPlaceholder: "선택 설명",
  save: "저장",
  cancel: "취소",
  close: "닫기",
  edit: "편집",
  delete: "삭제",
  confirmDelete: "삭제 확인",
  editProject: "프로젝트 편집",
  deleteProject: "프로젝트 삭제",
  scrollProjectsLeft: "프로젝트 왼쪽으로 스크롤",
  scrollProjectsRight: "프로젝트 오른쪽으로 스크롤",
  deleteProjectWarning: (name) => `프로젝트 "${name}"과 모든 항목을 삭제할까요?`,
  addItem: "항목 추가",
  itemTitle: "항목 제목",
  itemTitlePlaceholder: "할 일을 입력하세요",
  itemNote: "메모",
  itemNotePlaceholder: "선택 메모",
  status: "상태",
  statuses: { todo: "할 일", inProgress: "진행 중", verify: "검증", done: "완료" },
  selectItem: "항목 선택",
  clearSelection: "선택 해제",
  deleteSelected: (count) => count ? `선택한 항목 ${count}개 삭제` : "선택한 항목 삭제",
  deleteSelectedWarning: (count) => `선택한 항목 ${count}개를 삭제할까요?`,
  selectionChanged: "선택한 항목이 변경되어 삭제하지 않았습니다. 다시 선택해 주세요.",
  itemDetails: "항목 세부 정보",
  viewItemDetails: "항목 세부 정보 보기",
  editItem: "항목 편집",
  deleteItem: "항목 삭제",
  deleteItemWarning: (title) => `항목 "${title}"을 삭제할까요?`,
  filterLabel: "상태별 항목 필터",
  all: "전체",
  progressLabel: "진행률",
  progress: (completed, total) => `완료 ${completed} / ${total}`,
  remaining: (count) => `미완료 ${count}개`,
  noProjects: "아직 프로젝트가 없습니다",
  noProjectsHint: "프로젝트를 만들어 항목 관리를 시작하세요.",
  noItems: "이 프로젝트에는 항목이 없습니다",
  noMatchingItems: (status) => `‘${status}’ 상태의 항목이 없습니다`,
  noItemsHint: "위에서 첫 항목을 추가하세요.",
  errors: {
    projectNameEmpty: "프로젝트 이름을 입력하세요",
    itemTitleEmpty: "항목 제목을 입력하세요",
    projectNotFound: "프로젝트를 찾을 수 없습니다",
    itemNotFound: "항목을 찾을 수 없습니다",
    conflict: "다른 창에서 변경되었습니다. 취소 후 다시 편집하세요.",
    saveFailed: "저장에 실패했습니다. 로컬 저장소를 확인한 뒤 다시 시도하세요.",
  },
  settings: {
    projectsTitle: "프로젝트 관리",
    projectsHint: "완료된 항목을 포함한 모든 프로젝트와 항목을 관리합니다. 변경 사항은 펼친 아일랜드의 프로젝트 페이지와 동기화됩니다.",
    dataTitle: "데이터",
    dataHint: "모든 프로젝트와 항목을 JSON 파일로 내보내거나 내보낸 JSON 파일로 현재 데이터를 덮어씁니다.",
    export: "JSON 내보내기",
    exporting: "내보내는 중…",
    exported: "모든 프로젝트와 항목을 내보냈습니다",
    tooLarge: "JSON 파일은 5 MiB 이하여야 합니다. 데이터 크기를 줄이고 다시 시도하세요.",
    exportFailed: "내보내기에 실패했습니다. 다시 시도하세요.",
    import: "JSON 가져오기",
    importing: "읽는 중…",
    importConfirmTitle: "현재 데이터 덮어쓰기",
    importSummary: (projects, items, exportedAt) => `파일에는 프로젝트 ${projects}개와 항목 ${items}개가 있습니다(${exportedAt} 내보내기). 가져오면 현재의 모든 프로젝트와 항목이 대체됩니다.`,
    importConfirmAction: "덮어쓰기",
    importSuccess: "프로젝트 데이터를 가져왔습니다",
    importFailed: "가져오기에 실패했습니다. 다시 시도하세요.",
    importInvalidJson: "파일이 올바른 JSON이 아닙니다",
    importWrongApp: "프로젝트 플러그인에서 내보낸 파일이 아닙니다",
    importUnsupportedVersion: "지원하지 않는 내보내기 파일 버전입니다",
    importInvalidStructure: "내보내기 파일이 불완전하거나 잘못된 데이터가 있습니다",
    importReadFailed: "선택한 파일을 읽을 수 없습니다. 다시 시도하세요.",
    dismiss: "닫기",
  },
};
