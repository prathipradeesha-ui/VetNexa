import type { PrismaClient } from '../../generated/prisma/client';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';
import type { Mailer } from '../../lib/mailer';
import { recordsService } from '../records/records.service';
import {
  careReminderEmail,
  consultationCancelledEmail,
  consultationCompletedEmail,
  consultationConfirmedEmail,
  consultationRequestedEmail,
  consultationRescheduledEmail,
  type ConsultationMailInfo,
} from './emails';
import type { WhatsAppKind, WhatsAppOutbox } from './whatsapp';

/** What the notifier needs to know about a consultation. */
export interface ConsultationForMail {
  id: string;
  type: string;
  status: string;
  scheduledAt: Date;
  reason: string;
  meetingUrl: string | null;
  vetNotes: string | null;
  ownerId: string;
  vetId: string | null;
  pet: { name: string };
  owner: { firstName: string; lastName: string };
  vet: { firstName: string; lastName: string } | null;
}

/**
 * Emails about consultations, and WhatsApp messages to the pet owner. Each email goes only to an
 * active account that has not turned emails off; WhatsApp messages only to owners who switched
 * them on (see whatsapp.ts). Sending happens in the background: a slow or failing mail server or
 * WhatsApp service never delays or breaks the booking itself.
 */
export function consultationNotifier(
  prisma: PrismaClient,
  mailer: Mailer,
  whatsapp?: WhatsAppOutbox,
) {
  async function recipient(userId: string | null) {
    if (!userId) return null;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true, status: true, emailNotifications: true },
    });
    return user && user.status === 'ACTIVE' && user.emailNotifications ? user : null;
  }

  const info = (c: ConsultationForMail): ConsultationMailInfo => ({
    id: c.id,
    mode: c.type,
    scheduledAt: c.scheduledAt,
    reason: c.reason,
    petName: c.pet.name,
    ownerName: c.owner.firstName,
    vetName: c.vet?.lastName ?? 'your vet',
    meetingUrl: c.meetingUrl,
    cancelReason: c.vetNotes?.replace(/^Cancelled by [^:]+: /, '') ?? null,
  });

  /** Runs in the background; errors are logged, never thrown. */
  const later = (task: () => Promise<void>) => {
    const done = task().catch((error: unknown) =>
      logger.error({ err: error }, 'Consultation email could not be prepared'),
    );
    pending.add(done);
    void done.finally(() => pending.delete(done));
  };
  const pending = new Set<Promise<void>>();

  /** Writes the WhatsApp message to the outbox, then tries to send it straight away. */
  const toWhatsApp = (c: ConsultationForMail, kind: WhatsAppKind, cancelledByVet?: boolean) => {
    if (!whatsapp) return;
    later(async () => {
      const message = await whatsapp.enqueue(c.id, kind, { cancelledByVet });
      if (message?.status === 'QUEUED') await whatsapp.processDue();
    });
  };

  return {
    requested(c: ConsultationForMail) {
      later(async () => {
        const vet = await recipient(c.vetId);
        if (vet) await mailer.send(consultationRequestedEmail(vet.email, info(c)));
      });
    },
    confirmed(c: ConsultationForMail) {
      later(async () => {
        const owner = await recipient(c.ownerId);
        if (owner) await mailer.send(consultationConfirmedEmail(owner.email, info(c)));
      });
      toWhatsApp(c, 'CONFIRMED');
    },
    /** The vet moved the appointment: the owner gets the new date and time. */
    rescheduled(c: ConsultationForMail, previousAt: Date) {
      later(async () => {
        const owner = await recipient(c.ownerId);
        if (owner) {
          await mailer.send(consultationRescheduledEmail(owner.email, info(c), previousAt));
        }
      });
      toWhatsApp(c, 'RESCHEDULED');
    },
    /** Tells the other person: the owner if the vet cancelled, the vet if the owner did. */
    cancelled(c: ConsultationForMail, cancelledByVet: boolean) {
      later(async () => {
        const other = await recipient(cancelledByVet ? c.ownerId : c.vetId);
        if (!other) return;
        const by = cancelledByVet ? `Dr ${c.vet?.lastName ?? 'the vet'}` : c.owner.firstName;
        const greeting = cancelledByVet ? other.firstName : `Dr ${c.vet?.lastName ?? ''}`.trim();
        await mailer.send(consultationCancelledEmail(other.email, greeting, by, info(c)));
      });
      // The owner always hears on WhatsApp, also as a confirmation when they cancelled.
      toWhatsApp(c, 'CANCELLED', cancelledByVet);
    },
    completed(c: ConsultationForMail) {
      later(async () => {
        const owner = await recipient(c.ownerId);
        if (owner) await mailer.send(consultationCompletedEmail(owner.email, info(c)));
      });
    },
    /** For tests: resolves when every email started so far has been handled. */
    async settled() {
      await Promise.all([...pending]);
    },
  };
}

export type ConsultationNotifier = ReturnType<typeof consultationNotifier>;

/**
 * Care reminder emails: one email per person listing what is due within REMINDER_DAYS_AHEAD
 * days (or already overdue), for owners and rescuers who have not turned emails off. Each due
 * date of each record is emailed only once, recorded in ReminderEmail. Returns how many emails
 * were sent.
 */
export async function sendCareReminders(prisma: PrismaClient, mailer: Mailer, today = new Date()) {
  const records = recordsService(prisma);
  const people = await prisma.user.findMany({
    where: {
      role: { in: ['OWNER', 'RESCUER'] },
      status: 'ACTIVE',
      emailNotifications: true,
      pets: { some: { healthRecords: { some: { nextDueDate: { not: null } } } } },
    },
    select: { id: true, email: true, firstName: true },
  });

  let sent = 0;
  for (const person of people) {
    const due = (await records.reminders(person.id, today)).filter(
      (item) => item.daysUntilDue <= env.REMINDER_DAYS_AHEAD,
    );
    if (due.length === 0) continue;
    const already = await prisma.reminderEmail.findMany({
      where: { recordId: { in: due.map((item) => item.recordId) } },
      select: { recordId: true, dueDate: true },
    });
    const sentKeys = new Set(
      already.map((row) => `${row.recordId}|${row.dueDate.toISOString().slice(0, 10)}`),
    );
    const fresh = due.filter((item) => !sentKeys.has(`${item.recordId}|${item.dueDate}`));
    if (fresh.length === 0) continue;

    await mailer.send(
      careReminderEmail(
        person.email,
        person.firstName,
        fresh.map((item) => ({
          petName: item.pet.name,
          title: item.title,
          dueDate: item.dueDate,
          daysUntilDue: item.daysUntilDue,
        })),
      ),
    );
    await prisma.reminderEmail.createMany({
      data: fresh.map((item) => ({
        userId: person.id,
        recordId: item.recordId,
        dueDate: new Date(item.dueDate),
      })),
      skipDuplicates: true,
    });
    sent += 1;
  }
  return sent;
}

/** Checks for due reminders shortly after start-up and then every six hours. */
export function scheduleCareReminders(prisma: PrismaClient, mailer: Mailer) {
  if (!env.REMINDER_EMAILS || mailer.mode === 'off') {
    logger.info('Care reminder emails are off');
    return () => {};
  }
  const run = () =>
    sendCareReminders(prisma, mailer)
      .then((sent) => sent > 0 && logger.info(`Sent ${sent} care reminder email(s)`))
      .catch((error: unknown) => logger.error({ err: error }, 'Care reminders failed'));
  const first = setTimeout(run, 60_000);
  const every = setInterval(run, 6 * 60 * 60 * 1000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
