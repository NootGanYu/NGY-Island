//! Single-flight SSE connection lifecycle, exponential backoff, and event emission.

use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use tauri::{AppHandle, Emitter};

use crate::system::todo_cloud_sync::{self, StoredSession};

use super::client::{self, ClientError};
use super::types::{
    apply_resolve, backoff_delay_secs, upsert_event, DianguanjiaEvent, DianguanjiaPanel,
    DianguanjiaStateSnapshot, DianguanjiaStatus, SseFrame, SseParser, MAX_CACHED_EVENTS,
    STATE_CHANGED_EVENT,
};

// Server sends heartbeat every 25s; 65s idle triggers reconnect on half-open sockets.
const STREAM_IDLE_TIMEOUT: Duration = Duration::from_secs(65);

struct ServiceInner {
    snapshot: DianguanjiaStateSnapshot,
    generation: u64,
    task: Option<tauri::async_runtime::JoinHandle<()>>,
}

struct DianguanjiaService {
    inner: Mutex<ServiceInner>,
}

static SERVICE: OnceLock<DianguanjiaService> = OnceLock::new();

fn service() -> &'static DianguanjiaService {
    SERVICE.get_or_init(|| DianguanjiaService {
        inner: Mutex::new(ServiceInner {
            snapshot: DianguanjiaStateSnapshot::disabled(),
            generation: 0,
            task: None,
        }),
    })
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

fn lock_inner() -> std::sync::MutexGuard<'static, ServiceInner> {
    service()
        .inner
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn emit_snapshot(app: &AppHandle, snapshot: &DianguanjiaStateSnapshot) {
    let _ = app.emit(STATE_CHANGED_EVENT, snapshot);
}

pub fn current_snapshot() -> DianguanjiaStateSnapshot {
    let mut snap = lock_inner().snapshot.clone();
    snap.is_live = false;
    snap.live_event = None;
    snap
}

pub fn set_enabled(app: &AppHandle, enabled: bool) -> DianguanjiaStateSnapshot {
    let (generation, snapshot) = {
        let mut inner = lock_inner();
        if !enabled {
            inner.generation = inner.generation.wrapping_add(1);
            if let Some(handle) = inner.task.take() {
                handle.abort();
            }
            inner.snapshot = DianguanjiaStateSnapshot::disabled();
            let snap = inner.snapshot.clone();
            drop(inner);
            emit_snapshot(app, &snap);
            return snap;
        }
        if inner.snapshot.enabled && inner.task.is_some() {
            let mut snap = inner.snapshot.clone();
            snap.is_live = false;
            snap.live_event = None;
            return snap;
        }
        inner.generation = inner.generation.wrapping_add(1);
        if let Some(handle) = inner.task.take() {
            handle.abort();
        }
        inner.snapshot.enabled = true;
        inner.snapshot.status = DianguanjiaStatus::Connecting;
        inner.snapshot.error_code = None;
        inner.snapshot.is_live = false;
        inner.snapshot.live_event = None;
        (inner.generation, inner.snapshot.clone())
    };

    emit_snapshot(app, &snapshot);
    spawn_worker(app.clone(), generation);
    snapshot
}

pub fn reconnect(app: &AppHandle) -> DianguanjiaStateSnapshot {
    let (generation, snapshot) = {
        let mut inner = lock_inner();
        if !inner.snapshot.enabled {
            return inner.snapshot.clone();
        }
        inner.generation = inner.generation.wrapping_add(1);
        if let Some(handle) = inner.task.take() {
            handle.abort();
        }
        inner.snapshot.status = DianguanjiaStatus::Connecting;
        inner.snapshot.error_code = None;
        inner.snapshot.is_live = false;
        inner.snapshot.live_event = None;
        (inner.generation, inner.snapshot.clone())
    };

    emit_snapshot(app, &snapshot);
    spawn_worker(app.clone(), generation);
    snapshot
}

pub fn on_session_changed(app: &AppHandle) {
    let enabled = lock_inner().snapshot.enabled;
    if enabled {
        let _ = reconnect(app);
    }
}

pub fn shutdown() {
    let mut inner = lock_inner();
    inner.generation = inner.generation.wrapping_add(1);
    if let Some(handle) = inner.task.take() {
        handle.abort();
    }
    inner.snapshot = DianguanjiaStateSnapshot::disabled();
}

fn spawn_worker(app: AppHandle, generation: u64) {
    let handle = tauri::async_runtime::spawn(async move {
        run_worker(app, generation).await;
    });
    let mut inner = lock_inner();
    if inner.generation == generation && inner.snapshot.enabled {
        inner.task = Some(handle);
    } else {
        handle.abort();
    }
}

fn is_active(generation: u64) -> bool {
    let inner = lock_inner();
    inner.generation == generation && inner.snapshot.enabled
}

fn update_and_emit<F>(app: &AppHandle, generation: u64, mutate: F) -> bool
where
    F: FnOnce(&mut DianguanjiaStateSnapshot),
{
    let snapshot = {
        let mut inner = lock_inner();
        if inner.generation != generation || !inner.snapshot.enabled {
            return false;
        }
        inner.snapshot.is_live = false;
        inner.snapshot.live_event = None;
        mutate(&mut inner.snapshot);
        inner.snapshot.clone()
    };
    emit_snapshot(app, &snapshot);
    true
}

async fn run_worker(app: AppHandle, generation: u64) {
    let mut attempt: usize = 0;
    let mut need_snapshot = true;

    loop {
        if !is_active(generation) {
            return;
        }

        let session = match todo_cloud_sync::load_current_session(false).await {
            Ok(Some(session)) => session,
            Ok(None) => {
                update_and_emit(&app, generation, |snap| {
                    snap.status = DianguanjiaStatus::SignedOut;
                    snap.email = None;
                    snap.server_url = None;
                    snap.panel = None;
                    snap.events.clear();
                    snap.cursor = 0;
                    snap.error_code = None;
                });
                return;
            }
            Err(_) => {
                update_and_emit(&app, generation, |snap| {
                    snap.status = DianguanjiaStatus::SignedOut;
                    snap.email = None;
                    snap.server_url = None;
                    snap.error_code = Some("dianguanjia:credential_access".to_string());
                });
                return;
            }
        };

        let account_changed = {
            let inner = lock_inner();
            inner.snapshot.email.as_deref() != Some(session.email.as_str())
                || inner.snapshot.server_url.as_deref() != Some(session.server_url.as_str())
        };
        if account_changed {
            need_snapshot = true;
            update_and_emit(&app, generation, |snap| {
                snap.email = Some(session.email.clone());
                snap.server_url = Some(session.server_url.clone());
                snap.panel = None;
                snap.events.clear();
                snap.cursor = 0;
            });
        }

        if need_snapshot {
            match client::fetch_snapshot(&session).await {
                Ok(server_snap) => {
                    need_snapshot = false;
                    let mut events = server_snap.events;
                    events.truncate(MAX_CACHED_EVENTS);
                    if !update_and_emit(&app, generation, |snap| {
                        snap.email = Some(session.email.clone());
                        snap.server_url = Some(session.server_url.clone());
                        snap.cursor = server_snap.cursor;
                        snap.panel = server_snap.panel;
                        snap.events = events;
                        snap.error_code = None;
                    }) {
                        return;
                    }
                }
                Err(error) => {
                    if !handle_client_error(&app, generation, &session, error, &mut attempt).await {
                        return;
                    }
                    continue;
                }
            }
        }

        let since = lock_inner().snapshot.cursor;
        match client::open_stream(&session, Some(since)).await {
            Ok(response) => match consume_stream(&app, generation, response).await {
                StreamExit::Reset => {
                    attempt = 0;
                    need_snapshot = true;
                    continue;
                }
                StreamExit::Stopped => return,
                StreamExit::Disconnected { saw_ready } => {
                    if saw_ready {
                        attempt = 0;
                    }
                    if !wait_backoff(&app, generation, None, &mut attempt).await {
                        return;
                    }
                }
            },
            Err(error) => {
                if !handle_client_error(&app, generation, &session, error, &mut attempt).await {
                    return;
                }
            }
        }
    }
}

async fn handle_client_error(
    app: &AppHandle,
    generation: u64,
    session: &StoredSession,
    error: ClientError,
    attempt: &mut usize,
) -> bool {
    match error {
        ClientError::Unauthorized => {
            todo_cloud_sync::invalidate_session(session.clone()).await;
            update_and_emit(app, generation, |snap| {
                snap.status = DianguanjiaStatus::SignedOut;
                snap.email = None;
                snap.server_url = None;
                snap.panel = None;
                snap.events.clear();
                snap.cursor = 0;
                snap.error_code = Some("dianguanjia:unauthorized".to_string());
            });
            false
        }
        ClientError::Forbidden => {
            update_and_emit(app, generation, |snap| {
                snap.status = DianguanjiaStatus::Forbidden;
                snap.error_code = Some("dianguanjia:forbidden".to_string());
            });
            false
        }
        ClientError::DisabledOnServer => {
            update_and_emit(app, generation, |snap| {
                snap.status = DianguanjiaStatus::DisabledOnServer;
                snap.error_code = Some("dianguanjia:disabled".to_string());
            });
            false
        }
        ClientError::Network(code) => wait_backoff(app, generation, Some(code), attempt).await,
    }
}

async fn wait_backoff(
    app: &AppHandle,
    generation: u64,
    error_code: Option<String>,
    attempt: &mut usize,
) -> bool {
    let delay = backoff_delay_secs(*attempt);
    *attempt = attempt.saturating_add(1);
    if !update_and_emit(app, generation, |snap| {
        snap.status = DianguanjiaStatus::Reconnecting;
        snap.error_code = error_code;
    }) {
        return false;
    }
    tokio::time::sleep(Duration::from_secs(delay)).await;
    is_active(generation)
}

enum StreamExit {
    Reset,
    Disconnected { saw_ready: bool },
    Stopped,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReadyPayload {
    cursor: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PanelFramePayload {
    seq: u64,
    panel: DianguanjiaPanel,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EventFramePayload {
    seq: u64,
    event: DianguanjiaEvent,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResolveFramePayload {
    seq: u64,
    #[serde(default)]
    event_ids: Vec<String>,
    #[serde(default)]
    group_key: Option<String>,
}

async fn consume_stream(
    app: &AppHandle,
    generation: u64,
    mut response: reqwest::Response,
) -> StreamExit {
    let mut parser = SseParser::new();
    let mut baseline_ready = false;

    loop {
        if !is_active(generation) {
            return StreamExit::Stopped;
        }
        let next_chunk = tokio::time::timeout(STREAM_IDLE_TIMEOUT, response.chunk()).await;
        let Ok(chunk_result) = next_chunk else {
            return StreamExit::Disconnected {
                saw_ready: baseline_ready,
            };
        };
        let Ok(Some(bytes)) = chunk_result else {
            return StreamExit::Disconnected {
                saw_ready: baseline_ready,
            };
        };
        for frame in parser.push_chunk(&bytes) {
            match handle_frame(app, generation, frame, &mut baseline_ready) {
                FrameAction::Continue => {}
                FrameAction::Reset => return StreamExit::Reset,
                FrameAction::Stop => return StreamExit::Stopped,
            }
        }
    }
}

enum FrameAction {
    Continue,
    Reset,
    Stop,
}

fn handle_frame(
    app: &AppHandle,
    generation: u64,
    frame: SseFrame,
    baseline_ready: &mut bool,
) -> FrameAction {
    match frame.event.as_str() {
        "heartbeat" => FrameAction::Continue,
        "reset" => FrameAction::Reset,
        "ready" => {
            *baseline_ready = true;
            let cursor = serde_json::from_str::<ReadyPayload>(&frame.data)
                .ok()
                .map(|payload| payload.cursor);
            let ok = update_and_emit(app, generation, |snap| {
                snap.status = DianguanjiaStatus::Connected;
                snap.last_connected_at = Some(now_ms());
                snap.error_code = None;
                if let Some(cursor) = cursor {
                    snap.cursor = snap.cursor.max(cursor);
                }
            });
            if ok {
                FrameAction::Continue
            } else {
                FrameAction::Stop
            }
        }
        "panel" => {
            let Ok(payload) = serde_json::from_str::<PanelFramePayload>(&frame.data) else {
                return FrameAction::Continue;
            };
            let ok = update_and_emit(app, generation, |snap| {
                snap.cursor = snap.cursor.max(payload.seq);
                snap.panel = Some(payload.panel);
            });
            if ok {
                FrameAction::Continue
            } else {
                FrameAction::Stop
            }
        }
        "event" => {
            let Ok(payload) = serde_json::from_str::<EventFramePayload>(&frame.data) else {
                return FrameAction::Continue;
            };
            let is_live_arrival = *baseline_ready;
            let ok = update_and_emit(app, generation, |snap| {
                snap.cursor = snap.cursor.max(payload.seq);
                let inserted = upsert_event(&mut snap.events, payload.event.clone());
                if is_live_arrival && inserted {
                    snap.is_live = true;
                    snap.live_event = Some(payload.event);
                }
            });
            if ok {
                FrameAction::Continue
            } else {
                FrameAction::Stop
            }
        }
        "resolve" => {
            let Ok(payload) = serde_json::from_str::<ResolveFramePayload>(&frame.data) else {
                return FrameAction::Continue;
            };
            let ok = update_and_emit(app, generation, |snap| {
                snap.cursor = snap.cursor.max(payload.seq);
                apply_resolve(
                    &mut snap.events,
                    &payload.event_ids,
                    payload.group_key.as_deref(),
                );
            });
            if ok {
                FrameAction::Continue
            } else {
                FrameAction::Stop
            }
        }
        _ => FrameAction::Continue,
    }
}
