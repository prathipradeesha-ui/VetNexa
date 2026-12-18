import type { GuestAssessmentResult } from '@vetnexa/shared';
import { MessageCircleQuestion, RefreshCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { photoSetAside, photoWasUsed } from './AssessmentBits';
import { SymptomQuestionList, type DraftAnswers } from './SymptomQuestions';

export interface FollowUpPlan {
  /** Why these questions are asked, in plain words. */
  reason: string;
  questions: readonly string[];
  signOptions?: readonly string[];
}

const WOUND_AND_SKIN_SIGNS = [
  'open_wound',
  'bleeding',
  'swelling',
  'pus',
  'bad_smell',
  'red_hot',
  'hair_loss',
  'itching',
  'scabs',
] as const;

/** Nothing was described: no emergency signs and no symptom answers. */
function nothingDescribed(draft: DraftAnswers) {
  return (
    draft.redFlags.length === 0 &&
    draft.signs.length === 0 &&
    !draft.signsUnsure &&
    Object.values(draft.single).every((value) => !value)
  );
}

/**
 * Which follow-up questions to ask, chosen from what the photo check found:
 * - the photo could not be used, so the answers now decide the result;
 * - the photo was checked but nothing was described, so wound and skin signs are asked (a skin
 *   sign also switches on the skin-condition check when the check runs again);
 * - the skin check suggested a condition but not how long it has been there, which changes how
 *   soon a vet is needed.
 * Returns null when there is nothing useful to ask.
 */
export function followUpPlan(
  result: Pick<GuestAssessmentResult, 'triageDetails' | 'skinCheck' | 'triage'>,
  draft: DraftAnswers,
): FollowUpPlan | null {
  if (result.triage === 'URGENT') return null; // already as urgent as it gets: go to the vet
  if (nothingDescribed(draft)) {
    if (!photoWasUsed(result.triageDetails) || result.triage === 'UNABLE') {
      return {
        reason:
          photoSetAside(result.triageDetails) === 'no_wound_seen'
            ? 'The photo check could not confirm an open wound, but that cannot rule a problem out, so your answers decide the result. A few quick answers can turn “unable to assess” into real advice.'
            : 'The photo could not be used for this check, so your answers decide the result. A few quick answers can turn “unable to assess” into real advice.',
        questions: ['bodyLocation', 'duration', 'cause', 'signs', 'pain'],
      };
    }
    return {
      reason:
        'Your photo was checked, but nothing was described. Telling us what you see makes the result more reliable, and skin signs also run the skin-condition check.',
      questions: ['cause', 'duration', 'signs'],
      signOptions: WOUND_AND_SKIN_SIGNS,
    };
  }
  if (result.skinCheck?.status === 'SUGGESTED' && !draft.single['duration']) {
    return {
      reason: `The photo looks like it may show ${result.skinCheck.label?.toLowerCase() ?? 'a skin condition'}. How long it has been like this changes how soon a vet should see it.`,
      questions: ['duration'],
    };
  }
  return null;
}

/**
 * "Help us refine this result": the follow-up questions from `followUpPlan`, answered in place.
 * Sending them runs the same check again with the same photo and the extra answers.
 */
export function FollowUpQuestions({
  plan,
  draft,
  pending,
  onRefine,
}: {
  plan: FollowUpPlan;
  draft: DraftAnswers;
  pending: boolean;
  onRefine: (next: DraftAnswers) => void;
}) {
  const [answers, setAnswers] = useState(draft);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onRefine(answers);
  };
  return (
    <form
      className="card follow-up"
      aria-labelledby="follow-up-title"
      onSubmit={onSubmit}
      noValidate
    >
      <h3 id="follow-up-title" className="card-title">
        <MessageCircleQuestion size={20} aria-hidden="true" /> Help us refine this result
      </h3>
      <p className="field__hint">{plan.reason}</p>
      <SymptomQuestionList
        value={answers}
        onChange={setAnswers}
        only={plan.questions}
        signOptions={plan.signOptions}
      />
      <Button type="submit" loading={pending} loadingText="Checking again…">
        <RefreshCw size={18} aria-hidden="true" /> Check again with these answers
      </Button>
    </form>
  );
}
