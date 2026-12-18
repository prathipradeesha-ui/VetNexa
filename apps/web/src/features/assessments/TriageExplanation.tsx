import {
  TRIAGE_OUTCOME_LABELS,
  WOUND_CLASS_LABELS,
  type TriageDetails,
  type TriageInput,
  type TriageOutcome,
} from '@vetnexa/shared';
import { Camera, ClipboardList, Scale, ShieldCheck } from 'lucide-react';
import { percent, PHOTO_SET_ASIDE_TEXT, setAsideReason } from './AssessmentBits';

const SHORT_LABELS: Record<TriageOutcome, string> = {
  ROUTINE: 'Routine care',
  CONSULT: 'See a vet',
  URGENT: 'Urgent',
  UNABLE: 'Unable to assess',
};
const TONE: Record<TriageOutcome, string> = {
  ROUTINE: 'badge',
  CONSULT: 'badge badge--warning',
  URGENT: 'badge badge--danger',
  UNABLE: 'badge badge--info',
};

export function TriageBadge({ outcome }: { outcome: TriageOutcome }) {
  return <span className={TONE[outcome]}>{SHORT_LABELS[outcome]}</span>;
}

/** What each outcome means for the owner, in plain words. */
export const OUTCOME_MEANING: Record<TriageOutcome, string> = {
  ROUTINE: 'Usually manageable at home with care. Watch it closely over the next few days.',
  CONSULT: 'Should be seen by a veterinarian, ideally within 24 hours.',
  URGENT: 'Needs veterinary attention as soon as possible.',
  UNABLE:
    'There was not enough reliable information to assess this safely. Please ask a veterinarian.',
};

const LEVEL_LABEL = { ROUTINE: 'routine care', CONSULT: 'a vet visit', URGENT: 'urgent care' };

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="triage-meter">
      <span>{label}</span>
      <span
        className="triage-meter__bar"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
      >
        <span style={{ width: percent(value) }} />
      </span>
      <strong>{percent(value)}</strong>
    </div>
  );
}

function InputCard({
  input,
  unscored,
  emergency,
}: {
  input: TriageInput;
  unscored: boolean;
  /** Emergency signs were reported: the answers are urgent by a safety rule, not by the score. */
  emergency: boolean;
}) {
  const isImage = input.source === 'image';
  const Icon = isImage ? Camera : ClipboardList;
  // A photo with no weight either did not confirm an open wound (never used to lower the urgency)
  // or was set aside, so nothing the model said about it is shown as if it counted.
  const setAside = setAsideReason(input);
  const leftOut = setAside !== null;
  return (
    <li className="triage-input">
      <h4>
        <Icon size={18} aria-hidden="true" />{' '}
        {isImage ? 'Your photo (image model)' : 'Your answers (symptom rules)'}
        <span className="triage-input__weight">
          {setAside === 'no_wound_seen'
            ? 'assessed, not used to lower urgency'
            : setAside
              ? 'set aside'
              : `counted for ${percent(input.weight)}`}
        </span>
      </h4>
      {setAside ? (
        <p className="triage-input__says">{PHOTO_SET_ASIDE_TEXT[setAside]}</p>
      ) : (
        <>
          <p className="triage-input__says">
            {isImage && input.topClass
              ? `Looks most like ${WOUND_CLASS_LABELS[input.topClass]?.toLowerCase() ?? input.topClass}; suggests ${LEVEL_LABEL[input.level]}.`
              : emergency && !isImage
                ? 'Suggest urgent care because you reported emergency signs (a safety rule).'
                : unscored
                  ? 'Too few questions were answered to judge the urgency from your answers.'
                  : `Suggest ${LEVEL_LABEL[input.level]}.`}
          </p>
          {unscored ? (
            <p className="field__hint">Risk not scored: too little reliable information.</p>
          ) : (
            <Meter
              label={emergency && !isImage ? 'Score from the other answers' : 'Risk score'}
              value={input.risk}
            />
          )}
          <Meter label="Reliability" value={input.reliability} />
        </>
      )}
      {isImage && !leftOut && (
        <p className="field__hint">
          Reliability combines photo quality
          {input.quality != null && ` (${percent(input.quality)})`}, how familiar the photo looks to
          the model
          {input.familiarity != null && ` (${percent(input.familiarity)})`} and how sure it is
          {input.certainty != null && ` (${percent(input.certainty)})`}. These are scores used to
          weigh the photo, not chances that a diagnosis is right.
        </p>
      )}
      {!leftOut &&
        input.notes.map((note) => (
          <p key={note} className="triage-input__note">
            {note}
          </p>
        ))}
    </li>
  );
}

/**
 * "Why this result": each piece of evidence with its risk, its reliability and how much it
 * counted in the reliability-weighted fusion, plus any safety overrides.
 */
export function TriageExplanation({ details }: { details: TriageDetails | null }) {
  // "Unable to assess" means too little reliable information: a low risk number would read as
  // "safe", so no risk is shown as a score.
  const unable = details?.outcome === 'UNABLE';
  // Emergency signs give "urgent" by a safety rule, so the answers' score is not the reason.
  const emergency =
    details?.outcome === 'URGENT' &&
    details.overrides.some((rule) => rule.startsWith('Emergency signs were reported'));
  return (
    <section className="card triage-explanation" aria-labelledby="triage-why-title">
      <h2 id="triage-why-title" className="card-title">
        <Scale size={20} aria-hidden="true" /> Why this result
      </h2>
      {!details ? (
        <p className="field__hint">
          This result was made before VetNexa combined photos and answers, so no breakdown is
          available.
        </p>
      ) : (
        <>
          <p>
            VetNexa weighs each piece of evidence by how reliable it is.
            {unable ? (
              <>
                {' '}
                <strong>No risk score is given</strong>: there was too little reliable information,
                so a low number here would not mean your pet is safe.
              </>
            ) : (
              details.combinedRisk !== null && (
                <>
                  {' '}
                  Combined risk score
                  {details.overrides.length > 0 ? ' (before the safety rule)' : ''}:{' '}
                  <strong>{percent(details.combinedRisk)}</strong>.
                </>
              )
            )}{' '}
            Overall reliability: <strong>{percent(details.reliability)}</strong>.
          </p>
          {details.overrides.length > 0 && (
            <p className="triage-overrides__lead">
              <strong>The outcome was set by a safety rule</strong>, not by the combined risk alone,
              so it can be more urgent than that number suggests. The rule is listed below.
            </p>
          )}
          <ul className="triage-inputs">
            {details.inputs.map((input) => (
              <InputCard key={input.source} input={input} unscored={unable} emergency={emergency} />
            ))}
          </ul>
          {details.overrides.length > 0 && (
            <div className="triage-overrides">
              <ShieldCheck size={18} aria-hidden="true" />
              <div>
                <strong>Safety rules applied</strong>
                <ul>
                  {details.overrides.map((override) => (
                    <li key={override}>{override}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <p className="field__hint">
            Outcome: {TRIAGE_OUTCOME_LABELS[details.outcome]}. Missing a serious problem is treated
            as worse than an unnecessary vet visit, so the rules lean towards caution.
          </p>
        </>
      )}
    </section>
  );
}
