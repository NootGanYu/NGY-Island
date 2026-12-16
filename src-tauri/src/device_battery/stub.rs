//! Safe non-Windows fallback for Device Battery plugin bridge (Tier B/C).

use serde_json::Value;
use std::path::PathBuf;

const UNSUPPORTED: &str = "Device battery bridge is not supported on this platform yet.";

pub(crate) struct DevicePackage;

impl DevicePackage {
    pub(crate) fn new(_path: PathBuf) -> Result<Self, String> {
        Err(UNSUPPORTED.into())
    }

    pub(crate) fn stop(&self) {}
}

#[tauri::command]
pub(crate) async fn device_battery_audio() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

#[tauri::command]
pub(crate) async fn device_battery_read() -> Result<Value, String> {
    Err(UNSUPPORTED.into())
}

macro_rules! tauri_commands {
    ($next:ident [$($done:tt)*] $($rest:tt)*) => {
        $next!([$($done)*
            crate::device_battery::device_battery_audio,
            crate::device_battery::device_battery_read,
        ] $($rest)*)
    };
}
pub(crate) use tauri_commands;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_battery_stub_returns_unsupported() {
        assert!(DevicePackage::new(PathBuf::from("/tmp/device")).is_err());
        let rt = tokio::runtime::Runtime::new().unwrap();
        assert!(rt.block_on(device_battery_audio()).is_err());
        assert!(rt.block_on(device_battery_read()).is_err());
    }
}
