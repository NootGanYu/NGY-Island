//! WeChat Mini Program restricted mobile sync module.

pub mod auth;
pub mod operations;
pub mod query;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::extract::DefaultBodyLimit;
use axum::routing::{get, post};
use axum::Router;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::{AppState, MAX_AUTH_BODY_BYTES};

pub const DESKTOP_CAPABILITY_HEADER: &str = "x-sync-capabilities";
pub const DESKTOP_CAPABILITY_FIELD_CONFLICT: &str = "field-conflict-v1";
pub const MAX_AMOUNT_CENTS: i64 = 9_999_999_999;
pub const MAX_MOBILE_OP_BODY_BYTES: usize = 64 * 1024;
pub const DEFAULT_TIMEZONE: &str = "Asia/Shanghai";

pub struct MobileRateLimiter {
    buckets: Mutex<HashMap<String, Vec<i64>>>,
}

impl Default for MobileRateLimiter {
    fn default() -> Self {
        Self::new()
    }
}

impl MobileRateLimiter {
    pub fn new() -> Self {
        Self {
            buckets: Mutex::new(HashMap::new()),
        }
    }

    pub fn allow(&self, key: &str, now_ms: i64, window_ms: i64, max_hits: usize) -> bool {
        let Ok(mut guard) = self.buckets.lock() else {
            return false;
        };
        let cutoff = now_ms.saturating_sub(window_ms);
        let entry = guard.entry(key.to_string()).or_default();
        entry.retain(|&ts| ts > cutoff);
        if entry.len() >= max_hits {
            return false;
        }
        entry.push(now_ms);
        true
    }
}

pub fn desktop_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/api/v1/mobile/access",
            get(auth::get_mobile_access).delete(auth::revoke_mobile_access),
        )
        .route("/api/v1/mobile/login-codes", post(auth::create_login_code))
        .layer(DefaultBodyLimit::max(MAX_AUTH_BODY_BYTES))
}

pub fn public_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/api/mobile/v1/session", post(auth::exchange_login_code))
        .layer(DefaultBodyLimit::max(MAX_AUTH_BODY_BYTES))
}

pub fn authed_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/api/mobile/v1/session",
            get(auth::get_mobile_session).delete(auth::logout_mobile_session),
        )
        .route("/api/mobile/v1/home", get(query::get_home))
        .route("/api/mobile/v1/ledger", get(query::get_ledger))
        .route("/api/mobile/v1/todos", get(query::get_todos))
        .route("/api/mobile/v1/projects", get(query::get_projects))
        .route("/api/mobile/v1/projects/{id}", get(query::get_project_detail))
        .route(
            "/api/mobile/v1/operations",
            post(operations::post_operation),
        )
        .layer(DefaultBodyLimit::max(MAX_MOBILE_OP_BODY_BYTES))
}

pub fn generate_six_digit_code() -> String {
    const LIMIT: u32 = (u32::MAX / 1_000_000) * 1_000_000;
    let mut buf = [0u8; 4];
    loop {
        rand::rngs::OsRng.fill_bytes(&mut buf);
        let value = u32::from_be_bytes(buf);
        if value < LIMIT {
            return format!("{:06}", value % 1_000_000);
        }
    }
}

pub fn hash_login_code(secret: &str, code: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(secret.as_bytes());
    hasher.update(b":");
    hasher.update(code.as_bytes());
    URL_SAFE_NO_PAD.encode(hasher.finalize())
}

pub fn is_valid_v2_doc(value: &Value) -> bool {
    let Some(obj) = value.as_object() else {
        return false;
    };
    if obj.get("v").and_then(Value::as_i64) != Some(2) {
        return false;
    }
    let Some(plugins) = obj.get("plugins").and_then(Value::as_object) else {
        return false;
    };
    let Some(bookkeeping) = plugins.get("bookkeeping").and_then(Value::as_object) else {
        return false;
    };
    obj.get("days").and_then(Value::as_object).is_some()
        && obj.get("scheduledTodos").and_then(Value::as_array).is_some()
        && obj.get("removed").and_then(Value::as_object).is_some()
        && plugins.get("projects").and_then(Value::as_array).is_some()
        && plugins.get("items").and_then(Value::as_array).is_some()
        && plugins.get("removed").and_then(Value::as_object).is_some()
        && bookkeeping.get("records").and_then(Value::as_array).is_some()
        && bookkeeping
            .get("categories")
            .and_then(Value::as_object)
            .is_some()
}

pub fn normalize_timezone(raw: Option<&str>) -> String {
    let Some(value) = raw.map(str::trim).filter(|s| !s.is_empty() && s.len() <= 64) else {
        return DEFAULT_TIMEZONE.to_string();
    };
    if value
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '_' | '-' | '+' | ':'))
    {
        value.to_string()
    } else {
        DEFAULT_TIMEZONE.to_string()
    }
}

pub fn timezone_offset_minutes(tz: &str) -> i32 {
    match tz {
        "Asia/Shanghai" | "Asia/Hong_Kong" | "Asia/Taipei" | "Asia/Singapore" => 480,
        "Asia/Tokyo" | "Asia/Seoul" => 540,
        "UTC" | "Etc/UTC" | "GMT" => 0,
        "America/Los_Angeles" => -480,
        "America/New_York" => -300,
        "Europe/London" => 0,
        "Europe/Berlin" | "Europe/Paris" => 60,
        other => parse_utc_offset(other).unwrap_or(480),
    }
}

fn parse_utc_offset(tz: &str) -> Option<i32> {
    let rest = tz.strip_prefix("UTC").or_else(|| tz.strip_prefix("GMT"))?;
    let (sign, digits) = if let Some(r) = rest.strip_prefix('+') {
        (1, r)
    } else {
        (-1, rest.strip_prefix('-')?)
    };
    let (h, m) = match digits.split_once(':') {
        Some((hs, ms)) => (hs.parse::<i32>().ok()?, ms.parse::<i32>().ok()?),
        None => (digits.parse::<i32>().ok()?, 0),
    };
    if !(0..=14).contains(&h) || !(0..=59).contains(&m) {
        return None;
    }
    Some(sign * (h * 60 + m))
}

/// Converts Unix milliseconds + timezone offset (minutes) to civil `(year, month, day)`.
pub fn civil_date_from_ms(ms: i64, offset_minutes: i32) -> (i32, u32, u32) {
    let shifted_secs = ms.div_euclid(1000) + i64::from(offset_minutes) * 60;
    let days = shifted_secs.div_euclid(86_400);
    civil_from_days(days)
}

pub fn format_ymd(year: i32, month: u32, day: u32) -> String {
    format!("{year:04}-{month:02}-{day:02}")
}

pub fn format_ym(year: i32, month: u32) -> String {
    format!("{year:04}-{month:02}")
}

pub fn shift_date_days(ymd: &str, delta_days: i64) -> Option<String> {
    let (y, m, d) = parse_ymd(ymd)?;
    let days = days_from_civil(y, m, d) + delta_days;
    let (ny, nm, nd) = civil_from_days(days);
    Some(format_ymd(ny, nm, nd))
}

pub fn parse_ymd(ymd: &str) -> Option<(i32, u32, u32)> {
    let mut parts = ymd.split('-');
    let y = parts.next()?.parse::<i32>().ok()?;
    let m = parts.next()?.parse::<u32>().ok()?;
    let d = parts.next()?.parse::<u32>().ok()?;
    if parts.next().is_some() || !(1970..=9999).contains(&y) || !(1..=12).contains(&m) {
        return None;
    }
    let max_d = days_in_month(y, m);
    if !(1..=max_d).contains(&d) {
        return None;
    }
    Some((y, m, d))
}

pub fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

/// Howard Hinnant's civil-from-days algorithm (days since 1970-01-01).
fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    (year as i32, m as u32, d as u32)
}

fn days_from_civil(year: i32, month: u32, day: u32) -> i64 {
    let y = i64::from(year) - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = u64::from(month);
    let d = u64::from(day);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + (doe as i64) - 719_468
}

pub fn nickname_from_email(email: &str) -> String {
    let prefix = email.split('@').next().unwrap_or("user").trim();
    if prefix.is_empty() {
        "user".to_string()
    } else {
        prefix.chars().take(24).collect()
    }
}

pub fn avatar_char_from_email(email: &str) -> String {
    nickname_from_email(email)
        .chars()
        .next()
        .map(|c| c.to_uppercase().to_string())
        .unwrap_or_else(|| "U".to_string())
}

pub fn etag_of(value: &Value) -> String {
    let bytes = serde_json::to_vec(value).unwrap_or_default();
    let digest = Sha256::digest(&bytes);
    format!("\"{}\"", &URL_SAFE_NO_PAD.encode(digest)[..22])
}
