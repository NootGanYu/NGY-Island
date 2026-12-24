CREATE TABLE IF NOT EXISTS mobile_device_instances (
    install_id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_type TEXT NOT NULL,
    device_label TEXT NOT NULL DEFAULT '',
    session_id TEXT REFERENCES mobile_sessions(id) ON DELETE SET NULL,
    last_sync_at INTEGER,
    permission_state TEXT NOT NULL DEFAULT 'unknown',
    revoked_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mobile_device_instances_user
    ON mobile_device_instances(user_id, client_type);

CREATE TABLE IF NOT EXISTS reminder_plans (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    todo_id TEXT NOT NULL,
    business_date TEXT NOT NULL,
    remind_at INTEGER,
    reminder_version INTEGER NOT NULL DEFAULT 1,
    completed INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, todo_id)
);

CREATE INDEX IF NOT EXISTS idx_reminder_plans_user_updated
    ON reminder_plans(user_id, updated_at);

CREATE TABLE IF NOT EXISTS reminder_device_receipts (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    install_id TEXT NOT NULL REFERENCES mobile_device_instances(install_id) ON DELETE CASCADE,
    todo_id TEXT NOT NULL,
    confirmed_version INTEGER NOT NULL,
    status TEXT NOT NULL,
    reason TEXT,
    confirmed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, install_id, todo_id)
);

CREATE TABLE IF NOT EXISTS reminder_pending_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    install_id TEXT NOT NULL REFERENCES mobile_device_instances(install_id) ON DELETE CASCADE,
    todo_id TEXT NOT NULL,
    reminder_version INTEGER NOT NULL,
    action TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    acked_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_reminder_pending_changes_lookup
    ON reminder_pending_changes(user_id, install_id, acked_at);

CREATE TABLE IF NOT EXISTS todo_carryover_links (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_todo_id TEXT NOT NULL,
    target_todo_id TEXT NOT NULL,
    source_date TEXT NOT NULL,
    target_date TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, source_todo_id)
);
