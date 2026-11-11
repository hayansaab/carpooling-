-- Moderators tell owners when they take something down
ALTER TYPE "NotificationType" ADD VALUE 'CONTENT_REMOVED';

-- Ride requests can be reported
ALTER TABLE "Report" ADD COLUMN "reportedRequestId" TEXT;
ALTER TABLE "Report" ADD CONSTRAINT "Report_reportedRequestId_fkey" FOREIGN KEY ("reportedRequestId") REFERENCES "RideRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
