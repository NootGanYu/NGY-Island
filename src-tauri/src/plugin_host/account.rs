//! Credentials are passed to a declared account provider once. Only the opaque
//! session returned by the worker goes to the existing native secret store.
use super::{service::Host, storage, PluginHost};
use serde_json::{json, Value};
use std::time::Duration;

impl Host {
    pub(super) fn account(
        &self,
        id: &str,
        operation: &str,
        fields: Value,
    ) -> Result<Value, String> {
        let p = self.installed_for_runtime(id)?;
        if !p.manifest.permissions.iter().any(|x| x == "account")
            || !matches!(operation, "captcha" | "login" | "logout")
            || fields.to_string().len() > 8192
        {
            return Err("Unsupported account operation".into());
        }
        let reply = self
            .workers
            .lock()
            .map_err(|e| e.to_string())?
            .get(id)
            .ok_or("Plugin stopped")?
            .request("account", json!({"operation":operation,"fields":fields}))?;
        let result = reply
            .recv_timeout(Duration::from_secs(if operation == "logout" {
                4
            } else {
                15
            }))
            .map_err(|_| "Account provider timed out".to_owned())
            .and_then(|v| v);
        if operation == "logout" {
            self.stop(id);
            storage::set_secret(id, "account-session", "")?;
            self.start(id)?;
            return Ok(Value::Null);
        }
        let result = result?;
        if let Some(message) = result["message"].as_str() {
            return Err(message.chars().take(160).collect());
        }
        if operation == "captcha" {
            return Ok(
                json!({"img":result["img"],"uuid":result["uuid"],"captchaEnabled":result["captchaEnabled"]}),
            );
        }
        let session = result["session"]
            .as_str()
            .filter(|s| !s.is_empty() && s.len() < 1200)
            .ok_or("Missing plugin session")?;
        self.stop(id);
        if let Err(e) = storage::set_secret(id, "account-session", session) {
            let _ = self.start(id);
            return Err(e);
        }
        self.start(id)?;
        Ok(Value::Null)
    }
}

#[tauri::command]
pub async fn plugin_account(
    window: tauri::Window,
    host: tauri::State<'_, PluginHost>,
    id: String,
    operation: String,
    fields: Value,
) -> Result<Value, String> {
    if window.label() != "settings" {
        return Err("Open plugin settings first".into());
    }
    let host = host.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = host.operation.blocking_lock();
        host.account(&id, &operation, fields)
    })
    .await
    .map_err(|e| e.to_string())?
}
