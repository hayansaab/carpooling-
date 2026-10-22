import { NotificationType, PrismaClient } from '@prisma/client';
import { sendNotificationEmail } from './email.js';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  message: string;
  link: string; // App path, e.g. /rides/:id
}

// Short ride summary for notification text, e.g. "Walla Walla → Seattle, Nov 26"
export function rideLabel(ride: { origin: string; destination: string; departureDate: Date }): string {
  const date = ride.departureDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${ride.origin} → ${ride.destination}, ${date}`;
}

// Records in-app notifications and emails recipients who opted in. Call after the
// change has committed. Awaited so the function isn't frozen mid-send, but it never
// throws: a failed notification must not fail the action that caused it.
// Pass `email: false` when the caller sends its own, richer email.
export async function notify(
  prisma: PrismaClient,
  actorId: string,
  items: NotificationInput[],
  { email = true }: { email?: boolean } = {}
): Promise<void> {
  const seen = new Set<string>();
  const list = items.filter((n) => {
    const key = `${n.userId}:${n.type}`;
    if (n.userId === actorId || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (list.length === 0) return;

  try {
    await prisma.notification.createMany({ data: list });
  } catch (error) {
    console.error('Create notifications error:', error);
    return;
  }
  if (!email) return;

  try {
    const recipients = await prisma.user.findMany({
      where: { id: { in: list.map((n) => n.userId) }, emailNotifications: true },
      select: { id: true, email: true },
    });
    const emails = new Map(recipients.map((u) => [u.id, u.email]));
    await Promise.all(
      list
        .filter((n) => emails.has(n.userId))
        .map((n) =>
          sendNotificationEmail(emails.get(n.userId)!, n.message, n.link).catch((emailError) =>
            console.error('Notification email error:', emailError)
          )
        )
    );
  } catch (error) {
    console.error('Notification email lookup error:', error);
  }
}
