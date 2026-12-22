import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNativePlugins } from "../plugins";
import {
  dianguanjiaOpenUrl,
  dianguanjiaReconnect,
  dianguanjiaSetEnabled,
  dianguanjiaSnapshot,
  listenDianguanjiaStateChanged,
} from "./api";
import {
  countUnreadEvents,
  isPanelExpired,
  isSafeHttpsUrl,
  shouldPreviewLiveEvent,
} from "./model.ts";
import {
  DIANGUANJIA_READ_CHANGED_EVENT,
  DIANGUANJIA_READ_IDS_KEY,
  DIANGUANJIA_SETTINGS_CHANGED_EVENT,
  DIANGUANJIA_SETTINGS_KEY,
  loadDianguanjiaReadIds,
  loadDianguanjiaSettings,
  markDianguanjiaEventsRead,
  saveDianguanjiaSettings,
} from "./storage";
import {
  EMPTY_DIANGUANJIA_SNAPSHOT,
  type DianguanjiaEvent,
  type DianguanjiaNotifyFilter,
  type DianguanjiaSettings,
  type DianguanjiaStateSnapshot,
} from "./types";

type UseDianguanjiaOptions = {
  /** Only the main island window drives native SSE enable/disable lifecycle. */
  manageLifecycle?: boolean;
  /** Called only for real-time arrivals matching `notifyFilter` (never cold-start catch-up). */
  onLiveAlert?: (event: DianguanjiaEvent) => void;
};

export function useDianguanjia({ manageLifecycle = false, onLiveAlert }: UseDianguanjiaOptions = {}) {
  const installed = useNativePlugins().dianguanjia;
  const [snapshot, setSnapshot] = useState<DianguanjiaStateSnapshot>(EMPTY_DIANGUANJIA_SNAPSHOT);
  const [settings, setSettings] = useState<DianguanjiaSettings>(loadDianguanjiaSettings);
  const [readIds, setReadIds] = useState<string[]>(loadDianguanjiaReadIds);
  const [now, setNow] = useState(() => Date.now());

  const onLiveAlertRef = useRef(onLiveAlert);
  onLiveAlertRef.current = onLiveAlert;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lastPreviewEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    const syncSettings = () => setSettings(loadDianguanjiaSettings());
    const syncReadIds = () => setReadIds(loadDianguanjiaReadIds());
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DIANGUANJIA_SETTINGS_KEY) syncSettings();
      if (event.key === null || event.key === DIANGUANJIA_READ_IDS_KEY) syncReadIds();
    };
    window.addEventListener(DIANGUANJIA_SETTINGS_CHANGED_EVENT, syncSettings);
    window.addEventListener(DIANGUANJIA_READ_CHANGED_EVENT, syncReadIds);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(DIANGUANJIA_SETTINGS_CHANGED_EVENT, syncSettings);
      window.removeEventListener(DIANGUANJIA_READ_CHANGED_EVENT, syncReadIds);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    const applySnapshot = (next: DianguanjiaStateSnapshot) => {
      if (cancelled) return;
      setSnapshot(next);
      setNow(Date.now());
      if (
        next.liveEvent &&
        next.liveEvent.eventId !== lastPreviewEventIdRef.current &&
        shouldPreviewLiveEvent(next.liveEvent, next.isLive, settingsRef.current.notifyFilter)
      ) {
        lastPreviewEventIdRef.current = next.liveEvent.eventId;
        onLiveAlertRef.current?.(next.liveEvent);
      }
    };

    if (manageLifecycle) {
      void dianguanjiaSetEnabled(installed).then(applySnapshot).catch(() => {});
    } else if (installed) {
      void dianguanjiaSnapshot().then(applySnapshot).catch(() => {});
    } else {
      setSnapshot(EMPTY_DIANGUANJIA_SNAPSHOT);
    }

    if (!installed) {
      return () => {
        cancelled = true;
      };
    }

    void listenDianguanjiaStateChanged(applySnapshot)
      .then((stop) => {
        if (cancelled) stop();
        else unlisten = stop;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [installed, manageLifecycle]);

  // Only tick when a panel with TTL is actively displayed while enabled.
  const hasTtl = installed && Boolean(snapshot.panel?.ttlSeconds && snapshot.panel.ttlSeconds > 0);
  useEffect(() => {
    if (!hasTtl) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [hasTtl]);

  const unreadCount = useMemo(
    () => (installed ? countUnreadEvents(snapshot.events, readIds) : 0),
    [installed, snapshot.events, readIds],
  );
  const expired = useMemo(
    () => isPanelExpired(snapshot.panel, now),
    [snapshot.panel, now],
  );

  const reconnect = useCallback(async () => {
    if (!installed) return;
    try {
      const next = await dianguanjiaReconnect();
      setSnapshot(next);
    } catch {
      // Errors arrive through state events.
    }
  }, [installed]);

  const openUrl = useCallback(async (url: string | null | undefined) => {
    if (!isSafeHttpsUrl(url)) return;
    await dianguanjiaOpenUrl(url).catch(() => {});
  }, []);

  const markRead = useCallback((eventId: string) => {
    setReadIds(markDianguanjiaEventsRead([eventId]));
  }, []);

  const markAllRead = useCallback(() => {
    const ids = snapshot.events.map((event) => event.eventId);
    if (ids.length === 0) return;
    setReadIds(markDianguanjiaEventsRead(ids));
  }, [snapshot.events]);

  const setNotifyFilter = useCallback((notifyFilter: DianguanjiaNotifyFilter) => {
    const next: DianguanjiaSettings = { ...settingsRef.current, notifyFilter };
    if (saveDianguanjiaSettings(next)) setSettings(next);
  }, []);

  return {
    installed,
    snapshot,
    settings,
    readIds,
    unreadCount,
    expired,
    now,
    reconnect,
    openUrl,
    markRead,
    markAllRead,
    setNotifyFilter,
  };
}

export type DianguanjiaController = ReturnType<typeof useDianguanjia>;
