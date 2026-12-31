#![allow(clippy::unwrap_used, clippy::expect_used)]

#[path = "support/mobile.rs"]
mod support;
use axum::http::{Method, StatusCode};
use serde_json::{json, Value};
use support::*;

#[tokio::test]
async fn android_can_only_append_distinct_names_to_the_chosen_kind() {
    let (app, _dir) = test_app();
    let login =
        json!({"email":"ledger@example.com","password":"password1234","inviteCode":"invite-123"});
    let (status, reg) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        &[],
        Some(login.clone()),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let desktop = reg["token"].as_str();
    let (status, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sync",
        desktop,
        &[(
            "x-sync-capabilities",
            "field-conflict-v1,shared-reminders-v1",
        )],
        Some(json!({"baseRevision":0,"data":sample_v2_doc(None)})),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let mut phone = login.clone();
    phone["clientType"] = json!("android-app");
    phone["installId"] = json!("phone-1");
    let (_, android) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        &[],
        Some(phone),
    )
    .await;
    let (_, mini) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/session",
        None,
        &[],
        Some(login),
    )
    .await;
    let token = android["token"].as_str().unwrap();
    let operation = |id: &str, name: &str| {
        json!({
            "entity":"ledgerCategory","action":"create","operationId":id,"id":id,
            "changes":{"kind":"income","name":name}
        })
    };
    let post = |payload: Value| {
        send_json(
            &app,
            Method::POST,
            "/api/mobile/v1/operations",
            Some(token),
            &[],
            Some(payload),
        )
    };
    let create = operation("new", "  退款  ");
    let (status, first) = post(create.clone()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(first["revision"], 2);
    assert_eq!(post(create.clone()).await.1, first);
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/mobile/v1/operations",
        mini["token"].as_str(),
        &[],
        Some(create),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (_, duplicate) = post(operation("repeat", "退款")).await;
    assert_eq!(duplicate["status"], "noop");
    assert_eq!(duplicate["revision"], 2);

    let mut wrong_kind = operation("bad-kind", "杂项");
    wrong_kind["changes"]["kind"] = json!("other");
    let mut delete = operation("delete", "工资");
    delete["action"] = json!("delete");
    let mut extra = operation("extra", "礼物");
    extra["changes"]["records"] = json!([]);
    for bad in [
        wrong_kind,
        delete,
        extra,
        operation("blank", " "),
        operation("long", &"字".repeat(33)),
        operation("control", "a\nb"),
    ] {
        assert_eq!(post(bad).await.0, StatusCode::BAD_REQUEST);
    }
    let (_, snapshot) = send_json(&app, Method::GET, "/api/v1/sync", desktop, &[], None).await;
    let mut expected = sample_v2_doc(None);
    expected["plugins"]["bookkeeping"]["categories"]["income"] = json!(["工资", "退款"]);
    assert_eq!(snapshot["data"], expected);
    assert_eq!(snapshot["revision"], 2);
}
