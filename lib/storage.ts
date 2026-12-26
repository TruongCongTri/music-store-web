/**
 * A value kept in the browser's localStorage, as a store React can read with `useSyncExternalStore`: the same
 * value on the server and during hydration (`fallback`), the stored one right after, and every reader told when
 * it changes (here, or in another tab).
 */
export interface Stored<T> {
  subscribe(listener: () => void): () => void;
  get(): T;
  /** What the server renders, and the browser's first pass over it. */
  getServer(): T;
  set(value: T): void;
}

export function stored<T>(key: string, fallback: T, valid: (value: unknown) => value is T): Stored<T> {
  const listeners = new Set<() => void>();
  let loaded = false;
  let value = fallback;

  const read = () => {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed: unknown = raw === null ? null : JSON.parse(raw);
      value = valid(parsed) ? parsed : fallback;
    } catch {
      // Storage is blocked or holds something else: the fallback stands.
      value = fallback;
    }
    loaded = true;
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key !== key && e.key !== null) return;
    read();
    listeners.forEach((l) => l());
  };

  return {
    subscribe(listener) {
      if (!listeners.size) window.addEventListener("storage", onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) window.removeEventListener("storage", onStorage);
      };
    },
    get() {
      if (!loaded) read();
      return value;
    },
    getServer: () => fallback,
    set(next) {
      value = next;
      loaded = true;
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* kept for this visit only */
      }
      listeners.forEach((l) => l());
    },
  };
}
