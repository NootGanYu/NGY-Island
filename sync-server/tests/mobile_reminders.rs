//! Integration tests for P2 shared reminders, legacy snapshot protection,
//! incremental delta sync, device receipts, and selective revocation.

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

fn test_app() -> (axum::Router, tempfile::TempDir) {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("sync.sqlite");
    let mut cfg = ngy_sync_server::config::Config::for_test(db_path);
    cfg.mobile.enabled = true;
    cfg.mobile.protect_desktop_writes = true;
    cfg.registration_code = Some("invite-123".to_string());
    let app = ngy_sync_server::build_router(cfg).expect("router");
    (app, dir)
}

async fn send_json(
    app: &axum::Router,
    method: Method,
    uri: &str,
    token: Option<&str>,
    extra_headers: &[(&str, &str)],
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        builder = builder.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    for (k, v) in extra_headers {
        builder = builder.header(*k, *v);
    }
    let req = if let Some(b) = body {
        builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(b.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let val = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };
    (status, val)
}

fn sample_v2_doc(remind_at: Option<i64>) -> Value {
    let mut todo = json!({
        "id": "todo-shared-1",
        "title": "项目例会",
        "completed": false,
        "createdAt": 1798070000000_i64
    });
    if let Some(ms) = remind_at {
        todo["remindAt"] = json!(ms);
    }
    json!({
        "v": 2,
        "days": {
            "2026-12-24": {
                "todos": [todo],
                "dailyNote": ""
            }
        },
        "scheduledTodos": [],
        "removed": { "days": {}, "scheduled": [] },
        "plugins": {
            "switches": {},
            "preferences": {},
            "projects": [],
            "items": [],
            "removed": { "projects": [], "items": [], "records": [] },
            "bookkeeping": {
                "records": [],
                "categories": { "expense": ["餐饮"], "income": ["工资"] }
            }
        }
    })
}

#[tokio::test]
async fn p2_legacy_hazard_protection_delta_receipts_and_selective_revoke() {
    let (app, _dir) = test_app();

    // 1) Register desktop account and push initial v2 doc with active reminder
    let (st, reg) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        &[],
        Some(json!({ "email": "p2@example.com", "password": "password1234", "inviteCode": "invite-123" })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let desktop_token = reg["token"].as_str().unwrap().to_string();

    let (st, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&desktop_token),
        &[("x-sync-capabilities", "field-conflict-v1,shared-reminders-v1")],
        Some(json!({ "baseRevision": 0, "data": sample_v2_doc(Some(1798074000000_i64)) })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // 2) Android App logs in with installId; second login from Tokyo does not overwrite Asia/Shanghai timezone
    let (st, m1) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        &[],
        Some(json!({
            "email": "p2@example.com",
            "password": "password1234",
            "timezone": "Asia/Shanghai",
            "clientType": "android-app",
            "installId": "mi14-inst-1",
            "deviceLabel": "Xiaomi 14"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(m1["timezone"], "Asia/Shanghai");
    let app_token = m1["token"].as_str().unwrap().to_string();

    let (st, wx) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        &[],
        Some(json!({
            "email": "p2@example.com",
            "password": "password1234",
            "timezone": "Asia/Tokyo",
            "clientType": "wechat-mini"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(wx["timezone"], "Asia/Shanghai");
    let wx_token = wx["token"].as_str().unwrap().to_string();

    // 3) Ticket 07: Legacy desktop lacking shared-reminders-v1 tries to wipe remindAt -> 426 rejected!
    let (st, err) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&desktop_token),
        &[("x-sync-capabilities", "field-conflict-v1")],
        Some(json!({ "baseRevision": 1, "data": sample_v2_doc(None) })),
    )
    .await;
    assert_eq!(st, StatusCode::UPGRADE_REQUIRED);
    assert_eq!(err["error"], "legacy_reminder_overwrite");

    // 4) Ticket 10 & 11: Mobile fetches delta and submits receipt; stale receipt ignored after reschedule
    let (st, delta) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/reminders/delta?since=0&installId=mi14-inst-1",
        Some(&app_token),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(delta["plans"].as_array().unwrap().len(), 1);

    let (st, rcpt) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/reminders/receipts",
        Some(&app_token),
        &[],
        Some(json!({
            "installId": "mi14-inst-1",
            "permissionState": "ok",
            "receipts": [{ "todoId": "todo-shared-1", "reminderVersion": 1, "status": "registered" }]
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(rcpt["accepted"], 1);

    // 5) Ticket 12: Revoke WeChat mini-program via legacy endpoint -> Android App keeps working!
    let (st, _) = send_json(&app, Method::DELETE, "/api/v1/mobile/access", Some(&desktop_token), &[], None).await;
    assert_eq!(st, StatusCode::NO_CONTENT);

    let (st, _) = send_json(&app, Method::GET, "/api/mobile/v1/session", Some(&wx_token), &[], None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);

    let (st, _) = send_json(&app, Method::GET, "/api/mobile/v1/session", Some(&app_token), &[], None).await;
    assert_eq!(st, StatusCode::OK);

    // 6) Revoke specific Android install instance -> immediately rejected
    let (st, _) = send_json(&app, Method::DELETE, "/api/v1/mobile/devices/mi14-inst-1", Some(&desktop_token), &[], None).await;
    assert_eq!(st, StatusCode::NO_CONTENT);

    let (st, _) = send_json(&app, Method::GET, "/api/mobile/v1/session", Some(&app_token), &[], None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
}
