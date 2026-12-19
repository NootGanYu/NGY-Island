import { PROJECTS_STORAGE_KEY } from "./storage.ts";

/** Older WebViews without Web Locks serialize via an empty IndexedDB store.
 * The operation must stay synchronous inside the exclusive transaction.
 * Project data itself remains entirely in localStorage. */
export function withProjectsWriteLock<T>(operation: () => T): Promise<T> {
  if (navigator.locks) return navigator.locks.request(PROJECTS_STORAGE_KEY, operation);
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open(PROJECTS_STORAGE_KEY + "-lock", 1);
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
