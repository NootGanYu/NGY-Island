//! Fetch the official mainland China holiday notice data on demand.
//! The raw JSON is parsed and validated in the front end; Windows uses the system `curl.exe`
//! to avoid TLS fingerprint issues on some networks, while non-Windows platforms use `reqwest`.

use std::collections::HashMap;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use std::process::Command;

const MAX_BYTES: usize = 512 * 1024;
const MIRROR_PREFIX: &str = "https://gh-proxy.com/";

#[cfg(windows)]
fn curl_path() -> String {
    std::env::var("WINDIR")
        .map(|root| format!("{root}\\System32\\curl.exe"))
        .unwrap_or_else(|_| "curl.exe".to_string())
}

#[cfg(windows)]
fn download(url: &str) -> Result<String, String> {
    let mut command = Command::new(curl_path());
    // The app is a GUI-subsystem process; without this flag Windows opens a console window for curl.
    command.creation_flags(crate::system::CREATE_NO_WINDOW);
    let output = command
        .args([
            "-q",
            "-fsS",
            "--retry",
            "2",
            "--retry-delay",
            "1",
            "--retry-max-time",
            "12",
            "--max-time",
            "20",
            "--connect-timeout",
            "8",
            "--max-filesize",
            "524288",
            url,
        ])
        .output()
        .map_err(|error| format!("无法发起网络请求：{error}"))?;
    if !output.status.success() {
        let reason = String::from_utf8_lossy(&output.stderr);
        return Err(format!("下载失败：{}", reason.trim()));
    }
    validate_payload(&output.stdout)
}

#[cfg(not(windows))]
async fn download_async(url: &str) -> Result<String, String> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(8))
        .timeout(std::time::Duration::from_secs(20))
        .user_agent("ngy-island/3.7");
    if let Some(proxy) = crate::system::updater::get_updater_proxy() {
        if let Ok(parsed) = reqwest::Proxy::https(proxy) {
            builder = builder.proxy(parsed);
        }
    }
    let client = builder
        .build()
        .map_err(|error| format!("无法创建网络客户端：{error}"))?;
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(|error| format!("无法发起网络请求：{error}"))?
        .error_for_status()
        .map_err(|error| format!("下载失败：{error}"))?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| format!("读取节假日数据失败：{error}"))?
    {
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err("节假日数据过大，已忽略".to_string());
        }
        bytes.extend_from_slice(&chunk);
    }
    validate_payload(&bytes)
}

fn validate_payload(bytes: &[u8]) -> Result<String, String> {
    if bytes.len() > MAX_BYTES {
        return Err("节假日数据过大，已忽略".to_string());
    }
    String::from_utf8(bytes.to_vec()).map_err(|_| "节假日数据不是有效的 UTF-8".to_string())
}

fn holiday_urls(year: i32) -> Result<[String; 2], String> {
    if !(2020..=2100).contains(&year) {
        return Err(format!("年份 {year} 超出范围"));
    }
    let primary =
        format!("https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/{year}.json");
    let mirror = format!("{MIRROR_PREFIX}{primary}");
    Ok([primary, mirror])
}

#[cfg(windows)]
fn fetch_one(year: i32) -> Result<String, String> {
    let urls = holiday_urls(year)?;
    let mut last_error = String::new();
    for url in &urls {
        match download(url) {
            Ok(json) => return Ok(json),
            Err(error) => last_error = error,
        }
    }
    Err(last_error)
}

#[cfg(not(windows))]
async fn fetch_one_async(year: i32) -> Result<String, String> {
    let urls = holiday_urls(year)?;
    let mut last_error = String::new();
    for url in &urls {
        match download_async(url).await {
            Ok(json) => return Ok(json),
            Err(error) => last_error = error,
        }
    }
    Err(last_error)
}

/// Download raw holiday JSON keyed by year. A failed year is skipped so the others still apply;
/// the caller decides whether to use the partial result. Errors are returned only if all years fail.
#[tauri::command]
pub async fn fetch_holiday_json(years: Vec<i32>) -> Result<HashMap<String, String>, String> {
    #[cfg(windows)]
    {
        let result = tauri::async_runtime::spawn_blocking(move || fetch_years(years)).await;
        result.map_err(|error| error.to_string())?
    }
    #[cfg(not(windows))]
    {
        if years.is_empty() || years.len() > 4 {
            return Err("年份数量无效".to_string());
        }
        let mut result = HashMap::new();
        let mut failures = Vec::new();
        for year in years {
            match fetch_one_async(year).await {
                Ok(json) => {
                    result.insert(year.to_string(), json);
                }
                Err(error) => failures.push(format!("{year} 年：{error}")),
            }
        }
        if result.is_empty() {
            return Err(failures.join("；"));
        }
        Ok(result)
    }
}

#[cfg(windows)]
fn fetch_years(years: Vec<i32>) -> Result<HashMap<String, String>, String> {
    if years.is_empty() || years.len() > 4 {
        return Err("年份数量无效".to_string());
    }
    let mut result = HashMap::new();
    let mut failures = Vec::new();
    for year in years {
        match fetch_one(year) {
            Ok(json) => {
                result.insert(year.to_string(), json);
            }
            Err(error) => failures.push(format!("{year} 年：{error}")),
        }
    }
    if result.is_empty() {
        return Err(failures.join("；"));
    }
    Ok(result)
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)* crate::holidays::fetch_holiday_json,] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn holiday_urls_validate_year_range_and_include_mirror() {
        assert!(holiday_urls(2019).is_err());
        assert!(holiday_urls(2101).is_err());
        let urls = holiday_urls(2026).unwrap();
        assert!(urls[0].ends_with("/2026.json"));
        assert!(urls[1].starts_with(MIRROR_PREFIX));
    }

    #[test]
    fn validate_payload_enforces_size_and_utf8() {
        assert_eq!(validate_payload(b"{\"days\":[]}").unwrap(), "{\"days\":[]}");
        assert!(validate_payload(&vec![b'a'; MAX_BYTES + 1]).is_err());
        assert!(validate_payload(&[0xff, 0xfe]).is_err());
    }
}
