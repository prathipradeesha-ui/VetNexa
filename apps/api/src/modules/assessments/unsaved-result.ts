import {
  ASSESSMENT_DISCLAIMER,
  SEVERITY_TO_TRIAGE,
  type GuestAssessmentResult,
} from '@vetnexa/shared';
import type { AiAssessment } from '../../lib/ai-client';

/**
 * True when the photo could not be assessed (it failed the quality checks, so there is no wound
 * type or confidence) but the owner's answers alone point to a vet: emergency signs (urgent) or
 * answers that mean "see a vet" or "urgent". The AI service then still returns a triage based on
 * the answers, and that result must reach the owner instead of an error or a "retake the photo".
 */
export function isAnswersResultWithoutPhoto(result: AiAssessment): boolean {
  const photoNotAssessed = result.status === 'REJECTED_QUALITY' || result.predictedClass === null;
  const outcome = result.triage?.outcome;
  return (
    photoNotAssessed && result.symptoms != null && (outcome === 'URGENT' || outcome === 'CONSULT')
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
    woundCheck: result.woundCheck ?? null,
    disclaimer: ASSESSMENT_DISCLAIMER,
  };
}
