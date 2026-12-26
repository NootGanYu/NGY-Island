//! Keep background Keychain interaction policy separate from foreground operations.

#[cfg(not(target_os = "macos"))]
pub(crate) use keyring::Entry;
pub(crate) use keyring::Error;
#[cfg(target_os = "macos")]
pub(crate) use macos::Entry;

#[cfg(target_os = "macos")]
mod macos {
    use std::sync::{RwLock, RwLockReadGuard};

    // Keychain Services controls prompts process-wide. Ordinary operations can run
    // together, but must not inherit a background request's brief no-UI policy.
    pub(super) static INTERACTION: RwLock<()> = RwLock::new(());

    pub(crate) struct Entry {
        entry: keyring::Entry,
        _guard: RwLockReadGuard<'static, ()>,
    }

    impl Entry {
        pub(crate) fn new(service: &str, account: &str) -> keyring::Result<Self> {
            let guard = INTERACTION
                .read()
                .unwrap_or_else(|error| error.into_inner());
            Ok(Self {
                entry: keyring::Entry::new(service, account)?,
                _guard: guard,
            })
        }
    }

    impl std::ops::Deref for Entry {
        type Target = keyring::Entry;

        fn deref(&self) -> &Self::Target {
            &self.entry
        }
    }
}

/// Scope the exclusive guard to one native operation, never JSON parsing or network I/O.
pub(crate) fn without_prompt<T>(
    service: &str,
    account: &str,
    operation: impl FnOnce(&keyring::Entry) -> keyring::Result<T>,
) -> keyring::Result<T> {
    #[cfg(target_os = "macos")]
    let _access = macos::INTERACTION
        .write()
        .unwrap_or_else(|error| error.into_inner());
    #[cfg(target_os = "macos")]
    let _silent = {
        use security_framework::os::macos::keychain::SecKeychain;
        let failure = |error| Error::PlatformFailure(Box::new(error));
        // The guard re-enables interaction on drop, so preserve an existing opt-out.
        SecKeychain::user_interaction_allowed()
            .map_err(failure)?
            .then(SecKeychain::disable_user_interaction)
            .transpose()
            .map_err(failure)?
    };
    operation(&keyring::Entry::new(service, account)?)
}
