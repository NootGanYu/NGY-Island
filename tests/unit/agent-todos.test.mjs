import test from "node:test";
import assert from "node:assert/strict";
import { fromSnapshot, readRows, snapshot } from "../../src/features/todos/agentSnapshot.ts";

const date = "2026-12-15";
const update = { id: "update", title: "Update", kind: "update", createdAt: 1, completed: false };
const first = { id: "first", title: "同名任务", createdAt: 2, completed: true };
const second = { ...first, id: "second", completed: false, remindAt: 1797282000000 };
const later = { id: "later", title: "Tomorrow", createdAt: 4, date: "2026-12-16", remindAt: 1797382800000 };
const notebook = { date, todos: [update, second, first], scheduled: [later] };

test("notebook snapshots omit updates and keep duplicate titles, manual order, status and reminders", () => {
  const rows = JSON.parse(JSON.stringify(snapshot(notebook)));
  assert.deepEqual(readRows(rows), [
    { ...second, date }, { ...first, date }, { ...later, completed: false },
  ]);
  const restored = fromSnapshot(rows, notebook);
  assert.equal(restored.todos[0], update);
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), notebook);
});

test("agent schedule changes move items across lists and preserve the update row", () => {
  const rows = [
    { ...first, date: "2026-12-18", completed: false },
    { ...second, date: "2026-12-17" },
    { ...later, date, completed: false },
  ];
  const restored = fromSnapshot(readRows(rows), notebook);
  assert.deepEqual(restored.todos.map(row => row.id), ["update", "later"]);
  assert.deepEqual(restored.scheduled.map(row => row.id), ["second", "first"]);
  assert.equal(restored.todos[1].remindAt, later.remindAt);
  assert.equal(restored.scheduled[0].remindAt, second.remindAt);
});

test("invalid snapshots are rejected in full before replacing local rows", () => {
  const valid = { ...first, date };
  for (const bad of [null, {}, [valid, valid], [{ ...valid, date: "2026-02-29" }],
    [{ ...valid, title: " " }], [{ ...valid, remindAt: "9:00" }], [{ ...valid, completed: 1 }]]) {
    assert.throws(() => readRows(bad));
  }
});
