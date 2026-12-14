import { useState } from 'react';
import { RED_FLAGS, SYMPTOM_QUESTIONS, type RedFlagId } from '@vetnexa/shared';
import { Siren } from 'lucide-react';
import { Link } from 'react-router';

/**
 * Answers while the form is being filled in. `null` means no answer; `notSure` lists the
 * questions where the owner explicitly chose "Not sure", so the result can tell "not sure"
 * apart from "not answered".
 */
export interface DraftAnswers {
  redFlags: RedFlagId[];
  single: Record<string, string | null>;
  signs: string[];
  signsUnsure: boolean;
  /** Single-choice questions answered "Not sure". */
  notSure: string[];
}

export const emptyAnswers = (): DraftAnswers => ({
  redFlags: [],
  single: Object.fromEntries(
    SYMPTOM_QUESTIONS.filter((q) => q.type === 'single').map((q) => [q.id, null]),
  ),
  signs: [],
  signsUnsure: false,
  notSure: [],
});

/** The payload sent to the API (see symptomAnswersSchema in @vetnexa/shared). */
export function toPayload(draft: DraftAnswers) {
  return {
    redFlags: draft.redFlags,
    ...draft.single,
    signs: draft.signsUnsure ? null : draft.signs,
    notSure: [
      ...draft.notSure.filter((id) => draft.single[id] == null),
      ...(draft.signsUnsure ? ['signs'] : []),
    ],
  };
}

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

export function RedFlagQuestions({
  value,
  onChange,
}: {
  value: DraftAnswers;
  onChange: (next: DraftAnswers) => void;
}) {
  // Only a visual answer: no emergency signs is the same as leaving them all unticked.
  const [none, setNone] = useState(false);
  return (
    <fieldset className="question">
      <legend className="question__legend">Is any of these happening right now?</legend>
      <p className="field__hint phone-hide">
        Tap any that apply. If none do, or you are not sure, tap <strong>None of these</strong> or
        just carry on: this is not required.
      </p>
      <p className="field__hint phone-only">Optional. Tap any that apply.</p>
      <div className="option-grid">
        {RED_FLAGS.map((flag) => (
          <label key={flag.id} className="option option--flag">
            <input
              type="checkbox"
              checked={value.redFlags.includes(flag.id)}
              onChange={() => {
                setNone(false);
                onChange({ ...value, redFlags: toggle(value.redFlags, flag.id) });
              }}
            />
            <span>{flag.label}</span>
          </label>
        ))}
        <label className="option">
          <input
            type="checkbox"
            checked={none && value.redFlags.length === 0}
            onChange={(event) => {
              setNone(event.target.checked);
              if (event.target.checked) onChange({ ...value, redFlags: [] });
            }}
          />
          <span>None of these / not sure</span>
        </label>
      </div>
      {value.redFlags.length > 0 && (
        <div className="red-flag-alert" role="alert">
          <Siren size={22} aria-hidden="true" />
          <div>
            <strong>This is an emergency. Contact a veterinary clinic now.</strong>
            <p>
              Do not wait for the wound check. Keep your pet calm and still, and press a clean cloth
              on any bleeding on the way.
            </p>
            <Link to="/clinics?emergency=true" className="btn btn--primary btn--sm">
              Find an emergency clinic
            </Link>
          </div>
        </div>
      )}
    </fieldset>
  );
}

export function SymptomQuestionList({
  value,
  onChange,
  only,
  signOptions,
}: {
  value: DraftAnswers;
  onChange: (next: DraftAnswers) => void;
  /** Show only these questions (follow-up questions); all of them when left out. */
  only?: readonly string[];
  /** Show only these choices in "What do you see?". */
  signOptions?: readonly string[];
}) {
  const questions = only
    ? SYMPTOM_QUESTIONS.filter((question) => only.includes(question.id))
    : SYMPTOM_QUESTIONS;
  return (
    <>
      {questions.map((question) =>
        question.type === 'multiple' ? (
          <fieldset key={question.id} className="question">
            <legend className="question__legend">{question.label}</legend>
            <div className="option-grid">
              {question.options
                .filter((option) => !signOptions || signOptions.includes(option.id))
                .map((option) => (
                  <label key={option.id} className="option">
                    <input
                      type="checkbox"
                      disabled={value.signsUnsure}
                      checked={!value.signsUnsure && value.signs.includes(option.id)}
                      onChange={() => onChange({ ...value, signs: toggle(value.signs, option.id) })}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              <label className="option option--unsure">
                <input
                  type="checkbox"
                  checked={value.signsUnsure}
                  onChange={() => onChange({ ...value, signsUnsure: !value.signsUnsure })}
                />
                <span>Not sure</span>
              </label>
            </div>
          </fieldset>
        ) : (
          <fieldset key={question.id} className="question">
            <legend className="question__legend">{question.label}</legend>
            <div className="option-grid">
              {[...question.options, { id: '', label: 'Not sure' }].map((option) => (
                <label
                  key={option.id || 'unsure'}
                  className={option.id ? 'option' : 'option option--unsure'}
                >
                  <input
                    type="radio"
                    name={question.id}
                    checked={
                      option.id
                        ? value.single[question.id] === option.id
                        : value.single[question.id] == null && value.notSure.includes(question.id)
                    }
                    onChange={() =>
                      onChange({
                        ...value,
                        single: { ...value.single, [question.id]: option.id || null },
                        notSure: option.id
                          ? value.notSure.filter((id) => id !== question.id)
                          : [...value.notSure.filter((id) => id !== question.id), question.id],
                      })
                    }
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ),
      )}
    </>
  );
}
