//! Updater support: proxy discovery, proxy-aware HTTP client caching, and whether this build can check for updates.

use std::sync::{Mutex, PoisonError};

use tauri::AppHandle;
#[cfg(windows)]
use windows::Win32::System::Registry::HKEY_CURRENT_USER;

#[cfg(windows)]
use crate::win32::registry;

#[cfg(windows)]
pub(super) const INTERNET_SETTINGS_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Internet Settings";

/// The HTTP proxy in a Windows proxy setting, or `None` when it names none the
/// updater can use. The setting is either one `host:port` for every protocol or
/// per-protocol entries such as `http=a:1;https=a:1;socks=b:2`; a `socks=` (or `ftp=`)
/// entry is not an HTTP proxy, so it is skipped rather than turned into `http://socks=b:2`.
pub(super) fn normalize_proxy(raw: &str) -> Option<String> {
    let entries: Vec<&str> = raw
        .split(';')
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .collect();
    let named = |protocol: &str| {
        entries.iter().find_map(|entry| {
            let (name, server) = entry.split_once('=')?;
            name.trim().eq_ignore_ascii_case(protocol).then_some(server.trim())
        })
    };
    let server = named("https")
        .or_else(|| named("http"))
        .or_else(|| entries.iter().copied().find(|entry| !entry.contains('=')))
        .filter(|server| !server.is_empty())?;

    Some(if server.contains("://") {
        server.to_string()
    } else {
        format!("http://{server}")
    })
}

/// Parses `scutil --proxy` output on macOS and returns an HTTP proxy URL when
/// HTTPS or HTTP proxying is enabled (preferring HTTPS, ignoring SOCKS-only).
#[cfg(any(target_os = "macos", test))]
pub(super) fn parse_macos_scutil_proxy(output: &str) -> Option<String> {
    let field = |name: &str| {
        output.lines().find_map(|line| {
            let (key, value) = line.split_once(':')?;
            (key.trim() == name).then_some(value.trim())
        })
    };
    let pick = |enable_key: &str, host_key: &str, port_key: &str| {
        if field(enable_key) != Some("1") {
            return None;
        }
        let host = field(host_key).filter(|host| !host.is_empty())?;
        let port = field(port_key).filter(|port| !port.is_empty() && *port != "0");
        if host.contains("://") {
            return Some(host.to_string());
        }
        let formatted_host = if host.contains(':') && !host.starts_with('[') {
            format!("[{host}]")
        } else {
            host.to_string()
        };
        Some(match port {
            Some(port) => format!("http://{formatted_host}:{port}"),
            None => format!("http://{formatted_host}"),
        })
    };
    pick("HTTPSEnable", "HTTPSProxy", "HTTPSPort")
        .or_else(|| pick("HTTPEnable", "HTTPProxy", "HTTPPort"))
}

/// Proxy for the updater: explicit env vars win, else the OS system proxy.
#[tauri::command]
pub fn get_updater_proxy() -> Option<String> {
    for key in ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"] {
        if let Ok(value) = std::env::var(key) {
            let value = value.trim();
            if let Some(proxy) = normalize_proxy(value) {
                return Some(proxy);
            }
        }
    }

    #[cfg(windows)]
    {
        if registry::read_dword(HKEY_CURRENT_USER, INTERNET_SETTINGS_KEY, "ProxyEnable") != Some(1) {
            return None;
        }

        normalize_proxy(&registry::read_string(
            HKEY_CURRENT_USER,
            INTERNET_SETTINGS_KEY,
            "ProxyServer",
        )?)
    }
    #[cfg(target_os = "macos")]
    {
        let output = std::process::Command::new("/usr/sbin/scutil")
            .arg("--proxy")
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        parse_macos_scutil_proxy(&String::from_utf8_lossy(&output.stdout))
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        None
    }
}

/// Reuses a pooled `reqwest::Client` while the active proxy setting is unchanged,
/// and rebuilds it as soon as the environment or OS proxy changes.
pub(crate) struct CachedProxyClient {
    slot: Mutex<Option<(Option<String>, reqwest::Client)>>,
}

impl CachedProxyClient {
    pub(crate) const fn new() -> Self {
        Self { slot: Mutex::new(None) }
    }

    pub(crate) fn get_or_build<E>(
        &self,
        proxy: Option<String>,
        build: impl FnOnce(Option<&str>) -> Result<reqwest::Client, E>,
    ) -> Result<reqwest::Client, E> {
        let mut guard = self.slot.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some((cached_proxy, client)) = guard.as_ref() {
            if *cached_proxy == proxy {
                return Ok(client.clone());
            }
        }
        let client = build(proxy.as_deref())?;
        *guard = Some((proxy, client.clone()));
        Ok(client)
    }

    pub(crate) fn get<E>(
        &self,
        build: impl FnOnce(Option<&str>) -> Result<reqwest::Client, E>,
    ) -> Result<reqwest::Client, E> {
        self.get_or_build(get_updater_proxy(), build)
    }
}

/// Applies the resolved proxy (honoring `NO_PROXY`) or disables implicit env proxies when `None`.
pub(crate) fn apply_proxy(
    builder: reqwest::ClientBuilder,
    proxy: Option<&str>,
) -> reqwest::Result<reqwest::ClientBuilder> {
    match proxy {
        Some(url) => {
            let config = reqwest::Proxy::all(url)?.no_proxy(reqwest::NoProxy::from_env());
            Ok(builder.proxy(config))
        }
        None => Ok(builder.no_proxy()),
    }
}

/// Whether this build carries an updater public key. tauri.conf.json ships the
/// fork's key, so every build can update; a build whose config clears it (for
/// example another fork's) cannot, and the settings panel hides the action.
#[tauri::command]
pub fn updater_configured(app: AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|config| config.get("pubkey"))
        .and_then(|value| value.as_str())
        .is_some_and(|key| !key.trim().is_empty())
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use super::{normalize_proxy, parse_macos_scutil_proxy};

    #[test]
    fn macos_scutil_proxy_prefers_https_and_skips_socks_only() {
        let enabled = "\
<dictionary> {
  HTTPEnable : 1
  HTTPPort : 7890
  HTTPProxy : 127.0.0.1
  HTTPSEnable : 1
  HTTPSPort : 7891
  HTTPSProxy : 127.0.0.1
  SOCKSEnable : 1
  SOCKSPort : 7892
  SOCKSProxy : 127.0.0.1
}";
        assert_eq!(parse_macos_scutil_proxy(enabled).as_deref(), Some("http://127.0.0.1:7891"));

        let http_only = "HTTPEnable : 1\nHTTPProxy : ::1\nHTTPPort : 8080\nHTTPSEnable : 0\n";
        assert_eq!(parse_macos_scutil_proxy(http_only).as_deref(), Some("http://[::1]:8080"));

        let socks_only = "HTTPEnable : 0\nHTTPSEnable : 0\nSOCKSEnable : 1\nSOCKSProxy : 127.0.0.1\nSOCKSPort : 1080\n";
        assert_eq!(parse_macos_scutil_proxy(socks_only), None);
    }

    #[test]
    fn proxy_settings_yield_the_http_proxy_and_skip_socks() {
        let proxy = |raw: &str| normalize_proxy(raw);
        assert_eq!(proxy("127.0.0.1:7890").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(proxy("http://127.0.0.1:7890").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(proxy("http=a:1;https=b:2;socks=c:3").as_deref(), Some("http://b:2"));
        assert_eq!(proxy("socks=c:3;http=a:1").as_deref(), Some("http://a:1"));
        assert_eq!(proxy("HTTPS=b:2").as_deref(), Some("http://b:2"));
        // Only a SOCKS (or FTP) proxy: nothing the updater can use, so it connects directly.
        assert_eq!(proxy("socks=127.0.0.1:1080"), None);
        assert_eq!(proxy("ftp=a:21;socks=c:3"), None);
        assert_eq!(proxy("https=;socks=c:3"), None);
        assert_eq!(proxy("  ;  "), None);
    }

    // tauri-plugin-updater declares `pubkey` as a mandatory config field with no
    // serde default. The shipped config carries the repository's public signing
    // key so builds can verify signed GitHub Releases in-app.
    fn shipped_updater_config() -> Value {
        let config: Value = serde_json::from_str(include_str!("../../tauri.conf.json"))
            .expect("tauri.conf.json must be valid JSON");
        config
            .pointer("/plugins/updater")
            .cloned()
            .expect("tauri.conf.json must define plugins.updater")
    }

    #[test]
    fn shipped_updater_config_parses_with_the_repository_pubkey() {
        let parsed: tauri_plugin_updater::Config = serde_json::from_value(shipped_updater_config())
            .expect("plugins.updater must deserialize or the app aborts at startup");

        assert!(!parsed.pubkey.trim().is_empty());
        assert_eq!(
            parsed.endpoints.iter().map(|url| url.as_str()).collect::<Vec<_>>(),
            vec![
                "https://github.com/NootGanYu/NGY-Island/releases/latest/download/latest.json",
                "https://ghfast.top/https://github.com/NootGanYu/NGY-Island/releases/latest/download/latest.json",
                "https://gh-proxy.com/https://github.com/NootGanYu/NGY-Island/releases/latest/download/latest.json",
            ]
        );
    }

    #[test]
    fn release_overlay_replaces_the_pubkey_placeholder() {
        let mut update_config = shipped_updater_config();
        update_config["endpoints"] = json!(["https://example.org/latest.json"]);
        update_config["pubkey"] = json!("RWQtest-only-release-public-key");

        let parsed: tauri_plugin_updater::Config = serde_json::from_value(update_config)
            .expect("a release config carrying a real pubkey must deserialize");

        assert_eq!(parsed.pubkey, "RWQtest-only-release-public-key");
        assert!(!parsed.endpoints.is_empty());
    }

    #[test]
    fn cached_proxy_client_reuses_same_proxy_and_rebuilds_on_change() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let cache = super::CachedProxyClient::new();
        let builds = AtomicUsize::new(0);
        let build = |_: Option<&str>| -> Result<reqwest::Client, reqwest::Error> {
            builds.fetch_add(1, Ordering::SeqCst);
            reqwest::Client::builder().no_proxy().build()
        };

        cache.get_or_build(Some("http://127.0.0.1:7890".into()), build).unwrap();
        cache.get_or_build(Some("http://127.0.0.1:7890".into()), build).unwrap();
        assert_eq!(builds.load(Ordering::SeqCst), 1);

        cache.get_or_build(Some("http://127.0.0.1:7897".into()), build).unwrap();
        assert_eq!(builds.load(Ordering::SeqCst), 2);

        cache.get_or_build(None, build).unwrap();
        cache.get_or_build(None, build).unwrap();
        assert_eq!(builds.load(Ordering::SeqCst), 3);
    }
}
