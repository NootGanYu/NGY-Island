import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getLocalDateString } from "../../utils/date";
import { createTodoId, loadCurrentTodoDate, loadDailyNote, saveCurrentTodoDate, saveDailyNote } from "./storage";
import type { TodoItem, TodoPageMode } from "./types";
import type { TodoTimer } from "./timer";
import { useTodoArchives } from "./useTodoArchives";
import { useTodoList } from "./useTodoList";
import { useScheduledTodos } from "./useScheduledTodos";
import { useTodoRollover } from "./useTodoRollover";
import { useTodoSaving } from "./useTodoSaving";
import { normalizeReminderAt, reminderAt } from "./scheduledReminder";
import { useAgentTodoSync } from "./useAgentTodoSync";
import { useScheduledReminders } from "./useScheduledReminders";

const DEFAULT_TODO_PAGE: TodoPageMode = "calendar";

type TodosOptions = {
  carryOverIncompleteTodos: boolean;
  todoTimerEnabled?: boolean;
  rotateTodos?: boolean;
  /** Called after a todo becomes the active one shown on the collapsed island. */
  onStartTodo: () => void;
  onTimerExpired?: () => void;
  /** Starting a round may ask for a reminder before its end (todoTimerReminder); called when it is due. */
  timerReminder?: boolean;
  onTimerReminder?: (round: TodoTimer) => void;
  scheduledReminders?: boolean;
  agentSyncEnabled?: boolean;
  onScheduledReminder?: () => void;
  /** Called when a manual save has no directory to write to. */
  onMissingSaveDirectory: () => void;
};

/** The todo notebook: today's list and daily note, archives, markdown saving and the daily rollover. */
export function useTodos({
  carryOverIncompleteTodos,
  todoTimerEnabled = false,
  rotateTodos = false,
  onStartTodo,
  onTimerExpired,
  timerReminder = false,
  onTimerReminder,
  scheduledReminders = false,
  agentSyncEnabled = false,
  onScheduledReminder,
  onMissingSaveDirectory,
}: TodosOptions) {
  const [todoPageMode, setTodoPageMode] = useState<TodoPageMode>(DEFAULT_TODO_PAGE);
  const alertDate = useRef<string | null>(null);
  const showAlert = useCallback(() => {
    alertDate.current = getLocalDateString();
    setTodoPageMode("today");
  }, []);
  const handleTimerExpired = useCallback(() => {
    showAlert();
    onTimerExpired?.();
  }, [onTimerExpired, showAlert]);
  const list = useTodoList(onStartTodo, handleTimerExpired, todoTimerEnabled, rotateTodos, onTimerReminder, timerReminder);
  const timerTodoIds = useMemo(() => list.timers.map((timer) => timer.todoId), [list.timers]);
  const { todos, setTodos, setDraftTodo, activeTodoId, setActiveTodoIds } = list;
  const [reminderTitles, setReminderTitles] = useState<string[]>([]);
  const notifyScheduled = useCallback((titles: string[]) => {
    setReminderTitles(titles);
    showAlert();
    onScheduledReminder?.();
  }, [onScheduledReminder, showAlert]);
  useScheduledReminders(todos, scheduledReminders, setTodos, notifyScheduled);
  useEffect(() => {
    if (reminderTitles.length === 0) return;
    const timer = window.setTimeout(() => setReminderTitles([]), 12_000);
    return () => window.clearTimeout(timer);
  }, [reminderTitles]);
  const [dailyNote, setDailyNote] = useState(loadDailyNote);
  const [currentTodoDate, setCurrentTodoDate] =
    useState<string>(loadCurrentTodoDate);
  const { archives, upsertArchive, updateArchiveNote } = useTodoArchives();
  const { scheduledTodos, setScheduledTodos, scheduleTodo, deleteScheduledTodo } =
    useScheduledTodos(currentTodoDate, setTodos);
  useAgentTodoSync({
    enabled: agentSyncEnabled, date: currentTodoDate, reminders: scheduledReminders,
    todos, scheduled: scheduledTodos, setTodos, setScheduledTodos,
  });
  // Day the next added todo is for; null is the list's own day.
  const [draftDate, setDraftDate] = useState<string | null>(null);
  const draftTodo = list.draftTodo;
  const addListTodo = list.addTodo;

  const addTodo = useCallback((time?: string) => {
    const title = draftTodo.trim();
    const alarm = scheduledReminders ? reminderAt(draftDate ?? currentTodoDate, time) : undefined;

    if (draftDate && draftDate > currentTodoDate && title) {
      scheduleTodo(title, draftDate, alarm);
      setDraftTodo("");
    } else {
      addListTodo(alarm);
    }
    setDraftDate(null);
  }, [addListTodo, currentTodoDate, draftDate, draftTodo, scheduleTodo, scheduledReminders, setDraftTodo]);
  const importMarkdown = useCallback((document: { todos: TodoItem[]; dailyNote: string }) => {
    setTodos(document.todos);
    setDailyNote(document.dailyNote);
  }, [setTodos]);
  const { saveDirectory, saveState, saveTodosToDisk, saveTodayTodos, fileSyncEnabled } =
    useTodoSaving({
      currentTodoDate,
      todos,
      dailyNote,
      upsertArchive,
      onMissingSaveDirectory,
      onImport: importMarkdown,
    });

  const showToday = useCallback(() => {
    setTodoPageMode("today");
    setDraftTodo("");
  }, [setDraftTodo]);

  const showDaily = useCallback(() => {
    setTodoPageMode("daily");
    setDraftTodo("");
  }, [setDraftTodo]);

  const showNoteHistory = useCallback(() => {
    setTodoPageMode("noteHistory");
    setDraftTodo("");
  }, [setDraftTodo]);

  const showUpcoming = useCallback(() => setTodoPageMode("upcoming"), []);
  const showCalendar = useCallback(() => setTodoPageMode("calendar"), []);

  // From the calendar: today's list gets it at the top, a later day schedules it.
  const addTodoForDay = useCallback(
    (title: string, date: string, time?: string) => {
      const trimmed = title.trim();
      if (!trimmed || date < currentTodoDate) return;
      const alarm = scheduledReminders ? reminderAt(date, time) : undefined;
      if (date > currentTodoDate) {
        scheduleTodo(trimmed, date, alarm);
        return;
      }
      setTodos((current) => [{ id: createTodoId(), title: trimmed, completed: false, createdAt: Date.now(), ...normalizeReminderAt(alarm) }, ...current]);
    },
    [currentTodoDate, scheduleTodo, scheduledReminders, setTodos],
  );

  const startDay = useCallback(
    (nextDate: string, carriedTodos: TodoItem[]) => {
      setTodos(carriedTodos);
      setDailyNote("");
      setActiveTodoIds((ids) => ids.filter((id) => list.timers.some((timer) => timer.todoId === id) && carriedTodos.some((todo) => todo.id === id)));
      setCurrentTodoDate(nextDate);
      // On startup an overdue timer can open its actions before yesterday's archive finishes.
      if (alertDate.current !== nextDate) setTodoPageMode(DEFAULT_TODO_PAGE);
    },
    [list.timers, setActiveTodoIds, setTodos],
  );

  useTodoRollover({
    currentTodoDate,
    todos,
    dailyNote,
    carryOverIncompleteTodos,
    timerTodoIds,
    saveDirectory,
    saveTodosToDisk,
    fileSyncEnabled,
    upsertArchive,
    onStartDay: startDay,
  });

  useEffect(() => {
    saveDailyNote(dailyNote);
  }, [dailyNote]);

  useEffect(() => {
    saveCurrentTodoDate(currentTodoDate);
  }, [currentTodoDate]);

  return {
    todos,
    activeTodoId,
    activeTodoIds: list.activeTodoIds,
    timer: list.timer,
    timers: list.timers,
    todoPageMode,
    notebookProps: {
      todos,
      dailyNote,
      draft: list.draftTodo,
      activeTodoId,
      activeTodoIds: list.activeTodoIds,
      timer: list.timer,
      timers: list.timers,
      durations: list.durations,
      onDurationChange: list.chooseDuration,
      todoTimerEnabled,
      timerReminder,
      scheduledReminders,
      reminderTitles,
      currentDate: currentTodoDate,
      pageMode: todoPageMode,
      archives,
      saveState,
      draftDate,
      scheduledTodos,
      onDraftChange: setDraftTodo,
      onDraftDateChange: setDraftDate,
      onAddTodo: addTodo,
      onShowUpcoming: showUpcoming,
      onShowCalendar: showCalendar,
      onAddTodoForDay: addTodoForDay,
      onDeleteScheduledTodo: deleteScheduledTodo,
      onToggleTodo: list.toggleTodo,
      onUpdateTodo: list.updateTodoTitle,
      onStartTodo: list.startTodo,
      onDeleteTodo: list.deleteTodo,
      onReorderTodo: list.moveTodoToIndex,
      onSaveToday: saveTodayTodos,
      onShowDaily: showDaily,
      onShowNoteHistory: showNoteHistory,
      onShowToday: showToday,
      onDailyNoteChange: setDailyNote,
      onUpdateArchivedNote: updateArchiveNote,
    },
  };
}
