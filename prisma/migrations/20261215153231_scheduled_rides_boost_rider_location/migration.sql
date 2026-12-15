-- Scheduled rides (new SCHEDULED status + scheduledFor), fare boost (boostAmount, paise)
-- and the rider's live location while waiting for pickup. All additive: old rows keep working.

-- AlterEnum
ALTER TYPE "RideStatus" ADD VALUE 'SCHEDULED';

-- AlterTable
ALTER TABLE "Ride" ADD COLUMN     "boostAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "riderLat" DOUBLE PRECISION,
ADD COLUMN     "riderLng" DOUBLE PRECISION,
ADD COLUMN     "riderLocationAt" TIMESTAMP(3),
ADD COLUMN     "scheduledFor" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Ride_status_scheduledFor_idx" ON "Ride"("status", "scheduledFor");
