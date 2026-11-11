ALTER TABLE "User" ADD COLUMN "externalAccessAllowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "disabledAt" TIMESTAMP(3),
ADD COLUMN "disabledReason" TEXT;

CREATE TABLE "SiteFeature" (
  "key" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SiteFeature_pkey" PRIMARY KEY ("key")
);
