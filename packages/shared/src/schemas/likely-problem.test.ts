import { describe, expect, it } from 'vitest';
import { likelyProblemFromAnswers } from './likely-problem';
import type { SymptomAnswers } from './questionnaire';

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
