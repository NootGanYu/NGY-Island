// GoldTodo's CLI uses an in-process client here. Only the island delivers reminders.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import { openDatabase, TaskEngine, localDateOf } from "@todocue/engine";
import { registerTaskCommands } from "goldtodo-tasks";
import { reconcile } from "./reconcile.mjs";

const file = name => join(__dirname, name);
const { db } = openDatabase({ path: file("island.sqlite") });
const engine = new TaskEngine({ db });
const service = {
  context: () => engine.context(),
  getTask: id => engine.getTaskDetail(id),
  listTasks: query => ({ tasks: engine.listTasks(query) }),
  today: () => engine.todayView(),
  next: () => engine.nextView(),
  createTask(input, { idempotencyKey }) {
    if (input.repeat || input.attachments) throw new Error("Recurring tasks and attachments are not supported");
    const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    return db.transaction(() => {
      const previous = engine.idempotencyGet(idempotencyKey);
      if (previous) {
        if (previous.requestHash !== hash) throw new Error("Idempotency key already used for different input");
        return JSON.parse(previous.body);
      }
      const data = engine.createTask(withDate(input));
      engine.idempotencyPut(idempotencyKey, hash, 201, JSON.stringify(data));
      return data;
    }).immediate();
  },
  updateTask(id, patch) {
    if (patch.addAttachments) throw new Error("Attachments are not supported");
    return { task: engine.updateTask(id, patch) };
  },
  completeTask: (id, opts) => ({ task: engine.completeTask(id, opts) }),
  reopenTask(id, opts) {
    return db.transaction(() => {
      const task = engine.reopenTask(id, opts);
      db.prepare("UPDATE island_ids SET archived = 0 WHERE task = ?").run(task.id);
      return { task };
    }).immediate();
  },
  cancelTask: (id, opts) => ({ task: engine.cancelTask(id, opts) }),
};

function withDate(input) {
  if (input.scheduledAt || input.scheduledDate) return input;
  const scheduledDate = input.reminderAt ? localDateOf(input.reminderAt, engine.timezone) : engine.today();
  return { ...input, scheduledDate };
}

const commands = new Set(["add", "list", "show", "today", "next", "edit", "done", "reopen", "cancel"]);
async function main() {
  db.exec("CREATE TABLE IF NOT EXISTS island_ids (ui TEXT PRIMARY KEY, task TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0)");
  if (process.argv[2] === "--island-sync") {
    const request = JSON.parse(readFileSync(0, "utf8"));
    const response = db.transaction(() => reconcile(engine, request)).immediate();
    writeFileSync(file("island.json"), JSON.stringify({ syncedAt: Date.now(), reminders: request.reminders === true }));
    console.log(JSON.stringify(response));
    return;
  }
  const program = new Command().name("ngy-island").option("--json").exitOverride();
  registerTaskCommands(program, { client: () => service, out: () => ({ json: true }) });
  program.commands = program.commands.filter(cmd => commands.has(cmd.name()));
  program.command("context").action(() => {
    let island = null;
    try { island = JSON.parse(readFileSync(file("island.json"), "utf8")); } catch { /* first connection */ }
    console.log(JSON.stringify({ ...engine.context(), island }));
  });
  program.hook("postAction", (_, command) => {
    if (["add", "edit", "done", "cancel", "reopen"].includes(command.name())) {
      writeFileSync(file("revision"), randomUUID());
    }
  });
  await program.parseAsync(process.argv);
}

main().catch(error => {
  if (error.code === "commander.helpDisplayed") return;
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
}).finally(() => db.close());
