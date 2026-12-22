//! In-memory SSE broadcast hub per channel and lightweight stream adapter.

use std::collections::HashMap;
use std::convert::Infallible;
use std::pin::Pin;
use std::sync::Mutex;
use std::task::{Context, Poll};

use axum::response::sse::Event;
use futures_core::Stream;
use tokio::sync::{broadcast, mpsc};

const CHANNEL_CAPACITY: usize = 256;

#[derive(Clone, Debug)]
pub struct BroadcastMessage {
    pub seq: u64,
    pub kind: &'static str,
    pub payload_json: String,
}

pub struct DianguanjiaHub {
    channels: Mutex<HashMap<String, broadcast::Sender<BroadcastMessage>>>,
}

impl Default for DianguanjiaHub {
    fn default() -> Self {
        Self::new()
    }
}

impl DianguanjiaHub {
    pub fn new() -> Self {
        Self {
            channels: Mutex::new(HashMap::new()),
        }
    }

    pub fn subscribe(&self, channel: &str) -> broadcast::Receiver<BroadcastMessage> {
        let mut guard = self
            .channels
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        guard
            .entry(channel.to_string())
            .or_insert_with(|| broadcast::channel(CHANNEL_CAPACITY).0)
            .subscribe()
    }

    pub fn publish(&self, channel: &str, message: BroadcastMessage) {
        let sender = {
            let guard = self
                .channels
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            guard.get(channel).cloned()
        };
        if let Some(sender) = sender {
            let _ = sender.send(message);
        }
    }
}

pub struct SseReceiverStream {
    rx: mpsc::Receiver<Result<Event, Infallible>>,
}

impl SseReceiverStream {
    pub fn new(rx: mpsc::Receiver<Result<Event, Infallible>>) -> Self {
        Self { rx }
    }
}

impl Stream for SseReceiverStream {
    type Item = Result<Event, Infallible>;

    fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        self.rx.poll_recv(cx)
    }
}
