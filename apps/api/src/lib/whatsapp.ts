import { env } from '../config/env';

/**
 * Sends WhatsApp template messages through the WhatsApp Business Platform (Cloud API).
 *
 * Businesses may only start a conversation with a template that Meta has approved, so every
 * message is a template with numbered values ({{1}}, {{2}}...). The access token is read from
 * the environment and is never logged.
 */
export interface WhatsAppTemplateMessage {
  /** International number without the plus sign, e.g. 94771234567. */
  to: string;
  template: string;
  language: string;
  /** The template's values, in order. */
  params: string[];
}

export interface WhatsAppClient {
  /** False when WhatsApp is switched off or not set up: nothing is ever sent. */
  readonly configured: boolean;
  /** Returns the message id WhatsApp gives the accepted message. Throws WhatsAppError. */
  sendTemplate(message: WhatsAppTemplateMessage): Promise<{ messageId: string }>;
}

/**
 * A message WhatsApp did not accept. `retryable` is true for problems that may pass (rate
 * limits, a busy or unreachable service), false for ones that will not (an invalid number,
 * a template that is not approved, a rejected token).
 */
export class WhatsAppError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'WhatsAppError';
  }
}

/** Cloud API error codes that are worth trying again later. */
const RETRYABLE_CODES = new Set([
  '1', // API unknown
  '2', // API service temporarily unavailable
  '4', // app-level rate limit
  '80007', // WhatsApp Business Account rate limit
  '130429', // throughput rate limit
  '131000', // something went wrong
  '131016', // service unavailable
  '131056', // too many messages to the same number
  '133004', // server temporarily unavailable
]);

/** Keeps error text short and free of anything that looks like a token. */
const clean = (text: string) =>
  text
    .replace(/EAA[A-Za-z0-9]{10,}/g, '[token]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);

export function cloudApiWhatsApp(
  settings = {
    enabled: env.WHATSAPP_ENABLED,
    version: env.WHATSAPP_API_VERSION,
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: env.WHATSAPP_ACCESS_TOKEN,
  },
  fetchImpl: typeof fetch = fetch,
): WhatsAppClient {
  const configured = Boolean(settings.enabled && settings.phoneNumberId && settings.accessToken);
  return {
    configured,
    async sendTemplate(message) {
      if (!configured) {
        throw new WhatsAppError('WhatsApp is not set up on this server', 'NOT_CONFIGURED', false);
      }
      const url = `https://graph.facebook.com/${settings.version}/${settings.phoneNumberId}/messages`;
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${settings.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: message.to,
            type: 'template',
            template: {
              name: message.template,
              language: { code: message.language },
              components: [
                {
                  type: 'body',
                  parameters: message.params.map((text) => ({ type: 'text', text })),
                },
              ],
            },
          }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch (error) {
        // No answer at all (offline, DNS, timeout): try again later.
        const reason = error instanceof Error ? error.message : String(error);
        throw new WhatsAppError(`WhatsApp could not be reached: ${clean(reason)}`, 'NETWORK', true);
      }

      const body = (await response.json().catch(() => null)) as {
        messages?: { id?: string }[];
        error?: { code?: number; message?: string; error_data?: { details?: string } };
      } | null;
      const messageId = body?.messages?.[0]?.id;
      if (response.ok && messageId) return { messageId };

      const code = String(body?.error?.code ?? `HTTP_${response.status}`);
      const detail =
        body?.error?.error_data?.details ?? body?.error?.message ?? response.statusText;
      const retryable =
        RETRYABLE_CODES.has(code) || response.status === 429 || response.status >= 500;
      throw new WhatsAppError(clean(detail || 'WhatsApp refused the message'), code, retryable);
    },
  };
}
