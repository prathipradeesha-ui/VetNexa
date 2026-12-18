import {
  likelyProblemFromAnswers,
  openWoundUnsure,
  type OpenWoundCheck,
  type SkinCheck,
  type SymptomAnswers,
  type TriageOutcome,
} from '@vetnexa/shared';
import { Stethoscope } from 'lucide-react';

/**
 * "Possible problem" under the triage outcome: what the photo checks found (an open wound, or a
 * skin condition), and what the owner's answers point to. Each line says where it comes from;
 * none is a diagnosis. "No open wound seen" is never listed, because it could reassure.
 * When the result is routine care or unable to assess, the photo check was too unsure to rely
 * on, so a wound from the photo is shown as possible, never as found. A score close to the
 * threshold (the check could not tell) is shown as a possible wound too.
 */
/**
 * Whether the owner answered anything. A photo-only check still sends an answers record, with
 * every question empty, so its existence alone does not mean anything was described.
 */
export function describedAnything(answers: SymptomAnswers | null | undefined): boolean {
  if (!answers) return false;
  return Object.values(answers).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined,
  );
}

export function LikelyProblem({
  answers,
  skinCheck,
  woundCheck,
  triage,
}: {
  answers: SymptomAnswers | null;
  skinCheck: SkinCheck | null;
  woundCheck?: OpenWoundCheck | null;
  triage?: TriageOutcome;
}) {
  const fromAnswers = likelyProblemFromAnswers(answers);
  const fromSkin = skinCheck?.status === 'SUGGESTED' && skinCheck.label ? skinCheck.label : null;
  const woundSeen = woundCheck?.status === 'OPEN_WOUND';
  const photoUnsure = openWoundUnsure(woundCheck);
  const woundUnsure = (woundSeen && (triage === 'ROUTINE' || triage === 'UNABLE')) || photoUnsure;
  const fromPhoto = woundSeen || photoUnsure || fromSkin;

  return (
    <div className="likely-problem" role="note" aria-label="Possible problem">
      <Stethoscope size={20} aria-hidden="true" className="likely-problem__icon" />
      <div>
        <span className="likely-problem__title">Possible problem</span>
        {woundSeen && !woundUnsure && (
          <p className="likely-problem__line">
            <strong>Open wound</strong>{' '}
            <span className="field__hint">from the photo (open-wound check)</span>
          </p>
        )}
        {woundUnsure && (
          <p className="likely-problem__line">
            <strong>Possible open wound</strong>{' '}
            <span className="field__hint">
              from the photo (open-wound check).{' '}
              {photoUnsure
                ? 'The check could not tell either way.'
                : triage === 'UNABLE'
                  ? 'The check was not sure enough to rely on, so this could not be assessed safely.'
                  : 'The check was not sure, so your answers decided the result.'}{' '}
              If you can see an open wound, contact a vet.
            </span>
          </p>
        )}
        {fromSkin && (
          <p className="likely-problem__line">
            <strong>{fromSkin}</strong>{' '}
            <span className="field__hint">from the photo (skin check)</span>
          </p>
        )}
        {fromAnswers && (
          <p className="likely-problem__line">
            <strong>{fromAnswers.label}</strong>{' '}
            <span className="field__hint">from what you described. {fromAnswers.reason}</span>
          </p>
        )}
        {!fromPhoto && !fromAnswers && (
          <p className="likely-problem__line field__hint">
            {describedAnything(answers)
              ? 'VetNexa cannot tell what the problem is from this photo or your answers.'
              : 'VetNexa cannot tell what the problem is from this photo, and no symptoms were described.'}{' '}
            A vet can examine it.
          </p>
        )}
        {(fromPhoto || fromAnswers) && (
          <p className="field__hint">A pointer for you and your vet, not a diagnosis.</p>
        )}
      </div>
    </div>
  );
}
