-- CreateEnum
CREATE TYPE "HousingType" AS ENUM ('ROOM', 'SUBLET', 'ROOMMATE_WANTED');

-- CreateEnum
CREATE TYPE "HousingStatus" AS ENUM ('ACTIVE', 'FILLED', 'CANCELLED', 'REMOVED');

-- CreateEnum
CREATE TYPE "InquiryStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "reportedListingId" TEXT;

-- CreateTable
CREATE TABLE "HousingListing" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "type" "HousingType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "rentMonthly" INTEGER NOT NULL,
    "utilitiesIncluded" BOOLEAN NOT NULL DEFAULT false,
    "address" TEXT,
    "neighborhood" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "distanceMiles" DOUBLE PRECISION,
    "availableFrom" TIMESTAMP(3) NOT NULL,
    "availableTo" TIMESTAMP(3),
    "bedrooms" INTEGER,
    "bathrooms" DOUBLE PRECISION,
    "roomsAvailable" INTEGER NOT NULL DEFAULT 1,
    "furnished" BOOLEAN NOT NULL DEFAULT false,
    "petsAllowed" BOOLEAN NOT NULL DEFAULT false,
    "status" "HousingStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HousingListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HousingInquiry" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "inquirerId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "InquiryStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HousingInquiry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HousingListing_ownerId_idx" ON "HousingListing"("ownerId");

-- CreateIndex
CREATE INDEX "HousingListing_status_availableFrom_idx" ON "HousingListing"("status", "availableFrom");

-- CreateIndex
CREATE INDEX "HousingListing_type_idx" ON "HousingListing"("type");

-- CreateIndex
CREATE INDEX "HousingInquiry_inquirerId_idx" ON "HousingInquiry"("inquirerId");

-- CreateIndex
CREATE INDEX "HousingInquiry_status_idx" ON "HousingInquiry"("status");

-- CreateIndex
CREATE UNIQUE INDEX "HousingInquiry_listingId_inquirerId_key" ON "HousingInquiry"("listingId", "inquirerId");

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_reportedListingId_fkey" FOREIGN KEY ("reportedListingId") REFERENCES "HousingListing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HousingListing" ADD CONSTRAINT "HousingListing_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HousingInquiry" ADD CONSTRAINT "HousingInquiry_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "HousingListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HousingInquiry" ADD CONSTRAINT "HousingInquiry_inquirerId_fkey" FOREIGN KEY ("inquirerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

