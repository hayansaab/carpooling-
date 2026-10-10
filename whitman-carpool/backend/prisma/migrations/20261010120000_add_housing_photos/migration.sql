-- AlterTable
ALTER TABLE "HousingListing" ADD COLUMN     "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];
