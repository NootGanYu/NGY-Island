use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};

use serde_json::{json, Value};
use tower::ServiceExt;

pub fn test_app() -> (axum::Router, tempfile::TempDir) {
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("sync.sqlite");
    let cfg = ngy_sync_server::config::Config::for_mobile_tests(db_path, Some("invite-123"));
    let app = ngy_sync_server::build_app(&cfg).expect("router");
    (app, dir)
}

pub async fn send_json(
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
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    let val = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };
    (status, val)
}

pub fn sample_v2_doc(remind_at: Option<i64>) -> Value {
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
