CREATE TABLE IF NOT EXISTS dgj_channels (
    channel TEXT PRIMARY KEY,
    cursor INTEGER NOT NULL DEFAULT 0,
    min_retained_seq INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dgj_panels (
    channel TEXT PRIMARY KEY,
    revision INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    received_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dgj_events (
    channel TEXT NOT NULL,
    event_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    group_key TEXT,
    level TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    url TEXT,
    occurred_at INTEGER NOT NULL,
    received_at INTEGER NOT NULL,
    resolved_at INTEGER,
    PRIMARY KEY (channel, event_id)
);

CREATE INDEX IF NOT EXISTS idx_dgj_events_channel_seq
    ON dgj_events (channel, seq DESC);

CREATE INDEX IF NOT EXISTS idx_dgj_events_channel_group
    ON dgj_events (channel, group_key);

CREATE TABLE IF NOT EXISTS dgj_stream_log (
    channel TEXT NOT NULL,
    seq INTEGER NOT NULL,
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (channel, seq)
);
