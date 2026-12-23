#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::time::Duration;

use axum::body::Body;
use axum::http::{HeaderMap, Method, Request, StatusCode};
use axum::Router;
use futures_util::StreamExt;
use ngy_sync_server::build_app;
use ngy_sync_server::config::{Config, DianguanjiaConfig};
use serde_json::{json, Value};
use tempfile::TempDir;
use tower::ServiceExt;

const TEST_PUSH_TOKEN: &str = "dgj-test-push-token-0123456789abcdef0123456789";

fn test_app(allowed_emails: Vec<&str>) -> (Router, TempDir) {
    let dir = tempfile::tempdir().unwrap();
    let mut config = Config::for_tests(dir.path().join("sync.sqlite"), Some("invite-123"), 60_000);
    config.dianguanjia = DianguanjiaConfig::for_tests(
        true,
        Some(TEST_PUSH_TOKEN),
        allowed_emails.into_iter().map(str::to_string).collect(),
    );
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
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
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

fn sample_event(event_id: &str, group_key: &str) -> Value {
    json!({
        "channel": "owner@fbkjsj.cn",
        "eventId": event_id,
        "groupKey": group_key,
        "level": "warning",
        "category": "cpc",
        "title": "招牌拌饭余额不足",
        "body": "当前余额 ¥48.20",
        "occurredAt": 1797953600000_i64,
        "url": "https://fbkjsj.cn:18083/merchant/cpc?shop=02"
    })
}

fn sample_panel(headline: &str) -> Value {
    json!({
        "channel": "owner@fbkjsj.cn",
        "collapsedText": "3 店异常",
        "headline": headline,
        "subtitle": "美团 14 家营业中",
        "tone": "warning",
        "updatedAt": 1797953600000_i64,
        "ttlSeconds": 300,
        "metrics": [
            { "label": "今日预计收入", "value": "¥12,480", "delta": "+8.4%", "tone": "success" }
        ],
        "rows": [
            {
                "id": "shop-01",
                "title": "黄焖鸡米饭",
                "detail": "登录态已过期",
                "value": "待重登",
                "badge": "会话过期",
                "tone": "danger",
                "url": "https://fbkjsj.cn:18083/merchant/sessions?shop=01"
            }
        ]
    })
}

async fn next_sse_chunk(
    stream: &mut (impl futures_util::Stream<Item = Result<axum::body::Bytes, axum::Error>> + Unpin),
) -> String {
    let chunk = tokio::time::timeout(Duration::from_secs(2), stream.next())
        .await
        .expect("timed out waiting for SSE chunk")
        .expect("SSE stream ended unexpectedly")
        .expect("SSE chunk error");
    String::from_utf8_lossy(&chunk).to_string()
}

#[tokio::test]
async fn disabled_by_default_returns_404_disabled() {
    let dir = tempfile::tempdir().unwrap();
    let config = Config::for_tests(dir.path().join("sync.sqlite"), Some("invite-123"), 60_000);
    let app = build_app(&config).unwrap();
    let token = register(&app, "owner@fbkjsj.cn").await;

    let (status, _, body) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(sample_event("evt-1", "cpc:1")),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"], "disabled");

    let (status, _, body) = request(
        &app,
        Method::GET,
        "/api/v1/dianguanjia/snapshot",
        Some(&token),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"], "disabled");
}

#[tokio::test]
async fn fail_closed_without_allowlist_or_short_push_token() {
    let dir = tempfile::tempdir().unwrap();
    let mut config = Config::for_tests(dir.path().join("sync.sqlite"), Some("invite-123"), 60_000);
    config.dianguanjia = DianguanjiaConfig::for_tests(true, Some("too-short"), vec![]);
    let app = build_app(&config).unwrap();
    let token = register(&app, "owner@fbkjsj.cn").await;

    let (status, _, body) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some("too-short"),
        Some(sample_event("evt-1", "cpc:1")),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "unauthorized");

    let (status, _, body) = request(
        &app,
        Method::GET,
        "/api/v1/dianguanjia/snapshot",
        Some(&token),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"], "forbidden");
}

#[tokio::test]
async fn internal_auth_idempotency_resolve_panel_and_allowlist() {
    let (app, _dir) = test_app(vec!["owner@fbkjsj.cn"]);
    let owner_token = register(&app, "owner@fbkjsj.cn").await;
    let other_token = register(&app, "other@fbkjsj.cn").await;

    // Missing or wrong push token is rejected.
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some("wrong-token"),
        Some(sample_event("evt-1", "cpc:1")),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "unauthorized");

    // Non-allowlisted email gets 403 forbidden.
    let (status, _, body) = request(
        &app,
        Method::GET,
        "/api/v1/dianguanjia/snapshot",
        Some(&other_token),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"], "forbidden");

    // Push event + duplicate idempotency.
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(sample_event("evt-1", "cpc:1")),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["status"], "accepted");
    let seq1 = body["seq"].as_u64().unwrap();

    let (status, _, dup) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(sample_event("evt-1", "cpc:1")),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(dup["status"], "duplicate");
    assert_eq!(dup["seq"], seq1);

    // Push panel & replace panel.
    let (status, _, body) = request(
        &app,
        Method::PUT,
        "/internal/dianguanjia/v1/panel",
        Some(TEST_PUSH_TOKEN),
        Some(sample_panel("3 家门店需要处理")),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "saved");

    let (status, headers, snap) = request(
        &app,
        Method::GET,
        "/api/v1/dianguanjia/snapshot",
        Some(&owner_token),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers.get("cache-control").unwrap(), "no-store");
    assert_eq!(snap["channel"], "owner@fbkjsj.cn");
    assert_eq!(snap["panel"]["headline"], "3 家门店需要处理");
    assert_eq!(snap["events"].as_array().unwrap().len(), 1);

    // Resolve by groupKey removes from unresolved snapshot.
    let (status, _, res) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events/resolve",
        Some(TEST_PUSH_TOKEN),
        Some(json!({ "channel": "owner@fbkjsj.cn", "groupKey": "cpc:1" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(res["resolved"], 1);

    let (_, _, snap2) = request(
        &app,
        Method::GET,
        "/api/v1/dianguanjia/snapshot",
        Some(&owner_token),
        None,
    )
    .await;
    assert_eq!(snap2["events"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn validation_rejects_unsafe_urls_unknown_fields_and_limits() {
    let (app, _dir) = test_app(vec!["owner@fbkjsj.cn"]);

    for bad_url in [
        "http://example.com/a",
        "javascript:alert(1)",
        "file:///etc/passwd",
        "https://user:pass@example.com/a",
    ] {
        let mut evt = sample_event("evt-bad-url", "g");
        evt["url"] = json!(bad_url);
        let (status, _, _) = request(
            &app,
            Method::POST,
            "/internal/dianguanjia/v1/events",
            Some(TEST_PUSH_TOKEN),
            Some(evt),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "should reject {bad_url}");
    }

    // Unknown fields rejected.
    let mut unknown = sample_event("evt-unknown", "g");
    unknown["extraField"] = json!("nope");
    let (status, _, _) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(unknown),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Oversized event payload (>32 KiB) returns 413.
    let mut huge_evt = sample_event("evt-huge", "g");
    huge_evt["body"] = json!("a".repeat(40 * 1024));
    let (status, _, body) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(huge_evt),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(body["error"], "payload_too_large");

    // Panel > 6 metrics or duplicate row id rejected.
    let mut bad_panel = sample_panel("ok");
    bad_panel["metrics"] = json!((0..7)
        .map(|i| json!({ "label": format!("m{i}"), "value": "1" }))
        .collect::<Vec<_>>());
    let (status, _, _) = request(
        &app,
        Method::PUT,
        "/internal/dianguanjia/v1/panel",
        Some(TEST_PUSH_TOKEN),
        Some(bad_panel),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let mut dup_rows = sample_panel("ok");
    dup_rows["rows"] = json!([
        { "id": "dup", "title": "A" },
        { "id": "dup", "title": "B" }
    ]);
    let (status, _, _) = request(
        &app,
        Method::PUT,
        "/internal/dianguanjia/v1/panel",
        Some(TEST_PUSH_TOKEN),
        Some(dup_rows),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn sse_live_broadcast_catchup_and_duplicate_suppression() {
    let (app, _dir) = test_app(vec!["owner@fbkjsj.cn"]);
    let owner_token = register(&app, "owner@fbkjsj.cn").await;

    // Seed one event before connecting.
    let (status, _, _) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(sample_event("evt-seed", "g1")),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    // Connect with since=0 -> replays evt-seed then emits ready.
    let req = Request::builder()
        .method(Method::GET)
        .uri("/api/v1/dianguanjia/stream?since=0")
        .header("authorization", format!("Bearer {owner_token}"))
        .body(Body::empty())
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(resp.headers().get("cache-control").unwrap(), "no-store");
    assert_eq!(resp.headers().get("x-accel-buffering").unwrap(), "no");
    let mut stream = resp.into_body().into_data_stream();

    let mut initial = String::new();
    while !initial.contains("event: ready") {
        initial.push_str(&next_sse_chunk(&mut stream).await);
    }
    assert!(initial.contains("event: event"), "{initial}");
    assert!(initial.contains("evt-seed"), "{initial}");

    // Duplicate push must NOT broadcast.
    let (status, _, _) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(sample_event("evt-seed", "g1")),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    // Push live panel + live event + resolve.
    let (status, _, _) = request(
        &app,
        Method::PUT,
        "/internal/dianguanjia/v1/panel",
        Some(TEST_PUSH_TOKEN),
        Some(sample_panel("实时快照")),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (status, _, _) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events",
        Some(TEST_PUSH_TOKEN),
        Some(sample_event("evt-live", "g2")),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let (status, _, _) = request(
        &app,
        Method::POST,
        "/internal/dianguanjia/v1/events/resolve",
        Some(TEST_PUSH_TOKEN),
        Some(json!({ "channel": "owner@fbkjsj.cn", "eventId": "evt-live" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let mut live_buf = String::new();
    while !live_buf.contains("event: resolve") {
        live_buf.push_str(&next_sse_chunk(&mut stream).await);
    }
    assert!(live_buf.contains("event: panel"), "{live_buf}");
    assert!(live_buf.contains("实时快照"), "{live_buf}");
    assert!(live_buf.contains("event: event"), "{live_buf}");
    assert!(live_buf.contains("evt-live"), "{live_buf}");
    assert!(!live_buf.contains("evt-seed"), "duplicate event should not broadcast: {live_buf}");
}

#[tokio::test]
async fn retention_cap_7day_prune_and_sse_reset() {
    let dir = tempfile::tempdir().unwrap();
    let db_path = dir.path().join("sync.sqlite");
    let mut config = Config::for_tests(db_path.clone(), Some("invite-123"), 60_000);
    config.dianguanjia = DianguanjiaConfig::for_tests(
        true,
        Some(TEST_PUSH_TOKEN),
        vec!["owner@fbkjsj.cn".to_string()],
    );
    let app = build_app(&config).unwrap();
    let owner_token = register(&app, "owner@fbkjsj.cn").await;

    // Push 205 events -> capped at 200, earliest pruned.
    for i in 1..=205 {
        let (status, _, _) = request(
            &app,
            Method::POST,
            "/internal/dianguanjia/v1/events",
            Some(TEST_PUSH_TOKEN),
            Some(sample_event(&format!("evt-{i:03}"), "batch")),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
    }

    let (_, _, snap) = request(
        &app,
        Method::GET,
        "/api/v1/dianguanjia/snapshot",
        Some(&owner_token),
        None,
    )
    .await;
    assert_eq!(snap["events"].as_array().unwrap().len(), 200);
    assert_eq!(snap["cursor"], 205);

    // Backdate one event older than 7 days and verify snapshot prunes it.
    {
        let conn = rusqlite::Connection::open(&db_path).unwrap();
        let old_ts = ngy_sync_server::auth::now_ms() - 8 * 86_400_000;
        conn.execute(
            "UPDATE dgj_events SET received_at = ?1 WHERE event_id = 'evt-205'",
            rusqlite::params![old_ts],
        )
        .unwrap();
    }
    let (_, _, snap_after_age) = request(
        &app,
        Method::GET,
        "/api/v1/dianguanjia/snapshot",
        Some(&owner_token),
        None,
    )
    .await;
    assert_eq!(snap_after_age["events"].as_array().unwrap().len(), 199);

    // Connect SSE with since=1 (behind retention window) -> receives reset event.
    let req = Request::builder()
        .method(Method::GET)
        .uri("/api/v1/dianguanjia/stream?since=1")
        .header("authorization", format!("Bearer {owner_token}"))
        .body(Body::empty())
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let mut stream = resp.into_body().into_data_stream();
    let first = next_sse_chunk(&mut stream).await;
    assert!(first.contains("event: reset"), "expected reset event, got: {first}");
}
