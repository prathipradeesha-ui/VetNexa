import { z } from 'zod';
import { emailSchema, optionalText, passwordSchema, phoneSchema } from './auth';

/**
 * Rules for the "My account" page. The same schemas check the forms in the browser and the
 * request bodies on the API.
 */

/** Name, phone and town. Email and password have their own forms because they need the
 * current password. */
export const accountDetailsSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  phone: phoneSchema.optional().or(z.literal('').transform(() => undefined)),
  city: optionalText(80),
});
export type AccountDetailsInput = z.input<typeof accountDetailsSchema>;
export type AccountDetailsData = z.output<typeof accountDetailsSchema>;

/** A new sign-in email. The current password proves it is really the account holder. */
export const changeEmailSchema = z.object({
  email: emailSchema,
  currentPassword: z.string().min(1, 'Enter your current password'),
});
export type ChangeEmailInput = z.input<typeof changeEmailSchema>;
export type ChangeEmailData = z.output<typeof changeEmailSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        message: 'Passwords do not match',
        path: ['confirmPassword'],
      });
    }
    if (data.currentPassword && data.newPassword === data.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose a password that is different from your current one',
        path: ['newPassword'],
      });
    }
  });
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

/** A vet's public professional details, shown on the clinic page and when booking. */
export const vetDetailsSchema = z.object({
  specialization: optionalText(120),
  yearsExperience: z
    .union([z.number(), z.string().trim()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? undefined : Number(v)))
    .refine((v) => v === undefined || (Number.isInteger(v) && v >= 0 && v <= 60), {
      message: 'Enter a whole number of years between 0 and 60',
    }),
  bio: optionalText(1500),
});
export type VetDetailsInput = z.input<typeof vetDetailsSchema>;
export type VetDetailsData = z.output<typeof vetDetailsSchema>;

/**
 * PUT /api/auth/me/notifications: emails about consultations and care reminders, and WhatsApp
 * messages about consultations. Either one, or both, can be changed at a time.
 */
export const notificationSettingsSchema = z
  .object({
    emailNotifications: z.boolean().optional(),
    whatsappNotifications: z.boolean().optional(),
  })
  .refine(
    (value) => value.emailNotifications !== undefined || value.whatsappNotifications !== undefined,
    { message: 'Choose a notification setting to change' },
  );
export type NotificationSettingsData = z.infer<typeof notificationSettingsSchema>;
