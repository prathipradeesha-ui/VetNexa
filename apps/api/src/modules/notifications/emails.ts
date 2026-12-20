import { env } from '../../config/env';
import type { Email } from '../../lib/mailer';

/**
 * The emails VetNexa sends, in plain words. Each one links back to the page where the person
 * can act, and says how to stop the emails.
 */

const link = (path: string) => `${env.APP_URL.replace(/\/$/, '')}${path}`;

const footer = [
  '',
  '—',
  'VetNexa · Rescue, adoption and care for dogs and cats',
  `You can turn these emails off under My account: ${link('/dashboard/account')}`,
].join('\n');

const when = (date: Date) =>
  date.toLocaleString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Colombo',
  });

const modeLabel = (mode: string) => (mode === 'VIDEO' ? 'video consultation' : 'visit in person');

export interface ConsultationMailInfo {
  id: string;
  mode: string;
  scheduledAt: Date;
  reason: string;
  petName: string;
  ownerName: string;
  vetName: string;
  meetingUrl?: string | null;
  cancelReason?: string | null;
}

export function consultationRequestedEmail(to: string, c: ConsultationMailInfo): Email {
  return {
    to,
    subject: `New consultation request for ${c.petName}`,
    text: [
      `Hello Dr ${c.vetName},`,
      '',
      `${c.ownerName} has asked for a ${modeLabel(c.mode)} for ${c.petName} on ${when(c.scheduledAt)}.`,
      `Reason: ${c.reason}`,
      '',
      `Confirm or decline it here: ${link(`/dashboard/consultations/${c.id}`)}`,
      footer,
    ].join('\n'),
  };
}

export function consultationConfirmedEmail(to: string, c: ConsultationMailInfo): Email {
  return {
    to,
    subject: `Confirmed: ${c.petName}'s consultation with Dr ${c.vetName}`,
    text: [
      `Hello ${c.ownerName},`,
      '',
      `Dr ${c.vetName} has confirmed the ${modeLabel(c.mode)} for ${c.petName} on ${when(c.scheduledAt)}.`,
      ...(c.meetingUrl ? [`Video meeting link: ${c.meetingUrl}`] : []),
      '',
      `Details: ${link(`/dashboard/consultations/${c.id}`)}`,
      footer,
    ].join('\n'),
  };
}

export function consultationRescheduledEmail(
  to: string,
  c: ConsultationMailInfo,
  previousAt: Date,
): Email {
  return {
    to,
    subject: `New time: ${c.petName}'s consultation with Dr ${c.vetName}`,
    text: [
      `Hello ${c.ownerName},`,
      '',
      `Dr ${c.vetName} has moved the ${modeLabel(c.mode)} for ${c.petName}.`,
      `Before: ${when(previousAt)}`,
      `Now: ${when(c.scheduledAt)}`,
      '',
      `Details: ${link(`/dashboard/consultations/${c.id}`)}`,
      footer,
    ].join('\n'),
  };
}

export function consultationCancelledEmail(
  to: string,
  greeting: string,
  cancelledBy: string,
  c: ConsultationMailInfo,
): Email {
  return {
    to,
    subject: `Cancelled: ${c.petName}'s consultation on ${c.scheduledAt.toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo' })}`,
    text: [
      `Hello ${greeting},`,
      '',
      `${cancelledBy} cancelled the ${modeLabel(c.mode)} for ${c.petName} on ${when(c.scheduledAt)}.`,
      ...(c.cancelReason ? [`Reason given: ${c.cancelReason}`] : []),
      '',
      `Details: ${link(`/dashboard/consultations/${c.id}`)}`,
      footer,
    ].join('\n'),
  };
}

export function consultationCompletedEmail(to: string, c: ConsultationMailInfo): Email {
  return {
    to,
    subject: `Dr ${c.vetName} has added notes for ${c.petName}`,
    text: [
      `Hello ${c.ownerName},`,
      '',
      `Dr ${c.vetName} has recorded the outcome of ${c.petName}'s consultation. The notes and any treatment are now in ${c.petName}'s health record.`,
      '',
      `Read them here: ${link(`/dashboard/consultations/${c.id}`)}`,
      footer,
    ].join('\n'),
  };
}

export interface ReminderMailItem {
  petName: string;
  title: string;
  dueDate: string;
  daysUntilDue: number;
}

const dueText = (days: number) =>
  days < 0
    ? `overdue by ${-days} day${days === -1 ? '' : 's'}`
    : days === 0
      ? 'due today'
      : `due in ${days} day${days === 1 ? '' : 's'}`;

export function careReminderEmail(to: string, name: string, items: ReminderMailItem[]): Email {
  const count = items.length;
  return {
    to,
    subject:
      count === 1
        ? `Reminder: ${items[0]!.title} for ${items[0]!.petName}`
        : `${count} care reminders for your animals`,
    text: [
      `Hello ${name},`,
      '',
      'These are coming up soon:',
      ...items.map(
        (item) =>
          `• ${item.petName}: ${item.title}, ${dueText(item.daysUntilDue)} (${item.dueDate})`,
      ),
      '',
      `See them and book a vet: ${link('/dashboard')}`,
      footer,
    ].join('\n'),
  };
}
