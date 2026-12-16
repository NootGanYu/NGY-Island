import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { ShortcutResetButton } from "../../components/controls/ShortcutResetButton";
import { ShortcutRecordButton } from "../../components/controls/ShortcutRecordButton";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { useTranslation } from "../../i18n";
import { usePlatformCapabilities } from "../../lib/usePlatformCapabilities";
import { buildShortcutFromEvent, defaultTranslationShortcut, formatShortcutForPlatform } from "../clipboard/shortcut";
import { setTranslationShortcut } from "./api";
import { type TranslationSettings } from "./storage";
import "../clipboard/ClipboardSettingsSection.css";

/**
 * The global shortcut that opens translation, recorded in place. Opening the row
 * registers the saved keys again, so keys taken by another program show their error
 * here; keys taken by another island shortcut (`takenBy`) are refused before they
 * are registered.
 */
export function TranslationShortcutRows({ settings, onSettingsChange, takenBy, onShortcutChanged }: {
  settings: TranslationSettings;
  onSettingsChange: Dispatch<SetStateAction<TranslationSettings>>;
  takenBy: (shortcut: string) => string | null;
  onShortcutChanged?: () => void;
}) {
  const t = useTranslation();
  const { os } = usePlatformCapabilities();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!settings.shortcutEnabled) return;
    let didCancel = false;
    void setTranslationShortcut(settings.shortcut)
      .then(() => { if (!didCancel) setError(""); })
      .catch((failure) => {
        console.warn("Translation shortcut not registered:", failure);
        if (!didCancel) setError(t.settings.shortcuts.registerFailed(formatShortcutForPlatform(settings.shortcut, os)));
      });
    return () => { didCancel = true; };
    // Checks the saved keys once when the row opens; recording reports its own result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Registers new keys and saves them. Keys Windows refuses keep the old ones, which
   * the native side registers again, and the row says so.
   */
  const apply = (shortcut: string) => {
    const owner = takenBy(shortcut);
    if (owner) { setError(t.settings.shortcuts.taken(formatShortcutForPlatform(shortcut, os), owner)); return; }
    void setTranslationShortcut(shortcut)
      .then((registered) => {
        onSettingsChange((current) => ({ ...current, shortcut: registered }));
        onShortcutChanged?.();
        setError("");
      })
      .catch((failure) => {
        console.warn("Translation shortcut not registered:", failure);
        setError(t.settings.shortcuts.registerFailed(
          formatShortcutForPlatform(shortcut, os),
          formatShortcutForPlatform(settings.shortcut, os),
        ));
      });
  };

  const fallback = defaultTranslationShortcut(os);
  const displayShortcut = formatShortcutForPlatform(settings.shortcut, os);
  const displayFallback = formatShortcutForPlatform(fallback, os);
  const on = settings.shortcutEnabled;
  return (
    <>
    <SettingsToggleRow
      title={t.settings.shortcuts.translationShortcutEnabled}
      checked={on}
      onChange={(shortcutEnabled) => {
        setError("");
        onSettingsChange((current) => ({ ...current, shortcutEnabled }));
        onShortcutChanged?.();
      }}
    />
    <div className="shortcut-row">
      <div className={`shortcut-control${on ? "" : " shortcut-control--disabled"}`}>
        <div className="shortcut-control__meta">
          <span>{t.settings.shortcuts.openTranslation}</span>
          <strong>{displayShortcut}</strong>
        </div>
        <div className="shortcut-control__actions">
          <ShortcutResetButton label={t.settings.shortcuts.reset(displayFallback)} isDefault={settings.shortcut === fallback} disabled={!on} onReset={() => apply(fallback)} />
          <ShortcutRecordButton
            shortcut={settings.shortcut}
            pressKeysLabel={t.translator.pressShortcut}
            disabled={!on}
            toShortcut={buildShortcutFromEvent}
            onRecord={apply}
            onInterrupted={() => setError(t.settings.shortcuts.takenElsewhere)}
          />
        </div>
      </div>
      {on && error && <p className="shortcut-control__error" role="alert">{error}</p>}
    </div>
    </>
  );
}
