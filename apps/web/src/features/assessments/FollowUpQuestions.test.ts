import { describe, expect, it } from 'vitest';
import { followUpPlan } from './FollowUpQuestions';
import { emptyAnswers } from './SymptomQuestions';

const photoLeftOut = {
  inputs: [{ source: 'image', weight: 0 }],
} as never;

describe('followUpPlan', () => {
  it('asks the deciding questions when the photo could not be used', () => {
    const plan = followUpPlan(
      { triage: 'UNABLE', triageDetails: photoLeftOut, skinCheck: null },
      emptyAnswers(),
    );
    expect(plan?.questions).toEqual(['bodyLocation', 'duration', 'cause', 'signs', 'pain']);
  });

  it('asks about wound and skin signs when the photo was checked but nothing was described', () => {
    const plan = followUpPlan(
      { triage: 'CONSULT', triageDetails: null, skinCheck: null },
      emptyAnswers(),
    );
    expect(plan?.questions).toEqual(['cause', 'duration', 'signs']);
    expect(plan?.signOptions).toContain('itching');
    expect(plan?.signOptions).not.toContain('limping');
  });

  it('asks how long a suggested skin condition has been there', () => {
    const draft = { ...emptyAnswers(), signs: ['itching'] };
    const plan = followUpPlan(
      {
        triage: 'CONSULT',
        triageDetails: null,
        skinCheck: { status: 'SUGGESTED', label: 'Mange or scabies' } as never,
      },
      draft,
    );
    expect(plan?.questions).toEqual(['duration']);
    expect(plan?.reason).toContain('mange or scabies');
  });

  it('asks nothing on an urgent result or when enough was described', () => {
    expect(
      followUpPlan({ triage: 'URGENT', triageDetails: null, skinCheck: null }, emptyAnswers()),
    ).toBeNull();
    const described = {
      ...emptyAnswers(),
      signs: ['open_wound'],
      single: { duration: 'under_24h' },
    };
    expect(
      followUpPlan({ triage: 'ROUTINE', triageDetails: null, skinCheck: null }, described),
    ).toBeNull();
  });
});
