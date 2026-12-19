import assert from "node:assert/strict";
import test from "node:test";
import { deleteSelectedItems } from "../../src/features/projects/model.ts";

function fixture() {
  const items = ["a", "b", "c", "other"].map((id) => ({
    id, projectId: id === "other" ? "B" : "A", title: id, note: "",
    status: id === "c" ? "done" : "todo", previousStatus: id === "c" ? "todo" : null,
    createdAt: 1, updatedAt: 2, completedAt: id === "c" ? 2 : null,
  }));
  return {
    projects: ["A", "B"].map((id) => ({ id, name: id, description: "", createdAt: 0, updatedAt: 0 })),
    selectedProjectId: "A", items,
  };
}

test("bulk deletion preserves unselected records, including concurrent edits", () => {
  const state = fixture();
  const [a, b, c, other] = state.items;
  const selected = structuredClone([a, c]);
  b.note = "saved in another window";
  const result = deleteSelectedItems(state, "A", selected);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state, { ...state, items: [b, other] });
  assert.deepEqual(state.items, [a, b, c, other]);
});

test("mixed projects, duplicates, stale and missing items abort the entire batch", () => {
  const state = fixture();
  const [a, b, , other] = state.items;
  const original = structuredClone(state);
  for (const selection of [[], [a, a], [a, other], [a, { ...b, title: "stale" }], [a, { ...b, status: "verify" }]]) {
    assert.deepEqual(deleteSelectedItems(state, "A", selection), { ok: false, error: "conflict" });
  }
  assert.deepEqual(deleteSelectedItems(state, "A", [a, { ...b, id: "gone" }]), { ok: false, error: "itemNotFound" });
  assert.deepEqual(state, original);
});
