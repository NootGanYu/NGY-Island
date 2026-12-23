//! Dianguanjia push plugin backend: internal push ingestion, SQLite persistence, and desktop SSE.

pub mod hub;
pub mod store;
pub mod types;

use std::convert::Infallible;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::rejection::{JsonRejection, QueryRejection};
use axum::extract::{DefaultBodyLimit, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::sse::{Event, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::json;
use tokio::sync::{broadcast, mpsc};

use crate::auth::{constant_time_eq, now_ms};
use crate::error::ApiError;
use crate::handlers::{authenticate, bearer_token, json_response, parse_json, AuthSession};
use crate::AppState;

use self::hub::{BroadcastMessage, SseReceiverStream};
use self::store::{PushEventOutcome, StreamReplay};
use self::types::{
    validate_push_event, validate_put_panel, validate_resolve_events, PushEventRequest,
    PutPanelRequest, ResolveEventsRequest, MAX_EVENT_BODY_BYTES, MAX_PANEL_BODY_BYTES,
};

const HEARTBEAT_INTERVAL: Duration = Duration::from_secs(25);
const SSE_BUFFER_SIZE: usize = 128;

#[derive(Deserialize)]
pub struct StreamQuery {
    since: Option<u64>,
}

pub fn internal_routes() -> Router<Arc<AppState>> {
    let event_routes = Router::new()
        .route("/internal/dianguanjia/v1/events", post(post_event))
        .route(
            "/internal/dianguanjia/v1/events/resolve",
            post(resolve_events),
        )
        .layer(DefaultBodyLimit::max(MAX_EVENT_BODY_BYTES));
    let panel_routes = Router::new()
        .route("/internal/dianguanjia/v1/panel", put(put_panel))
        .layer(DefaultBodyLimit::max(MAX_PANEL_BODY_BYTES));
    event_routes.merge(panel_routes)
}

pub fn desktop_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/api/v1/dianguanjia/snapshot", get(get_snapshot))
        .route("/api/v1/dianguanjia/stream", get(get_stream))
}

fn require_enabled(state: &AppState) -> Result<(), ApiError> {
    if !state.dianguanjia.enabled {
        return Err(ApiError::status(StatusCode::NOT_FOUND, "disabled"));
    }
    Ok(())
}

fn require_push_token(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    require_enabled(state)?;
    let expected = state
        .dianguanjia
        .push_token
        .as_deref()
        .filter(|token| token.len() >= 32)
        .ok_or_else(ApiError::unauthorized)?;
    let provided = bearer_token(headers)?;
    if !constant_time_eq(expected.as_bytes(), provided.as_bytes()) {
        return Err(ApiError::unauthorized());
    }
    Ok(())
}

async fn require_allowed_session(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<AuthSession, ApiError> {
    require_enabled(state)?;
    let session = authenticate(state, headers).await?;
    if !state.dianguanjia.is_email_allowed(&session.user.email) {
        return Err(ApiError::status(StatusCode::FORBIDDEN, "forbidden"));
    }
    Ok(session)
}

pub async fn post_event(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<PushEventRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    require_push_token(&state, &headers)?;
    let request = parse_json(payload)?;
    let validated = validate_push_event(request)?;
    let channel = validated.channel.clone();
    let hub = Arc::clone(&state.dianguanjia_hub);
    let outcome = state
        .db
        .run(move |conn| {
            let outcome = store::push_event(conn, validated)?;
            if let PushEventOutcome::Accepted {
                seq,
                ref payload_json,
                ..
            } = outcome
            {
                // Publish while holding the serialized DB connection so broadcast order matches seq.
                hub.publish(
                    &channel,
                    BroadcastMessage {
                        seq,
                        kind: "event",
                        payload_json: payload_json.clone(),
                    },
                );
            }
            Ok(outcome)
        })
        .await?;
    match outcome {
        PushEventOutcome::Duplicate { seq } => Ok(json_response(
            StatusCode::OK,
            json!({ "status": "duplicate", "seq": seq }),
        )),
        PushEventOutcome::Accepted { seq, .. } => Ok(json_response(
            StatusCode::CREATED,
            json!({ "status": "accepted", "seq": seq }),
        )),
    }
}

pub async fn resolve_events(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<ResolveEventsRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    require_push_token(&state, &headers)?;
    let request = parse_json(payload)?;
    let validated = validate_resolve_events(request)?;
    let channel = validated.channel.clone();
    let hub = Arc::clone(&state.dianguanjia_hub);
    let outcome = state
        .db
        .run(move |conn| {
            let outcome = store::resolve_events(conn, validated)?;
            if let Some(ref payload_json) = outcome.payload_json {
                hub.publish(
                    &channel,
                    BroadcastMessage {
                        seq: outcome.seq,
                        kind: "resolve",
                        payload_json: payload_json.clone(),
                    },
                );
            }
            Ok(outcome)
        })
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "resolved": outcome.resolved, "seq": outcome.seq }),
    ))
}

pub async fn put_panel(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    payload: Result<Json<PutPanelRequest>, JsonRejection>,
) -> Result<Response, ApiError> {
    require_push_token(&state, &headers)?;
    let request = parse_json(payload)?;
    let validated = validate_put_panel(request)?;
    let channel = validated.channel.clone();
    let hub = Arc::clone(&state.dianguanjia_hub);
    let outcome = state
        .db
        .run(move |conn| {
            let outcome = store::put_panel(conn, validated)?;
            hub.publish(
                &channel,
                BroadcastMessage {
                    seq: outcome.seq,
                    kind: "panel",
                    payload_json: outcome.payload_json.clone(),
                },
            );
            Ok(outcome)
        })
        .await?;
    Ok(json_response(
        StatusCode::OK,
        json!({ "status": "saved", "seq": outcome.seq }),
    ))
}

pub async fn get_snapshot(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let session = require_allowed_session(&state, &headers).await?;
    let channel = session.user.email;
    let snapshot = state
        .db
        .run(move |conn| store::get_snapshot(conn, &channel))
        .await?;
    Ok(json_response(StatusCode::OK, snapshot))
}

pub async fn get_stream(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    query: Result<Query<StreamQuery>, QueryRejection>,
) -> Result<Response, ApiError> {
    let session = require_allowed_session(&state, &headers).await?;
    let Query(query) = query.map_err(|_| ApiError::bad_request())?;
    let channel = session.user.email;

    // Subscribe before querying SQLite so live messages emitted during replay are never lost.
    let mut broadcast_rx = state.dianguanjia_hub.subscribe(&channel);
    let replay_channel = channel.clone();
    let replay = state
        .db
        .run(move |conn| store::get_stream_replay(conn, &replay_channel, query.since))
        .await?;

    let (tx, rx) = mpsc::channel::<Result<Event, Infallible>>(SSE_BUFFER_SIZE);
    tokio::spawn(async move {
        let mut last_seq = match replay {
            StreamReplay::Reset { cursor } => {
                let reset_data = json!({ "cursor": cursor }).to_string();
                if tx
                    .send(Ok(Event::default().event("reset").data(reset_data)))
                    .await
                    .is_err()
                {
                    return;
                }
                let ready_data = json!({ "cursor": cursor, "baseline": true }).to_string();
                if tx
                    .send(Ok(Event::default().event("ready").data(ready_data)))
                    .await
                    .is_err()
                {
                    return;
                }
                cursor
            }
            StreamReplay::CatchUp { cursor, entries } => {
                for entry in entries {
                    let event = Event::default().event(entry.kind).data(entry.payload_json);
                    if tx.send(Ok(event)).await.is_err() {
                        return;
                    }
                }
                let ready_data = json!({ "cursor": cursor, "baseline": true }).to_string();
                if tx
                    .send(Ok(Event::default().event("ready").data(ready_data)))
                    .await
                    .is_err()
                {
                    return;
                }
                cursor
            }
        };

        let mut heartbeat = tokio::time::interval(HEARTBEAT_INTERVAL);
        heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        heartbeat.tick().await;

        loop {
            tokio::select! {
                _ = tx.closed() => break,
                _ = heartbeat.tick() => {
                    let data = json!({ "ts": now_ms() }).to_string();
                    if tx.send(Ok(Event::default().event("heartbeat").data(data))).await.is_err() {
                        break;
                    }
                }
                received = broadcast_rx.recv() => {
                    match received {
                        Ok(msg) => {
                            if msg.seq <= last_seq {
                                continue;
                            }
                            last_seq = msg.seq;
                            let event = Event::default().event(msg.kind).data(msg.payload_json);
                            if tx.send(Ok(event)).await.is_err() {
                                break;
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => {
                            let data = json!({ "cursor": last_seq }).to_string();
                            let _ = tx.send(Ok(Event::default().event("reset").data(data))).await;
                            break;
                        }
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
            }
        }
    });

    let mut response = Sse::new(SseReceiverStream::new(rx)).into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store"),
    );
    response.headers_mut().insert(
        header::HeaderName::from_static("x-accel-buffering"),
        HeaderValue::from_static("no"),
    );
    Ok(response)
}
