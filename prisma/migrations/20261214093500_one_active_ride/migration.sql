-- One active ride per rider and per driver, enforced by Postgres (partial unique indexes).

-- CreateIndex
CREATE UNIQUE INDEX "Ride_one_active_per_rider" ON "Ride"("riderId") WHERE (status IN ('REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'));

-- CreateIndex
CREATE UNIQUE INDEX "Ride_one_active_per_driver" ON "Ride"("driverId") WHERE (status IN ('ACCEPTED', 'ARRIVED', 'STARTED'));

