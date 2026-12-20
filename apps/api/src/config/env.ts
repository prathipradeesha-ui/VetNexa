import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/**
 * Reads and validates environment variables once at start-up.
 * If something required is missing the API refuses to start with a clear message,
 * instead of failing later in an unexpected place.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4100),
    DATABASE_URL: z.url({ protocol: /^mysql$/, error: 'DATABASE_URL must be a mysql:// URL' }),
    // Comma-separated list of front-end origins allowed to call the API with cookies. A "*"
    // would let any website use a visitor's session, so it is refused.
    CORS_ORIGIN: z
      .string()
      .default('http://localhost:5173')
      .refine(
        (value) => value.split(',').every((origin) => /^https?:\/\/[^\s/*]+$/.test(origin.trim())),
        'CORS_ORIGIN must list exact origins such as https://vetnexa.example (no "*")',
      ),
    // Secret used to sign login tokens. Must be long and random; never commit the real value.
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    // How long a login lasts, in hours.
    SESSION_HOURS: z.coerce.number().positive().max(720).default(12),
    // Where uploaded photos are kept: "local" (UPLOAD_DIR) or "s3" (MinIO or another S3 store).
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    // Local driver: the folder for uploaded photos. Defaults to apps/api/uploads.
    UPLOAD_DIR: z.string().default(fileURLToPath(new URL('../../uploads', import.meta.url))),
    // S3 driver (MinIO in Docker): endpoint, bucket and credentials.
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'S3_BUCKET must be a valid bucket name')
      .default('vetnexa-uploads'),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    // MinIO needs path-style URLs (http://minio:9000/bucket/key).
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    // Internal AI inference service (services/ai). Only the API talks to it, never the browser.
    AI_SERVICE_URL: z.url().default('http://127.0.0.1:8000'),
    // Shared secret sent to the AI service; must match VETNEXA_AI_TOKEN there when it is set.
    AI_SERVICE_TOKEN: z.string().optional(),
    // How long to wait for one assessment before giving up, in milliseconds.
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
    // Email (any SMTP server). Without SMTP_HOST no email is sent; in Docker the Mailpit test
    // mailbox catches every email (http://localhost:8026).
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().default('VetNexa <no-reply@vetnexa.local>'),
    // The address of the website, used for links in emails.
    APP_URL: z.url().default('http://localhost:8080'),
    // Care reminder emails: how many days before a due date, and whether they run at all.
    REMINDER_DAYS_AHEAD: z.coerce.number().int().min(0).max(30).default(3),
    REMINDER_EMAILS: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    // WhatsApp consultation messages through the WhatsApp Business Platform (Cloud API). Off
    // unless WHATSAPP_ENABLED=true; the token and secrets come only from .env, never the code.
    WHATSAPP_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    WHATSAPP_API_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/, 'WHATSAPP_API_VERSION looks like v23.0')
      .default('v23.0'),
    // The sending number's id (not the phone number itself), from the WhatsApp section of the
    // Meta app dashboard.
    WHATSAPP_PHONE_NUMBER_ID: z
      .string()
      .regex(/^\d+$/, 'WHATSAPP_PHONE_NUMBER_ID is the numeric id from Meta')
      .optional(),
    WHATSAPP_ACCESS_TOKEN: z.string().min(20).optional(),
    // Delivery reports: Meta signs them with the app secret, and checks the webhook once with
    // the verify token. Without both, delivery reports are refused.
    WHATSAPP_APP_SECRET: z.string().min(16).optional(),
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().min(16).optional(),
    // The approved message templates and their language.
    WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('en'),
    WHATSAPP_TEMPLATE_CONFIRMED: z.string().default('vetnexa_consultation_confirmed'),
    WHATSAPP_TEMPLATE_RESCHEDULED: z.string().default('vetnexa_consultation_rescheduled'),
    WHATSAPP_TEMPLATE_CANCELLED: z.string().default('vetnexa_consultation_cancelled'),
    WHATSAPP_TEMPLATE_REMINDER: z.string().default('vetnexa_consultation_reminder'),
    // The reminder goes this many hours before a confirmed appointment.
    WHATSAPP_REMINDER_HOURS_BEFORE: z.coerce.number().int().min(1).max(72).default(24),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((value, ctx) => {
    if (value.WHATSAPP_ENABLED) {
      for (const key of ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'] as const) {
        if (!value[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when WHATSAPP_ENABLED=true`,
          });
        }
      }
    }
    if (value.STORAGE_DRIVER !== 's3') return;
    for (const key of ['S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
      if (!value[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when STORAGE_DRIVER=s3`,
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}

export const env = loadEnv();
export const isProduction = env.NODE_ENV === 'production';
