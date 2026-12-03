import { z } from 'zod';
import { optionalText, phoneSchema } from './auth';

/**
 * A rescuer's public profile in the Adopt tab. Only the organisation name is required.
 * Rescue reviews use the same `reviewSchema` as clinic reviews (stars, optional headline, comment).
 */
export const rescueProfileSchema = z.object({
  orgName: z
    .string()
    .trim()
    .min(2, 'Please enter your rescue or organisation name')
    .max(100, 'Please keep the name under 100 characters'),
  about: optionalText(2000),
  phone: phoneSchema.optional().or(z.literal('').transform(() => undefined)),
  website: z
    .url({ protocol: /^https?$/, error: 'Enter a full web address, e.g. https://example.lk' })
    .max(191)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  city: optionalText(80),
});

export type RescueProfileInput = z.input<typeof rescueProfileSchema>;
export type RescueProfileData = z.output<typeof rescueProfileSchema>;

/** Flagging a rescue review for an admin to check; the reason is optional. */
export const rescueReviewReportSchema = z.object({ reason: optionalText(300) });
export type RescueReviewReportData = z.output<typeof rescueReviewReportSchema>;
