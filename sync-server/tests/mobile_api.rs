//! Integration tests for mobile password login, whitelist projections, atomic operations, and desktop upgrade guard.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use ngy_sync_server::build_app;
use ngy_sync_server::config::Config;
use serde_json::{json, Value};
use tempfile::tempdir;
use tower::ServiceExt;

async fn send_json(
    app: &axum::Router,
    method: Method,
    uri: &str,
    token: Option<&str>,
    extra_header: Option<(&str, &str)>,
    body: Option<Value>,
) -> (StatusCode, Value, Option<String>) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        builder = builder.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    if let Some((k, v)) = extra_header {
        builder = builder.header(k, v);
    }
    let req = match body {
        Some(val) => builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(val.to_string()))
            .unwrap(),
        None => builder.body(Body::empty()).unwrap(),
    };
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let etag = resp
        .headers()
        .get(header::ETAG)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    let json_val = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };
    (status, json_val, etag)
}

fn sample_v2_doc() -> Value {
    json!({
        "v": 2,
        "days": {
            "2026-12-20": {
                "todos": [],
                "dailyNote": "PRIVATE_NOTE_ONLY_DAY"
            },
            "2026-12-21": {
                "todos": [
                    { "id": "t1", "title": "提交周报", "completed": false, "createdAt": 1700000000000i64 }
                ],
                "dailyNote": "PRIVATE_DAILY_NOTE_SECRET"
            }
        },
        "scheduledTodos": [
            { "id": "s1", "title": "未来计划", "date": "2099-01-01", "createdAt": 1700000000000i64 }
        ],
        "removed": { "days": {}, "scheduled": [] },
        "plugins": {
            "switches": { "bookkeeping": "on", "offWork": "on" },
            "preferences": { "salary": "SECRET_SALARY_99999" },
            "projects": [
                { "id": "p1", "name": "灵动岛", "description": "桌面+小程序", "createdAt": 1700000000000i64, "updatedAt": 1700000000000i64 }
            ],
            "items": [
                { "id": "i1", "projectId": "p1", "title": "完成联调", "note": "含测试", "status": "todo", "completedAt": null, "previousStatus": null, "createdAt": 1700000000000i64, "updatedAt": 1700000000000i64 }
            ],
            "bookkeeping": {
                "records": [
                    { "id": "r1", "kind": "expense", "amountCents": 2500, "category": "餐饮", "note": "午饭", "occurredAt": 1797825600000i64 }
                ],
                "categories": {
                    "expense": ["餐饮", "交通"],
                    "income": ["工资", "奖金"]
                },
                "showInCollapsed": true
            },
            "removed": { "projects": [], "items": [], "records": [] }
        }
    })
}

#[tokio::test]
async fn mobile_auth_whitelist_operations_conflict_and_desktop_guard() {
    let dir = tempdir().unwrap();
    let config = Config::for_mobile_tests(dir.path().join("sync.sqlite"), Some("invite-123"));
    let app = build_app(&config).unwrap();

    // 1. Register desktop user
    let (status, reg, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        None,
        Some(json!({ "email": "alice@example.com", "password": "password123", "inviteCode": "invite-123" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let desktop_token = reg["token"].as_str().unwrap().to_string();

    // 2. Without a v2 doc, direct mobile login must be blocked
    let (status, body, _) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        None,
        Some(json!({ "email": "alice@example.com", "password": "password123", "timezone": "Asia/Shanghai" })),
    )
    .await;
    assert_eq!(status, StatusCode::PRECONDITION_FAILED);
    assert_eq!(body["error"], "v2_sync_required");

    // 3. Upload v2 doc
    let (status, _, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&desktop_token),
        Some(("x-sync-capabilities", "field-conflict-v1")),
        Some(json!({ "baseRevision": 0, "data": sample_v2_doc() })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (status, access, _) = send_json(
        &app, Method::GET, "/api/v1/mobile/access", Some(&desktop_token), None, None,
    ).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(access["eligible"], true);
    assert_eq!(access["enabled"], false);
    assert_eq!(access["activeSessions"], 0);

    // 4. Mobile logs in with the same account password; wrong passwords are rejected
    let (status, body, _) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        None,
        Some(json!({ "email": "alice@example.com", "password": "wrong-password" })),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "invalid_credentials");

    let (status, sess, _) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        None,
        Some(json!({ "email": "Alice@Example.com", "password": "password123", "timezone": "Asia/Shanghai" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(sess["account"]["email"], "alice@example.com");
    assert_eq!(sess["timezone"], "Asia/Shanghai");
    let (_, access, _) = send_json(
        &app, Method::GET, "/api/v1/mobile/access", Some(&desktop_token), None, None,
    ).await;
    assert_eq!(access["enabled"], true);
    assert_eq!(access["activeSessions"], 1);
    let mobile_token = sess["token"].as_str().unwrap().to_string();

    // 5. Token isolation
    let (status, _, _) = send_json(&app, Method::GET, "/api/v1/sync", Some(&mobile_token), None, None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let (status, _, _) = send_json(&app, Method::GET, "/api/mobile/v1/home", Some(&desktop_token), None, None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // 6. Old desktop client without capability header is blocked with 426 upgrade_required
    let (status, body, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&desktop_token),
        None,
        Some(json!({ "baseRevision": 1, "data": sample_v2_doc() })),
    )
    .await;
    assert_eq!(status, StatusCode::UPGRADE_REQUIRED);
    assert_eq!(body["error"], "upgrade_required");
    assert!(body.get("data").is_none());

    // 7. Whitelist zero-leakage check & ETag 304
    let (status, home, etag) = send_json(&app, Method::GET, "/api/mobile/v1/home", Some(&mobile_token), None, None).await;
    assert_eq!(status, StatusCode::OK);
    let dumped = home.to_string();
    assert!(!dumped.contains("PRIVATE_DAILY_NOTE_SECRET"));
    assert!(!dumped.contains("PRIVATE_NOTE_ONLY_DAY"));
    assert!(!dumped.contains("SECRET_SALARY_99999"));
    assert!(!dumped.contains("showInCollapsed"));

    let (status, _, _) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/home",
        Some(&mobile_token),
        etag.as_deref().map(|t| ("if-none-match", t)),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_MODIFIED);

    // 8. Atomic ledger update + idempotent replay + field_conflict
    let op_payload = json!({
        "operationId": "op-1",
        "entity": "ledgerRecord",
        "action": "update",
        "id": "r1",
        "base": { "amountCents": 2500 },
        "changes": { "amountCents": 2850 }
    });
    let (status, r1, _) = send_json(&app, Method::POST, "/api/mobile/v1/operations", Some(&mobile_token), None, Some(op_payload.clone())).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(r1["revision"], 2);

    let (status, r2, _) = send_json(&app, Method::POST, "/api/mobile/v1/operations", Some(&mobile_token), None, Some(op_payload)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(r2["revision"], 2);

    let (status, conflict, _) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/operations",
        Some(&mobile_token),
        None,
        Some(json!({
            "operationId": "op-2",
            "entity": "ledgerRecord",
            "action": "update",
            "id": "r1",
            "base": { "amountCents": 2500 },
            "changes": { "amountCents": 3250 }
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(conflict["error"], "field_conflict");
    assert_eq!(conflict["conflicts"][0]["field"], "amountCents");
    assert_eq!(conflict["conflicts"][0]["serverValue"], 2850);

    // Desktop normalizes open items with both nullable fields present.
    let (status, _, _) = send_json(
        &app, Method::POST, "/api/mobile/v1/operations", Some(&mobile_token), None,
        Some(json!({
            "operationId": "op-3", "entity": "projectItem", "action": "update",
            "id": "i1", "projectId": "p1",
            "base": { "status": "todo" }, "changes": { "status": "inProgress" }
        })),
    ).await;
    assert_eq!(status, StatusCode::OK);
    let (status, desktop, _) = send_json(
        &app, Method::GET, "/api/v1/sync", Some(&desktop_token), None, None,
    ).await;
    assert_eq!(status, StatusCode::OK);
    let item = &desktop["data"]["plugins"]["items"][0];
    assert_eq!(item["status"], "inProgress");
    assert_eq!(item.get("previousStatus"), Some(&Value::Null));
    assert_eq!(item.get("completedAt"), Some(&Value::Null));
    assert_eq!(desktop["data"]["plugins"]["preferences"]["salary"], "SECRET_SALARY_99999");

    // 9. Desktop revocation invalidates mobile session immediately
    let (status, _, _) = send_json(&app, Method::DELETE, "/api/v1/mobile/access", Some(&desktop_token), None, None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _, _) = send_json(&app, Method::GET, "/api/mobile/v1/home", Some(&mobile_token), None, None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn mobile_login_respects_allowlist_and_can_sign_in_again_after_revocation() {
    let dir = tempdir().unwrap();
    let mut config = Config::for_mobile_tests(dir.path().join("sync.sqlite"), Some("invite-123"));
    config.mobile.allowed_emails = Some(vec!["allowed@example.com".to_string()]);
    let app = build_app(&config).unwrap();

    for email in ["allowed@example.com", "other@example.com"] {
        let (status, reg, _) = send_json(
            &app,
            Method::POST,
            "/api/v1/auth/register",
            None,
            None,
            Some(json!({ "email": email, "password": "password123", "inviteCode": "invite-123" })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let token = reg["token"].as_str().unwrap().to_string();
        let (status, _, _) = send_json(
            &app,
            Method::PUT,
            "/api/v1/sync",
            Some(&token),
            Some(("x-sync-capabilities", "field-conflict-v1")),
            Some(json!({ "baseRevision": 0, "data": sample_v2_doc() })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let (status, body, _) = send_json(
            &app,
            Method::POST,
            "/api/mobile/v1/session",
            None,
            None,
            Some(json!({ "email": email, "password": "password123" })),
        )
        .await;
        if email == "allowed@example.com" {
            assert_eq!(status, StatusCode::CREATED);
            let mobile_token = body["token"].as_str().unwrap().to_string();
            let (status, _, _) = send_json(&app, Method::DELETE, "/api/v1/mobile/access", Some(&token), None, None).await;
            assert_eq!(status, StatusCode::NO_CONTENT);
            let (status, _, _) = send_json(&app, Method::GET, "/api/mobile/v1/home", Some(&mobile_token), None, None).await;
            assert_eq!(status, StatusCode::UNAUTHORIZED);
            let (status, _, _) = send_json(
                &app,
                Method::POST,
                "/api/mobile/v1/session",
                None,
                None,
                Some(json!({ "email": email, "password": "password123" })),
            )
            .await;
            assert_eq!(status, StatusCode::CREATED);
        } else {
            assert_eq!(status, StatusCode::FORBIDDEN);
            assert_eq!(body["error"], "not_eligible");
        }
    }
}

#[tokio::test]
async fn home_project_summary_aggregates_all_projects_and_ignores_orphans() {
    let dir = tempdir().unwrap();
    let config = Config::for_mobile_tests(dir.path().join("sync.sqlite"), Some("invite-123"));
    let app = build_app(&config).unwrap();

    let (status, reg, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        None,
        Some(json!({ "email": "summary@example.com", "password": "password123", "inviteCode": "invite-123" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let desktop_token = reg["token"].as_str().unwrap().to_string();

    let mut doc = sample_v2_doc();
    doc["plugins"]["projects"] = json!([
        { "id": "p1", "name": "A", "description": "", "createdAt": 1, "updatedAt": 1 },
        { "id": "p2", "name": "B", "description": "", "createdAt": 2, "updatedAt": 2 },
        { "id": "p3", "name": "C", "description": "", "createdAt": 3, "updatedAt": 3 }
    ]);
    doc["plugins"]["items"] = json!([
        { "id": "i1", "projectId": "p1", "title": "t1", "note": "", "status": "inProgress", "createdAt": 1, "updatedAt": 1 },
        { "id": "i2", "projectId": "p2", "title": "t2", "note": "", "status": "done", "createdAt": 2, "updatedAt": 2 },
        { "id": "i3", "projectId": "p3", "title": "t3", "note": "", "status": "inProgress", "createdAt": 3, "updatedAt": 3 },
        { "id": "i4", "projectId": "p3", "title": "t4", "note": "", "status": "done", "createdAt": 4, "updatedAt": 4 },
        { "id": "i5", "projectId": "p3", "title": "t5", "note": "", "status": "verify", "createdAt": 5, "updatedAt": 5 },
        { "id": "i6", "projectId": "deleted", "title": "orphan", "note": "", "status": "done", "createdAt": 6, "updatedAt": 6 }
    ]);

    let (status, _, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&desktop_token),
        Some(("x-sync-capabilities", "field-conflict-v1")),
        Some(json!({ "baseRevision": 0, "data": doc })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (status, sess, _) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        None,
        Some(json!({ "email": "summary@example.com", "password": "password123" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let mobile_token = sess["token"].as_str().unwrap().to_string();

    let (status, home, _) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/home",
        Some(&mobile_token),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(home["projects"].as_array().unwrap().len(), 2);
    assert_eq!(home["projectSummary"]["projectCount"], 3);
    assert_eq!(home["projectSummary"]["inProgressCount"], 2);
    assert_eq!(home["projectSummary"]["doneCount"], 2);
}
