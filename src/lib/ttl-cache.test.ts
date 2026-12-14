import { describe, expect, it } from "vitest";
import { createSerialThrottle, createTtlCache } from "./ttl-cache";

describe("createTtlCache", () => {
  it("expires entries after the TTL", () => {
    const c = createTtlCache<number>({ maxEntries: 10, ttlMs: 100 });
    c.set("a", 1, 0);
    expect(c.get("a", 50)).toBe(1);
    expect(c.get("a", 101)).toBeUndefined();
  });

  it("evicts the least recently used entry when full", () => {
    const c = createTtlCache<number>({ maxEntries: 2, ttlMs: 1000 });
    c.set("a", 1, 0);
    c.set("b", 2, 0);
    c.get("a", 1); // a is now most recent
    c.set("c", 3, 2);
    expect(c.get("b", 3)).toBeUndefined();
    expect(c.get("a", 3)).toBe(1);
    expect(c.size).toBe(2);
  });
});

describe("createSerialThrottle", () => {
  it("spaces task starts by the gap and keeps order", async () => {
    const run = createSerialThrottle(50);
    const starts: number[] = [];
    const t0 = Date.now();
    await Promise.all([1, 2, 3].map((i) => run(async () => starts.push(Date.now() - t0) && i)));
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(45);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(45);
  });

  it("keeps working after a task fails", async () => {
    const run = createSerialThrottle(0);
    await expect(run(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    await expect(run(async () => 42)).resolves.toBe(42);
  });
});
