//! Safe non-Windows fallback for notebook battery polling (Tier B).

use serde_json::Value;

#[tauri::command]
pub(crate) async fn get_notebook_battery() -> Result<Option<Value>, String> {
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notebook_battery_stub_returns_none() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(get_notebook_battery()).unwrap().is_none());
    }
}
