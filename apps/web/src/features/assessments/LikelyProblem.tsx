import {
  likelyProblemFromAnswers,
  type OpenWoundCheck,
  type SkinCheck,
  type SymptomAnswers,
} from '@vetnexa/shared';
import { Stethoscope } from 'lucide-react';

/**
 * "Possible problem" under the triage outcome: what the photo checks found (an open wound, or a
 * skin condition), and what the owner's answers point to. Each line says where it comes from;
 * none is a diagnosis. "No open wound seen" is never listed, because it could reassure.
 */
export function LikelyProblem({
  answers,
  skinCheck,
  woundCheck,
}: {
  answers: SymptomAnswers | null;
  skinCheck: SkinCheck | null;
  woundCheck?: OpenWoundCheck | null;
}) {
  const fromAnswers = likelyProblemFromAnswers(answers);
  const fromSkin = skinCheck?.status === 'SUGGESTED' && skinCheck.label ? skinCheck.label : null;
  const woundSeen = woundCheck?.status === 'OPEN_WOUND';
  const fromPhoto = woundSeen || fromSkin;

  return (
    <div className="likely-problem" role="note" aria-label="Possible problem">
      <Stethoscope size={20} aria-hidden="true" className="likely-problem__icon" />
      <div>
        <span className="likely-problem__title">Possible problem</span>
        {woundSeen && (
          <p className="likely-problem__line">
            <strong>Open wound</strong>{' '}
            <span className="field__hint">from the photo (open-wound check)</span>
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
            VetNexa cannot tell what the problem is from this photo, and no symptoms were described.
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
