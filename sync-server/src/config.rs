//! Environment configuration for the sync server.

use std::env;
use std::path::PathBuf;

use crate::auth::{new_token, normalize_email};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PasswordStrength {
    Production,
    Fast,
}

#[derive(Clone, Debug)]
pub struct MobileConfig {
    pub enabled: bool,
    pub protect_desktop_writes: bool,
    pub allowed_emails: Option<Vec<String>>,
    pub code_ttl_ms: i64,
    pub session_ttl_ms: i64,
    pub code_secret: String,
    pub operation_retention_ms: i64,
}

impl MobileConfig {
    pub fn from_env() -> Self {
        let enabled = parse_bool_env("NGY_SYNC_MOBILE_ENABLED", false);
        let protect_desktop_writes =
            parse_bool_env("NGY_SYNC_MOBILE_PROTECT_DESKTOP_WRITES", true);
        let allowed_emails = env::var("NGY_SYNC_MOBILE_ALLOWED_EMAILS")
            .ok()
            .map(|raw| {
                raw.split(',')
                    .filter_map(normalize_email)
                    .collect::<Vec<String>>()
            })
            .filter(|list| !list.is_empty());
        let code_ttl_ms = env::var("NGY_SYNC_MOBILE_CODE_TTL_SECS")
            .ok()
            .and_then(|value| value.trim().parse::<i64>().ok())
            .map(|secs| secs.clamp(60, 1800) * 1000)
            .unwrap_or(300 * 1000);
        let session_ttl_ms = env::var("NGY_SYNC_MOBILE_SESSION_DAYS")
            .ok()
            .and_then(|value| value.trim().parse::<i64>().ok())
            .map(|days| days.clamp(1, 180) * 86_400_000)
            .unwrap_or(30 * 86_400_000);
        let code_secret = env::var("NGY_SYNC_MOBILE_CODE_SECRET")
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| value.len() >= 16)
            .unwrap_or_else(new_token);
        let operation_retention_ms = env::var("NGY_SYNC_MOBILE_OP_RETENTION_DAYS")
            .ok()
            .and_then(|value| value.trim().parse::<i64>().ok())
            .map(|days| days.clamp(7, 365) * 86_400_000)
            .unwrap_or(30 * 86_400_000);
        Self {
            enabled,
            protect_desktop_writes,
            allowed_emails,
            code_ttl_ms,
            session_ttl_ms,
            code_secret,
            operation_retention_ms,
        }
    }

    pub fn for_tests(enabled: bool) -> Self {
        Self {
            enabled,
            protect_desktop_writes: true,
            allowed_emails: None,
            code_ttl_ms: 300 * 1000,
            session_ttl_ms: 30 * 86_400_000,
            code_secret: "test-mobile-code-secret-32-bytes".to_string(),
            operation_retention_ms: 30 * 86_400_000,
        }
    }

    pub fn is_email_allowed(&self, email: &str) -> bool {
        match &self.allowed_emails {
            None => true,
            Some(list) => list.iter().any(|allowed| allowed == email),
        }
    }
}

fn parse_bool_env(name: &str, default: bool) -> bool {
    match env::var(name) {
        Ok(value) => match value.trim().to_ascii_lowercase().as_str() {
            "1" | "true" | "yes" | "on" => true,
            "0" | "false" | "no" | "off" => false,
            _ => default,
        },
        Err(_) => default,
    }
}

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: String,
    pub db_path: PathBuf,
    pub registration_code: Option<String>,
    pub session_ttl_ms: i64,
    pub password_strength: PasswordStrength,
    pub mobile: MobileConfig,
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
            mobile: MobileConfig::from_env(),
        }
    }

    pub fn for_tests(db_path: PathBuf, registration_code: Option<&str>, session_ttl_ms: i64) -> Self {
        Self {
            bind: "127.0.0.1:0".to_string(),
            db_path,
            registration_code: registration_code.map(str::to_string),
            session_ttl_ms,
            password_strength: PasswordStrength::Fast,
            mobile: MobileConfig::for_tests(false),
        }
    }

    pub fn for_mobile_tests(db_path: PathBuf, registration_code: Option<&str>) -> Self {
        let mut config = Self::for_tests(db_path, registration_code, 86_400_000);
        config.mobile = MobileConfig::for_tests(true);
        config
    }
}
