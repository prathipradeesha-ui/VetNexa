import { describe, expect, it } from 'vitest';
import { likelyProblemFromAnswers } from './likely-problem';
import { RED_FLAGS, type SymptomAnswers } from './questionnaire';

const base: SymptomAnswers = {
  redFlags: [],
  bodyLocation: null,
  duration: null,
  cause: null,
  signs: null,
  appetite: null,
  energy: null,
  pain: null,
};
const answers = (changes: Partial<SymptomAnswers>): SymptomAnswers => ({ ...base, ...changes });

describe('likelyProblemFromAnswers', () => {
  it('gives nothing without answers or without telling signs', () => {
    expect(likelyProblemFromAnswers(null)).toBeNull();
    expect(likelyProblemFromAnswers(answers({}))).toBeNull();
  });

  it('puts emergency signs first', () => {
    const result = likelyProblemFromAnswers(
      answers({ redFlags: ['heavy_bleeding'], signs: ['pus'], cause: 'bite_fight' }),
    );
    expect(result?.label).toBe('Heavily bleeding wound');
  });

  it('names every emergency sign, so an emergency result never says the problem is unknown', () => {
    const expected = {
      breathing_difficulty: 'Breathing difficulty',
      collapse: 'Collapse',
      seizure: 'Seizure (fit)',
      rapid_swelling: 'Fast swelling or possible snake bite',
      deep_or_penetrating: 'Deep or penetrating wound',
      eye_injury: 'Eye injury',
      heavy_bleeding: 'Heavily bleeding wound',
      major_trauma: 'Injury from a major accident',
    } as const;
    for (const { id } of RED_FLAGS) {
      expect(likelyProblemFromAnswers(answers({ redFlags: [id] }))?.label).toBe(expected[id]);
    }
  });

  it('puts breathing trouble before collapse and a wound', () => {
    const result = likelyProblemFromAnswers(
      answers({ redFlags: ['collapse', 'breathing_difficulty', 'heavy_bleeding'] }),
    );
    expect(result?.label).toBe('Breathing difficulty');
  });

  it('names infection before the cause', () => {
    const result = likelyProblemFromAnswers(answers({ signs: ['pus'], cause: 'bite_fight' }));
    expect(result?.label).toBe('Possible infected wound or abscess');
  });

  it.each([
    [{ cause: 'bite_fight' }, 'Possible bite wound (puncture)'],
    [{ signs: ['swelling', 'red_hot'] }, 'Possible infection or inflammation'],
    [{ cause: 'sharp_object', signs: ['open_wound'] }, 'Cut (laceration)'],
    [{ signs: ['open_wound'] }, 'Open wound (cut or graze)'],
    [{ signs: ['itching', 'hair_loss'] }, 'Skin problem'],
    [{ signs: ['lump'] }, 'Lump or swelling'],
    [{ signs: ['limping'] }, 'Limping or leg problem'],
  ] as [Partial<SymptomAnswers>, string][])('%o -> %s', (changes, label) => {
    expect(likelyProblemFromAnswers(answers(changes))?.label).toBe(label);
  });
});
