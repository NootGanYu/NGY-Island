//! Only the active Keychain slot name lives on disk. The session stays in the
//! system credential store, or solely in memory when silent storage fails.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use crate::platform::credentials::{self, Error as KeyringError};

use super::session::{StoredSession, ACCESS_ERROR};

const SERVICE: &str = "com.ngyisland.shell.dev.todo-sync";
const LEGACY: &str = "session";
const SIGNED_OUT: &str = "signed-out";

static SLOT_FILE: OnceLock<PathBuf> = OnceLock::new();

pub(crate) fn init_session_store(root: PathBuf) {
    let _ = SLOT_FILE.set(root.join("sync-session-slot"));
}

fn selected(path: &Path) -> Result<Option<String>, String> {
    match fs::symlink_metadata(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(Some(LEGACY.to_string()));
        }
        Ok(meta)
            if meta.is_file()
                && meta.len() <= 40
                && !crate::platform::is_link_or_reparse(&meta) => {}
        _ => return Err(ACCESS_ERROR.to_string()),
    }
    let slot = fs::read_to_string(path).map_err(|_| ACCESS_ERROR.to_string())?;
    if slot == SIGNED_OUT {
        return Ok(None);
    }
    if slot
        .strip_prefix("session-")
        .is_some_and(|id| id.len() == 32 && id.bytes().all(|byte| byte.is_ascii_hexdigit()))
    {
        return Ok(Some(slot));
    }
    Err(ACCESS_ERROR.to_string())
}

fn select(path: &Path, slot: &str) -> bool {
    crate::config_transfer::write_export(path, Some(slot.as_bytes())).is_ok()
}

pub(super) fn read() -> Result<Option<StoredSession>, String> {
    let Some(slot) = selected(SLOT_FILE.get().ok_or(ACCESS_ERROR)?)? else {
        return Ok(None);
    };
    match credentials::without_prompt(SERVICE, &slot, keyring::Entry::get_password) {
        Ok(raw) => serde_json::from_str(&raw)
            .map(Some)
            .map_err(|_| ACCESS_ERROR.to_string()),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(_) => Err(ACCESS_ERROR.to_string()),
    }
}

fn remove(slot: &str) -> bool {
    matches!(
        credentials::without_prompt(SERVICE, slot, keyring::Entry::delete_credential),
        Ok(()) | Err(KeyringError::NoEntry)
    )
}

pub(super) fn save(session: &StoredSession, blocked: bool) -> bool {
    let Some(path) = SLOT_FILE.get() else {
        return false;
    };
    let Ok(raw) = serde_json::to_string(session) else {
        return false;
    };
    save_at(
        path,
        blocked,
        |slot| credentials::without_prompt(SERVICE, slot, |entry| entry.set_password(&raw)).is_ok(),
        remove,
    )
}

fn save_at(
    path: &Path,
    blocked: bool,
    mut write: impl FnMut(&str) -> bool,
    remove_new: impl FnOnce(&str) -> bool,
) -> bool {
    if !blocked
        && selected(path)
            .ok()
            .flatten()
            .is_some_and(|slot| write(&slot))
    {
        return true;
    }
    // A rebuilt Mac app may no longer have access to the old item. Only a
    // fresh server login can create a new one. Never fall back to an old account.
    if !select(path, SIGNED_OUT) {
        return false;
    }
    let mut id = [0; 16];
    if getrandom::fill(&mut id).is_err() {
        return false;
    }
    let slot = format!("session-{:032x}", u128::from_be_bytes(id));
    if !write(&slot) {
        return false;
    }
    if !select(path, &slot) {
        remove_new(&slot);
        return false;
    }
    true
}

pub(super) fn forget() -> Result<(), String> {
    let path = SLOT_FILE.get().ok_or(ACCESS_ERROR)?;
    let slot = selected(path)?;
    let cleared = select(path, SIGNED_OUT);
    let removed = slot.is_none_or(|slot| remove(&slot));
    if cleared || removed {
        Ok(())
    } else {
        Err(ACCESS_ERROR.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocked_items_are_untouched_and_never_reselected_after_a_new_login() {
        let root = std::env::temp_dir().join(format!("ngy-test-slot-{}", std::process::id()));
        let path = root.join("sync-session-slot");
        fs::create_dir(&root).unwrap();
        assert_eq!(selected(&path).unwrap().as_deref(), Some(LEGACY));
        let mut calls = Vec::new();
        assert!(save_at(
            &path,
            true,
            |slot| {
                calls.push(slot.to_owned());
                true
            },
            |_| panic!("unexpected cleanup")
        ));
        let active = selected(&path).unwrap().unwrap();
        assert_ne!(active, LEGACY);
        assert_eq!(calls, std::slice::from_ref(&active));
        assert!(save_at(&path, false, |slot| slot == active, |_| false));
        assert_eq!(selected(&path).unwrap().unwrap(), active);
        let mut attempts = 0;
        assert!(!save_at(
            &path,
            false,
            |_| {
                attempts += 1;
                false
            },
            |_| false
        ));
        assert_eq!(attempts, 2);
        assert!(selected(&path).unwrap().is_none());
        assert_eq!(fs::read_to_string(&path).unwrap(), SIGNED_OUT);
        for bad in [
            "",
            "session",
            "session-../hidden",
            "name@example.com",
            &"x".repeat(41),
        ] {
            fs::write(&path, bad).unwrap();
            assert!(selected(&path).is_err());
        }
        fs::remove_file(path).unwrap();
        fs::remove_dir(root).unwrap();
    }
}
