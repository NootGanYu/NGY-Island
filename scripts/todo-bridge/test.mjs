import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("GoldTodo and the island share a notebook without touching the installed user profile", t => {
  const target = resolve(dirname(fileURLToPath(import.meta.url)), "../../src-tauri/target");
  const source = join(target, "todo-tools/runtime");
  const dir = mkdtempSync(join(target, "todo-test-"));
  t.after(() => {
    if (dirname(realpathSync(dir)) === realpathSync(target)) rmSync(dir, { recursive: true });
  });
  for (const name of ["ngy-todo.cjs", "node_modules"]) {
    cpSync(join(source, name), join(dir, name), { recursive: true });
  }
  const run = (args, input) => JSON.parse(execFileSync(join(source, "node.exe"),
    [join(dir, "ngy-todo.cjs"), ...args], { input, stdio: "pipe", encoding: "utf8", windowsHide: true }));
  const cli = (...args) => run(["--json", ...args]);
  const { today: date, island } = cli("context");
  assert.equal(island, null);
  const sync = (local, base = []) => run(["--island-sync"], JSON.stringify({ date, local, base, reminders: true }));
  const add = ["add", "验证提醒", "--project", "demo", "--idempotency-key", "test"];
  const task = cli(...add).task;
  assert.equal(task.scheduledDate, date);
  assert.equal(cli(...add).task.id, task.id);
  assert.throws(() => cli(...add, "--date", "tomorrow"));
  const revision = readFileSync(join(dir, "revision"), "utf8");
  const later = cli("add", "明天开会", "--date", "tomorrow", "--remind", "tomorrow 09:00").task;
  assert.notEqual(readFileSync(join(dir, "revision"), "utf8"), revision);
  const manual = { id: "a", title: "验证提醒", date, createdAt: Date.now(), completed: false };
  const initial = [manual, { ...manual, id: "b", completed: true }, { ...manual, id: "c", title: "x".repeat(501) }];
  const rows = sync(initial);
  assert.equal(cli("context").island.reminders, true);
  assert.equal(rows.length, 5);
  assert.deepEqual(sync(initial), rows);
  assert.equal(rows.find(row => row.id === later.id).remindAt, Date.parse(later.reminderAt));
  assert.equal(rows.find(row => row.id === later.id).date, later.scheduledDate);
  assert.equal(cli("list", "--all").tasks.length, 4);
  cli("edit", task.id, "--title", "已改名", "--expect", "1");
  assert.throws(() => cli("done", task.id, "--expect", "1"));
  const merged = sync(rows.map(row => row.id === task.id ? { ...row, completed: true } : row), rows);
  const changed = cli("list", "--status", "done", "--query", "已改名").tasks[0];
  assert.equal(changed.id, task.id);
  assert.equal(changed.project, "demo");
  assert.equal(merged.find(row => row.id === task.id).title, "已改名");
  cli("reopen", task.id);
  const reopened = sync(merged, merged);
  assert.equal(reopened.find(row => row.id === task.id).completed, false);
  const removed = sync(reopened.filter(row => row.id !== task.id), reopened);
  assert.equal(cli("list", "--status", "cancelled").tasks[0].id, task.id);
  cli("reopen", task.id);
  const restored = sync(removed, removed);
  assert.ok(restored.some(row => row.id === task.id));
  cli("edit", later.id, "--date", "today", "--clear-remind");
  cli("done", task.id);
  const result = sync(restored, restored);
  assert.equal(result.find(row => row.id === later.id).date, date);
  assert.equal(result.find(row => row.id === later.id).remindAt, undefined);
  assert.equal(result.find(row => row.id === task.id).completed, true);
});
