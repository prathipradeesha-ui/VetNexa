import { formatAppointment, toWhatsAppNumber } from '@vetnexa/shared';
import { env } from '../../config/env';
import type { PrismaClient, WhatsAppStatus } from '../../generated/prisma/client';
import { Prisma } from '../../generated/prisma/client';
import { logger } from '../../lib/logger';
import { WhatsAppError, type WhatsAppClient } from '../../lib/whatsapp';

/**
 * WhatsApp messages to pet owners about their consultations.
 *
 * Every message is first written to the WhatsAppMessage table ("the outbox") and then sent in
 * the background by `processDue`. That way:
 *  - a slow or failing WhatsApp service never delays or breaks a booking;
 *  - problems that may pass (rate limits, a busy service) are tried again a few times;
 *  - problems that will not pass (an invalid number, a template that is not approved) are
 *    marked FAILED with the reason, straight away;
 *  - a status only becomes DELIVERED or READ when WhatsApp reports it (see `applyStatus`).
 * Messages go only to owners who switched WhatsApp messages on and have a valid mobile number.
 */

export type WhatsAppKind = 'CONFIRMED' | 'RESCHEDULED' | 'CANCELLED' | 'REMINDER';

export interface WhatsAppSettings {
  language: string;
  templates: Record<WhatsAppKind, string>;
  reminderHoursBefore: number;
}

const defaultSettings = (): WhatsAppSettings => ({
  language: env.WHATSAPP_TEMPLATE_LANGUAGE,
  templates: {
    CONFIRMED: env.WHATSAPP_TEMPLATE_CONFIRMED,
    RESCHEDULED: env.WHATSAPP_TEMPLATE_RESCHEDULED,
    CANCELLED: env.WHATSAPP_TEMPLATE_CANCELLED,
    REMINDER: env.WHATSAPP_TEMPLATE_REMINDER,
  },
  reminderHoursBefore: env.WHATSAPP_REMINDER_HOURS_BEFORE,
});

/** Tries before a message that keeps hitting temporary problems is marked FAILED. */
export const MAX_ATTEMPTS = 5;
/** Wait before the 2nd, 3rd, 4th and 5th try, in minutes. */
const RETRY_MINUTES = [1, 5, 15, 60];
/** A message still "being sent" after this long was interrupted (for example by a restart). */
const INTERRUPTED_AFTER_MS = 5 * 60 * 1000;

const modeLabel = (type: string) => (type === 'VIDEO' ? 'video consultation' : 'visit in person');

/** WhatsApp refuses empty values, so every value has a fallback. */
const value = (text: string | null | undefined, fallback: string) =>
  text && text.trim() ? text.trim().slice(0, 120) : fallback;

/**
 * The values for each template, in the order of {{1}}, {{2}}... The template texts that go
 * with them are listed in docs/whatsapp-notifications.md and must be approved by Meta.
 */
export function templateParams(
  kind: WhatsAppKind,
  c: {
    type: string;
    scheduledAt: Date;
    pet: { name: string };
    owner: { firstName: string };
    vet: { firstName: string; lastName: string } | null;
  },
  cancelledByVet = false,
): string[] {
  const owner = value(c.owner.firstName, 'there');
  const pet = value(c.pet.name, 'your pet');
  const vet = c.vet ? `Dr ${c.vet.firstName} ${c.vet.lastName}` : 'your veterinarian';
  const when = formatAppointment(c.scheduledAt.toISOString());
  const mode = modeLabel(c.type);
  switch (kind) {
    case 'CONFIRMED':
      return [owner, pet, mode, vet, when];
    case 'RESCHEDULED':
      return [owner, pet, vet, when, mode];
    case 'CANCELLED':
      return [owner, pet, vet, when, cancelledByVet ? 'the veterinarian' : 'you'];
    case 'REMINDER':
      return [owner, pet, mode, vet, when];
  }
}

const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** How far along a message is; a late report never moves it backwards. */
const progress: Partial<Record<WhatsAppStatus, number>> = {
  QUEUED: 0,
  SENDING: 0,
  SENT: 1,
  DELIVERED: 2,
  READ: 3,
};

/** One status report from WhatsApp's webhook (statuses[] in the payload). */
export interface WhatsAppStatusReport {
  id: string;
  status: string;
  timestamp?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}

export function whatsAppOutbox(
  prisma: PrismaClient,
  client: WhatsAppClient,
  settings: WhatsAppSettings = defaultSettings(),
) {
  /** Writes one message to the outbox. A second copy of the same message is ignored. */
  async function enqueue(
    consultationId: string,
    kind: WhatsAppKind,
    options: { cancelledByVet?: boolean } = {},
  ) {
    const c = await prisma.consultation.findUnique({
      where: { id: consultationId },
      include: {
        pet: { select: { name: true } },
        owner: {
          select: {
            id: true,
            firstName: true,
            phone: true,
            status: true,
            whatsappNotifications: true,
          },
        },
        vet: { select: { firstName: true, lastName: true } },
      },
    });
    // Only owners who switched WhatsApp messages on get anything at all.
    if (!c || !c.owner.whatsappNotifications) return null;

    const phone = toWhatsAppNumber(c.owner.phone);
    let skipped: string | null = null;
    if (!client.configured) skipped = 'WhatsApp messages are not set up on this server.';
    else if (c.owner.status !== 'ACTIVE') skipped = 'The owner’s account is not active.';
    else if (!phone) skipped = 'There is no valid Sri Lankan mobile number on the owner’s account.';

    try {
      return await prisma.whatsAppMessage.create({
        data: {
          consultationId: c.id,
          userId: c.owner.id,
          kind,
          scheduledFor: c.scheduledAt,
          toPhone: phone ?? '',
          templateName: settings.templates[kind],
          params: templateParams(kind, c, options.cancelledByVet),
          status: skipped ? 'SKIPPED' : 'QUEUED',
          errorCode: skipped ? 'NOT_SENT' : null,
          errorMessage: skipped,
        },
      });
    } catch (error) {
      if (isDuplicate(error)) return null; // this message was already written
      throw error;
    }
  }

  /** A reminder is only still right if the appointment is confirmed, unchanged and ahead. */
  async function reminderStillValid(consultationId: string, scheduledFor: Date, now: Date) {
    const c = await prisma.consultation.findUnique({
      where: { id: consultationId },
      select: { status: true, scheduledAt: true },
    });
    return (
      !!c &&
      c.status === 'CONFIRMED' &&
      c.scheduledAt.getTime() === scheduledFor.getTime() &&
      scheduledFor > now
    );
  }

  /** Sends the messages that are due. Returns how each one ended. */
  async function processDue(now = new Date(), limit = 20) {
    const result = { sent: 0, retrying: 0, failed: 0, skipped: 0 };
    const due = await prisma.whatsAppMessage.findMany({
      where: { status: 'QUEUED', nextAttemptAt: { lte: now } },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    for (const message of due) {
      // Claim it first, so two runs can never send the same message twice.
      const claimed = await prisma.whatsAppMessage.updateMany({
        where: { id: message.id, status: 'QUEUED' },
        data: { status: 'SENDING', attempts: { increment: 1 } },
      });
      if (claimed.count === 0) continue;
      const attempts = message.attempts + 1;

      if (
        message.kind === 'REMINDER' &&
        !(await reminderStillValid(message.consultationId, message.scheduledFor, now))
      ) {
        await prisma.whatsAppMessage.update({
          where: { id: message.id },
          data: {
            status: 'SKIPPED',
            errorCode: 'NOT_SENT',
            errorMessage: 'The appointment changed or has passed, so the reminder was not sent.',
          },
        });
        result.skipped += 1;
        continue;
      }

      try {
        const { messageId } = await client.sendTemplate({
          to: message.toPhone,
          template: message.templateName,
          language: settings.language,
          params: message.params as string[],
        });
        await prisma.whatsAppMessage.update({
          where: { id: message.id },
          data: {
            status: 'SENT',
            providerMessageId: messageId,
            sentAt: now,
            errorCode: null,
            errorMessage: null,
          },
        });
        result.sent += 1;
      } catch (error) {
        const problem =
          error instanceof WhatsAppError
            ? error
            : new WhatsAppError('The message could not be sent', 'UNKNOWN', true);
        const again = problem.retryable && attempts < MAX_ATTEMPTS;
        await prisma.whatsAppMessage.update({
          where: { id: message.id },
          data: again
            ? {
                status: 'QUEUED',
                nextAttemptAt: new Date(now.getTime() + RETRY_MINUTES[attempts - 1]! * 60_000),
                errorCode: problem.code,
                errorMessage: `Will try again: ${problem.message}`.slice(0, 300),
              }
            : {
                status: 'FAILED',
                errorCode: problem.code,
                errorMessage: problem.message.slice(0, 300),
              },
        });
        if (again) result.retrying += 1;
        else result.failed += 1;
        logger.warn(
          { messageId: message.id, code: problem.code, retrying: again },
          'WhatsApp message not sent',
        );
      }
    }
    return result;
  }

  /** Queues the reminder for confirmed appointments that start within the reminder window. */
  async function queueReminders(now = new Date()) {
    const until = new Date(now.getTime() + settings.reminderHoursBefore * 60 * 60 * 1000);
    const upcoming = await prisma.consultation.findMany({
      where: {
        status: 'CONFIRMED',
        scheduledAt: { gt: now, lte: until },
        owner: { whatsappNotifications: true },
      },
      select: {
        id: true,
        scheduledAt: true,
        whatsAppMessages: { where: { kind: 'REMINDER' }, select: { scheduledFor: true } },
      },
    });
    let queued = 0;
    for (const c of upcoming) {
      const done = c.whatsAppMessages.some(
        (m) => m.scheduledFor.getTime() === c.scheduledAt.getTime(),
      );
      if (!done && (await enqueue(c.id, 'REMINDER'))) queued += 1;
    }
    return queued;
  }

  /**
   * Messages left "being sent" by a restart are marked FAILED rather than sent again: WhatsApp
   * may already have delivered them, and a duplicate message is worse than a clear failure.
   */
  async function recoverInterrupted(now = new Date()) {
    const stuck = await prisma.whatsAppMessage.updateMany({
      where: {
        status: 'SENDING',
        updatedAt: { lt: new Date(now.getTime() - INTERRUPTED_AFTER_MS) },
      },
      data: {
        status: 'FAILED',
        errorCode: 'INTERRUPTED',
        errorMessage:
          'The server stopped while sending this message. It was not sent again, to avoid a duplicate.',
      },
    });
    return stuck.count;
  }

  /** Applies one delivery report from WhatsApp. Returns false for messages VetNexa never sent. */
  async function applyStatus(report: WhatsAppStatusReport) {
    const message = await prisma.whatsAppMessage.findUnique({
      where: { providerMessageId: report.id },
    });
    if (!message) return false;
    const seconds = Number(report.timestamp);
    const at = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date();

    if (report.status === 'failed') {
      if (message.status === 'DELIVERED' || message.status === 'READ') return true;
      const problem = report.errors?.[0];
      await prisma.whatsAppMessage.update({
        where: { id: message.id },
        data: {
          status: 'FAILED',
          errorCode: String(problem?.code ?? 'FAILED').slice(0, 40),
          errorMessage: (
            problem?.error_data?.details ??
            problem?.message ??
            problem?.title ??
            'WhatsApp could not deliver the message.'
          ).slice(0, 300),
        },
      });
      return true;
    }

    const next = ({ sent: 'SENT', delivered: 'DELIVERED', read: 'READ' } as const)[
      report.status as 'sent' | 'delivered' | 'read'
    ];
    const current = progress[message.status];
    if (!next || current === undefined || progress[next]! <= current) return true;
    await prisma.whatsAppMessage.update({
      where: { id: message.id },
      data: {
        status: next,
        ...(next !== 'SENT' && { deliveredAt: message.deliveredAt ?? at }),
        ...(next === 'READ' && { readAt: at }),
      },
    });
    return true;
  }

  return { enqueue, processDue, queueReminders, recoverInterrupted, applyStatus };
}

export type WhatsAppOutbox = ReturnType<typeof whatsAppOutbox>;

/**
 * Sends due messages and queues reminders every 30 seconds. Does nothing when WhatsApp is not
 * set up, so the rest of VetNexa runs exactly as before.
 */
export function scheduleWhatsApp(client: WhatsAppClient, outbox: WhatsAppOutbox) {
  if (!client.configured) {
    logger.info('WhatsApp messages are off');
    return () => {};
  }
  logger.info('WhatsApp messages are on');
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await outbox.recoverInterrupted();
      await outbox.queueReminders();
      const result = await outbox.processDue();
      if (result.sent || result.failed || result.retrying) {
        logger.info(result, 'WhatsApp messages processed');
      }
    } catch (error) {
      logger.error({ err: error }, 'WhatsApp sending failed');
    } finally {
      running = false;
    }
  };
  const first = setTimeout(() => void run(), 5_000);
  const every = setInterval(() => void run(), 30_000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
