//! macOS native file icons (`NSWorkspace::iconForFile`) and Finder drag-out
//! (`NSView::beginDraggingSessionWithItems:event:source:`).

use std::{
    collections::HashMap,
    path::Path,
    sync::{mpsc, LazyLock, Mutex, PoisonError},
    time::Duration,
};

use base64::{engine::general_purpose, Engine as _};
use objc2::{
    define_class, msg_send,
    rc::{autoreleasepool, Retained},
    runtime::{NSObject, NSObjectProtocol, ProtocolObject},
    AnyThread, MainThreadMarker, MainThreadOnly,
};
use objc2_app_kit::{
    NSApplication, NSBitmapImageFileType, NSBitmapImageRep, NSDragOperation, NSDraggingContext,
    NSDraggingItem, NSDraggingSession, NSDraggingSource, NSEvent, NSEventModifierFlags,
    NSEventType, NSWindow, NSWorkspace,
};
use objc2_foundation::{NSArray, NSDictionary, NSPoint, NSRect, NSSize, NSString, NSURL};
use tauri::WebviewWindow;

const ICON_SIZE: f64 = 64.0;
const DRAG_ICON_SIZE: f64 = 48.0;
const DRAG_TIMEOUT: Duration = Duration::from_secs(120);

/// Holds active `FileDragSource` instances alive on the main thread until AppKit
/// invokes `draggingSession:endedAtPoint:operation:`, preventing Use-After-Free
/// and reporting the actual drop outcome back to the caller.
struct ActiveDrag {
    // Retained for the lifetime of the AppKit dragging session.
    _source: Retained<FileDragSource>,
    done: Option<mpsc::Sender<bool>>,
}

// SAFETY: `ActiveDrag` is only inserted, removed, and dropped on the AppKit main
// thread (`begin_drag_on_main` and `FileDragSource::dragging_session_ended`),
// never accessed from worker threads.
unsafe impl Send for ActiveDrag {}

static ACTIVE_DRAGS: LazyLock<Mutex<HashMap<usize, ActiveDrag>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// Extracts the macOS Finder icon for `path` (or its file type when `available`
/// is false) as a PNG data URL inside an explicit autorelease pool.
pub(crate) fn file_icon_png_data_url(path: &str, is_dir: bool, available: bool) -> Option<String> {
    autoreleasepool(|_| {
        let workspace = NSWorkspace::sharedWorkspace();
        let image = if available && Path::new(path).exists() {
            let ns_path = NSString::from_str(path);
            workspace.iconForFile(&ns_path)
        } else if is_dir {
            let ns_path = NSString::from_str("/System");
            workspace.iconForFile(&ns_path)
        } else {
            let ext = Path::new(path)
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or("");
            let ns_ext = NSString::from_str(ext);
            #[expect(deprecated, reason = "iconForFileType is the simplest synchronous extension icon API without extra UniformTypeIdentifiers dependency.")]
            workspace.iconForFileType(&ns_ext)
        };

        image.setSize(NSSize::new(ICON_SIZE, ICON_SIZE));
        let tiff = image.TIFFRepresentation()?;
        let bitmap = NSBitmapImageRep::imageRepWithData(&tiff)?;
        let properties = NSDictionary::new();
        // SAFETY: `NSBitmapImageRep::representationUsingType:properties:` is a
        // standard AppKit method accepting an empty properties dictionary for PNG.
        let png_data = unsafe {
            bitmap.representationUsingType_properties(NSBitmapImageFileType::PNG, &properties)
        }?;

        // SAFETY: `png_data.as_bytes_unchecked()` returns a slice valid while `png_data`
        // is alive and unmutated (immutable `NSData`).
        let bytes = unsafe { png_data.as_bytes_unchecked() };
        if bytes.is_empty() {
            return None;
        }
        Some(format!(
            "data:image/png;base64,{}",
            general_purpose::STANDARD.encode(bytes)
        ))
    })
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "NGYIslandFileDragSource"]
    struct FileDragSource;

    unsafe impl NSObjectProtocol for FileDragSource {}

    unsafe impl NSDraggingSource for FileDragSource {
        #[unsafe(method(draggingSession:sourceOperationMaskForDraggingContext:))]
        fn dragging_session_source_operation_mask(
            &self,
            _session: &NSDraggingSession,
            context: NSDraggingContext,
        ) -> NSDragOperation {
            if context == NSDraggingContext::OutsideApplication {
                NSDragOperation::Copy | NSDragOperation::Move | NSDragOperation::Link
            } else {
                NSDragOperation::Copy
            }
        }

        #[unsafe(method(draggingSession:endedAtPoint:operation:))]
        fn dragging_session_ended(
            &self,
            _session: &NSDraggingSession,
            _screen_point: NSPoint,
            operation: NSDragOperation,
        ) {
            let key = std::ptr::from_ref(self) as usize;
            let entry = ACTIVE_DRAGS
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .remove(&key);
            if let Some(mut active) = entry {
                if let Some(done) = active.done.take() {
                    let _ = done.send(operation != NSDragOperation::None);
                }
            }
        }
    }
);

impl FileDragSource {
    fn new(mtm: MainThreadMarker) -> Retained<Self> {
        let alloc = Self::alloc(mtm);
        // SAFETY: `init` is the designated initializer of `NSObject`.
        unsafe { msg_send![alloc, init] }
    }
}

fn drag_mouse_event(app: &NSApplication, ns_window: &NSWindow) -> Result<Retained<NSEvent>, String> {
    if let Some(event) = app.currentEvent() {
        if matches!(
            event.r#type(),
            NSEventType::LeftMouseDown | NSEventType::LeftMouseDragged
        ) {
            return Ok(event);
        }
    }
    let location = ns_window.mouseLocationOutsideOfEventStream();
    let window_number = ns_window.windowNumber();
    NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
        NSEventType::LeftMouseDown,
        location,
        NSEventModifierFlags::empty(),
        0.0,
        window_number,
        None,
        0,
        1,
        1.0,
    )
    .ok_or_else(|| "Failed to synthesize mouse event for macOS drag.".to_string())
}

/// Starts a native macOS drag-out session for `paths` from `window` and waits
/// until the dragging session finishes, returning whether the files were dropped.
pub(crate) fn drag_files(window: &WebviewWindow, paths: &[String]) -> Result<bool, String> {
    let existing: Vec<String> = paths
        .iter()
        .filter(|path| Path::new(path).exists())
        .cloned()
        .collect();
    if existing.is_empty() {
        return Err("These files no longer exist.".to_string());
    }

    let target = window.clone();
    let (start_tx, start_rx) = mpsc::channel::<Result<mpsc::Receiver<bool>, String>>();
    window
        .run_on_main_thread(move || {
            let result = begin_drag_on_main(&target, &existing);
            let _ = start_tx.send(result);
        })
        .map_err(|error| format!("Failed to start macOS drag: {error}"))?;

    let done_rx = start_rx
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| "Timed out while starting macOS drag.".to_string())??;

    Ok(done_rx.recv_timeout(DRAG_TIMEOUT).unwrap_or(false))
}

fn begin_drag_on_main(
    window: &WebviewWindow,
    paths: &[String],
) -> Result<mpsc::Receiver<bool>, String> {
    let mtm = MainThreadMarker::new()
        .ok_or_else(|| "Drag must run on the main thread.".to_string())?;
    let raw_window = window.ns_window().map_err(|error| error.to_string())?;
    // SAFETY: `raw_window` is a valid `NSWindow *` owned by Tauri on the main thread.
    let ns_window = unsafe { &*(raw_window as *const NSWindow) };
    let content_view = ns_window
        .contentView()
        .ok_or_else(|| "Window has no contentView.".to_string())?;

    let app = NSApplication::sharedApplication(mtm);
    let event = drag_mouse_event(&app, ns_window)?;

    let location = content_view.convertPoint_fromView(event.locationInWindow(), None);
    let workspace = NSWorkspace::sharedWorkspace();
    let mut drag_items: Vec<Retained<NSDraggingItem>> = Vec::with_capacity(paths.len());

    for (index, path) in paths.iter().enumerate() {
        let ns_path = NSString::from_str(path);
        let url = NSURL::fileURLWithPath(&ns_path);
        let writer = ProtocolObject::from_ref(&*url);
        let item = NSDraggingItem::initWithPasteboardWriter(NSDraggingItem::alloc(), writer);

        let icon = workspace.iconForFile(&ns_path);
        icon.setSize(NSSize::new(DRAG_ICON_SIZE, DRAG_ICON_SIZE));
        let offset = (index as f64) * 6.0;
        let frame = NSRect::new(
            NSPoint::new(
                location.x - DRAG_ICON_SIZE / 2.0 + offset,
                location.y - DRAG_ICON_SIZE / 2.0 - offset,
            ),
            NSSize::new(DRAG_ICON_SIZE, DRAG_ICON_SIZE),
        );
        // SAFETY: `icon` is a valid `NSImage` passed as `contents` to `setDraggingFrame:contents:`.
        unsafe {
            item.setDraggingFrame_contents(frame, Some(&icon));
        }
        drag_items.push(item);
    }

    let items_array = NSArray::from_retained_slice(&drag_items);
    let source = FileDragSource::new(mtm);
    let source_key = Retained::as_ptr(&source) as usize;
    let source_proto = ProtocolObject::from_ref(&*source);
    let (done_tx, done_rx) = mpsc::channel();

    // Register strong ownership before starting the session so the source
    // stays alive even if AppKit invokes ended synchronously or asynchronously.
    ACTIVE_DRAGS
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .insert(
            source_key,
            ActiveDrag {
                _source: source.clone(),
                done: Some(done_tx),
            },
        );

    let _session = content_view.beginDraggingSessionWithItems_event_source(
        &items_array,
        &event,
        source_proto,
    );
    Ok(done_rx)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_png_icon_for_existing_temp_directory() {
        let dir = std::env::temp_dir();
        let icon = file_icon_png_data_url(&dir.to_string_lossy(), true, true);
        assert!(icon.is_some_and(|url| url.starts_with("data:image/png;base64,")));
    }
}
