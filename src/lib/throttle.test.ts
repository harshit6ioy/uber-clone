import { describe, expect, it } from "vitest";
import { shouldSend } from "./throttle";

describe("shouldSend", () => {
  it("sends the first update and then at most once per interval", () => {
    expect(shouldSend(null, 0, 5000)).toBe(true);
    expect(shouldSend(1000, 4000, 5000)).toBe(false);
    expect(shouldSend(1000, 6000, 5000)).toBe(true);
  });
});
