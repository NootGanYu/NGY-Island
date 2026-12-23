//! Request, response, and domain types with strict validation for Dianguanjia push.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::auth::normalize_email;
use crate::error::ApiError;

pub const MAX_EVENT_BODY_BYTES: usize = 32 * 1024;
pub const MAX_PANEL_BODY_BYTES: usize = 64 * 1024;
pub const MAX_RETAINED_EVENTS: usize = 200;
pub const RETENTION_WINDOW_MS: i64 = 7 * 86_400_000;

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum EventLevel {
    Info,
    Warning,
    Critical,
}

impl EventLevel {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Info => "info",
            Self::Warning => "warning",
            Self::Critical => "critical",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "info" => Some(Self::Info),
            "warning" => Some(Self::Warning),
            "critical" => Some(Self::Critical),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PanelTone {
    Normal,
    Warning,
    Danger,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ItemTone {
    Normal,
    Success,
    Warning,
    Danger,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PushEventRequest {
    pub channel: String,
    pub event_id: String,
    #[serde(default)]
    pub group_key: Option<String>,
    pub level: EventLevel,
    pub category: String,
    pub title: String,
    #[serde(default)]
    pub body: String,
    pub occurred_at: i64,
    #[serde(default)]
    pub url: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DianguanjiaEvent {
    pub event_id: String,
    pub seq: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group_key: Option<String>,
    pub level: EventLevel,
    pub category: String,
    pub title: String,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    pub occurred_at: i64,
    pub received_at: i64,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResolveEventsRequest {
    pub channel: String,
    #[serde(default)]
    pub event_id: Option<String>,
    #[serde(default)]
    pub group_key: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelMetric {
    pub label: String,
    pub value: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delta: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tone: Option<ItemTone>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelRow {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tone: Option<ItemTone>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PutPanelRequest {
    pub channel: String,
    #[serde(default)]
    pub collapsed_text: Option<String>,
    pub headline: String,
    #[serde(default)]
    pub subtitle: Option<String>,
    pub tone: PanelTone,
    pub updated_at: i64,
    #[serde(default)]
    pub ttl_seconds: Option<u64>,
    #[serde(default)]
    pub metrics: Vec<PanelMetric>,
    #[serde(default)]
    pub rows: Vec<PanelRow>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PanelSnapshot {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub collapsed_text: Option<String>,
    pub headline: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    pub tone: PanelTone,
    pub updated_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ttl_seconds: Option<u64>,
    pub metrics: Vec<PanelMetric>,
    pub rows: Vec<PanelRow>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelSnapshot {
    pub channel: String,
    pub cursor: u64,
    pub panel: Option<PanelSnapshot>,
    pub events: Vec<DianguanjiaEvent>,
}

pub struct ValidatedEvent {
    pub channel: String,
    pub event_id: String,
    pub group_key: Option<String>,
    pub level: EventLevel,
    pub category: String,
    pub title: String,
    pub body: String,
    pub occurred_at: i64,
    pub url: Option<String>,
}

pub struct ValidatedResolve {
    pub channel: String,
    pub event_id: Option<String>,
    pub group_key: Option<String>,
}

pub struct ValidatedPanel {
    pub channel: String,
    pub panel: PanelSnapshot,
}

pub fn validate_https_url(raw: &str) -> Result<String, ApiError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 || trimmed.contains('\0') {
        return Err(ApiError::bad_request());
    }
    if trimmed.chars().any(|ch| ch.is_whitespace() || ch.is_control()) {
        return Err(ApiError::bad_request());
    }
    let rest = trimmed
        .strip_prefix("https://")
        .ok_or_else(ApiError::bad_request)?;
    let authority_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let authority = &rest[..authority_end];
    if authority.is_empty() || authority.contains('@') || authority.contains('\\') {
        return Err(ApiError::bad_request());
    }
    let (host, port) = if authority.starts_with('[') {
        let close = authority.find(']').ok_or_else(ApiError::bad_request)?;
        let rest_after = &authority[close + 1..];
        let port = if rest_after.is_empty() {
            None
        } else {
            Some(rest_after.strip_prefix(':').ok_or_else(ApiError::bad_request)?)
        };
        (&authority[1..close], port)
    } else if let Some((h, p)) = authority.split_once(':') {
        (h, Some(p))
    } else {
        (authority, None)
    };
    if let Some(port_str) = port {
        let parsed = port_str.parse::<u16>().map_err(|_| ApiError::bad_request())?;
        if parsed == 0 {
            return Err(ApiError::bad_request());
        }
    }
    if host.is_empty() || host.starts_with('.') || host.ends_with('.') || host.contains(':') {
        return Err(ApiError::bad_request());
    }
    Ok(trimmed.to_string())
}

fn validate_opt_url(raw: Option<String>) -> Result<Option<String>, ApiError> {
    match raw {
        None => Ok(None),
        Some(value) if value.trim().is_empty() => Ok(None),
        Some(value) => validate_https_url(&value).map(Some),
    }
}

fn validate_text(raw: &str, max_chars: usize, allow_empty: bool) -> Result<String, ApiError> {
    if raw.contains('\0') {
        return Err(ApiError::bad_request());
    }
    let trimmed = raw.trim();
    if !allow_empty && trimmed.is_empty() {
        return Err(ApiError::bad_request());
    }
    if trimmed.chars().count() > max_chars {
        return Err(ApiError::bad_request());
    }
    Ok(trimmed.to_string())
}

fn validate_opt_text(raw: Option<String>, max_chars: usize) -> Result<Option<String>, ApiError> {
    match raw {
        None => Ok(None),
        Some(value) => {
            if value.contains('\0') {
                return Err(ApiError::bad_request());
            }
            let trimmed = value.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            if trimmed.chars().count() > max_chars {
                return Err(ApiError::bad_request());
            }
            Ok(Some(trimmed.to_string()))
        }
    }
}

fn validate_key(raw: &str, max_chars: usize) -> Result<String, ApiError> {
    if raw.contains('\0') || raw.chars().any(char::is_control) {
        return Err(ApiError::bad_request());
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().count() > max_chars {
        return Err(ApiError::bad_request());
    }
    Ok(trimmed.to_string())
}

pub fn validate_push_event(req: PushEventRequest) -> Result<ValidatedEvent, ApiError> {
    let channel = normalize_email(&req.channel).ok_or_else(ApiError::bad_request)?;
    let event_id = validate_key(&req.event_id, 128)?;
    let group_key = match req.group_key {
        None => None,
        Some(value) if value.trim().is_empty() => None,
        Some(value) => Some(validate_key(&value, 128)?),
    };
    if req.category.contains('\0') || req.category.chars().any(char::is_control) {
        return Err(ApiError::bad_request());
    }
    let category = req.category.trim().to_string();
    if category.is_empty() || category.len() > 32 {
        return Err(ApiError::bad_request());
    }
    let title = validate_text(&req.title, 160, false)?;
    let body = validate_text(&req.body, 1000, true)?;
    if req.occurred_at <= 0 {
        return Err(ApiError::bad_request());
    }
    let url = validate_opt_url(req.url)?;
    Ok(ValidatedEvent {
        channel,
        event_id,
        group_key,
        level: req.level,
        category,
        title,
        body,
        occurred_at: req.occurred_at,
        url,
    })
}

pub fn validate_resolve_events(req: ResolveEventsRequest) -> Result<ValidatedResolve, ApiError> {
    let channel = normalize_email(&req.channel).ok_or_else(ApiError::bad_request)?;
    let event_id = match req.event_id {
        None => None,
        Some(value) if value.trim().is_empty() => None,
        Some(value) => Some(validate_key(&value, 128)?),
    };
    let group_key = match req.group_key {
        None => None,
        Some(value) if value.trim().is_empty() => None,
        Some(value) => Some(validate_key(&value, 128)?),
    };
    if event_id.is_none() && group_key.is_none() {
        return Err(ApiError::bad_request());
    }
    Ok(ValidatedResolve {
        channel,
        event_id,
        group_key,
    })
}

pub fn validate_put_panel(req: PutPanelRequest) -> Result<ValidatedPanel, ApiError> {
    let channel = normalize_email(&req.channel).ok_or_else(ApiError::bad_request)?;
    let collapsed_text = validate_opt_text(req.collapsed_text, 32)?;
    let headline = validate_text(&req.headline, 120, false)?;
    let subtitle = validate_opt_text(req.subtitle, 200)?;
    if req.updated_at <= 0 {
        return Err(ApiError::bad_request());
    }
    if let Some(ttl) = req.ttl_seconds {
        if !(10..=86_400).contains(&ttl) {
            return Err(ApiError::bad_request());
        }
    }
    if req.metrics.len() > 6 || req.rows.len() > 20 {
        return Err(ApiError::bad_request());
    }
    let mut metrics = Vec::with_capacity(req.metrics.len());
    for metric in req.metrics {
        metrics.push(PanelMetric {
            label: validate_text(&metric.label, 40, false)?,
            value: validate_text(&metric.value, 40, false)?,
            delta: validate_opt_text(metric.delta, 60)?,
            tone: metric.tone,
        });
    }
    let mut seen_ids = HashSet::with_capacity(req.rows.len());
    let mut rows = Vec::with_capacity(req.rows.len());
    for row in req.rows {
        let id = validate_key(&row.id, 64)?;
        if !seen_ids.insert(id.clone()) {
            return Err(ApiError::bad_request());
        }
        rows.push(PanelRow {
            id,
            title: validate_text(&row.title, 160, false)?,
            detail: validate_opt_text(row.detail, 300)?,
            value: validate_opt_text(row.value, 40)?,
            badge: validate_opt_text(row.badge, 40)?,
            tone: row.tone,
            url: validate_opt_url(row.url)?,
        });
    }
    Ok(ValidatedPanel {
        channel,
        panel: PanelSnapshot {
            collapsed_text,
            headline,
            subtitle,
            tone: req.tone,
            updated_at: req.updated_at,
            ttl_seconds: req.ttl_seconds,
            metrics,
            rows,
        },
    })
}
