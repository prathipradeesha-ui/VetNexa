import {
  likelyProblemFromAnswers,
  openWoundUnsure,
  TRIAGE_OUTCOME_LABELS,
  type GuestAssessmentResult,
  type TriageOutcome,
} from '@vetnexa/shared';

export interface AttachedWoundCheck {
  triage: TriageOutcome;
  summary: string;
}

/** The wound check in one line for a rescue report: the triage outcome and the possible problem. */
export function woundCheckForReport(result: GuestAssessmentResult): AttachedWoundCheck {
  const problem =
    (result.woundCheck?.status === 'OPEN_WOUND' &&
      (result.triage === 'ROUTINE' || result.triage === 'UNABLE'
        ? 'Open wound not ruled out (photo check not sure)'
        : 'Open wound')) ||
    (openWoundUnsure(result.woundCheck) && 'Open wound not ruled out (photo check not sure)') ||
    (result.skinCheck?.status === 'SUGGESTED' && result.skinCheck.label) ||
    likelyProblemFromAnswers(result.answers)?.label ||
    null;
  const summary = [
    TRIAGE_OUTCOME_LABELS[result.triage],
    problem ? `Possible problem: ${problem.toLowerCase()}` : null,
    'Preliminary AI check, not a diagnosis',
  ]
    .filter(Boolean)
    .join('. ');
  return { triage: result.triage, summary: summary.slice(0, 300) };
}
