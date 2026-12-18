//! Environment configuration for the sync server.

use std::env;
use std::path::PathBuf;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PasswordStrength {
    Production,
    Fast,
}

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: String,
    pub db_path: PathBuf,
    pub registration_code: Option<String>,
    pub session_ttl_ms: i64,
    pub password_strength: PasswordStrength,
}

impl Config {
    pub fn from_env() -> Self {
        let bind = env::var("NGY_SYNC_BIND")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| "127.0.0.1:18091".to_string());
        let db_path = PathBuf::from(
            env::var("NGY_SYNC_DB")
                .ok()
                .filter(|value| !value.trim().is_empty())
                .unwrap_or_else(|| "/data/ngy-sync.sqlite".to_string()),
        );
        let registration_code = env::var("NGY_SYNC_REGISTRATION_CODE")
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
        let session_ttl_ms = env::var("NGY_SYNC_SESSION_DAYS")
            .ok()
            .and_then(|value| value.trim().parse::<i64>().ok())
            .map(|days| days.clamp(1, 3650) * 86_400_000)
            .unwrap_or(180 * 86_400_000);
        Self {
            bind,
            db_path,
            registration_code,
            session_ttl_ms,
            password_strength: PasswordStrength::Production,
        }
    }

    pub fn for_tests(db_path: PathBuf, registration_code: Option<&str>, session_ttl_ms: i64) -> Self {
        Self {
            bind: "127.0.0.1:0".to_string(),
            db_path,
            registration_code: registration_code.map(str::to_string),
            session_ttl_ms,
            password_strength: PasswordStrength::Fast,
        }
    }
}
