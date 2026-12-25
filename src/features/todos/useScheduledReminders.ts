import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { pendingReminders } from "./scheduledReminder";
import type { TodoItem } from "./types";

import { readFiredRounds, writeFiredRounds } from "./storage.ts";

export function reminderRoundKey(todoId: string, remindAt: number): string {
  return `${todoId}@${remindAt}`;
}

export function useScheduledReminders(
  todos: TodoItem[],
  enabled: boolean,
  _setTodos: Dispatch<SetStateAction<TodoItem[]>>,
  notify: (titles: string[]) => void,
) {
  const firedRounds = useRef<Set<string> | null>(null);
  if (!firedRounds.current) firedRounds.current = readFiredRounds();

  useEffect(() => {
    const fired = firedRounds.current!;
    // 仅清理已不存在或已清空时间的旧轮次，绝不清空共享 remindAt
    const activeKeys = new Set(
      todos
        .filter((todo) => todo.remindAt !== undefined)
        .map((todo) => reminderRoundKey(todo.id, todo.remindAt!)),
    );
    let pruned = false;
    for (const key of Array.from(fired)) {
      if (!activeKeys.has(key)) {
        fired.delete(key);
        pruned = true;
      }
    }
    if (pruned) writeFiredRounds(fired);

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
              fired.has(reminderRoundKey(todo.id, todo.remindAt)),
          )
          .map((todo) => todo.id),
      );
      const pending = pendingReminders(todos, firedTodoIds);
      const due = pending.filter((todo) => todo.at <= now);
      if (due.length > 0) {
        due.forEach(({ id, at }) => fired.add(reminderRoundKey(id, at)));
        writeFiredRounds(fired);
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
