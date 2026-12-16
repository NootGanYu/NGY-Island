use std::path::{Path, PathBuf};
use sha2::{Digest, Sha256};
use super::{
    manifest::{Localized, Manifest},
    packages::{self, IndexEntry},
    service::Host,
};

fn temporary(name: &str) -> PathBuf {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../node_modules/.cache/plugin-tests")
        .join(format!("platform-{name}-{}", std::process::id()));
    if root.exists() {
        let _ = std::fs::remove_dir_all(&root);
    }
    std::fs::create_dir_all(&root).unwrap();
    root
}

fn sample_entry(id: &str, url: &str, platforms: Vec<&str>) -> IndexEntry {
    let text = Localized { zh: "测试".into(), en: "Test".into() };
    IndexEntry {
        id: id.into(),
        version: "0.1.0".into(),
        name: text.clone(),
        description: text,
        api_version: 1,
        url: url.into(),
        sha256: format!("{:x}", Sha256::digest(b"zip")),
        size: 3,
        min_app_version: env!("CARGO_PKG_VERSION").into(),
        platforms: platforms.into_iter().map(str::to_owned).collect(),
    }
}

#[test]
fn manifest_executable_rules_match_target_platform() {
    let mut manifest = Manifest::parse(include_bytes!("../../../plugins/example-hello/fly-island-plugin.json")).unwrap();
    manifest.runtime.command = "bin/example-hello".into();
    #[cfg(windows)]
    assert!(manifest.validate().is_err());
    #[cfg(not(windows))]
    assert!(manifest.validate().is_ok());

    for bad in ["", "../escape", "/usr/bin/sh", "a\\b"] {
        manifest.runtime.command = bad.into();
        assert!(manifest.validate().is_err(), "{bad}");
    }
}

#[test]
fn index_platform_filtering_protects_macos_and_preserves_windows_legacy() {
    let win_legacy = sample_entry("legacy-win", "https://example.com/eye-care-0.4.0-windows-x86_64.zip", vec![]);
    let win_declared = sample_entry("win-only", "https://example.com/win.zip", vec!["windows-x86_64"]);
    let mac_arm = sample_entry("mac-arm", "https://example.com/mac-arm.zip", vec!["macos-aarch64"]);
    let mac_generic = sample_entry("mac-any", "https://example.com/mac.zip", vec!["macos"]);
    let dual = sample_entry("dual-pkg", "https://example.com/dual.zip", vec!["windows-x86_64", "darwin-arm64"]);

    // Legacy unmarked entries remain available on Windows, never on macOS.
    assert!(win_legacy.supported_on_platform("windows", "x86_64"));
    assert!(!win_legacy.supported_on_platform("macos", "aarch64"));

    // Declared Windows-only entries stay Windows-only.
    assert!(win_declared.supported_on_platform("windows", "x86_64"));
    assert!(!win_declared.supported_on_platform("macos", "aarch64"));

    // Declared macOS arm64 / generic / dual entries match Apple Silicon macOS.
    assert!(mac_arm.supported_on_platform("macos", "aarch64"));
    assert!(!mac_arm.supported_on_platform("macos", "x86_64"));
    assert!(!mac_arm.supported_on_platform("windows", "x86_64"));
    assert!(mac_generic.supported_on_platform("macos", "aarch64"));
    assert!(mac_generic.supported_on_platform("macos", "x86_64"));
    assert!(dual.supported_on_platform("macos", "aarch64"));
    assert!(dual.supported_on_platform("windows", "x86_64"));

    // End-to-end Host::catalog + Host::install filtering on the current host platform.
    let root = temporary("catalog-filter");
    let current = sample_entry("current-only", "https://example.com/cur.zip", vec![&packages::current_platform_tag()]);
    let other_tag = if cfg!(windows) { "macos-aarch64" } else { "windows-x86_64" };
    let other = sample_entry("other-only", "https://example.com/other.zip", vec![other_tag]);
    let index = root.join("index.json");
    std::fs::write(&index, serde_json::to_vec(&vec![current, other]).unwrap()).unwrap();

    let host = Host::new(root.join("data"), None, true).unwrap();
    let mut registry = host.snapshot().registry;
    registry.developer_mode = true;
    registry.index_url = index.to_string_lossy().into_owned();
    host.persist(registry).unwrap();

    let catalog = tauri::async_runtime::block_on(host.catalog()).unwrap();
    assert_eq!(catalog.len(), 1);
    assert_eq!(catalog[0].id, "current-only");
    assert_eq!(
        tauri::async_runtime::block_on(host.install("other-only", false)).unwrap_err(),
        "plugin_index_incompatible"
    );

    drop(host);
    let _ = std::fs::remove_dir_all(root);
}

#[cfg(unix)]
#[test]
fn unix_worker_drop_terminates_entire_process_group_without_orphans() {
    use std::os::unix::fs::PermissionsExt;
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    use serde_json::json;

    use super::process::Worker;

    let root = temporary("pgid-cleanup");
    let pid_file = root.join("grandchild.pid");
    let script_path = root.join("fake-plugin");
    let script = format!(
        "#!/bin/sh\n\
         sleep 30 </dev/null >/dev/null 2>&1 &\n\
         echo $! > \"{}\"\n\
         while IFS= read -r line; do\n\
           case \"$line\" in\n\
             *'\"initialize\"'*) printf '{{\"jsonrpc\":\"2.0\",\"id\":0,\"result\":{{\"apiVersion\":1}}}}\\n' ;;\n\
             *'\"shutdown\"'*) exit 0 ;;\n\
           esac\n\
         done\n",
        pid_file.display()
    );
    std::fs::write(&script_path, script).unwrap();
    let mut perms = std::fs::metadata(&script_path).unwrap().permissions();
    perms.set_mode(0o755);
    std::fs::set_permissions(&script_path, perms).unwrap();

    let mut manifest = Manifest::parse(include_bytes!("../../../plugins/example-hello/fly-island-plugin.json")).unwrap();
    manifest.runtime.command = "fake-plugin".into();

    let statuses = Arc::new(Mutex::new(Vec::<String>::new()));
    let seen = statuses.clone();
    let worker = Worker::start(
        root.clone(),
        manifest,
        json!({}),
        root.join("stderr.log"),
        Arc::new(move |_, status| {
            seen.lock().unwrap().push(status.to_owned());
        }),
    );

    let deadline = Instant::now() + Duration::from_secs(5);
    while (!pid_file.is_file() || !statuses.lock().unwrap().iter().any(|s| s == "running"))
        && Instant::now() < deadline
    {
        std::thread::sleep(Duration::from_millis(20));
    }
    let grandchild_pid: i32 = std::fs::read_to_string(&pid_file).unwrap().trim().parse().unwrap();
    assert!(grandchild_pid > 0);
    // Grandchild should be alive while worker is running.
    // SAFETY: `kill(pid, 0)` only probes process existence without sending a signal.
    assert_eq!(unsafe { libc::kill(grandchild_pid, 0) }, 0);

    drop(worker);

    // Process group SIGKILL must clean up the grandchild promptly with no orphan left behind.
    let kill_deadline = Instant::now() + Duration::from_secs(2);
    let mut exited = false;
    while Instant::now() < kill_deadline {
        // SAFETY: `kill(pid, 0)` only probes process existence without sending a signal.
        if unsafe { libc::kill(grandchild_pid, 0) } != 0 {
            exited = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    assert!(exited, "grandchild process {grandchild_pid} survived Worker drop");
    let _ = std::fs::remove_dir_all(root);
}
