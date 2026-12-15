import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { getLocalDateString } from "../../utils/date";
import { getAgentTodoRevision, syncAgentTodos } from "./api";
import { fromSnapshot, readRows, snapshot, type Notebook } from "./agentSnapshot";
import { loadAgentBaseline, saveAgentBaseline } from "./storage";
import type { ScheduledTodo, TodoItem } from "./types";

type Options = Notebook & {
  enabled: boolean;
  reminders: boolean;
  setTodos: Dispatch<SetStateAction<TodoItem[]>>;
  setScheduledTodos: Dispatch<SetStateAction<ScheduledTodo[]>>;
};

export function useAgentTodoSync(options: Options) {
  const latest = useRef(options);
  const wake = useRef<() => void>(() => {});
  const awaitingSave = useRef<ReturnType<typeof snapshot> | null>(null);
  const { enabled, date, todos, scheduled, reminders } = options;
  useLayoutEffect(() => { latest.current = options; });
  // Both lists persist in their own effects. A crash before the render must not
  // make a newly arrived task look like a local deletion on the next startup.
  useEffect(() => {
    if (awaitingSave.current) {
      saveAgentBaseline(awaitingSave.current);
      awaitingSave.current = null;
    }
  }, [todos, scheduled]);
  useEffect(() => {
    if (!enabled || !isTauri()) return;
    let disposed = false;
    let pending = false;
    let timer: number;
    let knownRevision: string | undefined;
    let accepted: (Notebook & { reminders: boolean }) | undefined;
    let failures = 0;
    let baseline = loadAgentBaseline();

    async function sync() {
      if (disposed || pending) return;
      pending = true;
      let interval = 1800;
      try {
        const revision = await getAgentTodoRevision();
        if (disposed) return;
        if (typeof revision !== "string") {
          // No installed bridge. A later installation can attach without a restart.
          interval = 60_000;
          knownRevision = undefined;
          return;
        }
        const state = latest.current;
        if (knownRevision === revision && accepted?.todos === state.todos && accepted.scheduled === state.scheduled
          && accepted.date === state.date && accepted.reminders === state.reminders) return;
        if (state.date !== getLocalDateString() || state.scheduled.some(item => item.date <= state.date)) return;
        const local = snapshot(state);
        const result = await syncAgentTodos({ date: state.date, reminders: state.reminders, local, base: baseline });
        if (disposed) return;
        const remote = readRows(JSON.parse(result));
        const current = latest.current;
        if (state.date !== current.date || state.todos !== current.todos || state.scheduled !== current.scheduled) {
          // A keystroke, a rollover or another import won the race. Reconcile again
          // from what the worker actually received, preserving the new local changes.
          baseline = local;
          accepted = undefined;
          interval = 100;
          return;
        }
        const next = fromSnapshot(remote, current);
        baseline = snapshot(next);
        knownRevision = revision;
        failures = 0;
        if (JSON.stringify(local) !== JSON.stringify(baseline)) {
          accepted = { ...next, reminders: state.reminders };
          awaitingSave.current = baseline;
          current.setTodos(next.todos);
          current.setScheduledTodos(next.scheduled);
        } else {
          accepted = state;
          saveAgentBaseline(baseline);
        }
        if (current.reminders !== state.reminders) interval = 100;
      } catch (error) {
        if (!disposed && !failures) console.error("Could not sync agent todos", error);
        failures = Math.min(5, failures + 1);
        interval = 1000 * 2 ** failures;
      } finally {
        pending = false;
        if (!disposed) timer = window.setTimeout(sync, interval);
      }
    }

    const request = () => {
      if (disposed || pending) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 160);
    };
    wake.current = request;
    request();
    window.addEventListener("focus", request);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", request);
    };
  }, [enabled]);

  useEffect(() => { wake.current(); }, [date, todos, scheduled, reminders]);
}
