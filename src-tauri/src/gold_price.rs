//! Read-only Au99.99 spot quote and intraday trend for the optional native market plugin.
use chrono::{NaiveDateTime, TimeDelta};
use reqwest::{redirect::Policy, Client};
use serde::{Deserialize, Serialize};
use std::{sync::OnceLock, time::Duration};

use crate::app_log::{event, Category};
use crate::system::updater::{apply_proxy, get_updater_proxy, CachedProxyClient};

const QUOTE_ENDPOINT: &str = "https://hq.sinajs.cn/list=gds_AU9999";
const TREND_KLINE_ENDPOINT: &str = "https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=118.AU9999&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f53&klt=1&fqt=0&end=20500101&lmt=1000";
const TREND_ENDPOINT: &str = "https://push2his.eastmoney.com/api/qt/stock/trends2/get?fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13&fields2=f51,f53&secid=118.AU9999&ndays=1";
const QUOTE_UNAVAILABLE: &str = "gold_quote_unavailable";
const TREND_UNAVAILABLE: &str = "gold_trend_unavailable";
const MAX_QUOTE_BYTES: usize = 4096;
const MAX_TREND_BYTES: usize = 262_144;
const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ngy-island/3.7";
const PROXY_CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
const DIRECT_CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
static PROXY_CLIENT: CachedProxyClient = CachedProxyClient::new();
static DIRECT_CLIENT: OnceLock<Result<Client, reqwest::Error>> = OnceLock::new();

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
    #[serde(rename = "preKPrice")]
    pre_k_price: Option<f64>,
    #[serde(default)]
    trends: Option<Vec<String>>,
    #[serde(default)]
    klines: Option<Vec<String>>,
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
        .or_else(|| data.pre_price.and_then(valid_price))
        .or_else(|| data.pre_k_price.and_then(valid_price))?;
    let rows = data.trends.or(data.klines)?;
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

fn build_client(proxy: Option<&str>, connect_timeout: Duration) -> Result<Client, reqwest::Error> {
    let builder = Client::builder()
        .connect_timeout(connect_timeout)
        .timeout(REQUEST_TIMEOUT)
        .redirect(Policy::none())
        .user_agent(USER_AGENT);
    apply_proxy(builder, proxy)?.build()
}

fn direct_client(err: &'static str) -> Result<Client, &'static str> {
    DIRECT_CLIENT
        .get_or_init(|| build_client(None, DIRECT_CONNECT_TIMEOUT))
        .as_ref()
        .cloned()
        .map_err(|_| err)
}

fn classify_request_error(error: &reqwest::Error) -> &'static str {
    if error.is_timeout() {
        return "timeout";
    }
    if error.is_connect() {
        return "connect";
    }
    let text = error.to_string().to_ascii_lowercase();
    if text.contains("tls") || text.contains("ssl") || text.contains("certificate") || text.contains("handshake") {
        "tls"
    } else {
        "request"
    }
}

fn log_failure(
    source: &'static str,
    route: &'static str,
    reason: &'static str,
    proxy_configured: bool,
    status: Option<u16>,
) {
    let proxy_flag = if proxy_configured { "true" } else { "false" };
    if let Some(code) = status {
        let code_text = code.to_string();
        event(
            Category::Plugin,
            "gold_price",
            &[
                ("source", source),
                ("route", route),
                ("reason", reason),
                ("status", &code_text),
                ("proxy_configured", proxy_flag),
            ],
        );
    } else {
        event(
            Category::Plugin,
            "gold_price",
            &[
                ("source", source),
                ("route", route),
                ("reason", reason),
                ("proxy_configured", proxy_flag),
            ],
        );
    }
}

async fn read_bounded(
    mut response: reqwest::Response,
    limit: usize,
    source: &'static str,
    route: &'static str,
    proxy_configured: bool,
    err: &'static str,
) -> Result<Vec<u8>, &'static str> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| {
        log_failure(source, route, "response_read", proxy_configured, None);
        err
    })? {
        if bytes.len() + chunk.len() > limit {
            log_failure(source, route, "response_too_large", proxy_configured, None);
            return Err(err);
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

async fn send_once(
    client: &Client,
    url: &str,
    referer: &'static str,
) -> Result<reqwest::Response, reqwest::Error> {
    client
        .get(url)
        .header(reqwest::header::REFERER, referer)
        .header(reqwest::header::CACHE_CONTROL, "no-cache")
        .send()
        .await
}

async fn fetch_with_fallback(
    source: &'static str,
    url: &str,
    referer: &'static str,
    limit: usize,
    proxy_client: Option<&Client>,
    direct: Option<&Client>,
    err: &'static str,
) -> Result<Vec<u8>, &'static str> {
    let proxy_configured = proxy_client.is_some();
    let (response, route) = match proxy_client {
        Some(proxy) => match send_once(proxy, url, referer).await {
            Ok(resp) => (resp, "proxy"),
            Err(error) => {
                log_failure(source, "proxy", classify_request_error(&error), true, None);
                let Some(direct) = direct else { return Err(err) };
                match send_once(direct, url, referer).await {
                    Ok(resp) => (resp, "direct_fallback"),
                    Err(fallback_error) => {
                        log_failure(
                            source,
                            "direct_fallback",
                            classify_request_error(&fallback_error),
                            true,
                            None,
                        );
                        return Err(err);
                    }
                }
            }
        },
        None => {
            let Some(direct) = direct else { return Err(err) };
            match send_once(direct, url, referer).await {
                Ok(resp) => (resp, "direct"),
                Err(error) => {
                    log_failure(source, "direct", classify_request_error(&error), false, None);
                    return Err(err);
                }
            }
        }
    };
    let status = response.status();
    if !status.is_success() {
        log_failure(source, route, "http_status", proxy_configured, Some(status.as_u16()));
        return Err(err);
    }
    read_bounded(response, limit, source, route, proxy_configured, err).await
}

async fn fetch_bytes(
    source: &'static str,
    url: &'static str,
    referer: &'static str,
    limit: usize,
    err: &'static str,
) -> Result<Vec<u8>, &'static str> {
    let proxy = get_updater_proxy();
    let proxy_configured = proxy.is_some();
    let proxy_client = proxy.and_then(|proxy_url| {
        match PROXY_CLIENT.get_or_build(Some(proxy_url), |p| build_client(p, PROXY_CONNECT_TIMEOUT)) {
            Ok(client) => Some(client),
            Err(_) => {
                log_failure(source, "proxy", "invalid_proxy", true, None);
                None
            }
        }
    });
    let direct = direct_client(err).inspect_err(|_| {
        log_failure(source, "direct", "client_build", proxy_configured, None);
    })?;
    fetch_with_fallback(
        source,
        url,
        referer,
        limit,
        proxy_client.as_ref(),
        Some(&direct),
        err,
    )
    .await
}

#[tauri::command]
pub(crate) async fn get_gold_quote() -> Result<GoldQuote, &'static str> {
    let bytes = fetch_bytes(
        "quote",
        QUOTE_ENDPOINT,
        "https://finance.sina.com.cn/",
        MAX_QUOTE_BYTES,
        QUOTE_UNAVAILABLE,
    )
    .await?;
    parse_quote(&bytes).ok_or_else(|| {
        log_failure("quote", "parse", "parse", get_updater_proxy().is_some(), None);
        QUOTE_UNAVAILABLE
    })
}

async fn fetch_and_parse_trend(url: &'static str) -> Result<GoldTrend, &'static str> {
    let bytes = fetch_bytes(
        "trend",
        url,
        "https://quote.eastmoney.com/",
        MAX_TREND_BYTES,
        TREND_UNAVAILABLE,
    )
    .await?;
    parse_trend(&bytes).ok_or_else(|| {
        log_failure("trend", "parse", "parse", get_updater_proxy().is_some(), None);
        TREND_UNAVAILABLE
    })
}

#[tauri::command]
pub(crate) async fn get_gold_trend() -> Result<GoldTrend, &'static str> {
    // Prefer 1-minute kline/get because trends2/get frequently drops connections server-side.
    if let Ok(trend) = fetch_and_parse_trend(TREND_KLINE_ENDPOINT).await {
        return Ok(trend);
    }
    fetch_and_parse_trend(TREND_ENDPOINT).await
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
        let kline = r#"{"data":{"code":"AU9999","market":118,"preKPrice":782.25,"klines":["2026-12-25 20:01,783.00","2026-12-28 15:30,775.94"]}}"#;
        let parsed = parse_trend(kline.as_bytes()).unwrap();
        assert_eq!((parsed.prev_close, parsed.points.len(), parsed.points[1].price), (782.25, 2, 775.94));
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

    fn spawn_http_counter(
        status: &'static str,
        body: &'static str,
    ) -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
        use std::io::{Read, Write};
        use std::sync::{atomic::{AtomicUsize, Ordering}, Arc};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_clone = Arc::clone(&hits);
        std::thread::spawn(move || {
            for stream in listener.incoming().take(2).flatten() {
                hits_clone.fetch_add(1, Ordering::SeqCst);
                let mut stream = stream;
                let mut buf = [0u8; 512];
                let _ = stream.read(&mut buf);
                let response = format!(
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = stream.write_all(response.as_bytes());
            }
        });
        (format!("http://{addr}/"), hits)
    }

    #[test]
    fn dead_proxy_falls_back_to_direct_client() {
        let unused = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let dead_proxy = format!("http://{}", unused.local_addr().unwrap());
        drop(unused);
        let (target, hits) = spawn_http_counter("200 OK", "ok-direct");

        let proxy = Client::builder()
            .connect_timeout(Duration::from_secs(2))
            .timeout(Duration::from_secs(2))
            .proxy(reqwest::Proxy::all(dead_proxy).unwrap())
            .build()
            .unwrap();
        let direct = Client::builder().no_proxy().timeout(Duration::from_secs(2)).build().unwrap();

        let bytes = tauri::async_runtime::block_on(fetch_with_fallback(
            "quote", &target, "https://finance.sina.com.cn/", 1024, Some(&proxy), Some(&direct), QUOTE_UNAVAILABLE,
        ))
        .unwrap();
        assert_eq!(bytes, b"ok-direct");
        assert_eq!(hits.load(std::sync::atomic::Ordering::SeqCst), 1);
    }

    #[test]
    fn http_error_from_proxy_does_not_fall_back_to_direct() {
        let (target, hits) = spawn_http_counter("502 Bad Gateway", "bad");
        let proxy = Client::builder().no_proxy().timeout(Duration::from_secs(2)).build().unwrap();
        let direct = Client::builder().no_proxy().timeout(Duration::from_secs(2)).build().unwrap();
        let err = tauri::async_runtime::block_on(fetch_with_fallback(
            "quote", &target, "https://finance.sina.com.cn/", 1024, Some(&proxy), Some(&direct), QUOTE_UNAVAILABLE,
        ))
        .unwrap_err();
        assert_eq!(err, QUOTE_UNAVAILABLE);
        assert_eq!(hits.load(std::sync::atomic::Ordering::SeqCst), 1);
    }

    #[test]
    fn classify_error_identifies_connect_error() {
        let unused = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", unused.local_addr().unwrap());
        drop(unused);
        let client = Client::builder().no_proxy().connect_timeout(Duration::from_secs(5)).build().unwrap();
        let err = tauri::async_runtime::block_on(client.get(url).send()).unwrap_err();
        assert_eq!(classify_request_error(&err), "connect");
    }
}
