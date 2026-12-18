import type { SymptomAnswers } from './questionnaire';

/**
 * What the reported signs most likely point to, in plain words. It is worked out from the
 * owner's answers only (never from the photo), checked in order from the most serious, and is a
 * pointer for the owner and the vet, not a diagnosis.
 */
export interface LikelyProblem {
  label: string;
  /** One short sentence on why this was suggested. */
  reason: string;
}

const SKIN_SIGNS = ['hair_loss', 'itching', 'scabs'] as const;

export function likelyProblemFromAnswers(
  answers: SymptomAnswers | null | undefined,
): LikelyProblem | null {
  if (!answers) return null;
  const flags = new Set(answers.redFlags);
  const signs = new Set(answers.signs ?? []);
  const cause = answers.cause;

  if (flags.has('breathing_difficulty')) {
    return { label: 'Breathing difficulty', reason: 'You reported trouble breathing.' };
  }
  if (flags.has('collapse')) {
    return {
      label: 'Collapse',
      reason: 'You reported that your pet collapsed or is not responding normally.',
    };
  }
  if (flags.has('seizure')) {
    return { label: 'Seizure (fit)', reason: 'You reported a seizure.' };
  }
  if (flags.has('rapid_swelling')) {
    return {
      label: 'Fast swelling or possible snake bite',
      reason: 'You reported fast swelling of the face or throat, or a possible snake bite.',
    };
  }
  if (flags.has('deep_or_penetrating')) {
    return { label: 'Deep or penetrating wound', reason: 'You reported a very deep wound.' };
  }
  if (flags.has('eye_injury')) {
    return { label: 'Eye injury', reason: 'You reported an injury to the eye.' };
  }
  if (flags.has('heavy_bleeding')) {
    return { label: 'Heavily bleeding wound', reason: 'You reported bleeding that does not stop.' };
  }
  if (flags.has('major_trauma')) {
    return { label: 'Injury from a major accident', reason: 'You reported a major accident.' };
  }
  if (signs.has('pus') || signs.has('bad_smell')) {
    return {
      label: 'Possible infected wound or abscess',
      reason: 'Pus or a bad smell are common signs of infection.',
    };
  }
  if (cause === 'bite_fight') {
    return {
      label: 'Possible bite wound (puncture)',
      reason: 'Bites leave small punctures that often hide damage under the skin.',
    };
  }
  if (signs.has('swelling') && signs.has('red_hot')) {
    return {
      label: 'Possible infection or inflammation',
      reason: 'Swelling with red, hot skin often means inflammation or infection.',
    };
  }
  if (cause === 'sharp_object' && (signs.has('open_wound') || signs.has('bleeding'))) {
    return { label: 'Cut (laceration)', reason: 'An open wound from a sharp object is a cut.' };
  }
  if (cause === 'insect_tick') {
    return { label: 'Insect or tick bite', reason: 'You reported an insect or tick.' };
  }
  if (cause === 'surgery') {
    return {
      label: 'Problem with a surgical wound',
      reason: 'You reported a wound from an operation.',
    };
  }
  if (signs.has('open_wound')) {
    return { label: 'Open wound (cut or graze)', reason: 'You reported an open wound.' };
  }
  if (SKIN_SIGNS.some((sign) => signs.has(sign))) {
    return {
      label: 'Skin problem',
      reason: 'You reported itching, hair loss or scabs, which point to the skin.',
    };
  }
  if (signs.has('lump') || signs.has('swelling')) {
    return { label: 'Lump or swelling', reason: 'You reported a lump or swelling.' };
  }
  if (signs.has('limping')) {
    return { label: 'Limping or leg problem', reason: 'You reported limping.' };
  }
  return null;
}
