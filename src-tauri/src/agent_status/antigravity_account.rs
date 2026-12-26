//! Read the active CLI account and its Gemini weekly reset without an interactive session.
//! Never pair an email with a cached language-server quota (it may belong to another login).

use std::{
    path::Path,
    process::Stdio,
    time::{Duration, Instant},
};

use chrono::DateTime;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use tokio::{io::AsyncReadExt, process::Command, sync::Mutex, time::timeout};

use super::{antigravity::cli_executable, snapshot::current_unix_millis};

const CHECK_AGAIN: Duration = Duration::from_secs(15 * 60);
const MAX_OUTPUT: u64 = 128 * 1024;
const WEEK_MS: i64 = 7 * 86_400_000;
const UNAVAILABLE: &str = "antigravity:unavailable";
const SIGNED_OUT: &str = "antigravity:signed_out";
const NO_WEEK: &str = "antigravity:no_week";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountReset {
    id: String,
    alias: String,
    resets_at: i64,
    cached: bool,
}

type Reading = Result<Option<AccountReset>, &'static str>;
static LAST: Mutex<Option<(Instant, Reading)>> = Mutex::const_new(None);

fn signed_in_email(stdout: &str) -> Option<String> {
    let account = stdout
        .trim()
        .strip_prefix("Signed in as ")?
        .split_whitespace()
        .next()?;
    let email = account.trim_end_matches('.').to_ascii_lowercase();
    let (name, domain) = email.split_once('@')?;
    if name.is_empty()
        || !domain.contains('.')
        || domain.contains('@')
        || email.len() > 254
        || !email
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b".-_+@".contains(&c))
    {
        return None;
    }
    Some(email)
}

fn account_id(email: &str) -> String {
    format!("agy:{:x}", Sha256::digest(email.as_bytes()))
}

fn weekly_reset(stdout: &str, now: i64) -> Result<i64, &'static str> {
    let reply: Value = serde_json::from_str(stdout).map_err(|_| UNAVAILABLE)?;
    let command = &reply["command"];
    if reply["status"] != "SUCCESS" || command["name"] != "usage" {
        return Err(UNAVAILABLE);
    }
    let groups = command["data"]["groups"].as_array().ok_or(UNAVAILABLE)?;
    groups
        .iter()
        .flat_map(|group| group["buckets"].as_array().into_iter().flatten())
        .filter(|bucket| {
            bucket["id"] == "gemini-weekly"
                && bucket["window"] == "weekly"
                && bucket["disabled"] != true
        })
        .filter_map(|bucket| DateTime::parse_from_rfc3339(bucket["reset_time"].as_str()?).ok())
        .map(|time| time.timestamp_millis())
        .find(|time| *time > now && *time <= now.saturating_add(WEEK_MS + 300_000))
        .ok_or(NO_WEEK)
}

async fn run(exe: &Path, home: &Path, args: [&str; 2]) -> Result<String, &'static str> {
    let mut command = Command::new(exe);
    crate::platform::configure_background_tokio_command(&mut command);
    let mut child = command
        .args(args)
        .current_dir(home)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|_| UNAVAILABLE)?;
    let mut stdout = String::new();
    child
        .stdout
        .take()
        .ok_or(UNAVAILABLE)?
        .take(MAX_OUTPUT + 1)
        .read_to_string(&mut stdout)
        .await
        .map_err(|_| UNAVAILABLE)?;
    if stdout.len() as u64 > MAX_OUTPUT {
        return Err(UNAVAILABLE);
    }
    let status = child.wait().await.map_err(|_| UNAVAILABLE)?;
    if !status.success() {
        return Err(if args[0] == "login" && status.code() == Some(1) {
            SIGNED_OUT
        } else {
            UNAVAILABLE
        });
    }
    Ok(stdout)
}

async fn identity(exe: &Path, home: &Path) -> Result<String, &'static str> {
    let status = || run(exe, home, ["login", "--status"]);
    // agy occasionally reports a transient sign-out even before the usage query.
    let stdout = match status().await {
        Ok(stdout) => stdout,
        Err(_) => {
            tokio::time::sleep(Duration::from_millis(750)).await;
            status().await?
        }
    };
    signed_in_email(&stdout).ok_or(UNAVAILABLE)
}

async fn read(previous: Option<&AccountReset>) -> Reading {
    let home = crate::platform::home_dir().map_err(|_| UNAVAILABLE)?;
    if !home.is_absolute() {
        return Err(UNAVAILABLE);
    }
    let exe = cli_executable(&home).ok_or("antigravity:missing_cli")?;
    let email = identity(&exe, &home).await?;
    let id = account_id(&email);
    if previous.is_some_and(|v| v.id == id && v.resets_at > current_unix_millis()) {
        return Ok(None);
    }
    let json = run(&exe, &home, ["usage", "--json"]).await?;
    let resets_at = weekly_reset(&json, current_unix_millis())?;
    let after = identity(&exe, &home).await?;
    verified(&email, &after, resets_at).map(Some)
}

fn verified(email: &str, after: &str, resets_at: i64) -> Result<AccountReset, &'static str> {
    if after != email {
        return Err("antigravity:switched");
    }
    let (name, _) = email.split_once('@').ok_or(UNAVAILABLE)?;
    Ok(AccountReset {
        id: account_id(email),
        alias: name.chars().take(40).collect(),
        resets_at,
        cached: false,
    })
}

fn cached_reading(previous: &AccountReset) -> Reading {
    Ok(Some(AccountReset {
        cached: true,
        ..previous.clone()
    }))
}

#[tauri::command]
pub async fn read_antigravity_reset(force: Option<bool>) -> Result<Option<AccountReset>, String> {
    let started = Instant::now();
    let mut last = LAST.lock().await;
    // Overlapping island/settings requests share the result, including failures.
    if let Some((finished, result)) = last.as_ref() {
        if *finished >= started {
            return result.clone().map_err(str::to_owned);
        }
        // A panel can open immediately after a successful automatic read.
        if !force.unwrap_or(false) && finished.elapsed() < Duration::from_secs(20) {
            if let Ok(Some(reading)) = result {
                if reading.resets_at > current_unix_millis() {
                    return cached_reading(reading).map_err(str::to_owned);
                }
            }
        }
    }
    let previous = last
        .as_ref()
        .filter(|(when, _)| !force.unwrap_or(false) && when.elapsed() < CHECK_AGAIN)
        .and_then(|(_, result)| result.as_ref().ok()?.as_ref());
    let result = timeout(Duration::from_secs(40), read(previous))
        .await
        .unwrap_or(Err(UNAVAILABLE));
    // An identity-only check must not extend the lifetime of a quota reading.
    if matches!(&result, Ok(None)) {
        return previous
            .map_or(Ok(None), cached_reading)
            .map_err(str::to_owned);
    }
    *last = Some((Instant::now(), result.clone()));
    result.map_err(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn reply(buckets: Value) -> String {
        json!({"status":"SUCCESS","command":{"name":"usage","data":{"groups":[
            {"buckets":[{"id":"3p-weekly","window":"weekly","reset_time":"2030-01-02T00:00:00Z"}]},
            {"buckets":buckets}
        ]}}})
        .to_string()
    }

    #[test]
    fn reads_the_cli_gemini_week_in_utc_even_if_the_other_group_comes_first() {
        let now = 1_893_456_000_000;
        let raw = reply(json!([
            {"window":"5h","id":"gemini-5h","reset_time":"2030-01-01T02:00:00Z"},
            {"window":"weekly","id":"gemini-weekly","remaining_fraction":0.6,
             "reset_time":"2030-01-03T08:00:13+08:00"}
        ]));
        assert_eq!(weekly_reset(&raw, now), Ok(now + 172_813_000));
        assert_eq!(weekly_reset(&raw, now + 172_813_000), Err(NO_WEEK));
        assert_eq!(weekly_reset(&raw, now - WEEK_MS), Err(NO_WEEK));
        assert_eq!(weekly_reset("not json", now), Err(UNAVAILABLE));
    }

    #[test]
    fn ignores_missing_disabled_ambiguous_or_invalid_times() {
        for bucket in [
            json!({"window":"weekly","id":"gemini-weekly"}),
            json!({"window":"weekly","id":"gemini-weekly","reset_time":"soon"}),
            json!({"window":"weekly","id":"gemini-weekly","disabled":true,"reset_time":"2030-01-01T02:00:00Z"}),
            json!({"window":"5h","id":"gemini-weekly","reset_time":"2030-01-01T02:00:00Z"}),
        ] {
            assert_eq!(
                weekly_reset(&reply(json!([bucket])), 1_893_456_000_000),
                Err(NO_WEEK)
            );
        }
    }

    #[test]
    fn account_is_verified_on_both_sides_and_never_publishes_the_full_address() {
        let mail = signed_in_email("Signed in as Test+1@Example.com (Google OAuth).\r\n").unwrap();
        assert_eq!(mail, "test+1@example.com");
        assert!(signed_in_email("Signed out.").is_none());
        assert!(signed_in_email("Signed in as no-email").is_none());
        assert!(signed_in_email("Signed in as user@foo@xyz.test").is_none());
        assert!(verified(&mail, "other@example.com", 123).is_err());
        let result = verified(&mail, &mail, 123).unwrap();
        assert_eq!(result.alias, "test+1");
        assert_eq!(result.id, account_id("test+1@example.com"));
        assert_ne!(result.id, account_id("test+1@other.com"));
        assert!(!serde_json::to_string(&result)
            .unwrap()
            .contains("example.com"));
    }

    #[test]
    fn locates_installed_binaries_without_searching_the_working_directory() {
        use std::fs;
        let tmp = crate::agent_status::local_agent_files::scratch::tempdir();
        let exe = if cfg!(windows) { "agy.exe" } else { "agy" };
        fs::write(tmp.path().join(exe), "").unwrap();
        assert!(cli_executable(tmp.path()).is_none());
        let folders = [
            ".gemini/bin",
            ".local/bin",
            #[cfg(windows)]
            "AppData/Local/agy/bin",
        ];
        for folder in folders {
            let bin = tmp.path().join(folder);
            fs::create_dir_all(&bin).unwrap();
            fs::write(bin.join(exe), "").unwrap();
            assert_eq!(cli_executable(tmp.path()), Some(bin.join(exe)));
        }
    }

    #[tokio::test]
    #[ignore = "requires a signed-in local agy CLI with a current Gemini weekly limit"]
    async fn live_cli_reset() {
        let result = read_antigravity_reset(Some(true)).await.unwrap().unwrap();
        assert!(result.resets_at > current_unix_millis());
        assert!(!result.alias.is_empty());
        println!(
            "verified active account, weekly reset ms {}",
            result.resets_at
        );
        let cached = read_antigravity_reset(Some(false)).await.unwrap().unwrap();
        assert!(cached.cached);
        assert_eq!(result.id, cached.id);
        assert_eq!(result.resets_at, cached.resets_at);
    }
}
