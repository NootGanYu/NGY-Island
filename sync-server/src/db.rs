//! SQLite storage with a single serialized connection for the small personal workload.

use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rusqlite::Connection;

use crate::error::ApiError;

const MIGRATION: &str = include_str!("../migrations/001_init.sql");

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
        let conn = Connection::open(path).map_err(|_| ApiError::internal())?;
        conn.busy_timeout(Duration::from_secs(5))
            .map_err(|_| ApiError::internal())?;
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
            .map_err(|_| ApiError::internal())?;
        conn.execute_batch(MIGRATION)
            .map_err(|_| ApiError::internal())?;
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
