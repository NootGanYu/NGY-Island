//! Cross-platform OS adapter seam for Tier A features.
//!
//! Business modules call into `crate::platform::*` instead of reaching directly into
//! `crate::win32::*`, `windows::*`, or `std::os::windows::*`.

pub(crate) mod credentials;
#[cfg(target_os = "macos")]
pub(crate) mod macos_clipboard;
#[cfg(target_os = "macos")]
pub(crate) mod macos_files;
#[cfg(target_os = "macos")]
pub(crate) mod macos_fonts;
#[cfg(target_os = "macos")]
pub(crate) mod macos_fullscreen;
#[cfg(target_os = "macos")]
pub(crate) mod macos_hotkey;
#[cfg(target_os = "macos")]
pub(crate) mod macos_panel;
#[cfg(target_os = "macos")]
pub(crate) mod startup_macos;

use std::{
    fs::{self, File, OpenOptions},
    io,
    path::{Path, PathBuf},
};

#[derive(Clone, Copy)]
pub(crate) enum FileType {
    Json,
    Zip,
}

#[cfg(windows)]
impl From<FileType> for crate::win32::file_dialog::FileType {
    fn from(value: FileType) -> Self {
        match value {
            FileType::Json => Self::Json,
            FileType::Zip => Self::Zip,
        }
    }
}

/// Resolves the current user's home directory on Windows (`USERPROFILE` / `HOMEDRIVE+HOMEPATH`)
/// and Unix (`HOME`).
pub(crate) fn home_dir() -> Result<PathBuf, String> {
    #[cfg(windows)]
    {
        if let Ok(user_profile) = std::env::var("USERPROFILE") {
            let user_profile = user_profile.trim();
            if !user_profile.is_empty() {
                return Ok(PathBuf::from(user_profile));
            }
        }
        match (std::env::var("HOMEDRIVE"), std::env::var("HOMEPATH")) {
            (Ok(home_drive), Ok(home_path))
                if !home_drive.is_empty() && !home_path.is_empty() =>
            {
                Ok(PathBuf::from(format!("{home_drive}{home_path}")))
            }
            _ => Err("Failed to resolve the Windows user profile directory.".to_string()),
        }
    }
    #[cfg(not(windows))]
    {
        std::env::var("HOME")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .map(PathBuf::from)
            .ok_or_else(|| "Failed to resolve the user home directory.".to_string())
    }
}

/// Resolves the current user's Downloads directory.
pub(crate) fn downloads_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        crate::win32::known_folder::downloads()
    }
    #[cfg(not(windows))]
    {
        home_dir().ok().map(|home| home.join("Downloads"))
    }
}

/// Local timestamp formatted as `YYYY-MM-DD HH:MM:SS.mmm` (matching Windows `local_timestamp`).
pub(crate) fn local_timestamp() -> String {
    #[cfg(windows)]
    {
        crate::win32::std_handle::local_timestamp()
    }
    #[cfg(not(windows))]
    {
        chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f").to_string()
    }
}

/// Returns whether `metadata` refers to a symlink, junction, or reparse point.
pub(crate) fn is_link_or_reparse(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}

/// Opens `path` for read+write while preventing concurrent writers from racing.
pub(crate) fn open_read_write_exclusive(path: &Path) -> io::Result<File> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        OpenOptions::new()
            .read(true)
            .write(true)
            .share_mode(1)
            .open(path)
    }
    #[cfg(not(windows))]
    {
        use std::os::fd::AsRawFd;
        let file = OpenOptions::new().read(true).write(true).open(path)?;
        // SAFETY: `file` owns a valid open file descriptor; `flock` takes an advisory exclusive
        // lock that is automatically released when `file` is dropped.
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX) };
        if rc != 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(file)
    }
}

/// Creates a brand-new `path` for read+write while preventing concurrent writers from racing.
pub(crate) fn create_new_read_write_exclusive(path: &Path) -> io::Result<File> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        OpenOptions::new()
            .read(true)
            .write(true)
            .share_mode(1)
            .create_new(true)
            .open(path)
    }
    #[cfg(not(windows))]
    {
        use std::os::fd::AsRawFd;
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .create_new(true)
            .open(path)?;
        // SAFETY: `file` owns a valid open file descriptor; `flock` takes an advisory exclusive
        // lock that is automatically released when `file` is dropped.
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX) };
        if rc != 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(file)
    }
}

/// Configures a `std::process::Command` so it spawns silently without a console window.
pub(crate) fn configure_background_command(command: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(crate::system::CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = command;
    }
}

/// Configures a `tokio::process::Command` so it spawns silently without a console window.
pub(crate) fn configure_background_tokio_command(command: &mut tokio::process::Command) {
    #[cfg(windows)]
    {
        command.creation_flags(crate::system::CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = command;
    }
}

/// Redirects standard error (fd 2 / `STD_ERROR_HANDLE`) to the given pipe writer.
pub(crate) fn redirect_stderr(writer: &std::io::PipeWriter) -> bool {
    #[cfg(windows)]
    {
        crate::win32::std_handle::redirect_stderr(writer)
    }
    #[cfg(not(windows))]
    {
        use std::os::fd::AsRawFd;
        // SAFETY: `writer` is a live `PipeWriter` whose raw fd stays valid for the duration of
        // `dup2`; duplicating onto `STDERR_FILENO` (2) redirects process stderr to the pipe.
        unsafe { libc::dup2(writer.as_raw_fd(), libc::STDERR_FILENO) >= 0 }
    }
}

/// Opens a native Save (when `save_name` is `Some`) or Open (when `None`) file dialog.
pub(crate) async fn choose_file(
    window: &tauri::WebviewWindow,
    save_name: Option<String>,
    title: String,
    file_type: FileType,
) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
        let native_type: crate::win32::file_dialog::FileType = file_type.into();
        let thread = std::thread::Builder::new()
            .name("config-file-picker".into())
            .spawn(move || {
                crate::win32::file_dialog::choose(owner, save_name.as_deref(), &title, native_type)
                    .map_err(|e| e.to_string())
            })
            .map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || thread.join())
            .await
            .map_err(|e| e.to_string())?
            .map_err(|_| "File picker stopped unexpectedly".to_string())?
    }
    #[cfg(not(windows))]
    {
        use tauri_plugin_dialog::DialogExt;
        let (filter_name, ext) = match file_type {
            FileType::Json => ("JSON", "json"),
            FileType::Zip => ("ZIP", "zip"),
        };
        let (tx, rx) = tokio::sync::oneshot::channel();
        let mut builder = window
            .dialog()
            .file()
            .set_title(&title)
            .add_filter(filter_name, &[ext]);
        if let Some(name) = save_name {
            builder = builder.set_file_name(&name);
            builder.save_file(move |path| {
                let _ = tx.send(path.and_then(|p| p.into_path().ok()));
            });
        } else {
            builder.pick_file(move |path| {
                let _ = tx.send(path.and_then(|p| p.into_path().ok()));
            });
        }
        let chosen = rx.await.map_err(|_| "File picker stopped unexpectedly".to_string())?;
        Ok(chosen.map(|path| path.to_string_lossy().into_owned()))
    }
}

/// Opens a native folder picker dialog.
pub(crate) async fn pick_folder(
    window: &tauri::WebviewWindow,
    initial_directory: Option<String>,
    title: Option<String>,
) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        let owner = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
        let initial = initial_directory.unwrap_or_default();
        let title = title.unwrap_or_default();
        let picker = std::thread::Builder::new()
            .name("folder-picker".into())
            .spawn(move || crate::win32::folder_dialog::pick_folder(owner, &initial, &title))
            .map_err(|error| error.to_string())?;
        tauri::async_runtime::spawn_blocking(move || picker.join())
            .await
            .map_err(|error| error.to_string())?
            .map_err(|_| "The folder picker stopped unexpectedly.".to_string())?
            .map_err(|error| error.to_string())
    }
    #[cfg(not(windows))]
    {
        use tauri_plugin_dialog::DialogExt;
        let (tx, rx) = tokio::sync::oneshot::channel();
        let mut builder = window.dialog().file();
        if let Some(title) = title.filter(|value| !value.trim().is_empty()) {
            builder = builder.set_title(&title);
        }
        if let Some(initial) = initial_directory.filter(|value| !value.trim().is_empty()) {
            let path = PathBuf::from(initial);
            if path.is_dir() {
                builder = builder.set_directory(path);
            }
        }
        builder.pick_folder(move |path| {
            let _ = tx.send(path.and_then(|p| p.into_path().ok()));
        });
        let chosen = rx
            .await
            .map_err(|_| "The folder picker stopped unexpectedly.".to_string())?;
        Ok(chosen.map(|path| path.to_string_lossy().into_owned()))
    }
}

/// Lists installed system font families as `(family, display_label)` pairs.
pub(crate) fn installed_fonts(zh_cn: bool) -> Result<Vec<(String, String)>, String> {
    #[cfg(windows)]
    {
        crate::win32::fonts::installed_families(zh_cn)
            .map_err(|error| format!("Failed to read installed Windows fonts: {error}"))
    }
    #[cfg(target_os = "macos")]
    {
        Ok(macos_fonts::list_installed_fonts(zh_cn))
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = zh_cn;
        Ok(Vec::new())
    }
}

/// Returns OS version diagnostic key-value pairs for `app_log/startup.rs`.
pub(crate) fn os_version_fields() -> Vec<(&'static str, String)> {
    #[cfg(windows)]
    {
        use windows::Win32::System::Registry::HKEY_LOCAL_MACHINE;
        let read = |value| {
            crate::win32::registry::read_string(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Microsoft\Windows NT\CurrentVersion",
                value,
            )
            .unwrap_or_default()
        };
        vec![
            ("windows", read("DisplayVersion")),
            ("build", read("CurrentBuild")),
        ]
    }
    #[cfg(target_os = "macos")]
    {
        let version = std::process::Command::new("sw_vers")
            .arg("-productVersion")
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_owned())
            .unwrap_or_default();
        let build = std::process::Command::new("sw_vers")
            .arg("-buildVersion")
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_owned())
            .unwrap_or_default();
        vec![("macos", version), ("build", build)]
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        vec![("os", std::env::consts::OS.to_owned())]
    }
}

/// Returns whether `pid` currently refers to a live OS process.
pub(crate) fn process_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    #[cfg(windows)]
    {
        crate::win32::process_times::start_time(pid).is_some()
    }
    #[cfg(not(windows))]
    {
        // SAFETY: `kill(pid, 0)` only checks whether the process exists and sends no signal.
        let rc = unsafe { libc::kill(pid as libc::pid_t, 0) };
        rc == 0 || io::Error::last_os_error().raw_os_error() == Some(libc::EPERM)
    }
}

/// Terminates an entire POSIX process group spawned with `process_group(0)`.
/// Encapsulates `libc::kill` inside `platform/` so business modules contain zero `unsafe`.
#[cfg(unix)]
pub(crate) fn kill_process_group(pgid: i32) {
    if pgid > 0 {
        // SAFETY: `pgid` is a positive PID/PGID owned by a child spawned with
        // `process_group(0)` that has not yet been reaped. Sending SIGKILL to
        // `-pgid` terminates the child and all descendants in its process group.
        unsafe {
            libc::kill(-pgid, libc::SIGKILL);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn home_and_timestamp_resolve() {
        assert!(home_dir().is_ok());
        let ts = local_timestamp();
        assert!(ts.len() >= 19, "unexpected timestamp: {ts}");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_font_enumeration_returns_non_empty_list() {
        let fonts = installed_fonts(true).unwrap();
        assert!(!fonts.is_empty());
        assert!(fonts.iter().any(|(family, _)| family == "PingFang SC"));
        assert!(fonts.iter().any(|(family, _)| family == "Menlo" || family == "Helvetica"));
    }
}
