#![allow(clippy::unwrap_used, clippy::expect_used)]
//! Integration tests for P2 shared reminders, legacy snapshot protection,
//! incremental delta sync, device receipts, and selective revocation.

#[path = "support/mobile.rs"]
mod support;
use axum::http::{Method, StatusCode};
use serde_json::json;
use support::*;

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
        &[(
            "x-sync-capabilities",
            "field-conflict-v1,shared-reminders-v1",
        )],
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

    for token in [&wx_token, &app_token] {
        let id = if token == &wx_token {
            "mi14-inst-1"
        } else {
            "another"
        };
        let (st, _) = send_json(
            &app,
            Method::GET,
            &format!("/api/mobile/v1/reminders/delta?installId={id}"),
            Some(token),
            &[],
            None,
        )
        .await;
        assert_eq!(st, StatusCode::FORBIDDEN);
        let (st, _) = send_json(
            &app,
            Method::POST,
            "/api/mobile/v1/reminders/receipts",
            Some(token),
            &[],
            Some(json!({"installId":id,"receipts":[]})),
        )
        .await;
        assert_eq!(st, StatusCode::FORBIDDEN);
    }
    let mut cleared = sample_v2_doc(None);
    cleared["days"] = json!({});
    let (st, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&desktop_token),
        &[("x-sync-capabilities", "field-conflict-v1")],
        Some(json!({"baseRevision":1,"data":cleared})),
    )
    .await;
    assert_eq!(st, StatusCode::UPGRADE_REQUIRED);

    let (st, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        Some(&desktop_token),
        &[(
            "x-sync-capabilities",
            "field-conflict-v1,shared-reminders-v1",
        )],
        Some(json!({"baseRevision":1,"data":sample_v2_doc(Some(1798075000000_i64))})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    for version in [1, 3] {
        let (st, res) = send_json(&app, Method::POST,"/api/mobile/v1/reminders/receipts",Some(&app_token),&[], Some(json!({"installId":"mi14-inst-1","receipts":[{"todoId":"todo-shared-1","reminderVersion":version,"status":"cancelled"}]}))).await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(res["staleIgnored"], 1);
    }
    let (_, res) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/reminders/delta?since=9999999999999&installId=mi14-inst-1",
        Some(&app_token),
        &[],
        None,
    )
    .await;
    assert_eq!(res["plans"][0]["reminderVersion"], 2);
    assert_eq!(res["pendingChanges"][0]["action"], "upsert");

    // 5) Ticket 12: Revoke WeChat mini-program via legacy endpoint -> Android App keeps working!
    let (st, _) = send_json(
        &app,
        Method::DELETE,
        "/api/v1/mobile/access",
        Some(&desktop_token),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::NO_CONTENT);

    let (st, _) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/session",
        Some(&wx_token),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);

    let (st, _) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/session",
        Some(&app_token),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    let (st, reauth) = send_json(&app,Method::POST,"/api/mobile/v1/session",None,&[],Some(json!({"email":"p2@example.com","password":"password1234","clientType":"android-app","installId":"mi14-inst-1"}))).await;
    assert_eq!(st, StatusCode::CREATED);
    let (st, _) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/session",
        Some(&app_token),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let app_token = reauth["token"].as_str().unwrap().to_string();

    // 6) Revoke specific Android install instance -> immediately rejected
    let (st, _) = send_json(
        &app,
        Method::DELETE,
        "/api/v1/mobile/devices/mi14-inst-1",
        Some(&desktop_token),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::NO_CONTENT);

    let (st, _) = send_json(
        &app,
        Method::GET,
        "/api/mobile/v1/session",
        Some(&app_token),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
}
