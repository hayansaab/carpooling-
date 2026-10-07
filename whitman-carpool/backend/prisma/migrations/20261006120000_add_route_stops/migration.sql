-- AlterTable
ALTER TABLE "Ride" ADD COLUMN     "destinationLat" DOUBLE PRECISION,
ADD COLUMN     "destinationLng" DOUBLE PRECISION,
ADD COLUMN     "minContribution" DOUBLE PRECISION,
ADD COLUMN     "originLat" DOUBLE PRECISION,
ADD COLUMN     "originLng" DOUBLE PRECISION,
ADD COLUMN     "routeGeometry" JSONB;

-- AlterTable
ALTER TABLE "RideParticipant" ADD COLUMN     "dropoffStopId" TEXT,
ADD COLUMN     "pickupStopId" TEXT,
ADD COLUMN     "quotedPrice" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "RideStop" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "milesFromOrigin" DOUBLE PRECISION NOT NULL,
    "priceFromOrigin" DOUBLE PRECISION,

    CONSTRAINT "RideStop_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RideStop_rideId_idx" ON "RideStop"("rideId");

-- AddForeignKey
ALTER TABLE "RideStop" ADD CONSTRAINT "RideStop_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideParticipant" ADD CONSTRAINT "RideParticipant_pickupStopId_fkey" FOREIGN KEY ("pickupStopId") REFERENCES "RideStop"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideParticipant" ADD CONSTRAINT "RideParticipant_dropoffStopId_fkey" FOREIGN KEY ("dropoffStopId") REFERENCES "RideStop"("id") ON DELETE SET NULL ON UPDATE CASCADE;

