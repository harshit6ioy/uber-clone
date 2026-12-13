import { describe, expect, it } from "vitest";
import { routeDecision, safeCallbackUrl } from "./roles";

describe("routeDecision (proxy redirects)", () => {
  it("sends guests from protected areas to login with a callback", () => {
    expect(routeDecision("/driver/earnings", null)).toBe("/login?callbackUrl=%2Fdriver%2Fearnings");
  });

  it("lets each role into its own area", () => {
    expect(routeDecision("/rider", "RIDER")).toBeNull();
    expect(routeDecision("/driver/trip/abc", "DRIVER")).toBeNull();
    expect(routeDecision("/admin/users", "ADMIN")).toBeNull();
  });

  it("bounces a role out of another role's area to its own home", () => {
    expect(routeDecision("/admin", "RIDER")).toBe("/rider");
    expect(routeDecision("/rider/history", "DRIVER")).toBe("/driver");
    expect(routeDecision("/driver", "ADMIN")).toBe("/admin");
  });

  it("does not confuse look-alike paths", () => {
    expect(routeDecision("/riders-guide", null)).toBeNull();
  });

  it("sends logged-in users away from landing/login/register", () => {
    expect(routeDecision("/", "DRIVER")).toBe("/driver");
    expect(routeDecision("/login", "RIDER")).toBe("/rider");
    expect(routeDecision("/", null)).toBeNull();
    expect(routeDecision("/login", null)).toBeNull();
  });
});

describe("safeCallbackUrl", () => {
  it("keeps a same-site path the role may open", () => {
    expect(safeCallbackUrl("/rider/history", "RIDER")).toBe("/rider/history");
  });

  it("blocks open redirects and other roles' areas", () => {
    expect(safeCallbackUrl("https://evil.example", "RIDER")).toBe("/rider");
    expect(safeCallbackUrl("//evil.example", "RIDER")).toBe("/rider");
    expect(safeCallbackUrl("/admin", "RIDER")).toBe("/rider");
    expect(safeCallbackUrl(null, "ADMIN")).toBe("/admin");
  });
});
