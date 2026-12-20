import { createHmac, timingSafeEqual } from 'node:crypto';
import express, { Router } from 'express';
import { env } from '../../config/env';
import type { WhatsAppOutbox, WhatsAppStatusReport } from './whatsapp';

export interface WhatsAppWebhookSettings {
  /** The password chosen for Meta's one-time webhook check. */
  verifyToken?: string;
  /** The Meta app secret: every delivery report is signed with it. */
  appSecret?: string;
}

/** Compares two strings in constant time, so the secret cannot be guessed from timings. */
function sameText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * /api/webhooks/whatsapp – delivery reports from the WhatsApp Business Platform.
 *   GET   Meta's one-time check when the webhook is connected (needs the verify token)
 *   POST  delivery reports (sent, delivered, read, failed), signed with the app secret
 * Reports without a valid signature are refused, so no one can mark a message as delivered.
 * Mounted before the JSON parser, because the signature is checked on the exact bytes sent.
 */
export function whatsappWebhookRouter(
  outbox: WhatsAppOutbox,
  settings: WhatsAppWebhookSettings = {
    verifyToken: env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    appSecret: env.WHATSAPP_APP_SECRET,
  },
) {
  const router = Router();

  router.get('/', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (
      settings.verifyToken &&
      mode === 'subscribe' &&
      typeof token === 'string' &&
      sameText(token, settings.verifyToken) &&
      typeof challenge === 'string' &&
      /^[A-Za-z0-9_-]{1,200}$/.test(challenge)
    ) {
      res.type('text/plain').send(challenge);
      return;
    }
    res.sendStatus(403);
  });

  router.post('/', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    if (!settings.appSecret) {
      res.sendStatus(503); // delivery reports are not set up on this server
      return;
    }
    const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const expected = `sha256=${createHmac('sha256', settings.appSecret).update(raw).digest('hex')}`;
    if (!sameText(req.get('x-hub-signature-256') ?? '', expected)) {
      res.sendStatus(401);
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      res.sendStatus(400);
      return;
    }
    const entries = (payload as { entry?: unknown[] } | null)?.entry;
    const reports = (Array.isArray(entries) ? entries : [])
      .flatMap((entry) => (entry as { changes?: unknown[] })?.changes ?? [])
      .flatMap((change) => (change as { value?: { statuses?: unknown[] } })?.value?.statuses ?? [])
      .filter(
        (report): report is WhatsAppStatusReport =>
          typeof (report as WhatsAppStatusReport)?.id === 'string' &&
          typeof (report as WhatsAppStatusReport)?.status === 'string',
      );
    for (const report of reports) await outbox.applyStatus(report);
    // Meta sends the same report again until it gets a 200, so always answer once checked.
    res.sendStatus(200);
  });

  return router;
}
