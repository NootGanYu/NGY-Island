import { useEffect, useState } from "react";
import { loadManualResets, MANUAL_RESETS_KEY } from "./storage";

export function useManualResets() {
  const [records, setRecords] = useState(loadManualResets);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === MANUAL_RESETS_KEY || event.key === null) setRecords(loadManualResets());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  return [records, setRecords] as const;
}
