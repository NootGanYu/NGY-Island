import { useMemo, useState } from "react";
import { useTranslation } from "../../i18n";
import { sameProjectItem } from "./model.ts";
import type { ProjectItem, ProjectsError } from "./types.ts";
import { deleteSelectedProjectItemsMutation } from "./useProjects.ts";

export type ProjectItemSelectionProps = {
  item: ProjectItem;
  checked: boolean;
  onSelect: (item: ProjectItem, checked: boolean) => void;
};

/** Selection belongs to one visible list. Keep snapshots for the write-lock conflict check. */
export function useProjectItemSelection(projectId: string | undefined, items: readonly ProjectItem[]) {
  const t = useTranslation().projects;
  const [picked, setPicked] = useState(() => new Map<string, ProjectItem>());
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ProjectsError | null>(null);
  const selected = useMemo(() => {
    if (!picked.size) return picked;
    const visible = new Map<string, ProjectItem>();
    for (const item of items) {
      const original = picked.get(item.id);
      if (original && sameProjectItem(item, original)) visible.set(item.id, original);
    }
    return visible;
  }, [items, picked]);

  const outdated = asking && selected.size !== picked.size;
  const confirming = asking && !outdated;
  const message = error === "saveFailed"
    ? t.errors.saveFailed
    : (outdated && !busy) || error ? t.selectionChanged : null;

  const clear = () => {
    setPicked(new Map());
    setAsking(false);
    setError(null);
  };

  const select = (item: ProjectItem, checked: boolean) => {
    if (busy) return;
    const next = new Map(selected);
    if (checked) next.set(item.id, item);
    else next.delete(item.id);
    setPicked(next);
    setAsking(false);
    setError(null);
  };

  const request = () => {
    if (!selected.size || busy) return;
    setPicked(selected);
    setError(null);
    setAsking(true);
  };

  const confirm = async () => {
    if (!confirming || busy || !projectId || !selected.size) return;
    setBusy(true);
    const result = await deleteSelectedProjectItemsMutation(projectId, [...selected.values()]);
    setBusy(false);
    setAsking(false);
    if (result.ok) clear();
    else setError(result.error);
  };

  return {
    count: selected.size,
    row: (item: ProjectItem): ProjectItemSelectionProps => ({ item, checked: selected.has(item.id), onSelect: select }),
    confirming,
    busy,
    error: message,
    clear,
    request,
    cancel: () => setAsking(false),
    confirm,
  };
}

export type ProjectItemSelection = ReturnType<typeof useProjectItemSelection>;
