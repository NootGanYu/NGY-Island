//! macOS installed font family enumeration via CoreText (`CTFontManagerCopyAvailableFontFamilyNames`).
//!
//! Thread-safe and works off the AppKit main thread without scanning filenames on disk.

use std::collections::BTreeMap;

use objc2_core_foundation::{
    CFArray, CFGetTypeID, CFRetained, CFString, CFType, ConcreteType,
};

#[link(name = "CoreText", kind = "framework")]
extern "C" {
    fn CTFontManagerCopyAvailableFontFamilyNames() -> *const CFArray;
}

fn localized_label(family: &str, zh_cn: bool) -> String {
    if !zh_cn {
        return family.to_owned();
    }
    match family {
        "PingFang SC" => "苹方-简 (PingFang SC)".to_owned(),
        "PingFang TC" => "苹方-繁 (PingFang TC)".to_owned(),
        "PingFang HK" => "苹方-港 (PingFang HK)".to_owned(),
        "Hiragino Sans GB" => "冬青黑体简 (Hiragino Sans GB)".to_owned(),
        "Heiti SC" => "黑体-简 (Heiti SC)".to_owned(),
        "Heiti TC" => "黑体-繁 (Heiti TC)".to_owned(),
        "Songti SC" => "宋体-简 (Songti SC)".to_owned(),
        "Songti TC" => "宋体-繁 (Songti TC)".to_owned(),
        "Kaiti SC" => "楷体-简 (Kaiti SC)".to_owned(),
        "STSong" => "华文宋体 (STSong)".to_owned(),
        "STKaiti" => "华文楷体 (STKaiti)".to_owned(),
        "STHeiti" => "华文黑体 (STHeiti)".to_owned(),
        "STFangsong" => "华文仿宋 (STFangsong)".to_owned(),
        _ => family.to_owned(),
    }
}

/// Enumerates real installed CSS-valid font family names on macOS via CoreText.
pub(crate) fn list_installed_fonts(zh_cn: bool) -> Vec<(String, String)> {
    let mut families: BTreeMap<String, String> = BTreeMap::new();

    // SAFETY: `CTFontManagerCopyAvailableFontFamilyNames` returns an owned
    // `CFArrayRef` of `CFStringRef` (or null) following the CF Create Rule.
    let raw = unsafe { CTFontManagerCopyAvailableFontFamilyNames() };
    if let Some(ptr) = std::ptr::NonNull::new(raw.cast_mut()) {
        // SAFETY: `ptr` is non-null and owned per Core Foundation Create Rule.
        let array = unsafe { CFRetained::from_raw(ptr) };
        let count = array.count();
        for idx in 0..count {
            // SAFETY: `idx` is within `0..count` of `array`.
            let item = unsafe { array.value_at_index(idx) };
            if item.is_null() {
                continue;
            }
            // SAFETY: `item` is a non-null Core Foundation object from `array`;
            // `CFGetTypeID` verifies its runtime type before casting to `CFString`.
            let cf_ref = unsafe { &*(item.cast::<CFType>()) };
            let is_string = CFGetTypeID(Some(cf_ref)) == CFString::type_id();
            if !is_string {
                continue;
            }
            // SAFETY: Verified `CFGetTypeID(item) == CFString::type_id()` above.
            let cf_str = unsafe { &*(item.cast::<CFString>()) };
            let family = cf_str.to_string();
            let trimmed = family.trim();
            // Skip hidden system UI private fonts prefixed with `.`.
            if trimmed.is_empty() || trimmed.starts_with('.') {
                continue;
            }
            families
                .entry(trimmed.to_owned())
                .or_insert_with(|| localized_label(trimmed, zh_cn));
        }
    }

    families.into_iter().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coretext_lists_real_system_font_families() {
        let fonts = list_installed_fonts(true);
        assert!(!fonts.is_empty(), "macOS should report installed font families");
        assert!(
            fonts.iter().any(|(family, _)| family == "Helvetica" || family == "Helvetica Neue" || family == "Menlo"),
            "expected standard macOS font family in CoreText output"
        );
        assert!(
            fonts.iter().all(|(family, _)| !family.starts_with('.')),
            "private system fonts starting with '.' must be filtered out"
        );
    }
}
