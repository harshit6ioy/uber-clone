import { describe, expect, it } from "vitest";
import { createDb } from "../src/db.js";

// These tests never touch a real database: the checks happen before any SQL is sent.
const db = createDb("postgresql://u:p@127.0.0.1:1/none");

describe("db helper safety", () => {
  it("refuses to start without a database URL", () => {
    expect(() => createDb(undefined)).toThrow(/Database URL is missing/);
  });
  it("rejects table names that could carry SQL", async () => {
    await expect(db.find('User"; DROP TABLE "User', { id: "1" })).rejects.toThrow(/Invalid SQL identifier/);
  });
  it("rejects column names that could carry SQL", async () => {
    await expect(db.insert("User", { 'name") VALUES (1); --': "x" })).rejects.toThrow(/Invalid SQL identifier/);
    await expect(db.updateWhere("User", { 'id" OR "1"="1': "x" }, { name: "n" })).rejects.toThrow(
      /Invalid SQL identifier/,
    );
  });
  it("fails loudly when a where value is undefined (it must never match every row)", async () => {
    await expect(db.updateWhere("Ride", { id: undefined }, { status: "CANCELLED" })).rejects.toThrow(/undefined/);
  });
  it("an update with nothing to set is an error", async () => {
    await expect(db.updateWhere("Ride", { id: "1" }, {})).rejects.toThrow(/at least one column/);
  });
});
