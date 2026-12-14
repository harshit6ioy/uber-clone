import { describe, expect, it } from "vitest";
import { signSocketToken, verifySocketToken } from "./socket-token";

const secret = "test-secret-0123456789";
const user = { userId: "u1", role: "DRIVER" as const, driverProfileId: "d1" };

describe("socket token", () => {
  it("round-trips the user", async () => {
    const { token } = await signSocketToken(user, secret);
    expect(await verifySocketToken(token, secret)).toEqual(user);
  });

  it("rejects wrong secrets, garbage and expired tokens", async () => {
    const { token } = await signSocketToken(user, secret);
    expect(await verifySocketToken(token, "other-secret-0123456789")).toBeNull();
    expect(await verifySocketToken("not.a.jwt", secret)).toBeNull();
    expect(await verifySocketToken(undefined, secret)).toBeNull();
    const old = await signSocketToken(user, secret, Date.now() - 2 * 60 * 60 * 1000);
    expect(await verifySocketToken(old.token, secret)).toBeNull();
  });
});
