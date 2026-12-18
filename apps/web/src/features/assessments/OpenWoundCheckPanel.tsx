import { openWoundUnsure, type OpenWoundCheck } from '@vetnexa/shared';
import { ScanSearch } from 'lucide-react';
import { matchStrength, MODEL_SCORE_NOTE } from './AssessmentBits';

const STATUS_TEXT = {
  OPEN_WOUND: 'Looks like an open wound',
  NOT_SEEN: 'Open wound not confirmed',
  UNFAMILIAR: 'No answer',
} as const;

/**
 * Advisory open-wound check from the model trained on real dog and cat photos. It is shown below
 * the triage and never changes it. "Not confirmed" shows no percentage, so it never reads as
 * reassurance; a score close to the threshold says the check could not tell. Hidden when no check was made (older results, no model, poor photo).
 */
export function OpenWoundCheckPanel({ woundCheck }: { woundCheck?: OpenWoundCheck | null }) {
  if (!woundCheck) return null;

  return (
    <section className="card skin-check" aria-labelledby="wound-check-title">
      <h2 id="wound-check-title" className="card-title">
        <ScanSearch size={20} aria-hidden="true" /> Open-wound check
        <span className="badge badge--neutral">Advisory</span>
      </h2>
      <p className="skin-check__status">
        <span>Photo check</span>
        <strong>
          {openWoundUnsure(woundCheck)
            ? 'Could not tell (close to the cut-off)'
            : STATUS_TEXT[woundCheck.status]}
          {woundCheck.status === 'OPEN_WOUND' &&
            woundCheck.probability !== null &&
            ` (${matchStrength(woundCheck.probability)})`}
        </strong>
      </p>
      <p>{woundCheck.advice}</p>
      <p className="field__hint">
        This check looks only for an open wound. It was trained on real dog and cat photos and, in
        testing, found about four in five open wounds. It does not change the advice above and is
        not a diagnosis.
      </p>
      {woundCheck.status === 'OPEN_WOUND' && <p className="field__hint">{MODEL_SCORE_NOTE}</p>}
      {!woundCheck.validated && (
        <p className="field__hint" role="note">
          Research prototype: this model has not been checked by a veterinarian or on an external
          set of photos, so treat its answer with extra caution.
        </p>
      )}
      <p className="field__hint">Model version {woundCheck.modelVersion}</p>
    </section>
  );
}
