import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("accepts a minimal valid env and fills defaults", () => {
    const env = parseEnv({ DATABASE_URL: "postgresql://u:p@localhost:5432/ridex" });
    expect(env.OSRM_URL).toBe("https://router.project-osrm.org");
    expect(env.NODE_ENV).toBe("development");
  });

  it("names the missing variable in the error", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it("rejects a short NEXTAUTH_SECRET", () => {
    expect(() =>
      parseEnv({ DATABASE_URL: "postgresql://u:p@localhost/ridex", NEXTAUTH_SECRET: "short" }),
    ).toThrow(/NEXTAUTH_SECRET/);
  });
});
