import { localDateOf } from "@todocue/engine";

const iso = ms => ms ? new Date(ms).toISOString() : null;
const index = rows => new Map(rows.map(row => [row.id, row]));

// Merge only changes made by the notebook since its last accepted snapshot. Replaying
// an interrupted import reuses the same mapping, including two tasks with identical titles.
export function reconcile(engine, { date, local, base }) {
  if (date !== engine.today()) throw new Error("Day changed during sync");
  const db = engine.db;
  const previous = index(base);
  const edited = index(local);
  const links = new Map(db.prepare("SELECT * FROM island_ids").all().map(row => [row.ui, row]));
  const attach = db.prepare("INSERT INTO island_ids (ui, task, created) VALUES (?, ?, ?)");
  const archive = db.prepare("UPDATE island_ids SET archived = 1 WHERE ui = ?");
  const skipped = new Set();
  for (const item of local) {
    const link = links.get(item.id);
    const old = previous.get(item.id);
    // Preserve notes that are too long for GoldTodo without blocking other tasks.
    if (!item.title.trim() || item.title.length > 500) {
      skipped.add(item.id);
      continue;
    }
    if (!link) {
      const created = engine.createTask({
        title: item.title, scheduledDate: item.date, reminderAt: iso(item.remindAt),
      }).task;
      attach.run(item.id, created.id, item.createdAt);
      if (item.completed) engine.completeTask(created.id);
      continue;
    }
    if (!old || link.archived) continue;
    const patch = {};
    if (old.title !== item.title) patch.title = item.title;
    if (old.date !== item.date) patch.scheduledDate = item.date;
    if (old.remindAt !== item.remindAt) patch.reminderAt = iso(item.remindAt);
    if (!Object.keys(patch).length && old.completed === item.completed) continue;
    const task = engine.getTask(link.task);
    if (task.status === "cancelled") continue;
    if (Object.keys(patch).length) engine.updateTask(task.id, patch);
    if (old.completed !== item.completed) {
      if (item.completed) engine.completeTask(task.id);
      else engine.reopenTask(task.id);
    }
  }
  for (const old of base) {
    if (edited.has(old.id)) continue;
    const link = links.get(old.id);
    if (!link || link.archived) continue;
    const task = engine.getTask(link.task);
    if (task.status === "todo") engine.cancelTask(task.id);
    archive.run(link.ui);
  }

  const incoming = [];
  const rows = db.prepare(`SELECT t.id, i.ui, i.created FROM tasks t LEFT JOIN island_ids i
    ON t.id = i.task WHERE t.status IN ('todo','done') AND coalesce(i.archived, 0) = 0
    ORDER BY t.created_at DESC, t.rowid DESC`).all();
  for (const row of rows) {
    const task = engine.getTask(row.id);
    const id = row.ui ?? task.id;
    if (skipped.has(id)) continue;
    const day = task.scheduledDate ?? (task.scheduledAt ? localDateOf(task.scheduledAt, engine.timezone) : date);
    if (day > date && task.status === "done") continue;
    const createdAt = row.created ?? Date.parse(task.createdAt);
    if (!row.ui) attach.run(id, task.id, createdAt);
    incoming.push({
      id, title: task.title, date: day > date ? day : date,
      completed: task.status === "done", createdAt,
      ...(task.reminderAt ? { remindAt: Date.parse(task.reminderAt) } : {}),
    });
  }
  const byId = index(incoming);
  return [
    ...incoming.filter(item => !edited.has(item.id)),
    ...local.flatMap(item => skipped.has(item.id) ? [item] : byId.get(item.id) ?? []),
  ];
}
