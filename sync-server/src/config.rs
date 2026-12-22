//! Environment configuration for the sync server.

use std::env;
use std::path::PathBuf;

use crate::auth::normalize_email;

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
    pub session_ttl_ms: i64,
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
        let session_ttl_ms = env::var("NGY_SYNC_MOBILE_SESSION_DAYS")
            .ok()
            .and_then(|value| value.trim().parse::<i64>().ok())
            .map(|days| days.clamp(1, 180) * 86_400_000)
            .unwrap_or(30 * 86_400_000);
        let operation_retention_ms = env::var("NGY_SYNC_MOBILE_OP_RETENTION_DAYS")
            .ok()
            .and_then(|value| value.trim().parse::<i64>().ok())
            .map(|days| days.clamp(7, 365) * 86_400_000)
            .unwrap_or(30 * 86_400_000);
        Self {
            enabled,
            protect_desktop_writes,
            allowed_emails,
            session_ttl_ms,
            operation_retention_ms,
        }
    }

    pub fn for_tests(enabled: bool) -> Self {
        Self {
            enabled,
            protect_desktop_writes: true,
            allowed_emails: None,
            session_ttl_ms: 30 * 86_400_000,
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

#[derive(Clone, Debug)]
pub struct DianguanjiaConfig {
    pub enabled: bool,
    pub push_token: Option<String>,
    pub allowed_emails: Vec<String>,
}

impl DianguanjiaConfig {
    pub fn from_env() -> Self {
        let enabled = parse_bool_env("NGY_SYNC_DGJ_ENABLED", false);
        let push_token = env::var("NGY_SYNC_DGJ_PUSH_TOKEN")
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
        let allowed_emails = env::var("NGY_SYNC_DGJ_ALLOWED_EMAILS")
            .ok()
            .map(|raw| {
                raw.split(',')
                    .filter_map(normalize_email)
                    .collect::<Vec<String>>()
            })
            .unwrap_or_default();
        Self {
            enabled,
            push_token,
            allowed_emails,
        }
    }

    pub fn for_tests(
        enabled: bool,
        push_token: Option<&str>,
        allowed_emails: Vec<String>,
    ) -> Self {
        Self {
            enabled,
            push_token: push_token.map(str::to_string),
            allowed_emails: allowed_emails
                .into_iter()
                .filter_map(|raw| normalize_email(&raw))
                .collect(),
        }
    }

    pub fn is_email_allowed(&self, email: &str) -> bool {
        // Fail closed when no allowed emails are configured.
        self.allowed_emails.iter().any(|allowed| allowed == email)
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
    pub dianguanjia: DianguanjiaConfig,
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
            dianguanjia: DianguanjiaConfig::from_env(),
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
            dianguanjia: DianguanjiaConfig::for_tests(false, None, Vec::new()),
        }
    }

    pub fn for_mobile_tests(db_path: PathBuf, registration_code: Option<&str>) -> Self {
        let mut config = Self::for_tests(db_path, registration_code, 86_400_000);
        config.mobile = MobileConfig::for_tests(true);
        config
    }
}
