//! System credential storage for the sync session. The password is never persisted.

use keyring::Error as KeyringError;
use serde::{Deserialize, Serialize};

const KEYRING_SERVICE: &str = "com.ngyisland.shell.dev.todo-sync";
const KEYRING_ACCOUNT: &str = "session";

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoredSession {
    pub server_url: String,
    pub email: String,
    pub user_id: i64,
    pub token: String,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub server_url: String,
    pub email: String,
    pub user_id: i64,
}

impl StoredSession {
    pub fn info(&self) -> SessionInfo {
        SessionInfo {
            server_url: self.server_url.clone(),
            email: self.email.clone(),
            user_id: self.user_id,
        }
    }
}

pub fn read_session() -> Result<Option<StoredSession>, String> {
    let raw = crate::legacy_migration::read_credential(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .map_err(|_| "todo-sync:storage".to_string())?;
    match raw {
        None => Ok(None),
        Some(text) => serde_json::from_str::<StoredSession>(&text)
            .map(Some)
            .map_err(|_| "todo-sync:storage".to_string()),
    }
}

pub fn write_session(session: &StoredSession) -> Result<(), String> {
    let encoded = serde_json::to_string(session).map_err(|_| "todo-sync:storage".to_string())?;
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .map_err(|_| "todo-sync:storage".to_string())?
        .set_password(&encoded)
        .map_err(|_| "todo-sync:storage".to_string())
}

pub fn delete_session() -> Result<(), String> {
    match crate::legacy_migration::delete_credential(KEYRING_SERVICE, KEYRING_ACCOUNT) {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(_) => Err("todo-sync:storage".to_string()),
    }
}
