import { useState } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { useTranslation } from "../../i18n";
import { BookkeepingCategoriesSection } from "./BookkeepingCategoriesSection.tsx";
import { BookkeepingRecordsSection } from "./BookkeepingRecordsSection.tsx";
import { BookkeepingStatsSection } from "./BookkeepingStatsSection.tsx";
import { setBookkeepingShowInCollapsed, useBookkeeping } from "./useBookkeeping.ts";
import "./BookkeepingSettingsGroup.css";

/** Standalone settings page body for the built-in Bookkeeping plugin. */
export function BookkeepingSettingsGroup({ onPreview }: { onPreview: (mode: "collapsed") => void }) {
  const t = useTranslation().bookkeeping;
  const s = t.settings;
  const { state, now } = useBookkeeping();
  const [toggleError, setToggleError] = useState<string | null>(null);

  const handleToggleCollapsed = async (checked: boolean) => {
    const result = await setBookkeepingShowInCollapsed(checked);
    if (!result.ok) {
      setToggleError(t.errors.saveFailed);
      return;
    }
    setToggleError(null);
    onPreview("collapsed");
  };

  return (
    <>
      <SettingsGroup title={s.displayTitle}>
        <SettingsToggleRow
          title={s.showInCollapsed}
          description={toggleError
            ? <span className="bookkeeping-settings__error" role="alert">{toggleError}</span>
            : s.showInCollapsedHint}
          checked={state.showInCollapsed}
          onChange={handleToggleCollapsed}
        />
      </SettingsGroup>
      <BookkeepingStatsSection records={state.records} now={now} />
      <BookkeepingCategoriesSection categories={state.categories} />
      <BookkeepingRecordsSection records={state.records} categories={state.categories} />
    </>
  );
}
