import { describe, expect, it } from 'vitest';
import { firstAidFromAnswers, URGENT_STEP } from './first-aid';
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

  it('gives general steps, not wound care, when the photo saw no wound and none was reported', () => {
    const advice = firstAidFromAnswers(answers({ cause: 'none_noticed' }), false, false, true);
    expect(advice.title).toBe('Until a vet can check');
    expect(advice.steps.join(' ')).not.toMatch(/wound/);
    expect(advice.steps.join(' ')).toMatch(/See a vet if it gets worse/);
    expect(firstAidFromAnswers(null, false, false, true).title).toBe('Until a vet can check');
  });

  it('keeps wound care when no wound was seen but the owner reported one or an injury', () => {
    const noWound = (extra: Partial<SymptomAnswers>) =>
      firstAidFromAnswers(answers(extra), false, false, true).title;
    expect(noWound({ signs: ['open_wound'] } as Partial<SymptomAnswers>)).toMatch(
      /Caring for the wound/,
    );
    expect(noWound({ signs: ['bleeding'] } as Partial<SymptomAnswers>)).toMatch(
      /Caring for the wound/,
    );
    expect(noWound({ cause: 'accident' })).toMatch(/Caring for the wound/);
    expect(noWound({ cause: 'sharp_object' })).toMatch(/Caring for the wound/);
  });

  it('keeps skin advice when no wound was seen and skin signs were reported', () => {
    const skin = answers({ signs: ['itching'] } as Partial<SymptomAnswers>);
    expect(firstAidFromAnswers(skin, false, false, true).title).toBe('Skin problem');
  });

  it('says to see a vet now with the general steps when the result is urgent', () => {
    const steps = firstAidFromAnswers(null, false, true, true).steps;
    expect(steps).toContain(URGENT_STEP);
    expect(steps.join(' ')).not.toMatch(/See a vet if it gets worse/);
  });

  it('never suggests waiting a day when the final result is urgent', () => {
    const bite = answers({ cause: 'bite_fight', signs: ['pus'] } as Partial<SymptomAnswers>);
    expect(firstAidFromAnswers(bite).steps.join(' ')).toMatch(/within a day/);
    const urgent = firstAidFromAnswers(bite, false, true).steps;
    expect(urgent.join(' ')).not.toMatch(/within a day/);
    expect(urgent).toContain(URGENT_STEP);
  });

  it('puts "go now" first for urgent advice that has no timing of its own', () => {
    const skin = firstAidFromAnswers(answers({ signs: ['itching'] }), false, true);
    expect(skin.steps[0]).toBe(URGENT_STEP);
  });

  it('gives seizure first aid with no bleeding advice', () => {
    const advice = firstAidFromAnswers(answers({ redFlags: ['seizure'] }), false, true);
    expect(advice.title).toBe('Seizure (fit)');
    const text = [...advice.steps, ...advice.avoid].join(' ');
    expect(text).not.toMatch(/bleed|cloth/i);
  });

  it('gives collapse the same go-now first aid as breathing trouble', () => {
    const advice = firstAidFromAnswers(answers({ redFlags: ['collapse'] }));
    expect(advice.title).toBe('Breathing trouble or collapse: go now');
    expect(advice.steps[0]).toMatch(/leave straight away/);
  });

  it('says to keep still and not cut or suck a possible snake bite', () => {
    const advice = firstAidFromAnswers(answers({ redFlags: ['rapid_swelling'] }));
    expect(advice.title).toBe('Fast swelling or possible snake bite');
    expect(advice.steps.join(' ')).toMatch(/Go to the nearest clinic now/);
    expect(advice.avoid.join(' ')).toMatch(/Do not cut the bite, suck it/);
  });

  it('says to keep the back straight and go even if fine after an accident', () => {
    const advice = firstAidFromAnswers(answers({ redFlags: ['major_trauma'] }));
    expect(advice.title).toBe('After an accident or fall');
    expect(advice.steps.join(' ')).toMatch(/Keep the back and neck as straight/);
    expect(advice.steps.join(' ')).toMatch(/even if it seems fine/);
    expect(advice.avoid.join(' ')).toMatch(/Do not let it walk/);
  });

  it('gives infection first aid for pus or a bad smell, and says not to burst a swelling', () => {
    for (const sign of ['pus', 'bad_smell'] as const) {
      const advice = firstAidFromAnswers(answers({ signs: [sign] }));
      expect(advice.title).toBe('Possible infection or abscess');
      expect(advice.avoid.join(' ')).toMatch(/Do not squeeze or burst/);
    }
  });

  it('keeps emergency first aid when the photo saw no wound', () => {
    const flags = [
      ['breathing_difficulty', 'Breathing trouble or collapse: go now'],
      ['collapse', 'Breathing trouble or collapse: go now'],
      ['seizure', 'Seizure (fit)'],
      ['rapid_swelling', 'Fast swelling or possible snake bite'],
      ['heavy_bleeding', 'Stop the bleeding'],
      ['deep_or_penetrating', 'Deep wound or something stuck in it'],
      ['major_trauma', 'After an accident or fall'],
      ['eye_injury', 'Eye injury'],
    ] as const;
    for (const [flag, title] of flags) {
      for (const urgent of [false, true]) {
        expect(firstAidFromAnswers(answers({ redFlags: [flag] }), false, urgent, true).title).toBe(
          title,
        );
      }
    }
  });

  it('keeps infection and bite first aid when the photo saw no wound', () => {
    const noWound = (extra: Partial<SymptomAnswers>) =>
      firstAidFromAnswers(answers(extra), false, false, true).title;
    expect(noWound({ signs: ['pus'] } as Partial<SymptomAnswers>)).toBe(
      'Possible infection or abscess',
    );
    expect(noWound({ cause: 'bite_fight' })).toBe('Bite wound');
  });

  it('keeps wound care for a surgery site even when the photo saw no wound', () => {
    const advice = firstAidFromAnswers(answers({ cause: 'surgery' }), false, false, true);
    expect(advice.title).toMatch(/Caring for the wound/);
  });

  it('gives general steps for an insect or tick bite when the photo saw no wound', () => {
    const tick = answers({ cause: 'insect_tick' });
    expect(firstAidFromAnswers(tick).title).toMatch(/Caring for the wound/);
    expect(firstAidFromAnswers(tick, false, false, true).title).toBe('Until a vet can check');
  });

  it('keeps skin advice from the photo skin check when no wound was seen', () => {
    expect(firstAidFromAnswers(null, true, false, true).title).toBe('Skin problem');
    const urgent = firstAidFromAnswers(null, true, true, true).steps;
    expect(urgent[0]).toBe(URGENT_STEP);
  });

  it('gives general steps without wound-only warnings', () => {
    const advice = firstAidFromAnswers(null, false, false, true);
    expect(advice.avoid.join(' ')).not.toMatch(/hydrogen peroxide/);
    expect(advice.avoid.join(' ')).toMatch(/human painkillers/);
  });

  it('tells the owner to go now for an eye injury, not later today', () => {
    const advice = firstAidFromAnswers(answers({ redFlags: ['eye_injury'] }));
    expect(advice.steps.join(' ')).toMatch(/Go to the vet now/);
  });
});
