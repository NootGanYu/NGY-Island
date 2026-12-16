//! Read-only Au99.99 spot quote and intraday trend for the optional native market plugin.
use chrono::{NaiveDateTime, TimeDelta};
use reqwest::{redirect::Policy, Client};
use serde::{Deserialize, Serialize};
use std::{sync::OnceLock, time::Duration};

const QUOTE_ENDPOINT: &str = "https://hq.sinajs.cn/list=gds_AU9999";
const TREND_ENDPOINT: &str = "https://push2his.eastmoney.com/api/qt/stock/trends2/get?fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13&fields2=f51,f53&secid=118.AU9999&ndays=1";
const QUOTE_UNAVAILABLE: &str = "gold_quote_unavailable";
const TREND_UNAVAILABLE: &str = "gold_trend_unavailable";
const MAX_QUOTE_BYTES: usize = 4096;
const MAX_TREND_BYTES: usize = 262_144;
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

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GoldTrendPoint {
    at: i64,
    price: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GoldTrend {
    prev_close: f64,
    points: Vec<GoldTrendPoint>,
}

#[derive(Deserialize)]
struct EastMoneyTrendResponse {
    data: Option<EastMoneyTrendData>,
}

#[derive(Deserialize)]
struct EastMoneyTrendData {
    code: String,
    market: i32,
    #[serde(rename = "preClose")]
    pre_close: Option<f64>,
    #[serde(rename = "prePrice")]
    pre_price: Option<f64>,
    #[serde(default)]
    trends: Option<Vec<String>>,
}

fn valid_price(value: f64) -> Option<f64> {
    (value.is_finite() && value > 0.0 && value <= 100_000.0).then_some(value)
}

fn parse_shanghai_millis(input: &str, format: &str) -> Option<i64> {
    let shanghai = NaiveDateTime::parse_from_str(input, format).ok()?;
    Some(shanghai.checked_sub_signed(TimeDelta::hours(8))?.and_utc().timestamp_millis())
}

fn parse_quote(bytes: &[u8]) -> Option<GoldQuote> {
    // Only the trailing display name uses GBK. Never evaluate the provider's script.
    let text = String::from_utf8_lossy(bytes);
    let row = text.trim().strip_prefix("var hq_str_gds_AU9999=\"")?.strip_suffix("\";")?;
    let fields: Vec<_> = row.split(',').collect();
    let number = |index: usize| {
        let value: f64 = fields.get(index)?.trim().parse().ok()?;
        valid_price(value)
    };
    let price = number(0)?;
    let prev_close = number(7)?;
    let high = number(4)?;
    let low = number(5)?;
    if !(low..=high).contains(&price) {
        return None;
    }
    let local = format!("{} {}", fields.get(12)?.trim(), fields.get(6)?.trim());
    let quoted_at = parse_shanghai_millis(&local, "%Y-%m-%d %H:%M:%S")?;
    Some(GoldQuote { price, prev_close, high, low, quoted_at })
}

fn parse_trend(bytes: &[u8]) -> Option<GoldTrend> {
    let payload: EastMoneyTrendResponse = serde_json::from_slice(bytes).ok()?;
    let data = payload.data?;
    if data.code != "AU9999" || data.market != 118 {
        return None;
    }
    let prev_close = data.pre_close.and_then(valid_price)
        .or_else(|| data.pre_price.and_then(valid_price))?;
    let rows = data.trends?;
    let mut points: Vec<GoldTrendPoint> = Vec::with_capacity(rows.len());
    for row in &rows {
        let Some((timestamp, rest)) = row.split_once(',') else {
            continue;
        };
        let raw_price = rest.split(',').next().unwrap_or("").trim();
        let Some(at) = parse_shanghai_millis(timestamp.trim(), "%Y-%m-%d %H:%M") else {
            continue;
        };
        let Some(price) = raw_price.parse::<f64>().ok().and_then(valid_price) else {
            continue;
        };
        if let Some(last) = points.last_mut() {
            if at < last.at {
                continue;
            }
            if at == last.at {
                last.price = price;
                continue;
            }
        }
        points.push(GoldTrendPoint { at, price });
    }
    if points.len() < 2 {
        return None;
    }
    Some(GoldTrend { prev_close, points })
}

fn http_client(err: &'static str) -> Result<&'static Client, &'static str> {
    CLIENT.get_or_init(|| {
        let mut builder = Client::builder();
        if let Some(proxy) = crate::system::updater::get_updater_proxy() {
            builder = builder.proxy(reqwest::Proxy::https(proxy)?);
        }
        builder
            .timeout(Duration::from_secs(8))
            .redirect(Policy::none())
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) ngy-island/3.7")
            .build()
    }).as_ref().map_err(|_| err)
}

async fn read_bounded(
    mut response: reqwest::Response,
    limit: usize,
    err: &'static str,
) -> Result<Vec<u8>, &'static str> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| err)? {
        if bytes.len() + chunk.len() > limit {
            return Err(err);
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

#[tauri::command]
pub(crate) async fn get_gold_quote() -> Result<GoldQuote, &'static str> {
    let client = http_client(QUOTE_UNAVAILABLE)?;
    let response = client.get(QUOTE_ENDPOINT)
        .header(reqwest::header::REFERER, "https://finance.sina.com.cn/")
        .header(reqwest::header::CACHE_CONTROL, "no-cache")
        .send().await
        .inspect_err(|_error| {
            #[cfg(test)]
            eprintln!("{_error:?}");
        }).map_err(|_| QUOTE_UNAVAILABLE)?
        .error_for_status().map_err(|_| QUOTE_UNAVAILABLE)?;
    let bytes = read_bounded(response, MAX_QUOTE_BYTES, QUOTE_UNAVAILABLE).await?;
    parse_quote(&bytes).ok_or(QUOTE_UNAVAILABLE)
}

#[tauri::command]
pub(crate) async fn get_gold_trend() -> Result<GoldTrend, &'static str> {
    let client = http_client(TREND_UNAVAILABLE)?;
    let response = client.get(TREND_ENDPOINT)
        .header(reqwest::header::REFERER, "https://quote.eastmoney.com/")
        .header(reqwest::header::CACHE_CONTROL, "no-cache")
        .send().await
        .inspect_err(|_error| {
            #[cfg(test)]
            eprintln!("{_error:?}");
        }).map_err(|_| TREND_UNAVAILABLE)?
        .error_for_status().map_err(|_| TREND_UNAVAILABLE)?;
    let bytes = read_bounded(response, MAX_TREND_BYTES, TREND_UNAVAILABLE).await?;
    parse_trend(&bytes).ok_or(TREND_UNAVAILABLE)
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)* crate::gold_price::get_gold_quote, crate::gold_price::get_gold_trend,] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;
    const SAMPLE: &str = r#"var hq_str_gds_AU9999="798.11,0,798.00,798.50,801.00,788.00,13:26:58,797.51,794.31,280200,276,100,2026-12-15,AU";"#;
    const TREND_SAMPLE: &str = r#"{"data":{"code":"AU9999","market":118,"preClose":798.46,"trends":["2026-12-15 20:00,798.46","2026-12-15 20:01,799.10","bad-row","2026-12-15 20:01,799.25","2026-12-16 09:00,795.00"]}}"#;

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
    fn parses_eastmoney_intraday_trend_and_deduplicates_timestamps() {
        let trend = parse_trend(TREND_SAMPLE.as_bytes()).unwrap();
        assert_eq!(trend.prev_close, 798.46);
        assert_eq!(trend.points.len(), 3);
        assert_eq!(trend.points[0].price, 798.46);
        assert_eq!(trend.points[1].price, 799.25);
        assert_eq!(trend.points[2].price, 795.00);
        assert_eq!(
            chrono::DateTime::from_timestamp_millis(trend.points[0].at).unwrap().to_rfc3339(),
            "2026-12-15T12:00:00+00:00"
        );
    }

    #[test]
    fn rejects_invalid_or_short_trend_payloads() {
        assert!(parse_trend(TREND_SAMPLE.replace("AU9999", "AUTD").as_bytes()).is_none());
        assert!(parse_trend(TREND_SAMPLE.replace("118", "117").as_bytes()).is_none());
        assert!(parse_trend(TREND_SAMPLE.replace("798.46", "0").as_bytes()).is_none());
        assert!(parse_trend(r#"{"data":{"code":"AU9999","market":118,"preClose":798.46,"trends":null}}"#.as_bytes()).is_none());
        assert!(parse_trend(r#"{"data":{"code":"AU9999","market":118,"preClose":798.46,"trends":["2026-12-15 20:00,798.46"]}}"#.as_bytes()).is_none());
        assert!(parse_trend(b"{}").is_none());
        let alias = TREND_SAMPLE.replace("preClose", "prePrice");
        assert_eq!(parse_trend(alias.as_bytes()).unwrap().prev_close, 798.46);
        let both = TREND_SAMPLE.replace(r#""preClose":798.46"#, r#""preClose":798.46,"prePrice":798.46"#);
        assert_eq!(parse_trend(both.as_bytes()).unwrap().prev_close, 798.46);
    }

    #[test]
    #[ignore = "Requests a live Au99.99 quote from Sina Finance"]
    fn live_gold_source() {
        let quote = tauri::async_runtime::block_on(get_gold_quote()).unwrap();
        println!("{quote:?}");
        assert!(quote.quoted_at > 0);
    }

    #[test]
    #[ignore = "Requests live Au99.99 intraday trend from EastMoney"]
    fn live_gold_trend() {
        let trend = tauri::async_runtime::block_on(get_gold_trend()).unwrap();
        println!("prev_close={}, points={}", trend.prev_close, trend.points.len());
        assert!(trend.points.len() >= 2);
    }
}
