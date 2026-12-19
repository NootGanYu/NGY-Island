// Preserve the lock name used by the original project writer. A sync can write
// projects and bookkeeping together, so both editors must enter the same lock.
const LOCK_NAME = "fly-island-projects";

/** Older WebViews without Web Locks serialize via an empty IndexedDB store.
 * The operation must stay synchronous inside the exclusive transaction.
 * Plugin data itself remains entirely in localStorage. */
export function withPluginDataLock<T>(operation: () => T): Promise<T> {
  if (navigator.locks) return navigator.locks.request(LOCK_NAME, operation);
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open(LOCK_NAME + "-lock", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("lock");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("lock", "readwrite");
        tx.onabort = () => reject(tx.error);
        tx.objectStore("lock").get(0).onsuccess = () => {
          try {
            resolve(operation());
          } catch (error) {
            reject(error);
          }
        };
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
