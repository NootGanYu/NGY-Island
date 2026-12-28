//! One verified login for all windows, cloud sync and Dianguanjia.

use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};

use super::session_store;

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
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub temporary: bool,
}

impl StoredSession {
    pub fn info(&self) -> SessionInfo {
        SessionInfo {
            server_url: self.server_url.clone(),
            email: self.email.clone(),
            user_id: self.user_id,
            temporary: false,
        }
    }
}

pub(super) const ACCESS_ERROR: &str = "todo-sync:credential_access";

#[derive(Default)]
pub(super) enum SessionState {
    #[default]
    Unread,
    Ready(Option<StoredSession>),
    Temporary(StoredSession),
    Paused,
}

pub(super) struct SessionRead {
    pub session: Option<StoredSession>,
    pub resumed: bool,
    temporary: bool,
}

impl SessionRead {
    pub fn info(&self) -> Option<SessionInfo> {
        self.session.as_ref().map(|session| SessionInfo {
            temporary: self.temporary,
            ..session.info()
        })
    }
}

// Only blocking workers take this lock. It is released before any HTTP request.
static SESSION: Mutex<SessionState> = Mutex::new(SessionState::Unread);

fn state() -> Result<MutexGuard<'static, SessionState>, String> {
    SESSION.lock().map_err(|_| ACCESS_ERROR.to_string())
}

impl SessionState {
    fn active(&self) -> Option<&StoredSession> {
        match self {
            Self::Ready(session) => session.as_ref(),
            Self::Temporary(session) => Some(session),
            Self::Unread | Self::Paused => None,
        }
    }

    fn cached(&self, resumed: bool) -> SessionRead {
        SessionRead {
            session: self.active().cloned(),
            temporary: matches!(self, Self::Temporary(_)),
            resumed,
        }
    }

    pub(super) fn read(
        &mut self,
        retry: bool,
        read: impl FnOnce() -> Result<Option<StoredSession>, String>,
    ) -> Result<SessionRead, String> {
        // Even an explicit retry is silent. Never retry a denied read in the background.
        let resumed = match self {
            Self::Ready(_) | Self::Temporary(_) => return Ok(self.cached(false)),
            Self::Paused if !retry => return Err(ACCESS_ERROR.to_string()),
            Self::Paused => true,
            Self::Unread => false,
        };
        *self = Self::Paused;
        *self = Self::Ready(read()?);
        Ok(self.cached(resumed))
    }

    pub(super) fn accept(
        &mut self,
        session: StoredSession,
        save: impl FnOnce(&StoredSession, bool) -> bool,
    ) -> SessionInfo {
        let mut info = session.info();
        // A successful server login is usable even if this device cannot remember it.
        let blocked = matches!(self, Self::Paused | Self::Temporary(_));
        *self = if save(&session, blocked) {
            Self::Ready(Some(session))
        } else {
            info.temporary = true;
            Self::Temporary(session)
        };
        info
    }

    pub(super) fn clear_if_current(&mut self, expired: &StoredSession, forget: impl FnOnce()) {
        // A request for the previous account can finish after the user signs in again.
        if self.active() == Some(expired) {
            if !matches!(self, Self::Temporary(_)) {
                forget();
            }
            *self = Self::Ready(None);
        }
    }
}

pub(super) fn read_session(retry: bool) -> Result<SessionRead, String> {
    state()?.read(retry, session_store::read)
}

pub(super) fn cached_info() -> Result<Option<SessionInfo>, String> {
    let current = state()?;
    if matches!(*current, SessionState::Paused) {
        return Err(ACCESS_ERROR.to_string());
    }
    Ok(current.cached(false).info())
}

pub(super) fn write_session(session: StoredSession) -> Result<SessionInfo, String> {
    Ok(state()?.accept(session, session_store::save))
}

pub(super) fn logout() -> Result<Option<StoredSession>, String> {
    let mut current = state()?;
    let previous = std::mem::replace(&mut *current, SessionState::Ready(None));
    let session = match previous {
        SessionState::Ready(session) => session,
        SessionState::Temporary(session) => return Ok(Some(session)),
        SessionState::Unread => session_store::read().ok().flatten(),
        SessionState::Paused => None,
    };
    session_store::forget()?;
    Ok(session)
}

pub(super) fn invalidate(expired: &StoredSession) {
    if let Ok(mut current) = state() {
        current.clear_if_current(expired, || {
            let _ = session_store::forget();
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_first_successful_silent_retry_resumes_subscribers() {
        let mut state = SessionState::Unread;
        let saved = StoredSession {
            server_url: "https://sync.example".into(),
            email: "test@example.com".into(),
            user_id: 1,
            token: "test".into(),
        };
        let denied = || Err(ACCESS_ERROR.to_string());
        assert!(state.read(false, denied).is_err());
        assert!(state.read(false, || panic!("silent retry")).is_err());
        assert!(state.read(true, denied).is_err());
        let read = state.read(true, || Ok(Some(saved.clone()))).unwrap();
        assert!(read.resumed);
        assert_eq!(read.session.as_ref(), Some(&saved));

        for interactive in [false, true] {
            let cached = state.read(interactive, || panic!("cache miss")).unwrap();
            assert!(!cached.resumed);
            assert_eq!(cached.session.as_ref(), Some(&saved));
        }
    }

    #[test]
    fn an_empty_keychain_after_recovery_clears_the_pause_without_a_session() {
        let mut state = SessionState::Paused;
        let read = state.read(true, || Ok(None)).unwrap();
        assert!(read.resumed);
        assert!(read.session.is_none());
        assert!(!state.read(false, || panic!("cache miss")).unwrap().resumed);
        assert!(
            !SessionState::Unread
                .read(true, || Ok(None))
                .unwrap()
                .resumed
        );
    }

    #[test]
    fn verified_login_works_in_all_windows_even_when_keychain_is_unavailable() {
        let mut state = SessionState::Paused;
        let active = StoredSession {
            server_url: "https://sync.example".into(),
            email: "test@example.com".into(),
            user_id: 1,
            token: "test-secret".into(),
        };
        let info = state.accept(active.clone(), |_, blocked| {
            assert!(blocked);
            false
        });
        assert!(info.temporary);
        let json = serde_json::to_value(&info).unwrap();
        assert_eq!(json["temporary"], true);
        assert!(json.get("token").is_none());
        for retry in [false, true, false] {
            let read = state
                .read(retry, || panic!("unwanted keychain read"))
                .unwrap();
            assert_eq!(read.info().as_ref(), Some(&info));
            assert_eq!(read.session.as_ref(), Some(&active));
            assert!(!read.resumed);
        }
        let expired = StoredSession {
            token: "older".into(),
            ..active.clone()
        };
        state.clear_if_current(&expired, || panic!("stale 401 cleared the new account"));
        assert_eq!(state.active(), Some(&active));
        state.clear_if_current(&active, || panic!("temporary sessions have no credential"));
        assert!(state
            .read(false, || panic!("old account restored"))
            .unwrap()
            .session
            .is_none());
    }

    #[test]
    fn new_persisted_login_replaces_the_previous_session_and_only_it_can_expire() {
        let mut state = SessionState::Unread;
        let active = StoredSession {
            server_url: "https://sync.example".into(),
            email: "new@example.com".into(),
            user_id: 2,
            token: "new-token".into(),
        };
        let info = state.accept(active.clone(), |_, blocked| !blocked);
        assert!(!info.temporary);
        assert_eq!(state.cached(false).info(), Some(info));
        let mut removed = false;
        state.clear_if_current(&active, || removed = true);
        assert!(removed);
        assert!(state.active().is_none());
    }
}
