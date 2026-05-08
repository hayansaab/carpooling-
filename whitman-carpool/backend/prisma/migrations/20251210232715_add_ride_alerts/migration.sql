-- CreateTable
CREATE TABLE "RideAlert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "destination" TEXT,
    "origin" TEXT,
    "dateFrom" TIMESTAMP(3),
    "dateTo" TIMESTAMP(3),
    "notificationText" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RideAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RideAlertNotification" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RideAlertNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RideAlert_userId_idx" ON "RideAlert"("userId");

-- CreateIndex
CREATE INDEX "RideAlert_isActive_idx" ON "RideAlert"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "RideAlertNotification_alertId_rideId_key" ON "RideAlertNotification"("alertId", "rideId");

-- AddForeignKey
ALTER TABLE "RideAlert" ADD CONSTRAINT "RideAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideAlertNotification" ADD CONSTRAINT "RideAlertNotification_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "RideAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideAlertNotification" ADD CONSTRAINT "RideAlertNotification_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE;
