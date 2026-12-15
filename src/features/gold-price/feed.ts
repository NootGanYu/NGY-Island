import { quoteInterval, type GoldQuote } from "./quote.ts";

type Snapshot = { quote: GoldQuote | null; failed: boolean; pending: boolean; stale: boolean };

// The collapsed bar and the expanded page share one request, including during transitions.
export function createGoldFeed(fetchQuote: () => Promise<GoldQuote>) {
  const listeners = new Set<() => void>();
  let snapshot: Snapshot = { quote: null, failed: false, pending: false, stale: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let next = 0;
  let failures = 0;

  function update(state: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...state };
    snapshot.stale = snapshot.failed || (snapshot.quote !== null && Date.now() - snapshot.quote.quotedAt > 180_000);
    listeners.forEach((notify) => notify());
  }

  function schedule() {
    clearTimeout(timer);
    if (!listeners.size || snapshot.pending) return;
    if (next <= Date.now()) void refresh();
    else timer = setTimeout(refresh, next - Date.now());
  }

  async function refresh() {
    if (snapshot.pending || !listeners.size) return;
    clearTimeout(timer);
    update({ pending: true });
    try {
      const quote = await fetchQuote();
      if (snapshot.quote && quote.quotedAt < snapshot.quote.quotedAt) {
        throw new Error("Out-of-order quote");
      }
      failures = 0;
      const now = Date.now();
      next = now + quoteInterval(now);
      update({ quote, failed: false, pending: false });
    } catch {
      failures = Math.min(failures + 1, 4);
      const now = Date.now();
      next = now + Math.min(60_000, quoteInterval(now) * 2 ** failures);
      update({ failed: true, pending: false });
    }
    schedule();
  }

  return {
    current: () => snapshot,
    refresh,
    subscribe(notify: () => void) {
      listeners.add(notify);
      if (listeners.size === 1) {
        if (snapshot.quote && !snapshot.stale && Date.now() - snapshot.quote.quotedAt > 180_000) update({});
        schedule();
      }
      return () => {
        listeners.delete(notify);
        if (!listeners.size) clearTimeout(timer);
      };
    },
  };
}
