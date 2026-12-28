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
import { mergeCarriedWithFuture } from "../todo-sync/applySnapshot.ts";
import { loadSyncFutureDays, saveSyncFutureDays } from "../todo-sync/storage.ts";
import type { FutureDays } from "../todo-sync/types.ts";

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
  const { archives, setArchives, upsertArchive, updateArchiveNote, deleteArchivedTodo } = useTodoArchives();
  const { scheduledTodos, setScheduledTodos, scheduleTodo, deleteScheduledTodo } =
    useScheduledTodos(currentTodoDate, setTodos);
  const [futureDays, setFutureDays] = useState<FutureDays>(loadSyncFutureDays);
  useEffect(() => {
    saveSyncFutureDays(futureDays);
  }, [futureDays]);
  useAgentTodoSync({
    enabled: agentSyncEnabled, date: currentTodoDate, reminders: scheduledReminders,
    todos, scheduled: scheduledTodos, setTodos, setScheduledTodos,
  });
  // Day the next added todo is for; null is the list's own day.
  const [draftDate, setDraftDate] = useState<string | null>(null);
  const draftTodo = list.draftTodo;
  const addListTodo = list.addTodo;
  // External writers (Markdown import and cloud sync) share one serial queue.
  const externalWriteQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const enqueueExternalWrite = useCallback(<T>(task: () => T | Promise<T>): Promise<T> => {
    const run = externalWriteQueueRef.current.then(task);
    externalWriteQueueRef.current = run.then(() => undefined, () => undefined);
    return run;
  }, []);

  const editReminder = useCallback((id: string, time: string, scheduledDate?: string) => {
    if (scheduledDate) {
      setScheduledTodos(items => items.map(item => item.id === id && item.date === scheduledDate
        ? { ...item, remindAt: reminderAt(item.date, time) } : item));
    } else {
      setTodos(items => items.map(item => item.id === id && !item.completed && !item.kind
        ? { ...item, remindAt: reminderAt(currentTodoDate, time) } : item));
    }
  }, [currentTodoDate, setScheduledTodos, setTodos]);

  const addTodo = useCallback((time?: string) => {
    const title = draftTodo.trim();
    const alarm = reminderAt(draftDate ?? currentTodoDate, time);

    if (draftDate && draftDate > currentTodoDate && title) {
      scheduleTodo(title, draftDate, alarm);
      setDraftTodo("");
    } else {
      addListTodo(alarm);
    }
    setDraftDate(null);
  }, [addListTodo, currentTodoDate, draftDate, draftTodo, scheduleTodo, setDraftTodo]);
  const importMarkdown = useCallback((document: { todos: TodoItem[]; dailyNote: string }) => {
    void enqueueExternalWrite(() => {
      setTodos(document.todos);
      setDailyNote(document.dailyNote);
    });
  }, [enqueueExternalWrite, setTodos]);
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
      const alarm = reminderAt(date, time);
      if (date > currentTodoDate) {
        scheduleTodo(trimmed, date, alarm);
        return;
      }
      setTodos((current) => [{ id: createTodoId(), title: trimmed, completed: false, createdAt: Date.now(), ...normalizeReminderAt(alarm) }, ...current]);
    },
    [currentTodoDate, scheduleTodo, setTodos],
  );

  const startDay = useCallback(
    (nextDate: string, carriedTodos: TodoItem[]) => {
      const future = futureDays[nextDate];
      const mergedDay = mergeCarriedWithFuture(carriedTodos, future);
      setTodos(mergedDay.todos);
      setDailyNote(mergedDay.dailyNote);
      if (future) {
        setFutureDays((current) => {
          if (!(nextDate in current)) return current;
          const next = { ...current };
          delete next[nextDate];
          return next;
        });
      }
      setActiveTodoIds((ids) => ids.filter((id) => list.timers.some((timer) => timer.todoId === id) && mergedDay.todos.some((todo) => todo.id === id)));
      setCurrentTodoDate(nextDate);
      // On startup an overdue timer can open its actions before yesterday's archive finishes.
      if (alertDate.current !== nextDate) setTodoPageMode(DEFAULT_TODO_PAGE);
    },
    [futureDays, list.timers, setActiveTodoIds, setTodos],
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

  const syncSource = {
    currentDate: currentTodoDate,
    todos,
    dailyNote,
    archives,
    futureDays,
    scheduledTodos,
    setTodos,
    setDailyNote,
    setArchives,
    setScheduledTodos,
    setFutureDays,
    enqueueExternalWrite,
  };

  return {
    syncSource,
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
      onDeleteArchivedTodo: deleteArchivedTodo,
      onToggleTodo: list.toggleTodo,
      onUpdateTodo: list.updateTodoTitle,
      onEditReminder: editReminder,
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
