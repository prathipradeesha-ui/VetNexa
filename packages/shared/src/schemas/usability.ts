import { z } from 'zod';

/**
 * Usability testing with the System Usability Scale (SUS, Brooke 1996): ten statements, each
 * answered from 1 (strongly disagree) to 5 (strongly agree). Odd statements are positive and
 * even ones negative; the score runs from 0 to 100, and about 68 is the published average.
 */
export const SUS_QUESTIONS = [
  'I think that I would like to use VetNexa frequently.',
  'I found VetNexa unnecessarily complex.',
  'I thought VetNexa was easy to use.',
  'I think that I would need the support of a technical person to be able to use VetNexa.',
  'I found the various functions in VetNexa were well integrated.',
  'I thought there was too much inconsistency in VetNexa.',
  'I would imagine that most people would learn to use VetNexa very quickly.',
  'I found VetNexa very cumbersome to use.',
  'I felt very confident using VetNexa.',
  'I needed to learn a lot of things before I could get going with VetNexa.',
] as const;

export const SUS_SCALE = [
  'Strongly disagree',
  'Disagree',
  'Neutral',
  'Agree',
  'Strongly agree',
] as const;

export const TESTER_ROLES = ['OWNER', 'RESCUER', 'ORGANISATION', 'VET', 'OTHER'] as const;
export const TESTER_ROLE_LABELS: Record<(typeof TESTER_ROLES)[number], string> = {
  OWNER: 'Pet owner',
  RESCUER: 'Rescuer',
  ORGANISATION: 'Welfare organisation',
  VET: 'Veterinarian',
  OTHER: 'Other',
};
export const TESTER_DEVICES = ['PHONE', 'TABLET', 'COMPUTER'] as const;
export const TESTER_DEVICE_LABELS: Record<(typeof TESTER_DEVICES)[number], string> = {
  PHONE: 'Phone',
  TABLET: 'Tablet',
  COMPUTER: 'Computer',
};
export const TESTED_FEATURES = [
  'emergency',
  'wound_check',
  'clinics',
  'rescue',
  'adoption',
  'health_records',
  'consultations',
  'assistant',
] as const;
export const TESTED_FEATURE_LABELS: Record<(typeof TESTED_FEATURES)[number], string> = {
  emergency: 'Emergency help',
  wound_check: 'Wound or skin check',
  clinics: 'Finding a clinic',
  rescue: 'Rescue reports',
  adoption: 'Adoption',
  health_records: 'Pet profiles and health records',
  consultations: 'Booking a vet',
  assistant: 'Ask VetNexa assistant',
};

/** The SUS score (0 to 100) for ten answers from 1 to 5. */
export function susScore(answers: readonly number[]): number {
  if (answers.length !== 10) throw new Error('SUS needs ten answers');
  const sum = answers.reduce(
    (total, answer, index) => total + (index % 2 === 0 ? answer - 1 : 5 - answer),
    0,
  );
  return sum * 2.5;
}

/** Plain-words grade for a SUS score (Bangor, Kortum and Miller's adjective scale). */
export function susGrade(score: number): string {
  if (score >= 85) return 'Excellent';
  if (score >= 71) return 'Good';
  if (score >= 51) return 'OK';
  if (score >= 25) return 'Poor';
  return 'Worst imaginable';
}

export const usabilityResponseSchema = z.object({
  answers: z
    .array(z.number().int().min(1).max(5), { error: 'Please answer every statement' })
    .length(10, 'Please answer every statement'),
  role: z.enum(TESTER_ROLES, { error: 'Please choose who you are' }),
  device: z.enum(TESTER_DEVICES, { error: 'Please choose the device you used' }),
  features: z.array(z.enum(TESTED_FEATURES)).max(TESTED_FEATURES.length).default([]),
  comments: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  consent: z.literal(true, { error: 'Please agree before sending' }),
});
export type UsabilityResponseInput = z.input<typeof usabilityResponseSchema>;
export type UsabilityResponseData = z.output<typeof usabilityResponseSchema>;

export interface UsabilitySummary {
  responses: number;
  meanScore: number | null;
  medianScore: number | null;
  grade: string | null;
  /** Average answer (1 to 5) for each of the ten statements. */
  questionMeans: (number | null)[];
  byRole: Record<string, { responses: number; meanScore: number }>;
  byDevice: Record<string, { responses: number; meanScore: number }>;
  features: Record<string, number>;
  comments: { comment: string; role: string; score: number; createdAt: string }[];
}
