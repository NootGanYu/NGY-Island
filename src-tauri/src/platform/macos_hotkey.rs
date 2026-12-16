//! Zero-TCC macOS global hotkeys via Carbon `RegisterEventHotKey`.
//!
//! Carbon hotkeys work in any foreground application without requiring
//! Accessibility or Input Monitoring permissions.

use std::{
    collections::HashMap,
    ffi::c_void,
    mem::size_of,
    ptr,
    sync::{mpsc, Arc, Mutex, OnceLock, PoisonError},
};

use objc2::MainThreadMarker;
use tauri::AppHandle;

const MOD_ALT_BITS: u32 = 0x0001;
const MOD_CONTROL_BITS: u32 = 0x0002;
const MOD_SHIFT_BITS: u32 = 0x0004;
const MOD_WIN_BITS: u32 = 0x0008;

const CARBON_CMD_KEY: u32 = 1 << 8;
const CARBON_SHIFT_KEY: u32 = 1 << 9;
const CARBON_OPTION_KEY: u32 = 1 << 11;
const CARBON_CONTROL_KEY: u32 = 1 << 12;

/// FourCC `'NGYI'` identifying hotkeys registered by NGY-Island.
const HOTKEY_SIGNATURE: u32 = u32::from_be_bytes(*b"NGYI");
const K_EVENT_CLASS_KEYBOARD: u32 = u32::from_be_bytes(*b"keyb");
const K_EVENT_HOT_KEY_PRESSED: u32 = 6;
const K_EVENT_PARAM_DIRECT_OBJECT: u32 = u32::from_be_bytes(*b"----");
const TYPE_EVENT_HOT_KEY_ID: u32 = u32::from_be_bytes(*b"hkid");
const EVENT_NOT_HANDLED_ERR: i32 = -9874;
const EVENT_HOT_KEY_EXISTS_ERR: i32 = -9878;

type OSStatus = i32;
type EventTargetRef = *mut c_void;
type EventHandlerCallRef = *mut c_void;
type EventRef = *mut c_void;
type EventHandlerRef = *mut c_void;
type EventHotKeyRef = *mut c_void;

type EventHandlerUPP = unsafe extern "C" fn(
    next_handler: EventHandlerCallRef,
    event: EventRef,
    user_data: *mut c_void,
) -> OSStatus;

#[repr(C)]
struct EventTypeSpec {
    event_class: u32,
    event_kind: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct EventHotKeyID {
    signature: u32,
    id: u32,
}

#[link(name = "Carbon", kind = "framework")]
extern "C" {
    fn GetApplicationEventTarget() -> EventTargetRef;
    fn InstallEventHandler(
        in_target: EventTargetRef,
        in_handler: EventHandlerUPP,
        in_num_types: u32,
        in_list: *const EventTypeSpec,
        in_user_data: *mut c_void,
        out_ref: *mut EventHandlerRef,
    ) -> OSStatus;
    fn RegisterEventHotKey(
        in_hot_key_code: u32,
        in_hot_key_modifiers: u32,
        in_hot_key_id: EventHotKeyID,
        in_target: EventTargetRef,
        in_options: u32,
        out_ref: *mut EventHotKeyRef,
    ) -> OSStatus;
    fn UnregisterEventHotKey(in_hot_key: EventHotKeyRef) -> OSStatus;
    fn GetEventParameter(
        in_event: EventRef,
        in_name: u32,
        in_desired_type: u32,
        out_actual_type: *mut u32,
        in_buffer_size: u32,
        out_actual_size: *mut u32,
        out_data: *mut c_void,
    ) -> OSStatus;
}

struct RegisteredEntry {
    /// Raw Carbon `EventHotKeyRef` stored as `usize` so the table is `Send`.
    /// Only ever dereferenced on the AppKit main thread.
    raw_ref: usize,
    mac_key: u32,
    mac_mods: u32,
    callback: Arc<dyn Fn() + Send + Sync>,
}

#[derive(Default)]
struct Registry {
    handler_installed: bool,
    entries: HashMap<u32, RegisteredEntry>,
}

fn registry() -> &'static Mutex<Registry> {
    static REGISTRY: OnceLock<Mutex<Registry>> = OnceLock::new();
    REGISTRY.get_or_init(Mutex::default)
}

unsafe extern "C" fn hotkey_event_handler(
    _next_handler: EventHandlerCallRef,
    event: EventRef,
    _user_data: *mut c_void,
) -> OSStatus {
    let mut hot_key_id = EventHotKeyID::default();
    // SAFETY: `event` is a valid Carbon `EventRef` passed by HIToolbox during
    // `kEventHotKeyPressed` dispatch; `hot_key_id` is writable for `size_of::<EventHotKeyID>()`.
    let status = unsafe {
        GetEventParameter(
            event,
            K_EVENT_PARAM_DIRECT_OBJECT,
            TYPE_EVENT_HOT_KEY_ID,
            ptr::null_mut(),
            size_of::<EventHotKeyID>() as u32,
            ptr::null_mut(),
            ptr::addr_of_mut!(hot_key_id).cast(),
        )
    };
    if status != 0 || hot_key_id.signature != HOTKEY_SIGNATURE {
        return EVENT_NOT_HANDLED_ERR;
    }
    let callback = registry()
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .entries
        .get(&hot_key_id.id)
        .map(|entry| Arc::clone(&entry.callback));
    if let Some(callback) = callback {
        callback();
        0
    } else {
        EVENT_NOT_HANDLED_ERR
    }
}

/// Converts Windows-compatible modifier bitmasks used by `ShortcutBinding` into
/// Carbon modifier flags.
pub(crate) fn modifiers_to_carbon(modifiers: u32) -> u32 {
    let mut carbon = 0;
    if modifiers & MOD_CONTROL_BITS != 0 {
        carbon |= CARBON_CONTROL_KEY;
    }
    if modifiers & MOD_ALT_BITS != 0 {
        carbon |= CARBON_OPTION_KEY;
    }
    if modifiers & MOD_SHIFT_BITS != 0 {
        carbon |= CARBON_SHIFT_KEY;
    }
    if modifiers & MOD_WIN_BITS != 0 {
        carbon |= CARBON_CMD_KEY;
    }
    carbon
}

/// Maps the virtual-key codes stored in `ShortcutBinding` (US ANSI layout) to
/// macOS Carbon `kVK_*` key codes.
pub(crate) fn vk_to_macos_keycode(vk: u32) -> Option<u32> {
    match vk {
        // Letters A-Z (ASCII uppercase)
        0x41 => Some(0x00), // A
        0x42 => Some(0x0B), // B
        0x43 => Some(0x08), // C
        0x44 => Some(0x02), // D
        0x45 => Some(0x0E), // E
        0x46 => Some(0x03), // F
        0x47 => Some(0x05), // G
        0x48 => Some(0x04), // H
        0x49 => Some(0x22), // I
        0x4A => Some(0x26), // J
        0x4B => Some(0x28), // K
        0x4C => Some(0x25), // L
        0x4D => Some(0x2E), // M
        0x4E => Some(0x2D), // N
        0x4F => Some(0x1F), // O
        0x50 => Some(0x23), // P
        0x51 => Some(0x0C), // Q
        0x52 => Some(0x0F), // R
        0x53 => Some(0x01), // S
        0x54 => Some(0x11), // T
        0x55 => Some(0x20), // U
        0x56 => Some(0x09), // V
        0x57 => Some(0x0D), // W
        0x58 => Some(0x07), // X
        0x59 => Some(0x10), // Y
        0x5A => Some(0x06), // Z
        // Digits 0-9
        0x30 => Some(0x1D), // 0
        0x31 => Some(0x12), // 1
        0x32 => Some(0x13), // 2
        0x33 => Some(0x14), // 3
        0x34 => Some(0x15), // 4
        0x35 => Some(0x17), // 5
        0x36 => Some(0x16), // 6
        0x37 => Some(0x1A), // 7
        0x38 => Some(0x1C), // 8
        0x39 => Some(0x19), // 9
        // Function keys F1-F20
        0x70 => Some(0x7A), // F1
        0x71 => Some(0x78), // F2
        0x72 => Some(0x63), // F3
        0x73 => Some(0x76), // F4
        0x74 => Some(0x60), // F5
        0x75 => Some(0x61), // F6
        0x76 => Some(0x62), // F7
        0x77 => Some(0x64), // F8
        0x78 => Some(0x65), // F9
        0x79 => Some(0x6D), // F10
        0x7A => Some(0x67), // F11
        0x7B => Some(0x6F), // F12
        0x7C => Some(0x69), // F13
        0x7D => Some(0x6B), // F14
        0x7E => Some(0x71), // F15
        0x7F => Some(0x6A), // F16
        0x80 => Some(0x40), // F17
        0x81 => Some(0x4F), // F18
        0x82 => Some(0x50), // F19
        0x83 => Some(0x5A), // F20
        // Navigation & editing
        0x08 => Some(0x33), // Backspace (Delete)
        0x09 => Some(0x30), // Tab
        0x0D => Some(0x24), // Return
        0x1B => Some(0x35), // Escape
        0x20 => Some(0x31), // Space
        0x21 => Some(0x74), // PageUp
        0x22 => Some(0x79), // PageDown
        0x23 => Some(0x77), // End
        0x24 => Some(0x73), // Home
        0x25 => Some(0x7B), // Left
        0x26 => Some(0x7E), // Up
        0x27 => Some(0x7C), // Right
        0x28 => Some(0x7D), // Down
        0x2E => Some(0x75), // Forward Delete
        // US ANSI punctuation (matching VK_OEM_*)
        0xBA => Some(0x29), // ;
        0xBB => Some(0x18), // =
        0xBC => Some(0x2B), // ,
        0xBD => Some(0x1B), // -
        0xBE => Some(0x2F), // .
        0xBF => Some(0x2C), // /
        0xC0 => Some(0x32), // `
        0xDB => Some(0x21), // [
        0xDC => Some(0x2A), // \
        0xDD => Some(0x1E), // ]
        0xDE => Some(0x27), // '
        _ => None,
    }
}

fn ensure_handler_installed_on_main(reg: &mut Registry) -> Result<(), String> {
    if reg.handler_installed {
        return Ok(());
    }
    let spec = EventTypeSpec {
        event_class: K_EVENT_CLASS_KEYBOARD,
        event_kind: K_EVENT_HOT_KEY_PRESSED,
    };
    let mut handler_ref: EventHandlerRef = ptr::null_mut();
    // SAFETY: Called on the AppKit main thread; `GetApplicationEventTarget()`
    // returns the process's Carbon application event target, and `spec` lives
    // for the duration of `InstallEventHandler`.
    let status = unsafe {
        InstallEventHandler(
            GetApplicationEventTarget(),
            hotkey_event_handler,
            1,
            &spec,
            ptr::null_mut(),
            &mut handler_ref,
        )
    };
    if status != 0 {
        return Err(format!("无法安装 macOS 热键事件处理器 (OSStatus {status})"));
    }
    reg.handler_installed = true;
    Ok(())
}

fn register_on_main(
    id: u32,
    modifiers: u32,
    key_code: u32,
    on_press: Arc<dyn Fn() + Send + Sync>,
) -> Result<(), String> {
    let mac_key = vk_to_macos_keycode(key_code)
        .ok_or_else(|| format!("macOS 不支持该按键代码 (0x{key_code:02X})"))?;
    let mac_mods = modifiers_to_carbon(modifiers);

    let mut reg = registry().lock().unwrap_or_else(PoisonError::into_inner);
    ensure_handler_installed_on_main(&mut reg)?;

    let previous = reg.entries.remove(&id);
    if let Some(old) = &previous {
        // SAFETY: `old.raw_ref` was obtained from `RegisterEventHotKey` on the main thread.
        unsafe {
            let _ = UnregisterEventHotKey(old.raw_ref as EventHotKeyRef);
        }
    }

    let hot_key_id = EventHotKeyID {
        signature: HOTKEY_SIGNATURE,
        id,
    };
    let mut hot_key_ref: EventHotKeyRef = ptr::null_mut();
    // SAFETY: Called on the AppKit main thread with a valid application event target.
    let status = unsafe {
        RegisterEventHotKey(
            mac_key,
            mac_mods,
            hot_key_id,
            GetApplicationEventTarget(),
            0,
            &mut hot_key_ref,
        )
    };
    if status != 0 || hot_key_ref.is_null() {
        // Restore the previous hotkey so a conflicting edit never drops the working binding.
        if let Some(old) = previous {
            let mut restored_ref: EventHotKeyRef = ptr::null_mut();
            // SAFETY: Called on the AppKit main thread with valid saved key/modifier values.
            let restore_status = unsafe {
                RegisterEventHotKey(
                    old.mac_key,
                    old.mac_mods,
                    hot_key_id,
                    GetApplicationEventTarget(),
                    0,
                    &mut restored_ref,
                )
            };
            if restore_status == 0 && !restored_ref.is_null() {
                reg.entries.insert(
                    id,
                    RegisteredEntry {
                        raw_ref: restored_ref as usize,
                        mac_key: old.mac_key,
                        mac_mods: old.mac_mods,
                        callback: old.callback,
                    },
                );
            }
        }
        let reason = if status == EVENT_HOT_KEY_EXISTS_ERR {
            "已被系统或其他应用占用".to_string()
        } else {
            format!("系统拒绝注册 (OSStatus {status})")
        };
        return Err(reason);
    }

    reg.entries.insert(
        id,
        RegisteredEntry {
            raw_ref: hot_key_ref as usize,
            mac_key,
            mac_mods,
            callback: on_press,
        },
    );
    Ok(())
}

fn unregister_on_main(id: u32) {
    let mut reg = registry().lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(old) = reg.entries.remove(&id) {
        // SAFETY: `old.raw_ref` was obtained from `RegisterEventHotKey` on the main thread.
        unsafe {
            let _ = UnregisterEventHotKey(old.raw_ref as EventHotKeyRef);
        }
    }
}

/// Registers (or replaces) a Carbon global hotkey for `id`. Safe to call from
/// any thread; marshals onto the AppKit main thread when needed.
pub(crate) fn register(
    app: &AppHandle,
    id: u32,
    modifiers: u32,
    key_code: u32,
    on_press: Arc<dyn Fn() + Send + Sync>,
) -> Result<(), String> {
    if MainThreadMarker::new().is_some() {
        return register_on_main(id, modifiers, key_code, on_press);
    }
    let (tx, rx) = mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(register_on_main(id, modifiers, key_code, on_press));
    })
    .map_err(|error| format!("无法在主线程注册热键：{error}"))?;
    rx.recv()
        .map_err(|_| "热键注册通道意外关闭".to_string())?
}

/// Unregisters the Carbon global hotkey for `id` if currently active.
pub(crate) fn unregister(app: &AppHandle, id: u32) {
    if MainThreadMarker::new().is_some() {
        unregister_on_main(id);
        return;
    }
    let (tx, rx) = mpsc::channel();
    if app
        .run_on_main_thread(move || {
            unregister_on_main(id);
            let _ = tx.send(());
        })
        .is_ok()
    {
        let _ = rx.recv();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn carbon_modifier_mapping_matches_bits() {
        assert_eq!(modifiers_to_carbon(MOD_CONTROL_BITS), CARBON_CONTROL_KEY);
        assert_eq!(modifiers_to_carbon(MOD_ALT_BITS), CARBON_OPTION_KEY);
        assert_eq!(modifiers_to_carbon(MOD_SHIFT_BITS), CARBON_SHIFT_KEY);
        assert_eq!(modifiers_to_carbon(MOD_WIN_BITS), CARBON_CMD_KEY);
        assert_eq!(
            modifiers_to_carbon(MOD_CONTROL_BITS | MOD_SHIFT_BITS),
            CARBON_CONTROL_KEY | CARBON_SHIFT_KEY
        );
    }

    #[test]
    fn common_shortcuts_map_to_macos_keycodes() {
        assert_eq!(vk_to_macos_keycode(b'W' as u32), Some(0x0D));
        assert_eq!(vk_to_macos_keycode(b'F' as u32), Some(0x03));
        assert_eq!(vk_to_macos_keycode(b'Y' as u32), Some(0x10));
        assert_eq!(vk_to_macos_keycode(0x20), Some(0x31)); // Space
        assert_eq!(vk_to_macos_keycode(0x70), Some(0x7A)); // F1
        assert_eq!(vk_to_macos_keycode(0xBF), Some(0x2C)); // /
        assert_eq!(vk_to_macos_keycode(0xFF), None);
    }
}
