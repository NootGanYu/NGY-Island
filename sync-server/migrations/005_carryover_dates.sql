-- A linked task can retain its identity on several successive days.
ALTER TABLE todo_carryover_links RENAME TO previous_carryover;
CREATE TABLE todo_carryover_links (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_todo_id TEXT NOT NULL,
    target_todo_id TEXT NOT NULL,
    source_date TEXT NOT NULL,
    target_date TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(user_id, source_date, source_todo_id)
);
INSERT INTO todo_carryover_links SELECT * FROM previous_carryover;
DROP TABLE previous_carryover;
