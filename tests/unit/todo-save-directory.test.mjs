import assert from "node:assert/strict";
import test from "node:test";
import { isValidTodoSaveDirectory } from "../../src/features/todos/saveDirectory.ts";

test("todo save folder accepts absolute paths and rejects relative or parent-traversing paths", () => {
  assert.equal(isValidTodoSaveDirectory(""), true, "empty clears the folder");
  assert.equal(isValidTodoSaveDirectory("  /tmp/ngy-seam4-todos  "), true);
  assert.equal(isValidTodoSaveDirectory("/Users/me/Documents/ngy-island"), true);
  assert.equal(isValidTodoSaveDirectory("C:\\Users\\me\\Todos"), true);
  assert.equal(isValidTodoSaveDirectory("C:/Users/me/Todos"), true);
  assert.equal(isValidTodoSaveDirectory("\\\\server\\share\\Todos"), true);
  assert.equal(isValidTodoSaveDirectory("/tmp/a/..hidden"), true, "only a full .. segment is rejected");

  assert.equal(isValidTodoSaveDirectory("relative/path"), false);
  assert.equal(isValidTodoSaveDirectory("relative\\path"), false);
  assert.equal(isValidTodoSaveDirectory("C:relative"), false);
  assert.equal(isValidTodoSaveDirectory("/tmp/../etc"), false);
  assert.equal(isValidTodoSaveDirectory("/tmp/.."), false);
  assert.equal(isValidTodoSaveDirectory("C:\\Users\\..\\Windows"), false);
  assert.equal(isValidTodoSaveDirectory(".."), false);
});
