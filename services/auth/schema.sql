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

-- ---- Added later: email verification, Google sign-in, one-time codes. Each block is safe to re-run. ----
-- Google-only accounts have no password.
ALTER TABLE "User" ALTER COLUMN "password" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "googleId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT;
-- Accounts that existed before this column are treated as verified (so nobody gets locked out on upgrade),
-- but every new account starts unverified.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_name = 'User' AND column_name = 'emailVerified'
  ) THEN
    ALTER TABLE "User" ADD COLUMN "emailVerified" BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE "User" ALTER COLUMN "emailVerified" SET DEFAULT false;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "User_googleId_key" ON "User" ("googleId") WHERE "googleId" IS NOT NULL;

-- One-time codes sent by email. Only a keyed hash of the code is stored, never the code itself.
CREATE TABLE IF NOT EXISTS "OtpCode" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "email"     TEXT NOT NULL,
  "purpose"   TEXT NOT NULL CHECK ("purpose" IN ('SIGNUP', 'LOGIN')),
  "codeHash"  TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "attempts"  INTEGER NOT NULL DEFAULT 0,
  "usedAt"    TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS "OtpCode_lookup_idx" ON "OtpCode" ("email", "purpose", "createdAt");
