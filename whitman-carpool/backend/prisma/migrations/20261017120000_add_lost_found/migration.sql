-- CreateEnum
CREATE TYPE "LostFoundKind" AS ENUM ('LOST', 'FOUND');

-- CreateEnum
CREATE TYPE "LostFoundCategory" AS ENUM ('KEYS', 'WALLET_ID', 'PHONE', 'ELECTRONICS', 'BAGS', 'CLOTHING', 'BOTTLES', 'JEWELRY', 'BOOKS', 'OTHER');

-- CreateEnum
CREATE TYPE "LostFoundStatus" AS ENUM ('ACTIVE', 'RESOLVED', 'CANCELLED', 'REMOVED');

-- AlterEnum
ALTER TYPE "ConversationSubject" ADD VALUE 'LOST_FOUND';

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "reportedPostId" TEXT;

-- CreateTable
CREATE TABLE "LostFoundPost" (
    "id" TEXT NOT NULL,
    "posterId" TEXT NOT NULL,
    "kind" "LostFoundKind" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "LostFoundCategory" NOT NULL,
    "location" TEXT,
    "happenedOn" TIMESTAMP(3) NOT NULL,
    "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "LostFoundStatus" NOT NULL DEFAULT 'ACTIVE',
    "resolvedAt" TIMESTAMP(3),
    "renewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LostFoundPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LostFoundPost_posterId_idx" ON "LostFoundPost"("posterId");

-- CreateIndex
CREATE INDEX "LostFoundPost_status_renewedAt_idx" ON "LostFoundPost"("status", "renewedAt");

-- CreateIndex
CREATE INDEX "LostFoundPost_kind_category_idx" ON "LostFoundPost"("kind", "category");

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_reportedPostId_fkey" FOREIGN KEY ("reportedPostId") REFERENCES "LostFoundPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LostFoundPost" ADD CONSTRAINT "LostFoundPost_posterId_fkey" FOREIGN KEY ("posterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

