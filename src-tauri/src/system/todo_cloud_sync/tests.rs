use std::io::{BufRead, BufReader, ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use reqwest::Client;
use serde_json::{json, Value};

use super::client::{
    fetch, login, logout, normalize_server_url, push, register, PushResponse,
};
use super::session::{SessionInfo, StoredSession};

type Handler = Arc<dyn Fn(&str, &str, &[u8]) -> (u16, Vec<u8>) + Send + Sync>;
type RecordedRequests = Arc<Mutex<Vec<(String, Vec<u8>)>>>;

struct MockServer {
    base_url: String,
    requests: RecordedRequests,
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl MockServer {
    fn start(handler: Handler) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let requests = Arc::new(Mutex::new(Vec::new()));
        let stop = Arc::new(AtomicBool::new(false));
        let worker_requests = Arc::clone(&requests);
        let worker_stop = Arc::clone(&stop);
        let handle = thread::spawn(move || {
            while !worker_stop.load(Ordering::SeqCst) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let _ = handle_connection(stream, &worker_requests, &handler);
                    }
                    Err(error) if error.kind() == ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(5));
                    }
                    Err(_) => break,
                }
            }
        });
        Self {
            base_url: format!("http://127.0.0.1:{port}/ngy-sync"),
            requests,
            stop,
            handle: Some(handle),
        }
    }
}

impl Drop for MockServer {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn handle_connection(
    mut stream: TcpStream,
    requests: &Mutex<Vec<(String, Vec<u8>)>>,    handler: &Handler,
) -> std::io::Result<()> {
    stream.set_nonblocking(false)?;
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(5)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut head = String::new();
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line)?;
        head.push_str(&line);
        if read == 0 || line == "\r\n" {
            break;
        }
    }
    if head.is_empty() {
        return Ok(());
    }
    let first = head.lines().next().unwrap_or_default();
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or_default();
    let path = parts.next().unwrap_or_default();
    let content_length = head
        .lines()
        .find_map(|line| {
            let (name, value) = line.split_once(':')?;
            if name.eq_ignore_ascii_case("content-length") {
                value.trim().parse::<usize>().ok()
            } else {
                None
            }
        })
        .unwrap_or(0);
    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body)?;
    }
    requests
        .lock()
        .unwrap()
        .push((head.clone(), body.clone()));
    let (status, response_body) = handler(method, path, &body);
    let reason = match status {
        200 => "OK",
        201 => "Created",
        204 => "No Content",
        302 => "Found",
        304 => "Not Modified",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        409 => "Conflict",
        413 => "Payload Too Large",
        _ => "Error",
    };
    if status == 204 || status == 304 {
        write!(stream, "HTTP/1.1 {status} {reason}\r\nConnection: close\r\n\r\n")?;
    } else {
        write!(
            stream,
            "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            response_body.len()
        )?;
        stream.write_all(&response_body)?;
    }
    stream.flush()?;
    stream.shutdown(std::net::Shutdown::Write)?;
    Ok(())
}

fn test_client(timeout_ms: u64) -> Client {
    Client::builder()
        .no_proxy()
        .connect_timeout(Duration::from_millis(timeout_ms))
        .timeout(Duration::from_millis(timeout_ms))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap()
}

fn session(server_url: &str, token: &str) -> StoredSession {
    StoredSession {
        server_url: server_url.to_string(),
        email: "u@example.com".to_string(),
        user_id: 7,
        token: token.to_string(),
    }
}

#[test]
fn server_url_validation_keeps_subpath_and_limits_plain_http_to_loopback() {
    assert_eq!(
        normalize_server_url(" https://fbkjsj.cn/ngy-sync/ ").unwrap(),
        "https://fbkjsj.cn/ngy-sync"
    );
    assert_eq!(
        normalize_server_url("http://127.0.0.1:8080/base/").unwrap(),
        "http://127.0.0.1:8080/base"
    );
    assert_eq!(
        normalize_server_url("http://localhost:3000").unwrap(),
        "http://localhost:3000"
    );
    for bad in [
        "",
        "http://example.com/sync",
        "ftp://example.com/sync",
        "https://user:pass@example.com/sync",
        "https://example.com/sync?token=1",
        "https://example.com/sync#fragment",
        "not a url",
    ] {
        assert_eq!(
            normalize_server_url(bad).unwrap_err(),
            "todo-sync:invalid_url",
            "{bad}"
        );
    }
}

#[test]
fn session_info_serializes_without_token() {
    let stored = session("https://fbkjsj.cn/ngy-sync", "secret-token");
    assert_eq!(
        stored.info(),
        SessionInfo {
            server_url: "https://fbkjsj.cn/ngy-sync".to_string(),
            email: "u@example.com".to_string(),
            user_id: 7,
        }
    );
    let info = serde_json::to_value(stored.info()).unwrap();
    assert_eq!(
        info,
        json!({
            "serverUrl": "https://fbkjsj.cn/ngy-sync",
            "email": "u@example.com",
            "userId": 7
        })
    );
    assert!(!serde_json::to_string(&stored.info()).unwrap().contains("secret-token"));
}

#[tokio::test]
async fn protocol_round_trip_preserves_subpath_and_maps_conflicts() {
    let server = MockServer::start(Arc::new(|method, path, body| {
        let value: Value = if body.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(body).unwrap()
        };
        match (method, path) {
            ("POST", "/ngy-sync/api/v1/auth/register") => {
                assert_eq!(value["inviteCode"], "invite-123");
                (
                    201,
                    serde_json::to_vec(&json!({
                        "token": "tok-register",
                        "user": { "id": 7, "email": "u@example.com" }
                    }))
                    .unwrap(),
                )
            }
            ("POST", "/ngy-sync/api/v1/auth/login") => (
                200,
                serde_json::to_vec(&json!({
                    "token": "tok-login",
                    "user": { "id": 7, "email": "u@example.com" }
                }))
                .unwrap(),
            ),
            ("POST", "/ngy-sync/api/v1/auth/logout") => (204, Vec::new()),
            ("GET", "/ngy-sync/api/v1/sync?since=3") => (304, Vec::new()),
            ("GET", "/ngy-sync/api/v1/sync?since=0") => (
                200,
                serde_json::to_vec(&json!({
                    "revision": 1,
                    "updatedAt": 10,
                    "data": { "v": 1, "days": {} }
                }))
                .unwrap(),
            ),
            ("PUT", "/ngy-sync/api/v1/sync") => {
                if value["baseRevision"] == 0 {
                    (
                        409,
                        serde_json::to_vec(&json!({
                            "error": "conflict",
                            "revision": 1,
                            "updatedAt": 10,
                            "data": { "v": 1 }
                        }))
                        .unwrap(),
                    )
                } else {
                    (
                        200,
                        serde_json::to_vec(&json!({ "revision": 2, "updatedAt": 20 })).unwrap(),
                    )
                }
            }
            _ => (404, serde_json::to_vec(&json!({ "error": "not_found" })).unwrap()),
        }
    }));
    let client = test_client(2000);
    let base = server.base_url.clone();

    let registered = register(&client, &base, "u@example.com", "password-123", "invite-123")
        .await
        .unwrap();
    assert_eq!(registered.token, "tok-register");
    assert_eq!(registered.user_id, 7);
    assert_eq!(registered.email, "u@example.com");

    let logged_in = login(&client, &base, "u@example.com", "password-123")
        .await
        .unwrap();
    assert_eq!(logged_in.token, "tok-login");

    let stored = session(&base, "tok-login");
    logout(&client, &stored).await.unwrap();

    let unchanged = fetch(&client, &stored, 3).await.unwrap();
    assert!(!unchanged.changed);
    assert_eq!(unchanged.revision, 3);
    assert!(unchanged.data.is_none());

    let changed = fetch(&client, &stored, 0).await.unwrap();
    assert!(changed.changed);
    assert_eq!(changed.revision, 1);
    assert_eq!(changed.data, Some(json!({ "v": 1, "days": {} })));

    match push(&client, &stored, 0, json!({ "v": 1 })).await.unwrap() {
        PushResponse::Conflict {
            revision,
            updated_at,
            data,
        } => {
            assert_eq!(revision, 1);
            assert_eq!(updated_at, Some(10));
            assert_eq!(data, json!({ "v": 1 }));
        }
        PushResponse::Saved { .. } => panic!("expected conflict"),
    }
    match push(&client, &stored, 1, json!({ "v": 1 })).await.unwrap() {
        PushResponse::Saved {
            revision,
            updated_at,
        } => {
            assert_eq!(revision, 2);
            assert_eq!(updated_at, 20);
        }
        PushResponse::Conflict { .. } => panic!("expected saved"),
    }

    let requests = server.requests.lock().unwrap();
    assert!(requests.len() >= 6);
    for (head, _) in requests.iter().skip(2) {
        assert!(head.contains("authorization: Bearer tok-login"), "{head}");
    }
    let (first_head, _) = &requests[0];
    assert!(first_head.starts_with("POST /ngy-sync/api/v1/auth/register "));
}

#[tokio::test]
async fn error_responses_map_to_stable_codes() {
    let server = MockServer::start(Arc::new(|method, path, _| match (method, path) {
        ("POST", "/ngy-sync/api/v1/auth/register") => (
            403,
            serde_json::to_vec(&json!({ "error": "invalid_invite" })).unwrap(),
        ),
        ("POST", "/ngy-sync/api/v1/auth/login") => (
            401,
            serde_json::to_vec(&json!({ "error": "invalid_credentials" })).unwrap(),
        ),
        ("GET", "/ngy-sync/api/v1/sync?since=0") => (
            401,
            serde_json::to_vec(&json!({ "error": "unauthorized" })).unwrap(),
        ),
        ("PUT", "/ngy-sync/api/v1/sync") => (
            413,
            serde_json::to_vec(&json!({ "error": "payload_too_large" })).unwrap(),
        ),
        _ => (500, Vec::new()),
    }));
    let client = test_client(2000);
    let base = server.base_url.clone();
    assert_eq!(
        register(&client, &base, "u@example.com", "password-123", "bad")
            .await
            .err()
            .unwrap(),
        "todo-sync:invalid_invite"
    );
    assert_eq!(
        login(&client, &base, "u@example.com", "wrong-password")
            .await
            .err()
            .unwrap(),
        "todo-sync:invalid_credentials"
    );
    let stored = session(&base, "tok");
    assert_eq!(
        fetch(&client, &stored, 0).await.err().unwrap(),
        "todo-sync:unauthorized"
    );
    assert_eq!(
        push(&client, &stored, 0, json!({ "v": 1 }))
            .await
            .err()
            .unwrap(),
        "todo-sync:payload_too_large"
    );
}

#[tokio::test]
async fn malformed_and_oversized_responses_are_rejected() {
    let malformed = MockServer::start(Arc::new(|_, _, _| (200, b"not-json".to_vec())));
    let client = test_client(5000);
    let stored = session(&malformed.base_url, "tok");
    assert_eq!(
        fetch(&client, &stored, 0).await.err().unwrap(),
        "todo-sync:response"
    );

    let oversized = MockServer::start(Arc::new(|_, _, _| (200, vec![b' '; 4_600_000])));
    let stored = session(&oversized.base_url, "tok");
    assert_eq!(
        fetch(&client, &stored, 0).await.err().unwrap(),
        "todo-sync:response"
    );
}

#[tokio::test]
async fn timeout_is_reported_and_redirects_are_not_followed() {
    let slow = MockServer::start(Arc::new(|_, _, _| {
        thread::sleep(Duration::from_millis(300));
        (200, b"{}".to_vec())
    }));
    let client = test_client(100);
    let stored = session(&slow.base_url, "tok");
    assert_eq!(
        fetch(&client, &stored, 0).await.err().unwrap(),
        "todo-sync:timeout"
    );

    let redirect = MockServer::start(Arc::new(|_, _, _| {
        (302, b"{}".to_vec())
    }));
    let client = test_client(2000);
    let stored = session(&redirect.base_url, "tok");
    assert_eq!(
        fetch(&client, &stored, 0).await.err().unwrap(),
        "todo-sync:http:302"
    );
    assert_eq!(redirect.requests.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn mobile_authorization_before_first_login_uses_milliseconds() {
    let server = MockServer::start(Arc::new(|method, path, _| {
        let (status, response) = match (method, path) {
            ("GET", "/ngy-sync/api/v1/mobile/access") => (200, json!({
                "serverEnabled": true, "eligible": true, "enabled": false,
                "activeSessions": 0, "timezone": "Asia/Shanghai", "blockReason": null,
            })),
            ("POST", "/ngy-sync/api/v1/mobile/login-codes") => (201, json!({
                "code": "012345", "ttlSeconds": 60, "expiresAt": 1_800_000_000_000_i64,
                "timezone": "Asia/Shanghai",
            })),
            _ => (404, Value::Null),
        };
        (status, serde_json::to_vec(&response).unwrap())
    }));
    let stored = session(&server.base_url, "test");
    let client = test_client(2000);
    let status = super::mobile::fetch_access(&client, &stored).await.unwrap();
    assert!(status.eligible && !status.enabled && status.active_sessions == 0);
    let code = super::mobile::create_login_code(&client, &stored, None).await.unwrap();
    assert_eq!(code.expires_at, 1_800_000_000_000);
    assert_eq!(code.ttl_seconds, 60);
    assert_eq!(code.code, "012345");
}
