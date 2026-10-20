/**
 * Resend Email Service for verification codes and ride, housing and marketplace notifications.
 * Uses the Resend REST API directly via fetch (no extra npm packages).
 *
 * Required env vars:
 *   RESEND_API_KEY   — your Resend API key (re_...)
 *   RESEND_FROM      — sender on a domain verified in Resend, e.g. "Quack <noreply@yourdomain.com>"
 *                      (Resend's default onboarding@resend.dev can only send to the Resend account owner)
 */

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const RESEND_FROM = process.env.RESEND_FROM || 'Quack <onboarding@resend.dev>';
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;

export class EmailSendError extends Error {}

export async function sendVerificationEmail(to: string, code: string): Promise<void> {
  await sendCodeEmail(to, code, 'Your Quack Verification Code', 'Here is your verification code:');
}

export async function sendPasswordResetEmail(to: string, code: string): Promise<void> {
  await sendCodeEmail(to, code, 'Reset your Quack password', 'Use this code to reset your password:');
}

async function sendCodeEmail(to: string, code: string, subject: string, intro: string): Promise<void> {
  await sendEmail(to, subject, {
    simulated: `code ${code}`,
    text: `${intro} ${code}\n\nThis code expires in 10 minutes.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #002855; margin-bottom: 8px;">Quack</h2>
        <p style="color: #555; font-size: 16px;">${intro}</p>
        <div style="background: #f4f4f5; border-radius: 8px; padding: 20px; text-align: center; margin: 24px 0;">
          <span style="font-size: 32px; letter-spacing: 6px; font-weight: bold; color: #002855;">${code}</span>
        </div>
        <p style="color: #777; font-size: 14px;">This code expires in 10 minutes. If you didn't request this, you can ignore this email.</p>
      </div>
      `,
  });
}

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function noticeHtml(heading: string, paragraphs: string[], linkUrl: string, linkLabel: string): string {
  return `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #002855; margin-bottom: 8px;">${heading}</h2>
        ${paragraphs.map((p) => `<p style="color: #555; font-size: 16px; white-space: pre-line;">${p}</p>`).join('\n        ')}
        <p style="margin-top: 24px;"><a href="${linkUrl}" style="background: #002855; color: #fff; padding: 10px 18px; border-radius: 6px; text-decoration: none;">${linkLabel}</a></p>
      </div>
      `;
}

export async function sendHousingInquiryEmail(
  to: string,
  p: { inquirerName: string; listingTitle: string; message: string; listingId: string }
): Promise<void> {
  const url = `${FRONTEND_URL}/housing/${p.listingId}`;
  await sendEmail(to, `${p.inquirerName} is interested in "${p.listingTitle}"`, {
    simulated: url,
    text: `${p.inquirerName} asked about "${p.listingTitle}":\n\n${p.message}\n\nAccept or decline: ${url}`,
    html: noticeHtml(
      'Quack Housing',
      [
        `<strong>${escapeHtml(p.inquirerName)}</strong> asked about <strong>${escapeHtml(p.listingTitle)}</strong>:`,
        `“${escapeHtml(p.message)}”`,
      ],
      url,
      'Review inquiry'
    ),
  });
}

export async function sendInquiryAcceptedEmail(
  to: string,
  p: { ownerName: string; listingTitle: string; listingId: string }
): Promise<void> {
  const url = `${FRONTEND_URL}/housing/${p.listingId}`;
  await sendEmail(to, `${p.ownerName} accepted your inquiry`, {
    simulated: url,
    text: `${p.ownerName} accepted your inquiry about "${p.listingTitle}". Their contact details and the address are now on the listing: ${url}`,
    html: noticeHtml(
      'Quack Housing',
      [
        `<strong>${escapeHtml(p.ownerName)}</strong> accepted your inquiry about <strong>${escapeHtml(p.listingTitle)}</strong>.`,
        'Their contact details and the address are now on the listing. Never send a deposit before you’ve seen the place.',
      ],
      url,
      'View listing'
    ),
  });
}

/** Why an inquiry was closed: the owner said no, filled the listing, or it was taken down. */
export type InquiryDeclineReason = 'declined' | 'filled' | 'removed';

export async function sendInquiryDeclinedEmail(
  to: string,
  p: { ownerName: string; listingTitle: string; listingId: string; reason: InquiryDeclineReason }
): Promise<void> {
  const url = `${FRONTEND_URL}/housing`;
  const subject =
    p.reason === 'declined'
      ? `${p.ownerName} declined your inquiry`
      : p.reason === 'filled'
        ? `"${p.listingTitle}" has been filled`
        : `"${p.listingTitle}" is no longer listed`;
  const plain = (title: string, owner: string) =>
    p.reason === 'declined'
      ? `${owner} declined your inquiry about ${title}.`
      : p.reason === 'filled'
        ? `${title} has been filled, so your inquiry was closed.`
        : `${title} was taken down, so your inquiry was closed.`;
  await sendEmail(to, subject, {
    simulated: `${FRONTEND_URL}/housing/${p.listingId}`,
    text: `${plain(`"${p.listingTitle}"`, p.ownerName)} There are other places to look: ${url}`,
    html: noticeHtml(
      'Quack Housing',
      [
        plain(`<strong>${escapeHtml(p.listingTitle)}</strong>`, `<strong>${escapeHtml(p.ownerName)}</strong>`),
        'There are other places to look on Quack Housing.',
      ],
      url,
      'Browse housing'
    ),
  });
}

function dollars(n: number): string {
  return n === 0 ? 'Free' : `$${n}`;
}

export async function sendMarketOfferEmail(
  to: string,
  p: { buyerName: string; itemTitle: string; message: string; offeredPrice: number | null; askingPrice: number; itemId: string }
): Promise<void> {
  const url = `${FRONTEND_URL}/marketplace/${p.itemId}`;
  const what =
    p.offeredPrice != null
      ? `offered ${dollars(p.offeredPrice)} for`
      : p.askingPrice === 0
        ? 'would like'
        : 'is interested in';
  await sendEmail(to, `${p.buyerName} ${what} "${p.itemTitle}"`, {
    simulated: url,
    text: `${p.buyerName} ${what} "${p.itemTitle}" (asking ${dollars(p.askingPrice)}):\n\n${p.message}\n\nAccept or decline: ${url}`,
    html: noticeHtml(
      'Quack Marketplace',
      [
        `<strong>${escapeHtml(p.buyerName)}</strong> ${what} <strong>${escapeHtml(p.itemTitle)}</strong> (asking ${dollars(p.askingPrice)}):`,
        `“${escapeHtml(p.message)}”`,
      ],
      url,
      'Review offer'
    ),
  });
}

export async function sendMarketOfferAcceptedEmail(
  to: string,
  p: { sellerName: string; itemTitle: string; itemId: string }
): Promise<void> {
  const url = `${FRONTEND_URL}/marketplace/${p.itemId}`;
  await sendEmail(to, `${p.sellerName} accepted your offer`, {
    simulated: url,
    text: `${p.sellerName} accepted your offer on "${p.itemTitle}". Their contact details are now on the item: ${url}`,
    html: noticeHtml(
      'Quack Marketplace',
      [
        `<strong>${escapeHtml(p.sellerName)}</strong> accepted your offer on <strong>${escapeHtml(p.itemTitle)}</strong>.`,
        'Their contact details are now on the item. Meet somewhere public on campus and look it over before you pay.',
      ],
      url,
      'View item'
    ),
  });
}

/** Why an offer was closed: the seller said no, sold the item, or it was taken down. */
export type OfferDeclineReason = 'declined' | 'sold' | 'removed';

export async function sendMarketOfferDeclinedEmail(
  to: string,
  p: { sellerName: string; itemTitle: string; itemId: string; reason: OfferDeclineReason }
): Promise<void> {
  const url = `${FRONTEND_URL}/marketplace`;
  const subject =
    p.reason === 'declined'
      ? `${p.sellerName} declined your offer`
      : p.reason === 'sold'
        ? `"${p.itemTitle}" is no longer available`
        : `"${p.itemTitle}" is no longer listed`;
  const plain = (title: string, seller: string) =>
    p.reason === 'declined'
      ? `${seller} declined your offer on ${title}.`
      : p.reason === 'sold'
        ? `${title} went to someone else, so your offer was closed.`
        : `${title} was taken down, so your offer was closed.`;
  await sendEmail(to, subject, {
    simulated: `${FRONTEND_URL}/marketplace/${p.itemId}`,
    text: `${plain(`"${p.itemTitle}"`, p.sellerName)} There’s more on the marketplace: ${url}`,
    html: noticeHtml(
      'Quack Marketplace',
      [
        plain(`<strong>${escapeHtml(p.itemTitle)}</strong>`, `<strong>${escapeHtml(p.sellerName)}</strong>`),
        'There’s more on Quack Marketplace.',
      ],
      url,
      'Browse marketplace'
    ),
  });
}

export async function sendMessageEmail(
  to: string,
  p: { senderName: string; subjectTitle: string; body: string; conversationId: string }
): Promise<void> {
  const url = `${FRONTEND_URL}/inbox/${p.conversationId}`;
  const preview = p.body.length > 500 ? `${p.body.slice(0, 500)}…` : p.body;
  await sendEmail(to, `New message from ${p.senderName}`, {
    simulated: url,
    text: `${p.senderName} sent you a message about "${p.subjectTitle}":\n\n${preview}\n\nReply: ${url}\n\nYou can turn these emails off on your profile.`,
    html: noticeHtml(
      'Quack Messages',
      [
        `<strong>${escapeHtml(p.senderName)}</strong> sent you a message about <strong>${escapeHtml(p.subjectTitle)}</strong>:`,
        `“${escapeHtml(preview)}”`,
        '<span style="font-size: 13px; color: #777;">You can turn these emails off on your profile.</span>',
      ],
      url,
      'Reply'
    ),
  });
}

// Mirrors an in-app ride notification; `link` is an app path like /rides/:id
export async function sendNotificationEmail(to: string, message: string, link: string): Promise<void> {
  const url = `${FRONTEND_URL}${link}`;
  await sendEmail(to, message, {
    simulated: url,
    text: `${message}\n\nOpen Quack: ${url}\n\nYou can turn these emails off on your profile.`,
    html: noticeHtml(
      'Quack Rides',
      [escapeHtml(message), '<span style="font-size: 13px; color: #777;">You can turn these emails off on your profile.</span>'],
      url,
      'Open Quack'
    ),
  });
}

async function sendEmail(
  to: string,
  subject: string,
  body: { text: string; html: string; simulated: string }
): Promise<void> {
  if (!RESEND_API_KEY) {
    if (IS_PRODUCTION) {
      console.error('[EMAIL] RESEND_API_KEY is not set; cannot send email in production');
      throw new EmailSendError('Email service is not configured');
    }
    // Local development: log instead of sending
    console.log(`[EMAIL SIMULATION] ${subject}: ${body.simulated} → ${to}`);
    return;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: RESEND_FROM,
      to: [to],
      subject,
      text: body.text,
      html: body.html,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error('[RESEND ERROR]', response.status, text);
    throw new EmailSendError(`Resend responded with ${response.status}`);
  }

  console.log(`[RESEND] "${subject}" sent`);
}
