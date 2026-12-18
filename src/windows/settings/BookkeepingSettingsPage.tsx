import { BookkeepingSettingsGroup } from "../../features/bookkeeping";
import type { RequestPanelPreview } from "./panelPreview";

/** The standalone settings destination declared by the bookkeeping plugin. */
export function BookkeepingSettingsPage({ onPreview }: { onPreview: RequestPanelPreview }) {
  return <BookkeepingSettingsGroup onPreview={onPreview} />;
}
