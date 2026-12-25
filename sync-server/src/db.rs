//! SQLite storage with a single serialized connection for the small personal workload.

use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rusqlite::{params, Connection};

use crate::auth::now_ms;
use crate::error::ApiError;

const MIGRATIONS: &[(&str, &str)] = &[
    ("001_init", include_str!("../migrations/001_init.sql")),
    ("002_mobile", include_str!("../migrations/002_mobile.sql")),
    (
        "003_dianguanjia",
        include_str!("../migrations/003_dianguanjia.sql"),
    ),
    (
        "004_mobile_reminders",
        include_str!("../migrations/004_mobile_reminders.sql"),
    ),
    (
        "005_carryover_dates",
        include_str!("../migrations/005_carryover_dates.sql"),
    ),
    (
        "005_backfill_reminder_plans",
        "CREATE INDEX IF NOT EXISTS idx_device_session ON mobile_device_instances(session_id)",
    ),
];

pub struct Db {
    conn: Arc<Mutex<Connection>>,
}

impl Db {
    pub fn open(path: &Path) -> Result<Self, ApiError> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent).map_err(|_| ApiError::internal())?;
            }
        }
        let mut conn = Connection::open(path).map_err(|_| ApiError::internal())?;
        conn.busy_timeout(Duration::from_secs(5))
            .map_err(|_| ApiError::internal())?;
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
            .map_err(|_| ApiError::internal())?;
        apply_migrations(&mut conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub async fn run<T, F>(&self, operation: F) -> Result<T, ApiError>
    where
        T: Send + 'static,
        F: FnOnce(&mut Connection) -> Result<T, ApiError> + Send + 'static,
    {
        let conn = Arc::clone(&self.conn);
        tokio::task::spawn_blocking(move || {
            let mut guard = conn.lock().map_err(|_| ApiError::internal())?;
            operation(&mut guard)
        })
        .await
        .map_err(|_| ApiError::internal())?
    }
}

fn apply_migrations(conn: &mut Connection) -> Result<(), ApiError> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (\
            version TEXT PRIMARY KEY,\
            applied_at INTEGER NOT NULL\
        );",
    )
    .map_err(|_| ApiError::internal())?;

    for &(version, sql) in MIGRATIONS {
        let applied: i64 = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
                params![version],
                |row| row.get(0),
            )
            .map_err(|_| ApiError::internal())?;
        if applied != 0 {
            continue;
        }
        let tx = conn.transaction().map_err(|_| ApiError::internal())?;
        tx.execute_batch(sql).map_err(|_| ApiError::internal())?;
        if version == "005_backfill_reminder_plans" {
            let mut docs = tx
                .prepare("SELECT user_id, data FROM sync_docs")
                .map_err(|_| ApiError::internal())?;
            let rows = docs
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map_err(|_| ApiError::internal())?;
            for row in rows {
                let (user, raw) = row.map_err(|_| ApiError::internal())?;
                let doc = serde_json::from_str(&raw).map_err(|_| ApiError::internal())?;
                if crate::mobile::is_valid_v2_doc(&doc) {
                    crate::mobile::reminders::sync_reminder_plans_in_tx(&tx, user, &doc, now_ms())?;
                }
            }
        }
        tx.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
            params![version, now_ms()],
        )
        .map_err(|_| ApiError::internal())?;
        tx.commit().map_err(|_| ApiError::internal())?;
    }
    Ok(())
}

pub fn backup_database(source: &Path, destination: &Path) -> Result<(), String> {
    if let Some(parent) = destination.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
    }
    if destination.exists() {
        fs::remove_file(destination).map_err(|error| error.to_string())?;
    }
    let source_conn = Connection::open(source).map_err(|error| error.to_string())?;
    let mut destination_conn = Connection::open(destination).map_err(|error| error.to_string())?;
    let backup = rusqlite::backup::Backup::new(&source_conn, &mut destination_conn)
        .map_err(|error| error.to_string())?;
    backup
        .run_to_completion(64, Duration::from_millis(10), None)
        .map_err(|error| error.to_string())?;
    Ok(())
}
