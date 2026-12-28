//! Domain types, SSE frame parser, backoff schedule, and strict HTTPS URL validation.

use serde::{Deserialize, Serialize};

pub const STATE_CHANGED_EVENT: &str = "dianguanjia-state-changed";
pub const MAX_CACHED_EVENTS: usize = 200;
pub const BACKOFF_SECONDS: &[u64] = &[1, 2, 5, 15, 30];

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DianguanjiaStatus {
    Disabled,
    SignedOut,
    Connecting,
    Connected,
    Reconnecting,
    Forbidden,
    DisabledOnServer,
    Error,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DianguanjiaMetric {
    pub label: String,
    pub value: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delta: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tone: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DianguanjiaRow {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tone: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DianguanjiaPanel {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub collapsed_text: Option<String>,
    pub headline: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    pub tone: String,
    pub updated_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ttl_seconds: Option<u64>,
    #[serde(default)]
    pub metrics: Vec<DianguanjiaMetric>,
    #[serde(default)]
    pub rows: Vec<DianguanjiaRow>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DianguanjiaEvent {
    pub event_id: String,
    pub seq: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group_key: Option<String>,
    pub level: String,
    pub category: String,
    pub title: String,
    #[serde(default)]
    pub body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    pub occurred_at: i64,
    pub received_at: i64,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DianguanjiaStateSnapshot {
    pub enabled: bool,
    pub status: DianguanjiaStatus,
    pub email: Option<String>,
    pub server_url: Option<String>,
    pub cursor: u64,
    pub panel: Option<DianguanjiaPanel>,
    pub events: Vec<DianguanjiaEvent>,
    pub last_connected_at: Option<i64>,
    pub error_code: Option<String>,
    pub is_live: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub live_event: Option<DianguanjiaEvent>,
}

impl DianguanjiaStateSnapshot {
    pub fn signed_out(error_code: Option<&str>) -> Self {
        Self {
            enabled: true,
            status: DianguanjiaStatus::SignedOut,
            error_code: error_code.map(str::to_owned),
            ..Self::disabled()
        }
    }

    pub fn disabled() -> Self {
        Self {
            enabled: false,
            status: DianguanjiaStatus::Disabled,
            email: None,
            server_url: None,
            cursor: 0,
            panel: None,
            events: Vec::new(),
            last_connected_at: None,
            error_code: None,
            is_live: false,
            live_event: None,
        }
    }
}

pub fn backoff_delay_secs(attempt: usize) -> u64 {
    let index = attempt.min(BACKOFF_SECONDS.len().saturating_sub(1));
    BACKOFF_SECONDS.get(index).copied().unwrap_or(30)
}

/// Validates an external link strictly as `https://` with no embedded credentials or control chars.
pub fn validate_https_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 2048
        || trimmed.contains('\0')
        || trimmed.chars().any(|ch| ch.is_whitespace() || ch.is_control())
    {
        return Err("dianguanjia:invalid_url".to_string());
    }
    let parsed = reqwest::Url::parse(trimmed).map_err(|_| "dianguanjia:invalid_url".to_string())?;
    if parsed.scheme() != "https" {
        return Err("dianguanjia:invalid_url".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("dianguanjia:invalid_url".to_string());
    }
    let Some(host) = parsed.host_str() else {
        return Err("dianguanjia:invalid_url".to_string());
    };
    if host.is_empty() {
        return Err("dianguanjia:invalid_url".to_string());
    }
    Ok(parsed.to_string())
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SseFrame {
    pub event: String,
    pub data: String,
}

#[derive(Default)]
pub struct SseParser {
    buffer: Vec<u8>,
    current_event: Option<String>,
    data_lines: Vec<String>,
}

impl SseParser {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn push_chunk(&mut self, bytes: &[u8]) -> Vec<SseFrame> {
        self.buffer.extend_from_slice(bytes);
        let mut frames = Vec::new();
        while let Some(newline_idx) = self.buffer.iter().position(|&byte| byte == b'\n') {
            let mut raw_line: Vec<u8> = self.buffer.drain(..=newline_idx).collect();
            // Drop trailing '\n' and optional '\r' before decoding complete UTF-8 line.
            let _ = raw_line.pop();
            if raw_line.last() == Some(&b'\r') {
                let _ = raw_line.pop();
            }
            let line = String::from_utf8_lossy(&raw_line);
            if line.is_empty() {
                if let Some(frame) = self.flush_frame() {
                    frames.push(frame);
                }
                continue;
            }
            if line.starts_with(':') {
                continue;
            }
            if let Some(rest) = line.strip_prefix("event:") {
                self.current_event = Some(rest.trim().to_string());
            } else if let Some(rest) = line.strip_prefix("data:") {
                let value = rest.strip_prefix(' ').unwrap_or(rest);
                self.data_lines.push(value.to_string());
            }
        }
        frames
    }

    fn flush_frame(&mut self) -> Option<SseFrame> {
        if self.data_lines.is_empty() && self.current_event.is_none() {
            return None;
        }
        let event = self
            .current_event
            .take()
            .unwrap_or_else(|| "message".to_string());
        let data = std::mem::take(&mut self.data_lines).join("\n");
        Some(SseFrame { event, data })
    }
}

/// Applies an incoming event into the local descending-seq event cache, enforcing deduplication and cap.
pub fn upsert_event(events: &mut Vec<DianguanjiaEvent>, incoming: DianguanjiaEvent) -> bool {
    if events.iter().any(|item| item.event_id == incoming.event_id) {
        return false;
    }
    events.insert(0, incoming);
    events.sort_by_key(|item| std::cmp::Reverse(item.seq));
    events.truncate(MAX_CACHED_EVENTS);
    true
}

/// Applies a resolve payload to the local unresolved events cache.
pub fn apply_resolve(
    events: &mut Vec<DianguanjiaEvent>,
    event_ids: &[String],
    group_key: Option<&str>,
) {
    events.retain(|item| {
        if !event_ids.is_empty() && event_ids.iter().any(|id| id == &item.event_id) {
            return false;
        }
        if event_ids.is_empty() {
            if let Some(key) = group_key {
                if item.group_key.as_deref() == Some(key) {
                    return false;
                }
            }
        }
        true
    });
}
