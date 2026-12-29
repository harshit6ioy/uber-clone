/** Tiny in-memory cache with expiry and a size cap (oldest entry evicted first). */
export function createTtlCache(opts) {
  const map = new Map();
  return {
    get(key, now = Date.now()) {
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
    set(key, value, now = Date.now()) {
      map.delete(key);
      map.set(key, { value, expiresAt: now + opts.ttlMs });
      if (map.size > opts.maxEntries) map.delete(map.keys().next().value);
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
export function createSerialThrottle(gapMs) {
  let chain = Promise.resolve();
  let lastStart = 0;
  return function run(task) {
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
