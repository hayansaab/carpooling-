-- The zone a member confirmed; null until they do, so the app asks.
ALTER TABLE "User" ADD COLUMN "timeZone" TEXT;

-- The zone a ride's departure time is in. Rides posted before this were all
-- entered as campus (Pacific) time.
ALTER TABLE "Ride" ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'America/Los_Angeles';
