import type { SkinCheck, SymptomAnswers } from '@vetnexa/shared';

/** Signs that switch on the skin check (SKIN_SIGNS in services/ai/vetnexa_ai/service.py). */
const SKIN_SIGNS: readonly string[] = ['hair_loss', 'itching', 'scabs', 'red_hot'];
import { Microscope } from 'lucide-react';
import { matchStrength, MODEL_SCORE_NOTE, percent } from './AssessmentBits';

const SKIN_LABELS: Record<string, string> = {
  healthy: 'Healthy skin',
  healthy_skin: 'Healthy skin',
  mange_scabies: 'Mange or scabies',
  ringworm: 'Ringworm',
  mange: 'Mange or scabies',
  fungal_infection: 'Other fungal infection',
  dermatitis: 'Dermatitis or allergy',
};

const STATUS_TEXT = {
  SUGGESTED: 'Closest match',
  UNSURE: 'Not sure',
  UNFAMILIAR: 'No suggestion',
} as const;

/**
 * Advisory skin-condition suggestion from the second model. It is shown below the triage and
 * never changes it. Hidden when no skin check was made (older results, no model, poor photo).
 */
export function SkinCheckPanel({
  skinCheck,
  answers,
}: {
  skinCheck: SkinCheck | null;
  /** When given and no skin check was made, the panel says why it did not run. */
  answers?: SymptomAnswers | null;
}) {
  if (!skinCheck) {
    if (answers === undefined) return null;
    const signs = answers?.signs ?? [];
    const why = signs.includes('open_wound')
      ? 'It did not run because an open wound was reported: the skin model has not learned wounds, so it could mislead.'
      : signs.some((sign) => SKIN_SIGNS.includes(sign))
        ? 'It did not run because the photo did not pass the photo checks.'
        : 'It runs only when you report a skin sign (itching, hair loss, scabs, or red and hot skin), because without one it would also read wound and whole-animal photos.';
    return (
      <section className="card skin-check" aria-labelledby="skin-check-title">
        <h2 id="skin-check-title" className="card-title">
          <Microscope size={20} aria-hidden="true" /> Skin check
          <span className="badge badge--neutral">Not run</span>
        </h2>
        <p className="field__hint">{why}</p>
      </section>
    );
  }
  const ranked = Object.entries(skinCheck.probabilities).sort(([, a], [, b]) => b - a);

  return (
    <section className="card skin-check" aria-labelledby="skin-check-title">
      <h2 id="skin-check-title" className="card-title">
        <Microscope size={20} aria-hidden="true" /> Skin check
        <span className="badge badge--neutral">Advisory</span>
      </h2>
      <p className="skin-check__status">
        <span>{STATUS_TEXT[skinCheck.status]}</span>
        {skinCheck.status === 'SUGGESTED' && (
          <strong>
            {skinCheck.label}
            {skinCheck.confidence !== null && ` (${matchStrength(skinCheck.confidence)})`}
          </strong>
        )}
      </p>
      <p>{skinCheck.advice}</p>
      {skinCheck.abnormal?.flagged && skinCheck.abnormal.advice && (
        <p className="alert alert--warning skin-check__abnormal" role="note">
          <strong>Looks different from healthy skin.</strong> {skinCheck.abnormal.advice}
        </p>
      )}
      <p className="field__hint">
        This is a second check for common skin conditions. It does not change the advice above and
        is not a diagnosis. Only a vet can confirm a skin condition, often with a skin scrape or
        test.
      </p>
      {skinCheck.status === 'SUGGESTED' && <p className="field__hint">{MODEL_SCORE_NOTE}</p>}
      {skinCheck.validated === false && (
        <p className="field__hint" role="note">
          Research prototype: this skin model has not passed an external validation test, so treat
          its suggestion with extra caution.
        </p>
      )}
      {/* The comparison is shown only when a condition is named. When the check is not sure (for
          example a "healthy skin" match that is never shown because skin signs were reported),
          listing the scores would bring back the reassurance the check deliberately withholds. */}
      {skinCheck.status === 'SUGGESTED' && (
        <details className="skin-check__details">
          <summary>How the conditions compared</summary>
          <p className="field__hint">
            Longer bars matched the photo more closely. These are model scores, not chances.
          </p>
          <ul className="probability-list">
            {ranked.map(([name, value]) => (
              <li key={name}>
                <span>{SKIN_LABELS[name.replace(/^(dog|cat)_/, '')] ?? name}</span>
                <span className="probability-list__bar" aria-hidden="true">
                  <span style={{ width: percent(value) }} />
                </span>
                <strong>{matchStrength(value)}</strong>
              </li>
            ))}
          </ul>
          <p className="field__hint">Model version {skinCheck.modelVersion}</p>
        </details>
      )}
    </section>
  );
}
