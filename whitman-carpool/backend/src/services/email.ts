/**
 * Resend Email Service for sending verification codes.
 * Uses the Resend REST API directly via fetch (no extra npm packages).
 *
 * Required env vars:
 *   RESEND_API_KEY   — your Resend API key (re_...)
 *   RESEND_FROM      — sender on a domain verified in Resend, e.g. "Whitman Carpool <noreply@yourdomain.com>"
 *                      (Resend's default onboarding@resend.dev can only send to the Resend account owner)
 */

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const RESEND_FROM = process.env.RESEND_FROM || 'Whitman Carpool <onboarding@resend.dev>';
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;

export class EmailSendError extends Error {}

export async function sendVerificationEmail(to: string, code: string): Promise<void> {
  await sendCodeEmail(to, code, 'Your Whitman Carpool Verification Code', 'Here is your verification code:');
}

export async function sendPasswordResetEmail(to: string, code: string): Promise<void> {
  await sendCodeEmail(to, code, 'Reset your Whitman Carpool password', 'Use this code to reset your password:');
}

async function sendCodeEmail(to: string, code: string, subject: string, intro: string): Promise<void> {
  if (!RESEND_API_KEY) {
    if (IS_PRODUCTION) {
      console.error('[EMAIL] RESEND_API_KEY is not set; cannot send email in production');
      throw new EmailSendError('Email service is not configured');
    }
    // Local development: log the code instead of sending
    console.log(`[EMAIL SIMULATION] ${subject}: code ${code} → ${to}`);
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
      text: `${intro} ${code}\n\nThis code expires in 10 minutes.`,
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #002855; margin-bottom: 8px;">Whitman Carpool</h2>
        <p style="color: #555; font-size: 16px;">${intro}</p>
        <div style="background: #f4f4f5; border-radius: 8px; padding: 20px; text-align: center; margin: 24px 0;">
          <span style="font-size: 32px; letter-spacing: 6px; font-weight: bold; color: #002855;">${code}</span>
        </div>
        <p style="color: #777; font-size: 14px;">This code expires in 10 minutes. If you didn't request this, you can ignore this email.</p>
      </div>
      `,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    console.error('[RESEND ERROR]', response.status, body);
    throw new EmailSendError(`Resend responded with ${response.status}`);
  }

  console.log(`[RESEND] "${subject}" sent to ${to}`);
}
