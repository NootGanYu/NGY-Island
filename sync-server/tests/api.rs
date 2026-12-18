#![allow(clippy::unwrap_used, clippy::expect_used)]

use axum::body::Body;
use axum::http::{HeaderMap, Method, Request, StatusCode};
use axum::Router;
use ngy_sync_server::build_app;
use ngy_sync_server::config::Config;
use serde_json::{json, Value};
use tempfile::TempDir;
use tower::ServiceExt;

fn test_app(registration_code: Option<&str>, session_ttl_ms: i64) -> (Router, TempDir) {
    let dir = tempfile::tempdir().unwrap();
    let config = Config::for_tests(dir.path().join("sync.sqlite"), registration_code, session_ttl_ms);
    (build_app(&config).unwrap(), dir)
}

async fn request(
    app: &Router,
    method: Method,
    uri: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, HeaderMap, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(token) = token {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    let body = match body {
        Some(value) => {
            builder = builder.header("content-type", "application/json");
            Body::from(serde_json::to_vec(&value).unwrap())
        }
        None => Body::empty(),
    };
    let response = app.clone().oneshot(builder.body(body).unwrap()).await.unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let parsed = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes)
            .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).to_string()))
    };
    (status, headers, parsed)
}

async fn register(app: &Router, email: &str) -> String {
    let (status, _, body) = request(
        app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({ "email": email, "password": "correct-horse-battery", "inviteCode": "invite-123" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    body["token"].as_str().unwrap().to_string()
}

#[tokio::test]
async fn health_and_no_store_headers() {
    let (app, _dir) = test_app(Some("invite-123"), 60_000);
    let (status, headers, body) = request(&app, Method::GET, "/health", None, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "status": "ok" }));
    assert_eq!(headers.get("cache-control").unwrap(), "no-store");
}

#[tokio::test]
async fn registration_checks_invite_and_uniqueness() {
    let (closed_app, _dir) = test_app(None, 60_000);
    let (status, _, body) = request(
        &closed_app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({ "email": "a@example.com", "password": "password-123", "inviteCode": "x" })),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"], "registration_closed");

    let (app, _dir) = test_app(Some("invite-123"), 60_000);
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({ "email": "a@example.com", "password": "password-123", "inviteCode": "wrong" })),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"], "invalid_invite");

    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({ "email": "bad", "password": "password-123", "inviteCode": "invite-123" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"], "invalid_request");

    let (status, _, _) = request(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({ "email": "a@example.com", "password": "short", "inviteCode": "invite-123" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let token = register(&app, "A@Example.com").await;
    assert!(!token.is_empty());
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({ "email": "a@example.com", "password": "password-123", "inviteCode": "invite-123" })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"], "email_taken");
}

#[tokio::test]
async fn login_me_logout_and_bad_credentials() {
    let (app, _dir) = test_app(Some("invite-123"), 60_000);
    let _ = register(&app, "user@example.com").await;

    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/login",
        None,
        Some(json!({ "email": "user@example.com", "password": "wrong-password" })),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "invalid_credentials");

    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/login",
        None,
        Some(json!({ "email": "missing@example.com", "password": "wrong-password" })),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "invalid_credentials");

    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/login",
        None,
        Some(json!({ "email": "USER@example.com", "password": "correct-horse-battery" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let token = body["token"].as_str().unwrap().to_string();
    assert_eq!(body["user"]["email"], "user@example.com");

    let (status, _, body) = request(&app, Method::GET, "/api/v1/auth/me", Some(&token), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["user"]["email"], "user@example.com");

    let (status, _, _) = request(&app, Method::POST, "/api/v1/auth/logout", Some(&token), None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _, _) = request(&app, Method::GET, "/api/v1/auth/me", Some(&token), None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let (status, _, _) = request(&app, Method::GET, "/api/v1/sync", None, None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn sync_revision_conflict_and_since() {
    let (app, _dir) = test_app(Some("invite-123"), 60_000);
    let token = register(&app, "sync@example.com").await;

    let (status, _, body) = request(&app, Method::GET, "/api/v1/sync", Some(&token), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "revision": 0, "updatedAt": null, "data": null }));

    let (status, _, _) = request(&app, Method::GET, "/api/v1/sync?since=0", Some(&token), None).await;
    assert_eq!(status, StatusCode::NOT_MODIFIED);

    let first = json!({ "v": 1, "days": { "2026-12-17": { "todos": [], "dailyNote": "hi" } } });
    let (status, _, body) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token),
        Some(json!({ "baseRevision": 0, "data": first })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["revision"], 1);
    assert!(body["updatedAt"].as_i64().unwrap() > 0);

    let (status, _, body) = request(&app, Method::GET, "/api/v1/sync?since=0", Some(&token), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["revision"], 1);
    assert_eq!(body["data"], first);

    let (status, _, _) = request(&app, Method::GET, "/api/v1/sync?since=1", Some(&token), None).await;
    assert_eq!(status, StatusCode::NOT_MODIFIED);

    let second = json!({ "v": 1, "days": { "2026-12-17": { "todos": [], "dailyNote": "v2" } } });
    let (status, _, body) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token),
        Some(json!({ "baseRevision": 0, "data": second })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"], "conflict");
    assert_eq!(body["revision"], 1);
    assert_eq!(body["data"], first);

    let (status, _, body) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token),
        Some(json!({ "baseRevision": 1, "data": second })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["revision"], 2);

    let (status, _, body) = request(&app, Method::GET, "/api/v1/sync?since=1", Some(&token), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["revision"], 2);
    assert_eq!(body["data"], second);
}

#[tokio::test]
async fn users_are_isolated() {
    let (app, _dir) = test_app(Some("invite-123"), 60_000);
    let token_a = register(&app, "a@example.com").await;
    let token_b = register(&app, "b@example.com").await;
    let data = json!({ "v": 1, "days": {}, "scheduledTodos": [] });
    let (status, _, _) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token_a),
        Some(json!({ "baseRevision": 0, "data": data })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, body) = request(&app, Method::GET, "/api/v1/sync", Some(&token_b), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "revision": 0, "updatedAt": null, "data": null }));
}

#[tokio::test]
async fn rejects_invalid_and_oversized_payloads() {
    let (app, _dir) = test_app(Some("invite-123"), 60_000);
    let token = register(&app, "payload@example.com").await;

    let (status, _, body) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token),
        Some(json!({ "baseRevision": 0, "data": [1, 2, 3] })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"], "invalid_request");

    let (status, _, _) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token),
        Some(json!({ "baseRevision": "not-a-number", "data": {} })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let huge = json!({ "v": 1, "pad": "x".repeat(4 * 1024 * 1024 + 128) });
    let (status, _, body) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token),
        Some(json!({ "baseRevision": 0, "data": huge })),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(body["error"], "payload_too_large");
}

#[tokio::test]
async fn expired_sessions_are_rejected() {
    let (app, _dir) = test_app(Some("invite-123"), -1_000);
    let token = register(&app, "expired@example.com").await;
    let (status, _, body) = request(&app, Method::GET, "/api/v1/auth/me", Some(&token), None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "unauthorized");
}

#[tokio::test]
async fn login_rejects_invalid_password_lengths_and_limits_auth_body_size() {
    let (app, _dir) = test_app(Some("invite-123"), 60_000);
    let _ = register(&app, "user@example.com").await;

    let too_long = json!({ "email": "user@example.com", "password": "x".repeat(201) });
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/login",
        None,
        Some(too_long),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "invalid_credentials");

    let too_short = json!({ "email": "user@example.com", "password": "short" });
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/login",
        None,
        Some(too_short),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "invalid_credentials");

    let huge = json!({ "email": "user@example.com", "password": "x".repeat(80 * 1024) });
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/api/v1/auth/login",
        None,
        Some(huge),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(body["error"], "payload_too_large");
}

#[tokio::test]
async fn expired_sessions_are_purged_during_authentication() {
    let dir = tempfile::tempdir().unwrap();
    let db_path = dir.path().join("sync.sqlite");
    let config = Config::for_tests(db_path.clone(), Some("invite-123"), -1_000);
    let app = build_app(&config).unwrap();
    let token = register(&app, "purge@example.com").await;
    let session_count = || {
        let conn = rusqlite::Connection::open(&db_path).unwrap();
        conn.query_row("SELECT COUNT(*) FROM sessions", [], |row| {
            row.get::<_, i64>(0)
        })
        .unwrap()
    };
    assert_eq!(session_count(), 1);

    let (status, _, body) = request(&app, Method::GET, "/api/v1/auth/me", Some(&token), None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "unauthorized");
    assert_eq!(session_count(), 0);
}

#[tokio::test]
async fn unknown_routes_and_method_errors_keep_no_store_cache_control() {
    let (app, _dir) = test_app(Some("invite-123"), 60_000);

    let (status, headers, body) = request(&app, Method::GET, "/nope", None, None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"], "not_found");
    assert_eq!(headers.get("cache-control").unwrap(), "no-store");

    let (status, headers, _) = request(&app, Method::POST, "/health", None, None).await;
    assert_eq!(status, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(headers.get("cache-control").unwrap(), "no-store");
}

#[tokio::test]
async fn data_survives_restart_and_backup() {
    let dir = tempfile::tempdir().unwrap();
    let db_path = dir.path().join("sync.sqlite");
    let config = Config::for_tests(db_path.clone(), Some("invite-123"), 60_000);
    let app = build_app(&config).unwrap();
    let token = register(&app, "restart@example.com").await;
    let data = json!({ "v": 1, "days": { "2026-12-17": { "todos": [], "dailyNote": "persisted" } } });
    let (status, _, _) = request(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&token),
        Some(json!({ "baseRevision": 0, "data": data })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    drop(app);

    let backup_path = dir.path().join("backup.sqlite");
    ngy_sync_server::db::backup_database(&db_path, &backup_path).unwrap();
    assert!(backup_path.exists());

    let reopened = build_app(&config).unwrap();
    let (status, _, body) = request(&reopened, Method::GET, "/api/v1/sync", Some(&token), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["revision"], 1);
    assert_eq!(body["data"], data);

    let backup_config = Config::for_tests(backup_path, Some("invite-123"), 60_000);
    let from_backup = build_app(&backup_config).unwrap();
    let (status, _, body) = request(&from_backup, Method::GET, "/api/v1/sync", Some(&token), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["data"], data);
}
