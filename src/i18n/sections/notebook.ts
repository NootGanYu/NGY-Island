import { en as calendarMarksEn, zhCN as calendarMarksZh, type CalendarMarksText } from "./calendarMarks.ts";

export type NotebookText = {
  calendarMarks: CalendarMarksText;
  sectionLabel: string;
  backToToday: string;
  saveTodayMarkdown: string;
  reviewSaved: string;
  tasksTab: string;
  dailyTab: string;
  openDailyNote: string;
  backToTasks: string;
  progress: string;
  addTaskFor: (date: string) => string;
  addTaskHint: string;
  dailyPlaceholder: string;
  dailyNoteLabel: string;
  pickDate: string;
  clearDate: string;
  dateToday: string;
  dateTomorrow: string;
  phoneStatus: {
    scheduled: string;
    pending_sync: string;
    reschedule_pending: string;
    cancel_pending: string;
    restricted: string;
    disconnected: string;
    cancelled: string;
    fired: string;
    missed: string;
    saved: string;
    saving: string;
    confirmed: string;
    ok: string;
    unknown: string;
    local_switch_off: string;
    notification_permission_denied: string;
    channel_disabled: string;
    exact_alarm_denied: string;
    schedule_failed: string;
  };
  reminderTime: string;
  reminderDue: (titles: string) => string;
  upcomingTab: string;
  showUpcoming: (count: number) => string;
  scheduledCount: (count: number) => string;
  noScheduled: string;
  deleteScheduled: (title: string) => string;
  deleteArchived: (title: string) => string;
  dayToday: string;
  dayYesterday: string;
  dayTomorrow: string;
  /** A day as a short heading: 11月9日 周一 / Mon, Nov 9. */
  formatDay: (date: Date) => string;
  moveToToday: string;
  addTodo: string;
  doneOf: (done: number, total: number) => string;
  restoreTodo: (title: string) => string;
  alreadyToday: string;
  calendarTab: string;
  previousMonth: string;
  nextMonth: string;
  calendarGoToToday: string;
  dayTodos: (date: string, count: number) => string;
  noTodosOnDay: string;
  noteHistory: string;
  openNoteHistory: string;
  backToDailyNote: string;
  noNoteHistory: string;
  dayNoteLabel: string;
  copyNote: string;
  copiedNote: string;
  editNote: string;
  doneEditingNote: string;
};

const zhTaskCount = (count: number) => `${count} 项待办`;
const enTaskCount = (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`;

export const zhCN: NotebookText = {
  calendarMarks: calendarMarksZh,
  sectionLabel: "任务清单",
  backToToday: "回到今天的待办",
  saveTodayMarkdown: "把今天的待办保存为 Markdown",
  reviewSaved: "查看保存过的待办",
  tasksTab: "待办",
  dailyTab: "笔记",
  openDailyNote: "打开今日笔记",
  backToTasks: "回到待办",
  progress: "待办进度",
  addTaskFor: (date) => `添加 ${date} 的待办`,
  addTaskHint: "添加待办，按 Enter 保存",
  dailyPlaceholder: "写下今天的笔记…",
  dailyNoteLabel: "今日笔记",
  pickDate: "选择日期",
  clearDate: "清除日期",
  dateToday: "今天",
  dateTomorrow: "明天",
  phoneStatus: {
    scheduled: "手机已安排",
    pending_sync: "待手机同步",
    reschedule_pending: "改期待确认，旧计划可能仍响",
    cancel_pending: "取消待确认，旧计划可能仍响",
    restricted: "手机提醒受限",
    disconnected: "未连接手机",
    cancelled: "手机已取消",
    fired: "手机已通知",
    missed: "已逾期",
    saved: "云端已保存",
    saving: "待云端保存",
    confirmed: "最近确认",
    ok: "权限正常",
    unknown: "权限待确认",
    local_switch_off: "本机提醒关闭",
    notification_permission_denied: "通知权限未授权",
    channel_disabled: "通知渠道关闭",
    exact_alarm_denied: "精确闹钟未授权",
    schedule_failed: "系统调度失败",
  },
  reminderTime: "提醒时间（可选）",
  reminderDue: (titles) => `待办提醒：${titles}`,
  upcomingTab: "已安排",
  showUpcoming: (count) => `查看 ${count} 项已安排的待办`,
  scheduledCount: (count) => `${count} 项已安排`,
  noScheduled: "以后还没有安排",
  deleteScheduled: (title) => `删除已安排的待办：${title}`,
  deleteArchived: (title) => `删除历史待办：${title}`,
  dayToday: "今天",
  dayYesterday: "昨天",
  dayTomorrow: "明天",
  formatDay: (date) => `${date.getMonth() + 1}月${date.getDate()}日 ${"周日周一周二周三周四周五周六".slice(date.getDay() * 2, date.getDay() * 2 + 2)}`,
  moveToToday: "移到今天",
  addTodo: "添加待办",
  doneOf: (done, total) => `${done}/${total} 已完成`,
  restoreTodo: (title) => `把“${title}”加到今天`,
  alreadyToday: "已在今天的列表里",
  calendarTab: "日历",
  previousMonth: "上个月",
  nextMonth: "下个月",
  calendarGoToToday: "回到今天",
  dayTodos: (date, count) => (count > 0 ? `${date}，${zhTaskCount(count)}` : date),
  noTodosOnDay: "这天没有待办",
  noteHistory: "笔记历史",
  openNoteHistory: "查看笔记历史",
  backToDailyNote: "今日笔记",
  noNoteHistory: "还没有历史笔记",
  dayNoteLabel: "当日笔记",
  copyNote: "复制笔记",
  copiedNote: "已复制",
  editNote: "编辑笔记",
  doneEditingNote: "完成编辑",
};

export const en: NotebookText = {
  calendarMarks: calendarMarksEn,
  sectionLabel: "Tasks",
  backToToday: "Back to today's todo list",
  saveTodayMarkdown: "Save today's todo list as markdown",
  reviewSaved: "Review saved todo lists",
  tasksTab: "Tasks",
  dailyTab: "Notes",
  openDailyNote: "Open daily note",
  backToTasks: "Back to tasks",
  progress: "Task progress",
  addTaskFor: (date) => `Add a task for ${date}`,
  addTaskHint: "Add a task, press Enter to save",
  dailyPlaceholder: "Write today's notes...",
  dailyNoteLabel: "Daily note",
  pickDate: "Pick a date",
  clearDate: "Clear date",
  dateToday: "Today",
  dateTomorrow: "Tomorrow",
  phoneStatus: {
    scheduled: "Phone scheduled",
    pending_sync: "Waiting for phone",
    reschedule_pending: "Rescheduling, old alarm may ring",
    cancel_pending: "Cancelling, old alarm may ring",
    restricted: "Phone restricted",
    disconnected: "No phone connected",
    cancelled: "Cancelled on phone",
    fired: "Notified",
    missed: "Overdue",
    saved: "Saved to cloud",
    saving: "Pending upload",
    confirmed: "Last confirmed",
    ok: "Permissions granted",
    unknown: "Permissions unconfirmed",
    local_switch_off: "Local reminders off",
    notification_permission_denied: "Notifications denied",
    channel_disabled: "Channel disabled",
    exact_alarm_denied: "Exact alarms denied",
    schedule_failed: "Scheduling failed",
  },
  reminderTime: "Reminder time (optional)",
  reminderDue: (titles) => `Task reminder: ${titles}`,
  upcomingTab: "Upcoming",
  showUpcoming: (count) => `Show ${count} scheduled ${count === 1 ? "task" : "tasks"}`,
  scheduledCount: (count) => `${count} scheduled`,
  noScheduled: "Nothing scheduled for later",
  deleteScheduled: (title) => `Delete scheduled task: ${title}`,
  deleteArchived: (title) => `Delete past task: ${title}`,
  dayToday: "Today",
  dayYesterday: "Yesterday",
  dayTomorrow: "Tomorrow",
  formatDay: (date) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(date),
  moveToToday: "Move to today",
  addTodo: "Add todo",
  doneOf: (done, total) => `${done}/${total} done`,
  restoreTodo: (title) => `Add "${title}" to today`,
  alreadyToday: "Already on today's list",
  calendarTab: "Calendar",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  calendarGoToToday: "Back to today",
  dayTodos: (date, count) => (count > 0 ? `${date}, ${enTaskCount(count)}` : date),
  noTodosOnDay: "No tasks on this day",
  noteHistory: "History",
  openNoteHistory: "View note history",
  backToDailyNote: "Today's note",
  noNoteHistory: "No past notes yet",
  dayNoteLabel: "Daily note",
  copyNote: "Copy note",
  copiedNote: "Copied",
  editNote: "Edit note",
  doneEditingNote: "Done editing",
};
