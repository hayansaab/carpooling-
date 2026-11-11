import { Prisma, PrismaClient, ReportStatus } from '@prisma/client';
import { z } from 'zod';
import { notify } from './notifications.js';

// An admin taking down someone else's post must say why; the owner is told.
const reasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Give a reason of at least 5 characters so the owner knows why.')
    .max(500, 'Keep the reason under 500 characters.'),
});

// Returns the reason, or an error message for a 400.
export function removalReason(body: unknown): { reason: string } | { error: string } {
  const parsed = reasonSchema.safeParse(body ?? {});
  if (!parsed.success) return { error: parsed.error.errors[0]?.message ?? 'A reason is required' };
  return { reason: parsed.data.reason };
}

type ReportTarget = Pick<
  Prisma.ReportWhereInput,
  'reportedRideId' | 'reportedRequestId' | 'reportedListingId' | 'reportedItemId' | 'reportedPostId'
>;

// After an admin removes a post: tell its owner why, and close the open reports
// about it so the inbox doesn't keep asking for the same action.
export async function afterModeratorRemoval(
  prisma: PrismaClient,
  adminId: string,
  opts: { ownerId: string; what: string; reason: string; link: string; target: ReportTarget }
): Promise<void> {
  await prisma.report.updateMany({
    where: { ...opts.target, status: { in: [ReportStatus.PENDING, ReportStatus.REVIEWED] } },
    data: { status: ReportStatus.RESOLVED },
  });
  await notify(prisma, adminId, [
    {
      userId: opts.ownerId,
      type: 'CONTENT_REMOVED',
      message: `A moderator removed your ${opts.what}. Reason: ${opts.reason}`,
      link: opts.link,
    },
  ]);
}
