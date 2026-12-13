-- Auth service database (authdb). Safe to run many times: every statement is IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS "User" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "name"      TEXT NOT NULL,
  "email"     TEXT NOT NULL UNIQUE,
  "password"  TEXT NOT NULL,
  "phone"     TEXT,
  "role"      TEXT NOT NULL DEFAULT 'RIDER' CHECK ("role" IN ('RIDER', 'DRIVER', 'ADMIN')),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "DriverProfile" (
  "id"          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId"      TEXT NOT NULL UNIQUE REFERENCES "User"("id"),
  "status"      TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED')),
  "vehicleType" TEXT NOT NULL CHECK ("vehicleType" IN ('BIKE', 'AUTO', 'CAR')),
  "vehicleNo"   TEXT NOT NULL,
  "vehicleName" TEXT NOT NULL
);
