import { describe, expect, it } from "vitest";
import { otherTheme, resolveTheme, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "./theme";

describe("resolveTheme", () => {
  it("uses the saved choice when there is one", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("falls back to the system setting", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(null, false)).toBe("light");
  });

  it("ignores junk values in storage", () => {
    expect(resolveTheme("purple", true)).toBe("dark");
  });
});

describe("otherTheme", () => {
  it("flips between light and dark", () => {
    expect(otherTheme("light")).toBe("dark");
    expect(otherTheme("dark")).toBe("light");
  });
});

describe("THEME_INIT_SCRIPT", () => {
  it("reads the same storage key the toggle writes", () => {
    expect(THEME_INIT_SCRIPT).toContain(`"${THEME_STORAGE_KEY}"`);
  });
});
