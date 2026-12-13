-- Payment service database (paydb). Safe to run many times. Money is in paise (integer).
CREATE TABLE IF NOT EXISTS "PricingRule" (
  "id"          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "vehicleType" TEXT NOT NULL UNIQUE CHECK ("vehicleType" IN ('BIKE', 'AUTO', 'CAR')),
  "baseFare"    INTEGER NOT NULL,
  "perKm"       INTEGER NOT NULL,
  "perMin"      INTEGER NOT NULL,
  "minFare"     INTEGER NOT NULL,
  "version"     TEXT NOT NULL DEFAULT 'v1'
);

-- Immutable, signed price promise shown BEFORE booking. "riderId" is an auth-service id.
CREATE TABLE IF NOT EXISTS "FareQuote" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "riderId"             TEXT NOT NULL,
  "vehicleType"         TEXT NOT NULL CHECK ("vehicleType" IN ('BIKE', 'AUTO', 'CAR')),
  "pickupLat"           DOUBLE PRECISION NOT NULL,
  "pickupLng"           DOUBLE PRECISION NOT NULL,
  "pickupAddress"       TEXT NOT NULL,
  "dropLat"             DOUBLE PRECISION NOT NULL,
  "dropLng"             DOUBLE PRECISION NOT NULL,
  "dropAddress"         TEXT NOT NULL,
  "distanceM"           INTEGER NOT NULL,
  "durationSec"         INTEGER NOT NULL,
  "polyline"            TEXT,
  "baseFare"            INTEGER NOT NULL,
  "distanceFare"        INTEGER NOT NULL,
  "timeFare"            INTEGER NOT NULL,
  "surgeMultiplier"     DOUBLE PRECISION NOT NULL DEFAULT 1,
  "surgeAmount"         INTEGER NOT NULL DEFAULT 0,
  "bookingFee"          INTEGER NOT NULL DEFAULT 0,
  "total"               INTEGER NOT NULL,
  "pricingVersion"      TEXT NOT NULL,
  "surgeAcknowledgedAt" TIMESTAMPTZ,
  "expiresAt"           TIMESTAMPTZ NOT NULL,
  "signature"           TEXT NOT NULL,
  "usedAt"              TIMESTAMPTZ,
  "createdAt"           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "FareQuote_rider_idx" ON "FareQuote" ("riderId", "createdAt");

CREATE TABLE IF NOT EXISTS "Payment" (
  "id"                TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rideId"            TEXT NOT NULL UNIQUE,
  "riderId"           TEXT NOT NULL,
  "driverId"          TEXT NOT NULL,
  "amount"            INTEGER NOT NULL,
  "method"            TEXT NOT NULL,
  "status"            TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  "razorpayOrderId"   TEXT UNIQUE,
  "razorpayPaymentId" TEXT UNIQUE,
  "createdAt"         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-only. Never update or delete rows. Accounts: RIDER:<id>, DRIVER:<id>, DRIVER_WALLET:<id>, PLATFORM
CREATE TABLE IF NOT EXISTS "LedgerEntry" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rideId"    TEXT,
  "account"   TEXT NOT NULL,
  "amount"    INTEGER NOT NULL,
  "type"      TEXT NOT NULL,
  "note"      TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "LedgerEntry_ride_idx"    ON "LedgerEntry" ("rideId");
CREATE INDEX IF NOT EXISTS "LedgerEntry_account_idx" ON "LedgerEntry" ("account");
-- Exactly-once settlement, enforced by the database: one COMMISSION row per ride.
CREATE UNIQUE INDEX IF NOT EXISTS "LedgerEntry_one_commission" ON "LedgerEntry" ("rideId") WHERE "type" = 'COMMISSION';

CREATE TABLE IF NOT EXISTS "Dispute" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rideId"       TEXT NOT NULL,
  "raisedBy"     TEXT NOT NULL,
  "reason"       TEXT NOT NULL,
  "details"      TEXT,
  "status"       TEXT NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN', 'AUTO_RESOLVED', 'NEEDS_REVIEW', 'RESOLVED')),
  "resolution"   TEXT,
  "refundAmount" INTEGER,
  "explanation"  TEXT,
  "aiSummary"    TEXT,
  "createdAt"    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "Dispute_ride_idx" ON "Dispute" ("rideId");
