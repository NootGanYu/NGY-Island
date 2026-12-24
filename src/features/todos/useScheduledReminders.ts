import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { pendingReminders } from "./scheduledReminder";
import type { TodoItem } from "./types";

const FIRED_STORAGE_KEY = "ngy-island-desktop-fired-reminders";
const MAX_FIRED_ENTRIES = 500;

function readFiredRounds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeFiredRounds(rounds: ReadonlySet<string>) {
  try {
    const entries = Array.from(rounds).slice(-MAX_FIRED_ENTRIES);
    window.localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // 忽略本机存储配额异常，至少保留内存去重
  }
}

export function reminderRoundKey(todoId: string, remindAt: number): string {
  return `${todoId}@${remindAt}`;
}

export function useScheduledReminders(
  todos: TodoItem[],
  enabled: boolean,
  _setTodos: Dispatch<SetStateAction<TodoItem[]>>,
  notify: (titles: string[]) => void,
) {
  const firedRounds = useRef<Set<string>>(readFiredRounds());

  useEffect(() => {
    // 仅清理已不存在或已清空时间的旧轮次，绝不清空共享 remindAt
    const activeKeys = new Set(
      todos
        .filter((todo) => todo.remindAt !== undefined)
        .map((todo) => reminderRoundKey(todo.id, todo.remindAt!)),
    );
    let pruned = false;
    for (const key of Array.from(firedRounds.current)) {
      if (!activeKeys.has(key)) {
        firedRounds.current.delete(key);
        pruned = true;
      }
    }
    if (pruned) writeFiredRounds(firedRounds.current);

    if (!enabled || !todos.some((todo) => todo.remindAt !== undefined && !todo.completed)) return;
    let timer: number | undefined;
    const check = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      const firedTodoIds = new Set(
        todos
          .filter(
            (todo) =>
              todo.remindAt !== undefined &&
              firedRounds.current.has(reminderRoundKey(todo.id, todo.remindAt)),
          )
          .map((todo) => todo.id),
      );
      const pending = pendingReminders(todos, firedTodoIds);
      const due = pending.filter((todo) => todo.at <= now);
      if (due.length > 0) {
        due.forEach(({ id, at }) => firedRounds.current.add(reminderRoundKey(id, at)));
        writeFiredRounds(firedRounds.current);
        notify(due.map(({ title }) => title));
      }
      const next = pending.reduce((earliest, { at }) => (at > now ? Math.min(earliest, at) : earliest), Infinity);
      if (Number.isFinite(next)) {
        // A suspended PC or a clock change can make the browser's timer run late.
        timer = window.setTimeout(check, Math.min(60_000, next - now));
      }
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, notify, todos]);
}
