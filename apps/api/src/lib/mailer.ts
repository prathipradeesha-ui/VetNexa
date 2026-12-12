import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from './logger';

export interface Email {
  to: string;
  subject: string;
  /** Plain text; every email is readable without HTML. */
  text: string;
}

export interface Mailer {
  /** Sends one email. Never throws: a failed email is logged, and the request still succeeds. */
  send(email: Email): Promise<void>;
  /** "smtp" when emails really go out, "off" when no mail server is configured. */
  readonly mode: 'smtp' | 'off';
}

/**
 * Email through any SMTP server: a real provider in production, or the Mailpit test mailbox
 * in Docker (every email is caught there and can be read at http://localhost:8026). Without
 * SMTP_HOST nothing is sent and the API only logs that an email would have gone out.
 */
export function smtpMailer(): Mailer {
  if (!env.SMTP_HOST) {
    return {
      mode: 'off',
      async send(email) {
        logger.info({ to: email.to, subject: email.subject }, 'Email not sent: SMTP is not set up');
      },
    };
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } : undefined,
  });
  return {
    mode: 'smtp',
    async send(email) {
      try {
        await transport.sendMail({ from: env.MAIL_FROM, ...email });
        logger.info({ to: email.to, subject: email.subject }, 'Email sent');
      } catch (error) {
        logger.error({ err: error, to: email.to, subject: email.subject }, 'Email failed');
      }
    },
  };
}

/** For tests: keeps every email in a list instead of sending it. */
export function memoryMailer(): Mailer & { sent: Email[] } {
  const sent: Email[] = [];
  return {
    mode: 'smtp',
    sent,
    async send(email) {
      sent.push(email);
    },
  };
}
