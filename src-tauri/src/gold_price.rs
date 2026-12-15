//! Read-only Au99.99 spot quote for the optional native market plugin.
use chrono::{NaiveDateTime, TimeDelta};
use reqwest::{redirect::Policy, Client};
use serde::Serialize;
use std::{sync::OnceLock, time::Duration};

const ENDPOINT: &str = "https://hq.sinajs.cn/list=gds_AU9999";
const UNAVAILABLE: &str = "gold_quote_unavailable";
static CLIENT: OnceLock<Result<Client, reqwest::Error>> = OnceLock::new();

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GoldQuote {
    price: f64,
    prev_close: f64,
    high: f64,
    low: f64,
    quoted_at: i64,
}

fn parse_quote(bytes: &[u8]) -> Option<GoldQuote> {
    // Only the trailing display name uses GBK. Never evaluate the provider's script.
    let text = String::from_utf8_lossy(bytes);
    let row = text.trim().strip_prefix("var hq_str_gds_AU9999=\"")?.strip_suffix("\";")?;
    let fields: Vec<_> = row.split(',').collect();
    let number = |index: usize| {
        let value: f64 = fields.get(index)?.trim().parse().ok()?;
        (value > 0.0 && value <= 100_000.0).then_some(value)
    };
    let price = number(0)?;
    let prev_close = number(7)?;
    let high = number(4)?;
    let low = number(5)?;
    if !(low..=high).contains(&price) {
        return None;
    }
    let local = format!("{} {}", fields.get(12)?.trim(), fields.get(6)?.trim());
    let shanghai = NaiveDateTime::parse_from_str(&local, "%Y-%m-%d %H:%M:%S").ok()?;
    let quoted_at = shanghai.checked_sub_signed(TimeDelta::hours(8))?.and_utc().timestamp_millis();
    Some(GoldQuote { price, prev_close, high, low, quoted_at })
}

#[tauri::command]
pub(crate) async fn get_gold_quote() -> Result<GoldQuote, &'static str> {
    let client = CLIENT.get_or_init(|| {
        let mut builder = Client::builder();
        if let Some(proxy) = crate::system::updater::get_updater_proxy() {
            builder = builder.proxy(reqwest::Proxy::https(proxy)?);
        }
        builder
        .timeout(Duration::from_secs(8))
        .redirect(Policy::none())
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) ngy-island/3.7")
        .build()
    }).as_ref().map_err(|_| UNAVAILABLE)?;
    let mut response = client.get(ENDPOINT)
        .header(reqwest::header::REFERER, "https://finance.sina.com.cn/")
        .header(reqwest::header::CACHE_CONTROL, "no-cache")
        .send().await
        .inspect_err(|_error| {
            #[cfg(test)]
            eprintln!("{_error:?}");
        }).map_err(|_| UNAVAILABLE)?
        .error_for_status().map_err(|_| UNAVAILABLE)?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| UNAVAILABLE)? {
        if bytes.len() + chunk.len() > 4096 {
            return Err(UNAVAILABLE);
        }
        bytes.extend_from_slice(&chunk);
    }
    parse_quote(&bytes).ok_or(UNAVAILABLE)
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)* crate::gold_price::get_gold_quote,] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;
    const SAMPLE: &str = r#"var hq_str_gds_AU9999="798.11,0,798.00,798.50,801.00,788.00,13:26:58,797.51,794.31,280200,276,100,2026-12-15,AU";"#;

    #[test]
    fn reads_last_trade_not_bid_and_converts_china_time() {
        let value = parse_quote(SAMPLE.as_bytes()).unwrap();
        assert_eq!((value.price, value.prev_close, value.high, value.low), (798.11, 797.51, 801.0, 788.0));
        assert_eq!(chrono::DateTime::from_timestamp_millis(value.quoted_at).unwrap().to_rfc3339(), "2026-12-15T05:26:58+00:00");
    }

    #[test]
    fn rejects_missing_invalid_and_unrelated_data() {
        for (from, to) in [("AU9999", "USD"), ("797.51", "0"), ("798.11", "NaN"),
            ("801.00", "790"), ("2026-12-15", "bad"), ("13:26:58", "26:12:45")] {
            assert!(parse_quote(SAMPLE.replace(from, to).as_bytes()).is_none());
        }
        assert!(parse_quote(b"").is_none());
    }

    #[test]
    #[ignore = "Requests a live Au99.99 quote from Sina Finance"]
    fn live_gold_source() {
        let quote = tauri::async_runtime::block_on(get_gold_quote()).unwrap();
        println!("{quote:?}");
        assert!(quote.quoted_at > 0);
    }
}
