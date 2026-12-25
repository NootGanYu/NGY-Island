#![allow(clippy::unwrap_used, clippy::expect_used)]
//! Exercise the same HTTP router, durable database and authorization as the clients.
#[path = "support/mobile.rs"]
mod support;

use axum::{
    http::{Method, StatusCode},
    Router,
};
use ngy_sync_server::{build_app, config::Config, MAX_DATA_BYTES};
use serde_json::{json, Value};
use support::*;
use tempfile::TempDir;

const CAPS: &[(&str, &str)] = &[(
    "x-sync-capabilities",
    "field-conflict-v1,shared-reminders-v1",
)];

fn restart(dir: &TempDir) -> Router {
    build_app(&Config::for_mobile_tests(
        dir.path().join("sync.sqlite"),
        Some("invite-123"),
    ))
    .unwrap()
}
async fn fixture() -> (Router, TempDir, String, String) {
    let (app, dir) = test_app();
    let (_, reg) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        &[],
        Some(json!({
            "email":"load@example.com","password":"isolated-password","inviteCode":"invite-123"
        })),
    )
    .await;
    let desktop = reg["token"].as_str().unwrap().to_owned();
    let mut doc = sample_v2_doc(Some(1798074000000_i64));
    doc["scheduledTodos"] =
        json!([{"id":"later","title":"later","date":"2099-03-01","remindAt":4076035200000_i64}]);
    assert_eq!(put(&app, &desktop, 0, &doc).await, StatusCode::OK);
    let (_,login)=send_json(&app,Method::POST,"/api/mobile/v1/session",None,&[],Some(json!({
        "email":"load@example.com","password":"isolated-password","clientType":"android-app","installId":"test-phone"
    }))).await;
    (
        app,
        dir,
        desktop,
        login["token"].as_str().unwrap().to_owned(),
    )
}

async fn put(app: &Router, token: &str, rev: i64, doc: &Value) -> StatusCode {
    send_json(
        app,
        Method::PUT,
        "/api/v1/sync",
        Some(token),
        CAPS,
        Some(json!({"baseRevision":rev,"data":doc})),
    )
    .await
    .0
}
async fn get(app: &Router, token: &str, path: &str) -> Value {
    let (s, v) = send_json(app, Method::GET, path, Some(token), &[], None).await;
    assert_eq!(s, StatusCode::OK);
    v
}
fn operation(n: i32) -> Value {
    json!({"entity":"ledgerRecord","action":"create","operationId":format!("save-{n}"),"id":format!("entry-{n}"),
        "changes":{"category":"餐饮","kind":"expense","amountCents":123,"note":"test","occurredAt":1798070000000_i64}})
}
async fn write(app: &Router, token: &str, v: Value) -> (StatusCode, Value) {
    send_json(
        app,
        Method::POST,
        "/api/mobile/v1/operations",
        Some(token),
        &[],
        Some(v),
    )
    .await
}

#[tokio::test]
async fn concurrent_writes_and_hundred_retries_after_lost_reply() {
    let (app, dir, desktop, phone) = fixture().await;
    let mut jobs = tokio::task::JoinSet::new();
    for n in 0..10 {
        let (client, token) = (app.clone(), phone.clone());
        jobs.spawn(async move { write(&client, &token, operation(n)).await });
    }
    let mut revisions = vec![];
    while let Some(result) = jobs.join_next().await {
        let (s, v) = result.unwrap();
        assert_eq!(s, StatusCode::OK);
        revisions.push(v["revision"].as_i64().unwrap());
    }
    revisions.sort();
    assert_eq!(revisions, (2..=11).collect::<Vec<_>>());
    let first = write(&app, &phone, operation(10)).await;
    assert_eq!(first.1["revision"], 12);
    drop(app);
    let app = restart(&dir);
    for _ in 0..100 {
        assert_eq!(write(&app, &phone, operation(10)).await, first);
    }
    let mut collision = operation(10);
    collision["changes"]["amountCents"] = json!(999);
    assert_eq!(write(&app, &phone, collision).await.0, StatusCode::CONFLICT);
    let after = get(&app, &desktop, "/api/v1/sync").await;
    assert_eq!(after["revision"], 12);
    assert_eq!(
        after["data"]["plugins"]["bookkeeping"]["records"]
            .as_array()
            .unwrap()
            .len(),
        11
    );
}

#[tokio::test]
async fn near_limit_rejects_oversized_mobile_and_desktop_changes_without_partial_write() {
    let (app, _dir, desktop, phone) = fixture().await;
    let mut doc = sample_v2_doc(None);
    doc["privatePlugin"] = json!("");
    let pad = MAX_DATA_BYTES - 2048 - doc.to_string().len();
    doc["privatePlugin"] = json!("x".repeat(pad));
    assert_eq!(put(&app, &desktop, 1, &doc).await, StatusCode::OK);
    assert_eq!(write(&app, &phone, operation(0)).await.0, StatusCode::OK);
    for endpoint in [
        "/api/mobile/v1/home",
        "/api/mobile/v1/ledger?month=2026-12&limit=1",
    ] {
        assert!(get(&app, &phone, endpoint)
            .await
            .get("privatePlugin")
            .is_none());
    }
    let before = get(&app, &desktop, "/api/v1/sync").await;
    let mut op = operation(1);
    op["changes"]["note"] = json!("y".repeat(4096));
    assert_eq!(
        write(&app, &phone, op).await.0,
        StatusCode::PAYLOAD_TOO_LARGE
    );
    doc["extra"] = json!("a".repeat(2048));
    assert_eq!(
        put(&app, &desktop, 3, &doc).await,
        StatusCode::PAYLOAD_TOO_LARGE
    );
    assert_eq!(get(&app, &desktop, "/api/v1/sync").await, before);
    assert_eq!(write(&app, &phone, operation(1)).await.0, StatusCode::OK);
}

#[tokio::test]
async fn migration_restores_existing_plans_and_revocation_survives_restart() {
    let (app, dir, desktop, phone) = fixture().await;
    drop(app);
    {
        let db = rusqlite::Connection::open(dir.path().join("sync.sqlite")).unwrap();
        db.execute_batch("DELETE FROM reminder_plans; DELETE FROM schema_migrations WHERE version='005_backfill_reminder_plans'").unwrap();
    }
    let app = restart(&dir);
    let path = "/api/mobile/v1/reminders/delta?installId=test-phone";
    assert_eq!(
        get(&app, &phone, path).await["plans"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    let mut doc = sample_v2_doc(Some(1798074000000_i64));
    doc["removed"]["scheduled"] = json!(["later"]);
    assert_eq!(put(&app, &desktop, 1, &doc).await, StatusCode::OK);
    let delta = get(&app, &phone, path).await;
    assert!(delta["plans"]
        .as_array()
        .unwrap()
        .iter()
        .any(|p| p["todoId"] == "later" && p["deleted"] == true));
    assert_eq!(
        send_json(
            &app,
            Method::DELETE,
            "/api/v1/mobile/devices/test-phone",
            Some(&desktop),
            &[],
            None
        )
        .await
        .0,
        StatusCode::NO_CONTENT
    );
    drop(app);
    let app = restart(&dir);
    assert_eq!(
        write(&app, &phone, operation(0)).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(get(&app, &desktop, "/api/v1/sync").await["revision"], 2);
}

#[tokio::test]
async fn late_completion_requires_unique_provenance_and_keeps_history() {
    let (app, _dir, desktop, phone) = fixture().await;
    let today = get(&app, &phone, "/api/mobile/v1/home").await["today"]
        .as_str()
        .unwrap()
        .to_owned();
    let mut doc = sample_v2_doc(None);
    doc["days"] =
        json!({"2001-01-01":{"todos":[{"id":"source","title":"same","completed":false}]}});
    let item = json!({"id":"target","title":"same","completed":false,"carriedFrom":{"id":"source","date":"2001-01-01"}});
    let mut other = item.clone();
    other["id"] = json!("ambiguous");
    doc["days"][&today] = json!({"todos":[item,other]});
    assert_eq!(put(&app, &desktop, 1, &doc).await, StatusCode::OK);
    let op = json!({"operationId":"late","entity":"todo","id":"source","action":"update","date":"2001-01-01","base":{"completed":false},"changes":{"completed":true}});
    assert_eq!(
        write(&app, &phone, op.clone()).await.1["error"],
        "carryover_unresolved"
    );
    doc["days"][&today]["todos"] = json!([item]);
    assert_eq!(put(&app, &desktop, 2, &doc).await, StatusCode::OK);
    assert_eq!(write(&app, &phone, op).await.1["id"], "target");
    let after = get(&app, &desktop, "/api/v1/sync").await;
    assert_eq!(
        after["data"]["days"]["2001-01-01"]["todos"][0]["completed"],
        false
    );
    assert_eq!(after["data"]["days"][&today]["todos"][0]["completed"], true);
}
