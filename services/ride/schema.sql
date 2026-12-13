-- Ride service database (ridedb). Safe to run many times.
-- "userId" / "riderId" / "driverId" are auth-service ids. There is NO cross-database foreign key.

-- Live state of a driver.
CREATE TABLE IF NOT EXISTS "DriverPresence" (
  "userId"      TEXT PRIMARY KEY,
  "vehicleType" TEXT NOT NULL CHECK ("vehicleType" IN ('BIKE', 'AUTO', 'CAR')),
  "isOnline"    BOOLEAN NOT NULL DEFAULT false,
  "lat"         DOUBLE PRECISION,
  "lng"         DOUBLE PRECISION,
  "lastSeenAt"  TIMESTAMPTZ,
  "rating"      DOUBLE PRECISION NOT NULL DEFAULT 5,
  "ratingCount" INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "DriverPresence_online_idx" ON "DriverPresence" ("isOnline", "vehicleType");

-- The ride keeps a SNAPSHOT of the locked quote, so it never needs the payment DB again. Money is in paise.
CREATE TABLE IF NOT EXISTS "Ride" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "riderId"             TEXT NOT NULL,
  "driverId"            TEXT,
  "quoteId"             TEXT NOT NULL UNIQUE,
  "status"              TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK ("status" IN ('REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED', 'COMPLETED', 'CANCELLED', 'NO_DRIVER')),
  "vehicleType"         TEXT NOT NULL CHECK ("vehicleType" IN ('BIKE', 'AUTO', 'CAR')),
  "otp"                 TEXT NOT NULL,
  "pickupLat"           DOUBLE PRECISION NOT NULL,
  "pickupLng"           DOUBLE PRECISION NOT NULL,
  "pickupAddress"       TEXT NOT NULL,
  "dropLat"             DOUBLE PRECISION NOT NULL,
  "dropLng"             DOUBLE PRECISION NOT NULL,
  "dropAddress"         TEXT NOT NULL,
  "polyline"            TEXT,
  "distanceM"           INTEGER NOT NULL,
  "durationSec"         INTEGER NOT NULL,
  "quotedFare"          INTEGER NOT NULL,
  "surgeMultiplier"     DOUBLE PRECISION NOT NULL DEFAULT 1,
  "surgeAmount"         INTEGER NOT NULL DEFAULT 0,
  "surgeAcknowledgedAt" TIMESTAMPTZ,
  "finalFare"           INTEGER,
  "waitFee"             INTEGER NOT NULL DEFAULT 0,
  "paymentMethod"       TEXT NOT NULL DEFAULT 'CASH',
  "requestedAt"         TIMESTAMPTZ NOT NULL DEFAULT now(),
  "acceptedAt"          TIMESTAMPTZ,
  "arrivedAt"           TIMESTAMPTZ,
  "startedAt"           TIMESTAMPTZ,
  "completedAt"         TIMESTAMPTZ,
  "cancelledAt"         TIMESTAMPTZ,
  "cancelledBy"         TEXT
);
CREATE INDEX IF NOT EXISTS "Ride_rider_idx"  ON "Ride" ("riderId", "requestedAt");
CREATE INDEX IF NOT EXISTS "Ride_driver_idx" ON "Ride" ("driverId", "status");
CREATE INDEX IF NOT EXISTS "Ride_status_idx" ON "Ride" ("status", "vehicleType", "requestedAt");

-- Append-only audit trail. Never update or delete rows.
CREATE TABLE IF NOT EXISTS "RideEvent" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rideId"    TEXT NOT NULL REFERENCES "Ride"("id"),
  "type"      TEXT NOT NULL,
  "payload"   JSONB,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS "RideEvent_ride_idx" ON "RideEvent" ("rideId", "createdAt");

-- GPS breadcrumbs while a ride is active (dispute evidence).
CREATE TABLE IF NOT EXISTS "RideLocation" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rideId"    TEXT NOT NULL REFERENCES "Ride"("id"),
  "lat"       DOUBLE PRECISION NOT NULL,
  "lng"       DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS "RideLocation_ride_idx" ON "RideLocation" ("rideId", "createdAt");

CREATE TABLE IF NOT EXISTS "Rating" (
  "id"      TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "rideId"  TEXT NOT NULL UNIQUE REFERENCES "Ride"("id"),
  "score"   INTEGER NOT NULL CHECK ("score" BETWEEN 1 AND 5),
  "comment" TEXT
);
