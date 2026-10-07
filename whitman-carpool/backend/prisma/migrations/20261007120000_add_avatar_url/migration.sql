-- Profile photos live in Vercel Blob; only the URL is stored here.
ALTER TABLE "User" ADD COLUMN "avatarUrl" TEXT;
