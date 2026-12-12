import { describe, expect, it } from 'vitest';
import { firstAidFromAnswers } from './first-aid';
import type { SymptomAnswers } from './questionnaire';

const answers = (extra: Partial<SymptomAnswers> = {}): SymptomAnswers =>
  ({ redFlags: [], signs: [], ...extra }) as SymptomAnswers;

describe('firstAidFromAnswers', () => {
  it('puts breathing trouble first, and says not to muzzle', () => {
    const advice = firstAidFromAnswers(
      answers({ redFlags: ['heavy_bleeding', 'breathing_difficulty'] }),
    );
    expect(advice.title).toMatch(/Breathing/);
    expect(advice.avoid.join(' ')).toMatch(/muzzle/);
  });

  it('tells the owner to keep pressing on heavy bleeding', () => {
    const advice = firstAidFromAnswers(answers({ redFlags: ['heavy_bleeding'] }));
    expect(advice.title).toBe('Stop the bleeding');
    expect(advice.steps[0]).toMatch(/Press a clean cloth/);
  });

  it('says to leave an object stuck in a deep wound', () => {
    const advice = firstAidFromAnswers(answers({ redFlags: ['deep_or_penetrating'] }));
    expect(advice.avoid[0]).toMatch(/Do not pull out/);
  });

  it('gives bite advice, including rabies, for a fight', () => {
    const advice = firstAidFromAnswers(answers({ cause: 'bite_fight' } as Partial<SymptomAnswers>));
    expect(advice.title).toBe('Bite wound');
    expect(advice.steps.join(' ')).toMatch(/rabies/);
  });

  it('gives skin advice for skin signs or a skin suggestion from the photo', () => {
    expect(firstAidFromAnswers(answers({ signs: ['itching', 'hair_loss'] })).title).toBe(
      'Skin problem',
    );
    expect(firstAidFromAnswers(null, true).title).toBe('Skin problem');
  });

  it('falls back to general wound care when nothing was described', () => {
    const advice = firstAidFromAnswers(null);
    expect(advice.title).toMatch(/Caring for the wound/);
    expect(advice.avoid.join(' ')).toMatch(/hydrogen peroxide/);
  });
});
