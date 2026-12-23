use super::types::{
    apply_resolve, backoff_delay_secs, upsert_event, validate_https_url, DianguanjiaEvent,
    SseFrame, SseParser, MAX_CACHED_EVENTS,
};

fn sample_event(id: &str, seq: u64, group: Option<&str>) -> DianguanjiaEvent {
    DianguanjiaEvent {
        event_id: id.to_string(),
        seq,
        group_key: group.map(str::to_string),
        level: "warning".to_string(),
        category: "cpc".to_string(),
        title: format!("Event {id}"),
        body: "body".to_string(),
        url: Some("https://fbkjsj.cn:18083/merchant/cpc".to_string()),
        occurred_at: 1_797_953_600_000,
        received_at: 1_797_953_600_100,
    }
}

#[test]
fn validate_https_url_allows_clean_https_and_rejects_unsafe() {
    assert_eq!(
        validate_https_url("https://fbkjsj.cn:18083/merchant/cpc?shop=02").unwrap(),
        "https://fbkjsj.cn:18083/merchant/cpc?shop=02"
    );
    for bad in [
        "",
        "   ",
        "http://fbkjsj.cn/a",
        "javascript:alert(1)",
        "file:///etc/passwd",
        "data:text/html,hi",
        "https://user:pass@fbkjsj.cn/a",
        "https://user@fbkjsj.cn/a",
        "https://fbkjsj.cn/a b",
        "https://fbkjsj.cn/\0bad",
    ] {
        assert!(
            validate_https_url(bad).is_err(),
            "expected url to be rejected: {bad}"
        );
    }
}

#[test]
fn sse_parser_handles_split_chunks_crlf_comments_and_multiline_data() {
    let mut parser = SseParser::new();
    let f1 = parser.push_chunk(b": keepalive comment\r\nevent: ready\r\ndata: {\"cursor\":");
    assert!(f1.is_empty());

    let f2 = parser.push_chunk(b"42}\r\n\r\nevent: event\ndata: line1\ndata: line2\n\n");
    assert_eq!(
        f2,
        vec![
            SseFrame {
                event: "ready".to_string(),
                data: "{\"cursor\":42}".to_string(),
            },
            SseFrame {
                event: "event".to_string(),
                data: "line1\nline2".to_string(),
            },
        ]
    );

    // Split a 3-byte UTF-8 Chinese character across TCP chunks without mojibake.
    let utf8_frame = "event: panel\ndata: {\"headline\":\"店管家告警\"}\n\n".as_bytes();
    let split_at = utf8_frame.len() - 10; // inside multibyte Chinese bytes
    assert!(parser.push_chunk(&utf8_frame[..split_at]).is_empty());
    let f3 = parser.push_chunk(&utf8_frame[split_at..]);
    assert_eq!(
        f3,
        vec![SseFrame {
            event: "panel".to_string(),
            data: "{\"headline\":\"店管家告警\"}".to_string(),
        }]
    );
}

#[test]
fn backoff_schedule_caps_at_30_seconds() {
    assert_eq!(backoff_delay_secs(0), 1);
    assert_eq!(backoff_delay_secs(1), 2);
    assert_eq!(backoff_delay_secs(2), 5);
    assert_eq!(backoff_delay_secs(3), 15);
    assert_eq!(backoff_delay_secs(4), 30);
    assert_eq!(backoff_delay_secs(9), 30);
}

#[test]
fn upsert_event_deduplicates_sorts_and_caps_and_resolve_removes() {
    let mut events = Vec::new();
    assert!(upsert_event(&mut events, sample_event("e1", 1, Some("g1"))));
    assert!(!upsert_event(&mut events, sample_event("e1", 1, Some("g1"))));
    assert!(upsert_event(&mut events, sample_event("e2", 2, Some("g2"))));
    assert_eq!(events[0].event_id, "e2");
    assert_eq!(events[1].event_id, "e1");

    apply_resolve(&mut events, &["e1".to_string()], None);
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].event_id, "e2");

    apply_resolve(&mut events, &[], Some("g2"));
    assert!(events.is_empty());

    for i in 1..=(MAX_CACHED_EVENTS + 10) {
        upsert_event(&mut events, sample_event(&format!("ev-{i}"), i as u64, None));
    }
    assert_eq!(events.len(), MAX_CACHED_EVENTS);
    assert_eq!(events[0].seq, (MAX_CACHED_EVENTS + 10) as u64);
}
