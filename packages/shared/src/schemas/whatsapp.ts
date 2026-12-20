/**
 * WhatsApp messages to pet owners about their consultations. The API sends them through the
 * WhatsApp Business Platform (Cloud API); these helpers are shared so the web app shows the
 * same words.
 */

export const WHATSAPP_MESSAGE_KINDS = [
  'CONFIRMED',
  'RESCHEDULED',
  'CANCELLED',
  'REMINDER',
] as const;
export type WhatsAppMessageKind = (typeof WHATSAPP_MESSAGE_KINDS)[number];

/**
 * QUEUED waiting to be sent (or to be tried again), SENDING being sent now, SENT accepted by
 * WhatsApp but not yet confirmed as delivered, DELIVERED and READ reported by WhatsApp, FAILED
 * not delivered, SKIPPED never sent (for example WhatsApp is not set up, or no mobile number).
 */
export const WHATSAPP_STATUSES = [
  'QUEUED',
  'SENDING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'SKIPPED',
] as const;
export type WhatsAppStatus = (typeof WHATSAPP_STATUSES)[number];

export const WHATSAPP_KIND_LABELS: Record<WhatsAppMessageKind, string> = {
  CONFIRMED: 'Confirmation',
  RESCHEDULED: 'New date and time',
  CANCELLED: 'Cancellation',
  REMINDER: 'Reminder',
};

/** Plain words for each status. "Sent" never claims the message reached the phone. */
export const WHATSAPP_STATUS_LABELS: Record<WhatsAppStatus, string> = {
  QUEUED: 'Waiting to be sent',
  SENDING: 'Being sent',
  SENT: 'Sent to WhatsApp, delivery not confirmed yet',
  DELIVERED: 'Delivered',
  READ: 'Read',
  FAILED: 'Not delivered',
  SKIPPED: 'Not sent',
};

/**
 * Turns a Sri Lankan mobile number as VetNexa stores it (0771234567 or +94771234567) into the
 * international form WhatsApp expects, without the plus sign (94771234567). Anything else
 * gives null, so a message is never sent to a guessed number.
 */
export function toWhatsAppNumber(phone: string | null | undefined): string | null {
  const compact = (phone ?? '').replace(/[\s-]/g, '');
  const match = /^(?:\+94|0)(7\d{8})$/.exec(compact);
  return match ? `94${match[1]}` : null;
}
