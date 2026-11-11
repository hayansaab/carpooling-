-- Sections an admin has turned off for a member. Empty (the default) means
-- full access, so new members and newly added sections are open to everyone.
ALTER TABLE "User" ADD COLUMN "blockedFeatures" TEXT[] DEFAULT ARRAY[]::TEXT[];
