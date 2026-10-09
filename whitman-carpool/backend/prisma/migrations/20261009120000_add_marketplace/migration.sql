-- CreateEnum
CREATE TYPE "MarketCategory" AS ENUM ('TEXTBOOKS', 'FURNITURE', 'ELECTRONICS', 'BIKES', 'CLOTHING', 'KITCHEN', 'DORM', 'SPORTS_OUTDOORS', 'TICKETS', 'OTHER');

-- CreateEnum
CREATE TYPE "ItemCondition" AS ENUM ('NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'FOR_PARTS');

-- CreateEnum
CREATE TYPE "MarketItemStatus" AS ENUM ('ACTIVE', 'RESERVED', 'SOLD', 'CANCELLED', 'REMOVED');

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "reportedItemId" TEXT;

-- CreateTable
CREATE TABLE "MarketItem" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "MarketCategory" NOT NULL,
    "condition" "ItemCondition" NOT NULL,
    "price" INTEGER NOT NULL,
    "negotiable" BOOLEAN NOT NULL DEFAULT false,
    "courseCode" TEXT,
    "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pickupArea" TEXT,
    "canDeliver" BOOLEAN NOT NULL DEFAULT false,
    "status" "MarketItemStatus" NOT NULL DEFAULT 'ACTIVE',
    "soldAt" TIMESTAMP(3),
    "renewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOffer" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "offeredPrice" INTEGER,
    "status" "InquiryStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketOffer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketItem_sellerId_idx" ON "MarketItem"("sellerId");

-- CreateIndex
CREATE INDEX "MarketItem_status_renewedAt_idx" ON "MarketItem"("status", "renewedAt");

-- CreateIndex
CREATE INDEX "MarketItem_category_idx" ON "MarketItem"("category");

-- CreateIndex
CREATE INDEX "MarketOffer_buyerId_idx" ON "MarketOffer"("buyerId");

-- CreateIndex
CREATE INDEX "MarketOffer_status_idx" ON "MarketOffer"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOffer_itemId_buyerId_key" ON "MarketOffer"("itemId", "buyerId");

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_reportedItemId_fkey" FOREIGN KEY ("reportedItemId") REFERENCES "MarketItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketItem" ADD CONSTRAINT "MarketItem_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MarketItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

