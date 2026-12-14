/** Tiny in-memory cache with expiry and a size cap (oldest entry evicted first). */
export function createTtlCache<V>(opts: { maxEntries: number; ttlMs: number }) {
  const map = new Map<string, { value: V; expiresAt: number }>();
  return {
    get(key: string, now = Date.now()): V | undefined {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (hit.expiresAt <= now) {
        map.delete(key);
        return undefined;
      }
      // Re-insert so recently used keys stay at the end (LRU order).
      map.delete(key);
      map.set(key, hit);
      return hit.value;
    },
    set(key: string, value: V, now = Date.now()) {
      map.delete(key);
      map.set(key, { value, expiresAt: now + opts.ttlMs });
      if (map.size > opts.maxEntries) map.delete(map.keys().next().value as string);
    },
    get size() {
      return map.size;
    },
  };
}

/**
 * Runs tasks one at a time with at least `gapMs` between starts.
 * Used to respect Nominatim's "max 1 request per second" policy.
 */
export function createSerialThrottle(gapMs: number) {
  let chain: Promise<unknown> = Promise.resolve();
  let lastStart = 0;
  return function run<T>(task: () => Promise<T>): Promise<T> {
    const next = chain.then(async () => {
      const wait = lastStart + gapMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastStart = Date.now();
      return task();
    });
    chain = next.catch(() => undefined);
    return next;
  };
}
