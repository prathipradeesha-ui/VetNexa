import { z } from 'zod';
import { SPECIES, type WoundSeverity } from '../enums';
import { optionalText } from './auth';
import type { WoundFollowUp } from './follow-up';
import { symptomAnswersSchema, type SymptomAnswers, type SymptomEvidence } from './questionnaire';

/** Species the wound model was designed for. Other species are refused. */
export const ASSESSABLE_SPECIES = SPECIES;

/** Text fields sent with the photo (multipart/form-data) when requesting an assessment. */
export const assessmentRequestSchema = z.object({
  petId: z.string().trim().min(1, 'Please choose which pet the photo is of').max(40),
  ownerNotes: optionalText(1000),
  /** Questionnaire answers as a JSON string (multipart forms only carry text). Optional. */
  answers: z
    .string()
    .max(4000)
    .optional()
    .transform((text, ctx) => {
      if (!text?.trim()) return undefined;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        ctx.addIssue({ code: 'custom', message: 'The symptom answers could not be read' });
        return z.NEVER;
      }
    })
    .pipe(symptomAnswersSchema.optional()),
});

export type AssessmentRequest = z.infer<typeof assessmentRequestSchema>;

/**
 * Emergency wound check without an account: the species is chosen on the form instead of
 * coming from a pet profile. Nothing is stored.
 */
export const guestAssessmentRequestSchema = z.object({
  species: z.enum(SPECIES, { error: 'Please choose dog or cat' }),
  answers: assessmentRequestSchema.shape.answers,
});

export type GuestAssessmentRequest = z.infer<typeof guestAssessmentRequestSchema>;

/** Wound classes in the order the model outputs them, with the wording shown to owners. */
export const WOUND_CLASS_LABELS: Record<string, string> = {
  abrasion: 'Graze or abrasion',
  laceration: 'Cut (laceration)',
  puncture_wound: 'Puncture wound',
  abscess_or_infection: 'Possible abscess or infection',
  healthy_skin: 'No obvious wound',
  // The live photo model, trained on real dog and cat photos.
  open_wound: 'Open wound',
  no_open_wound: 'Open wound not confirmed',
};

export const SEVERITY_LABELS: Record<WoundSeverity, string> = {
  MINOR: 'Minor',
  MODERATE: 'Moderate',
  SEVERE: 'Severe',
  UNCERTAIN: 'Uncertain',
};

/** Shown on every result, whatever the model says. */
export const ASSESSMENT_DISCLAIMER =
  'This is a preliminary, AI-generated assessment from a research prototype. It is not a ' +
  'diagnosis and does not replace examination by a qualified veterinarian.';

// ─────────────────────────────── Triage ───────────────────────────────

export const TRIAGE_OUTCOMES = ['ROUTINE', 'CONSULT', 'URGENT', 'UNABLE'] as const;
export type TriageOutcome = (typeof TRIAGE_OUTCOMES)[number];

export const TRIAGE_OUTCOME_LABELS: Record<TriageOutcome, string> = {
  ROUTINE: 'Routine care – monitor at home',
  CONSULT: 'Veterinary consultation recommended',
  URGENT: 'Urgent veterinary attention',
  UNABLE: 'Unable to assess safely',
};

/** Outcome of results stored before Stage 20, derived from their severity. */
export const SEVERITY_TO_TRIAGE: Record<WoundSeverity, TriageOutcome> = {
  MINOR: 'ROUTINE',
  MODERATE: 'CONSULT',
  SEVERE: 'URGENT',
  UNCERTAIN: 'UNABLE',
};

export interface TriageInput {
  source: 'image' | 'symptoms';
  risk: number;
  level: 'ROUTINE' | 'CONSULT' | 'URGENT';
  reliability: number;
  weight: number;
  notes: string[];
  quality?: number;
  familiarity?: number | null;
  certainty?: number;
  topClass?: string;
}

/** How the result was reached (services/ai/vetnexa_ai/triage.py). */
export interface TriageDetails {
  outcome: TriageOutcome;
  label: string;
  combinedRisk: number | null;
  reliability: number;
  inputs: TriageInput[];
  overrides: string[];
  fusion: 'reliability' | 'unweighted' | 'image_only';
}

/** One stored assessment as returned by the API. */
/** Advisory skin-condition suggestion from the second AI model. It never changes the triage. */
export interface SkinCheck {
  /** SUGGESTED: one condition is clearly ahead. UNSURE: no clear answer. UNFAMILIAR: unlike the training photos. */
  status: 'SUGGESTED' | 'UNSURE' | 'UNFAMILIAR';
  /** healthy, ringworm, mange, fungal_infection or dermatitis; null unless SUGGESTED. */
  condition: string | null;
  label: string | null;
  confidence: number | null;
  advice: string;
  probabilities: Record<string, number>;
  modelVersion: string;
  /** False when the skin model has not passed an external validation test; missing on older results. */
  validated?: boolean;
  /** Comparison with typical healthy skin; only a "see a vet" note, never reassurance. */
  abnormal?: { flagged: boolean; score: number; threshold: number; advice: string | null } | null;
}

/**
 * Advisory open-wound check from a model trained on real dog and cat photos. It never changes the
 * triage and never reassures: "not seen" does not rule out a wound.
 */
export interface OpenWoundCheck {
  /** OPEN_WOUND: the photo looks like an open wound. NOT_SEEN: an open wound was not confirmed (never "no wound"). UNFAMILIAR: unlike the training photos. */
  status: 'OPEN_WOUND' | 'NOT_SEEN' | 'UNFAMILIAR';
  /** Calibrated probability of an open wound; null when UNFAMILIAR. */
  probability: number | null;
  threshold: number;
  advice: string;
  modelVersion: string;
  /** False: the model has not passed an external or veterinary validation test. */
  validated: boolean;
}

/**
 * Open-wound scores from this value up to the threshold mean the check could not tell, not that
 * it saw no wound: on the live model's own held-out test photos, 4 of its 5 missed open wounds
 * scored 0.30-0.50. Wording only; the threshold and the triage are unchanged. Kept in step with
 * OPEN_WOUND_UNSURE_FROM in services/ai/vetnexa_ai/config.py (a test checks this).
 */
export const OPEN_WOUND_UNSURE_FROM = 0.3;

/** The photo check could not tell either way: "not confirmed", with a score close to the threshold. */
export function openWoundUnsure(check: OpenWoundCheck | null | undefined): boolean {
  return (
    check?.status === 'NOT_SEEN' &&
    check.probability !== null &&
    check.probability >= OPEN_WOUND_UNSURE_FROM &&
    check.probability < check.threshold
  );
}

/**
 * Words that mark the AI's note for a photo whose open-wound answer was not confirmed, so it
 * counted for nothing. The last one is the wording of older saved results.
 */
export const PHOTO_NOT_CONFIRMED_MARKERS = [
  'could not confirm an open wound',
  'could not tell whether this is an open wound',
  'no open wound was clearly seen',
] as const;

export interface WoundAssessmentResult {
  id: string;
  pet: { id: string; name: string; species: string };
  /** The signed-in photo route (/api/assessments/:id/photo), only usable by the owner. */
  imageUrl: string;
  status: 'ASSESSED' | 'UNCERTAIN';
  predictedClass: string;
  confidence: number;
  severity: WoundSeverity;
  referToVet: boolean;
  escalated: boolean;
  probabilities: Record<string, number>;
  summary: string;
  guidance: string;
  modelVersion: string;
  demoModel: boolean;
  ownerNotes: string | null;
  /** What the owner told us, or null for checks made before the questionnaire existed. */
  answers: SymptomAnswers | null;
  symptoms: SymptomEvidence | null;
  triage: TriageOutcome;
  /** Null for results stored before reliability-weighted triage existed. */
  triageDetails: TriageDetails | null;
  /** Null when no skin model is loaded, the photo failed the quality checks, or for older results. */
  skinCheck: SkinCheck | null;
  /** Null when no open-wound model is loaded or the photo failed the quality checks; missing on older results. */
  woundCheck?: OpenWoundCheck | null;
  /** Check-ins the owner planned after this check, oldest first. */
  followUps: WoundFollowUp[];
  disclaimer: string;
  createdAt: string;
}

/**
 * A result that is shown but never stored: an emergency check made without an account, or a
 * check that emergency signs made urgent although the photo could not be assessed. In that
 * case there is no wound type or confidence, so both are null.
 */
export type GuestAssessmentResult = Omit<
  WoundAssessmentResult,
  | 'id'
  | 'pet'
  | 'imageUrl'
  | 'ownerNotes'
  | 'createdAt'
  | 'followUps'
  | 'predictedClass'
  | 'confidence'
> & {
  species: (typeof SPECIES)[number];
  predictedClass: string | null;
  confidence: number | null;
};

/** Answer to POST /assessments: the stored check, or an urgent result that was not stored. */
export type CreateAssessmentResponse =
  | { assessment: WoundAssessmentResult; stored?: undefined }
  | { assessment: GuestAssessmentResult; stored: false };

/** Whether the assessment service can be used right now. */
export interface AssessmentServiceStatus {
  available: boolean;
  demoModel: boolean;
  modelVersion: string | null;
}
