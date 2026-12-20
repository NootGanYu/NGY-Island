//! Local signed packages. A publisher never participates in the official market channel.
//! File format: u32 LE header length, UTF-8 JSON header, then an API 1 package zip.
use super::{
    index_signature,
    manifest::Manifest,
    packages::{self, IndexEntry},
    service::Host,
    storage::Registry,
    PluginHost,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Cursor, Read},
    path::Path,
};
use tauri_plugin_dialog::DialogExt;

fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Origin {
    fingerprint: String,
    executable: String,
}

impl Origin {
    pub(super) fn new(
        fingerprint: String,
        dir: &Path,
        manifest: &Manifest,
    ) -> Result<Self, String> {
        let executable =
            digest(&fs::read(dir.join(&manifest.runtime.command)).map_err(|e| e.to_string())?);
        Ok(Self {
            fingerprint,
            executable,
        })
    }

    pub(super) fn check_executable(&self, dir: &Path, manifest: &Manifest) -> Result<(), String> {
        if self.executable != Self::new(String::new(), dir, manifest)?.executable {
            return Err("Installed plugin changed. Reinstall a verified package.".into());
        }
        Ok(())
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Header {
    key: String,
    index: String,
    signature: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    manifest: Manifest,
    previous_version: Option<String>,
    fingerprint: String,
    digest: String,
}

struct Bundle<'a> {
    entry: IndexEntry,
    archive: &'a [u8],
    preview: Preview,
}

fn check_update(
    entry: &IndexEntry,
    fingerprint: &str,
    registry: &Registry,
) -> Result<Option<String>, String> {
    if !entry.id.starts_with("ext.")
        || entry.platforms != [packages::current_platform_tag()]
        || !entry.compatible()
        || entry.url != "bundle"
    {
        return Err("Incompatible package, platform or host version".into());
    }
    let Some(old) = registry.installed.get(&entry.id) else {
        return Ok(None);
    };
    if old.development
        || registry
            .external
            .get(&entry.id)
            .is_none_or(|p| p.fingerprint != fingerprint)
    {
        return Err("Only the original publisher can update this plugin".into());
    }
    let parse = |s: &str| semver::Version::parse(s).map_err(|e| e.to_string());
    if !parse(&entry.version)?
        .cmp_precedence(&parse(&old.manifest.version)?)
        .is_gt()
    {
        return Err("An update must have a higher version".into());
    }
    Ok(Some(old.manifest.version.clone()))
}

fn decode<'a>(bytes: &'a [u8], registry: &Registry) -> Result<Bundle<'a>, String> {
    let len = u32::from_le_bytes(
        bytes
            .get(..4)
            .ok_or("Missing bundle header")?
            .try_into()
            .map_err(|_| "Bad header")?,
    ) as usize;
    if len > 65536 || bytes.len() < len + 4 {
        return Err("Invalid header size".into());
    }
    let h: Header =
        serde_json::from_slice(&bytes[4..4 + len]).map_err(|_| "Invalid bundle header")?;
    let archive = &bytes[4 + len..];
    let index = STANDARD
        .decode(&h.index)
        .map_err(|_| "Invalid bundle index")?;
    let key = index_signature::parse_key(&h.key)?;
    index_signature::verify(&index, h.signature.as_bytes(), &key)?;
    let mut entries = packages::parse_index(&index)?;
    if entries.len() != 1 {
        return Err("Expected a single package".into());
    }
    let entry = entries.remove(0);
    let fingerprint = digest(h.key.trim().as_bytes());
    let previous_version = check_update(&entry, &fingerprint, registry)?;
    if entry.size != archive.len() as u64 || digest(archive) != entry.sha256 {
        return Err("Package checksum mismatch".into());
    }
    let mut zip = zip::ZipArchive::new(Cursor::new(archive)).map_err(|_| "Invalid ZIP")?;
    let mut json = Vec::new();
    zip.by_name("fly-island-plugin.json")
        .map_err(|_| "Missing manifest")?
        .take(65537)
        .read_to_end(&mut json)
        .map_err(|e| e.to_string())?;
    let manifest = Manifest::parse(&json)?;
    if manifest.id != entry.id || manifest.version != entry.version {
        return Err("Manifest disagrees with signed index".into());
    }
    if let Some(old) = registry.installed.get(&entry.id) {
        for secret in old.manifest.settings.iter().filter(|s| s.kind == "secret") {
            if !manifest
                .settings
                .iter()
                .any(|s| s.key == secret.key && s.kind == "secret")
            {
                return Err("Remove the existing plugin before changing credential storage".into());
            }
        }
    }
    Ok(Bundle {
        entry,
        archive,
        preview: Preview {
            manifest,
            previous_version,
            fingerprint,
            digest: digest(bytes),
        },
    })
}

fn read(path: &Path) -> Result<Vec<u8>, String> {
    let file = fs::File::open(path).map_err(|e| e.to_string())?;
    let max = packages::PACKAGE_LIMIT + 65540;
    let info = file.metadata().map_err(|e| e.to_string())?;
    if !info.is_file() || info.len() > max {
        return Err("Invalid plugin file".into());
    }
    let mut bytes = Vec::new();
    file.take(max + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    Ok(bytes)
}

impl Host {
    pub(super) fn install_external(
        &self,
        bytes: &[u8],
        expected: &str,
        fingerprint: &str,
    ) -> Result<(), String> {
        if !self.enabled {
            return Err("Plugins are disabled".into());
        }
        let bundle = decode(bytes, &self.snapshot().registry)?;
        if bundle.preview.digest != expected
            || bundle.preview.fingerprint != fingerprint.trim().to_ascii_lowercase()
        {
            return Err("Package or publisher fingerprint mismatch".into());
        }
        self.apply_bytes(
            &bundle.entry.id,
            bundle.archive,
            &bundle.entry,
            Some(bundle.preview.fingerprint),
        )
    }
}

#[tauri::command]
pub async fn inspect_plugin_bundle(
    window: tauri::Window,
    host: tauri::State<'_, PluginHost>,
) -> Result<Option<Preview>, String> {
    if window.label() != "settings" || !host.enabled {
        return Err("Open plugin settings first".into());
    }
    let (tx, rx) = tokio::sync::oneshot::channel();
    window
        .dialog()
        .file()
        .add_filter("NGY", &["ngy"])
        .pick_file(move |p| {
            let _ = tx.send(p.and_then(|v| v.into_path().ok()));
        });
    let Some(path) = rx.await.map_err(|_| "Dialog closed")? else {
        return Ok(None);
    };
    let host = host.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let preview = decode(&read(&path)?, &host.snapshot().registry)?.preview;
        *host.pending_bundle.lock().map_err(|e| e.to_string())? =
            Some((path, preview.digest.clone()));
        Ok(Some(preview))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn import_plugin_bundle(
    window: tauri::Window,
    host: tauri::State<'_, PluginHost>,
    digest: String,
    fingerprint: String,
) -> Result<(), String> {
    if window.label() != "settings" {
        return Err("Open plugin settings first".into());
    }
    let host = host.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (path, expected) = host
            .pending_bundle
            .lock()
            .map_err(|e| e.to_string())?
            .clone()
            .ok_or("Select a package first")?;
        if digest != expected {
            return Err("Select the package again".into());
        }
        let bytes = read(&path)?;
        let _guard = host.operation.blocking_lock();
        host.install_external(&bytes, &expected, &fingerprint)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plugin_host::{protocol, storage::Installed};

    fn fixture() -> (IndexEntry, Registry) {
        let mut m = Manifest::parse(include_bytes!(
            "../../../plugins/example-hello/fly-island-plugin.json"
        ))
        .unwrap();
        m.id = "ext.fixture".into();
        m.version = "1.0.0".into();
        let entry = IndexEntry {
            id: m.id.clone(),
            version: "1.0.1".into(),
            name: m.name.clone(),
            description: m.description.clone(),
            api_version: 1,
            url: "bundle".into(),
            sha256: "0".repeat(64),
            size: 1,
            min_app_version: "1.0.0".into(),
            platforms: vec![packages::current_platform_tag()],
        };
        let mut r = Registry::default();
        r.external.insert(
            m.id.clone(),
            Origin {
                fingerprint: "publisher".into(),
                executable: "".into(),
            },
        );
        r.installed.insert(
            m.id.clone(),
            Installed {
                manifest: m,
                directory: Default::default(),
                enabled: false,
                development: false,
                settings: Default::default(),
            },
        );
        (entry, r)
    }

    #[test]
    fn updates_require_same_author_newer_version_and_native_target() {
        let (mut entry, r) = fixture();
        assert!(check_update(&entry, "publisher", &r).is_ok());
        assert!(check_update(&entry, "someone else", &r).is_err());
        for version in ["0.9.9", "1.0.0", "1.0.0+more"] {
            entry.version = version.into();
            assert!(check_update(&entry, "publisher", &r).is_err());
        }
        entry.version = "1.1.0".into();
        entry.platforms = vec!["other".into()];
        assert!(check_update(&entry, "publisher", &r).is_err());
        entry.platforms = vec![packages::current_platform_tag()];
        entry.id = "built-in".into();
        assert!(check_update(&entry, "publisher", &r).is_err());
        assert!(decode(b"PK\x03\x04", &r).is_err());
        assert!(decode(&[0, 0, 0, 0], &r).is_err());
    }

    #[test]
    fn account_credentials_are_secret_and_inbox_is_bounded() {
        let (_, r) = fixture();
        let mut m = r.installed["ext.fixture"].manifest.clone();
        m.permissions.push("account".into());
        assert!(m.validate().is_err());
        m.permissions.retain(|s| s != "account");
        m.permissions.push("notifications".into());
        m.contributes.push("notifications".into());
        let mut msg = serde_json::json!({"jsonrpc":"2.0","method":"publish","params":{"inbox":{
            "status":"ok","signedIn":true,"total":120,"page":1,"pages":3,"summary":"120","alertAt":0,"lastSync":42}}});
        assert!(protocol::parse_publish(&msg.to_string(), &m).is_ok());
        msg["params"]["inbox"]["page"] = serde_json::json!(4);
        assert!(protocol::parse_publish(&msg.to_string(), &m).is_err());
    }
}
