import {
  ASSESSMENT_DISCLAIMER,
  SEVERITY_TO_TRIAGE,
  type GuestAssessmentResult,
} from '@vetnexa/shared';
import type { AiAssessment } from '../../lib/ai-client';

/**
 * True when the photo could not be assessed (it failed the quality checks, so there is no wound
 * type or confidence) but the owner reported emergency signs, so the AI service still made the
 * triage urgent. That result must reach the owner instead of an error or a "retake the photo".
 */
export function isUrgentWithoutPhoto(result: AiAssessment): boolean {
  const photoNotAssessed = result.status === 'REJECTED_QUALITY' || result.predictedClass === null;
  return (
    photoNotAssessed &&
    result.triage?.outcome === 'URGENT' &&
    (result.symptoms?.redFlags.length ?? 0) > 0
  );
}

/**
 * A result that is shown but not stored: every guest check, and a signed-in check whose photo
 * could not be assessed (the database only stores checks with a wound type and confidence).
 * Nothing is invented: without an assessed photo, the wound type and confidence stay null.
 */
export function toUnsavedResult(
  species: GuestAssessmentResult['species'],
  answers: GuestAssessmentResult['answers'],
  result: AiAssessment,
): GuestAssessmentResult {
  return {
    species,
    status: result.status === 'REJECTED_QUALITY' ? 'UNCERTAIN' : result.status,
    predictedClass: result.predictedClass,
    confidence: result.confidence,
    severity: result.severity,
    referToVet: result.referToVet,
    escalated: result.escalated,
    probabilities: result.probabilities,
    summary: result.summary,
    guidance: result.guidance,
    modelVersion: result.modelVersion,
    demoModel: result.demoModel,
    answers,
    symptoms: result.symptoms ?? null,
    triage: result.triage?.outcome ?? SEVERITY_TO_TRIAGE[result.severity],
    triageDetails: result.triage ?? null,
    skinCheck: result.skinCheck ?? null,
    disclaimer: ASSESSMENT_DISCLAIMER,
  };
}
