import {
  firstAidFromAnswers,
  type OpenWoundCheck,
  openWoundUnsure,
  type SkinCheck,
  type SymptomAnswers,
} from '@vetnexa/shared';
import { Ban, HeartPulse } from 'lucide-react';

/**
 * "First aid until you reach the vet": general steps chosen from what the owner reported (and a
 * skin suggestion from the photo), with what not to do. Shown on every wound check result.
 */
export function FirstAidNow({
  answers,
  skinCheck,
  woundCheck,
  urgent = false,
}: {
  answers: SymptomAnswers | null;
  skinCheck: SkinCheck | null;
  /** The photo's open-wound check: when it did not confirm a wound, wound care is not the default. */
  woundCheck?: OpenWoundCheck | null;
  /** The final result is urgent: the first aid must not suggest waiting. */
  urgent?: boolean;
}) {
  const advice = firstAidFromAnswers(
    answers,
    skinCheck?.status === 'SUGGESTED',
    urgent,
    // A score close to the threshold could not tell either way: keep wound care.
    woundCheck?.status === 'NOT_SEEN' && !openWoundUnsure(woundCheck),
  );
  return (
    <section className="first-aid-now" aria-label="First aid until you reach the vet">
      <h4 className="first-aid-now__title">
        <HeartPulse size={18} aria-hidden="true" /> First aid until you reach the vet:{' '}
        {advice.title}
      </h4>
      <ol className="first-aid-now__steps">
        {advice.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <ul className="first-aid-now__avoid">
        {advice.avoid.map((item) => (
          <li key={item}>
            <Ban size={14} aria-hidden="true" /> {item}
          </li>
        ))}
      </ul>
    </section>
  );
}
