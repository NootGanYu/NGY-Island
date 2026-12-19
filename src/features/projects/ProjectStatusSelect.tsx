import { SelectControl } from "../../components/controls/SelectControl";
import { useTranslation } from "../../i18n";
import { ITEM_STATUSES } from "./model.ts";
import type { ProjectItemStatus } from "./types.ts";
import "./ProjectStatusSelect.css";

export function ProjectStatusSelect({ value, title, disabled, onChange }: {
  value: ProjectItemStatus;
  title: string;
  disabled?: boolean;
  onChange: (status: ProjectItemStatus) => void;
}) {
  const t = useTranslation().projects;
  return (
    <div className="projects-status" data-status={value}>
      <SelectControl value={value} options={ITEM_STATUSES.map((status) => ({ value: status, label: t.statuses[status] }))}
        ariaLabel={title ? `${t.status} - ${title}` : t.status} disabled={disabled} onChange={onChange} />
    </div>
  );
}
