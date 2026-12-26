//! System credential storage for the sync session. The password is never persisted.

use std::sync::{Mutex, MutexGuard};

use crate::platform::credentials::{self, Entry, Error as KeyringError};
use serde::{Deserialize, Serialize};

const KEYRING_SERVICE: &str = "com.ngyisland.shell.dev.todo-sync";
const KEYRING_ACCOUNT: &str = "session";

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoredSession {
    pub server_url: String,
    pub email: String,
    pub user_id: i64,
    pub token: String,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub server_url: String,
    pub email: String,
    pub user_id: i64,
}

impl StoredSession {
    pub fn info(&self) -> SessionInfo {
        SessionInfo {
            server_url: self.server_url.clone(),
            email: self.email.clone(),
            user_id: self.user_id,
        }
    }
}

const ACCESS_ERROR: &str = "todo-sync:credential_access";

enum SessionState {
    Unread,
    Ready(Option<StoredSession>),
    Paused,
}

pub(super) struct SessionRead {
    pub session: Option<StoredSession>,
    pub resumed: bool,
}

// All windows share the same native session. Only blocking workers take this
// lock and they release it before any HTTP request.
static SESSION: Mutex<SessionState> = Mutex::new(SessionState::Unread);

fn state() -> Result<MutexGuard<'static, SessionState>, String> {
    SESSION.lock().map_err(|_| ACCESS_ERROR.to_string())
}

fn read_credential(interactive: bool) -> Result<Option<StoredSession>, String> {
    let result = if interactive {
        Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT).and_then(|entry| entry.get_password())
    } else {
        credentials::without_prompt(
            KEYRING_SERVICE,
            KEYRING_ACCOUNT,
            keyring::Entry::get_password,
        )
    };
    match result {
        Ok(raw) => serde_json::from_str(&raw)
            .map(Some)
            .map_err(|_| ACCESS_ERROR.to_string()),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(_) => Err(ACCESS_ERROR.to_string()),
    }
}

impl SessionState {
    fn read(
        &mut self,
        interactive: bool,
        read: impl FnOnce(bool) -> Result<Option<StoredSession>, String>,
    ) -> Result<SessionRead, String> {
        // Detect recovery under the session lock so simultaneous windows notify only once.
        let resumed = match self {
            Self::Ready(session) => {
                return Ok(SessionRead {
                    session: session.clone(),
                    resumed: false,
                });
            }
            Self::Paused if !interactive => return Err(ACCESS_ERROR.to_string()),
            Self::Paused => true,
            Self::Unread => false,
        };
        let result = read(interactive);
        *self = match &result {
            Ok(session) => Self::Ready(session.clone()),
            Err(_) => Self::Paused,
        };
        result.map(|session| SessionRead { session, resumed })
    }
}

pub(super) fn read_session(interactive: bool) -> Result<SessionRead, String> {
    state()?.read(interactive, read_credential)
}

pub(super) fn write_session(session: StoredSession) -> Result<(), String> {
    let encoded = serde_json::to_string(&session).map_err(|_| ACCESS_ERROR.to_string())?;
    let mut current = state()?;
    Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .and_then(|entry| entry.set_password(&encoded))
        .map_err(|_| ACCESS_ERROR.to_string())?;
    *current = SessionState::Ready(Some(session));
    Ok(())
}

pub(super) fn logout() -> Result<Option<StoredSession>, String> {
    let mut current = state()?;
    let previous = std::mem::replace(&mut *current, SessionState::Paused);
    let session = match previous {
        SessionState::Ready(session) => session,
        SessionState::Unread => read_credential(false).ok().flatten(),
        SessionState::Paused => None,
    };
    crate::legacy_migration::delete_credential(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .map_err(|_| ACCESS_ERROR.to_string())?;
    *current = SessionState::Ready(None);
    Ok(session)
}

pub(super) fn invalidate(expired: &StoredSession) {
    let Ok(mut current) = state() else { return };
    // An older request can return 401 after another account has signed in.
    if matches!(&*current, SessionState::Ready(Some(active)) if active == expired) {
        *current = SessionState::Ready(None);
        let _ = credentials::without_prompt(
            KEYRING_SERVICE,
            KEYRING_ACCOUNT,
            keyring::Entry::delete_credential,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_first_successful_read_after_authorization_resumes_subscribers() {
        let mut state = SessionState::Unread;
        let saved = StoredSession {
            server_url: "https://sync.example".into(),
            email: "test@example.com".into(),
            user_id: 1,
            token: "test".into(),
        };
        let denied = |_| Err(ACCESS_ERROR.to_string());
        assert!(state.read(false, denied).is_err());
        assert!(state.read(false, |_| panic!("silent retry")).is_err());
        assert!(state.read(true, denied).is_err());
        let read = state
            .read(true, |interactive| {
                assert!(interactive);
                Ok(Some(saved.clone()))
            })
            .unwrap();
        assert!(read.resumed);
        assert_eq!(read.session.as_ref(), Some(&saved));

        for interactive in [false, true] {
            let cached = state.read(interactive, |_| panic!("cache miss")).unwrap();
            assert!(!cached.resumed);
            assert_eq!(cached.session.as_ref(), Some(&saved));
        }
    }

    #[test]
    fn an_empty_keychain_after_recovery_clears_the_pause_without_a_session() {
        let mut state = SessionState::Paused;
        let read = state.read(true, |_| Ok(None)).unwrap();
        assert!(read.resumed);
        assert!(read.session.is_none());
        assert!(!state.read(false, |_| panic!("cache miss")).unwrap().resumed);
        assert!(!SessionState::Unread.read(true, |_| Ok(None)).unwrap().resumed);
    }
}
