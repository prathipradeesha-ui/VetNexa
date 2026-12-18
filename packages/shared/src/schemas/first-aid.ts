import type { SymptomAnswers } from './questionnaire';

/**
 * What to do on the way to the vet, chosen from the signs the owner reported (the most serious
 * first). Based on the wound first-aid guide in the knowledge base (Merck Veterinary Manual and
 * American Red Cross pet first aid). It is general first aid, not treatment.
 */
export interface FirstAidAdvice {
  title: string;
  steps: string[];
  avoid: string[];
}

const SAFETY =
  'A hurt animal may bite, even its owner. Approach calmly and wrap it in a towel or blanket to carry it.';

const WOUND_AVOID = [
  'Do not use hydrogen peroxide, alcohol or human creams.',
  'Do not give human painkillers: many are poisonous to dogs and cats.',
];

/** The step that replaces "see a vet within a day" when the final result is urgent. */
export const URGENT_STEP = 'Go to a vet now: the result is urgent, so do not wait.';

/**
 * First aid for what the owner reported. When the final result is urgent, any "see a vet
 * within a day" timing is replaced, so the first aid never suggests waiting.
 *
 * ``noWoundSeen``: the photo check saw no open wound. Wound care is then shown only when the
 * owner reported a wound, bleeding or an injury; otherwise general steps are given.
 */
export function firstAidFromAnswers(
  answers: SymptomAnswers | null | undefined,
  skinSuggested = false,
  urgent = false,
  noWoundSeen = false,
): FirstAidAdvice {
  const advice = chooseFirstAid(answers, skinSuggested, noWoundSeen);
  if (!urgent) return advice;
  const waits = (step: string) => /^See a vet/.test(step);
  if (advice.steps.some(waits)) {
    return { ...advice, steps: advice.steps.map((step) => (waits(step) ? URGENT_STEP : step)) };
  }
  // Emergency first aid already says to go now; other advice gets the urgent step first.
  const saysNow = advice.steps.some((step) => /\b(now|straight away)\b/.test(step));
  return saysNow ? advice : { ...advice, steps: [URGENT_STEP, ...advice.steps] };
}

/** General steps when no wound was seen in the photo and none was reported. */
export const GENERAL_FIRST_AID: FirstAidAdvice = {
  title: 'Until a vet can check',
  steps: [
    'Keep your pet calm and stop it licking or scratching the area (a cone helps).',
    'Take a clear photo each day, so you and the vet can see whether it changes.',
    'See a vet if it gets worse, bleeds, swells, smells or your pet seems unwell.',
  ],
  avoid: [
    'Do not use human creams or medicines on your pet.',
    'Do not give human painkillers: many are poisonous to dogs and cats.',
  ],
};

/** Causes that mean an injury, so wound care stays relevant. */
const INJURY_CAUSES = new Set(['accident', 'sharp_object', 'surgery', 'bite_fight']);

function chooseFirstAid(
  answers: SymptomAnswers | null | undefined,
  skinSuggested: boolean,
  noWoundSeen = false,
): FirstAidAdvice {
  const flags = new Set(answers?.redFlags ?? []);
  const signs = new Set(answers?.signs ?? []);
  const cause = answers?.cause;

  if (flags.has('breathing_difficulty') || flags.has('collapse')) {
    return {
      title: 'Breathing trouble or collapse: go now',
      steps: [
        'Phone the nearest clinic and leave straight away.',
        'Keep the airway clear: gently pull the tongue forward if the mouth is open.',
        'Carry your pet flat, on its side, with the head and neck straight.',
        'Keep it warm with a light blanket.',
      ],
      avoid: [
        'Do not muzzle an animal that is struggling to breathe.',
        'Do not give food or water.',
      ],
    };
  }
  if (flags.has('seizure')) {
    return {
      title: 'Seizure (fit)',
      steps: [
        'Move furniture and hard objects away, and keep the room quiet and dim.',
        'Time the seizure. Over 5 minutes, or several in a row, is an emergency.',
        'When it stops, keep your pet calm and go to the vet.',
      ],
      avoid: ['Do not put your hand or anything in its mouth.', 'Do not try to hold it down.'],
    };
  }
  if (flags.has('rapid_swelling')) {
    return {
      title: 'Fast swelling or possible snake bite',
      steps: [
        'Keep your pet as still and calm as you can, and carry it.',
        'Go to the nearest clinic now and phone ahead.',
        'Remove the collar if the neck or face is swelling.',
      ],
      avoid: [
        'Do not cut the bite, suck it or put ice or a tight band on it.',
        'Do not try to catch the snake.',
      ],
    };
  }
  if (flags.has('heavy_bleeding')) {
    return {
      title: 'Stop the bleeding',
      steps: [
        'Press a clean cloth or pad firmly on the wound and keep pressing.',
        'If blood soaks through, add more cloth on top. Do not lift it to look.',
        'If you can, keep pressing in the car while someone drives to the clinic.',
        SAFETY,
      ],
      avoid: ['Do not use a tight band (tourniquet) unless a vet tells you to.', ...WOUND_AVOID],
    };
  }
  if (flags.has('deep_or_penetrating')) {
    return {
      title: 'Deep wound or something stuck in it',
      steps: [
        'Leave anything stuck in the wound where it is and pad around it.',
        'Cover the wound loosely with a clean, damp cloth.',
        'Keep your pet still and carry it to the clinic.',
        SAFETY,
      ],
      avoid: ['Do not pull out an object stuck in the wound.', ...WOUND_AVOID],
    };
  }
  if (flags.has('major_trauma')) {
    return {
      title: 'After an accident or fall',
      steps: [
        'Move your pet only to get it out of danger, sliding it onto a board or blanket.',
        'Keep the back and neck as straight as you can.',
        'Press a clean cloth on any bleeding and keep your pet warm.',
        'Go to the clinic even if it seems fine: injuries inside the body may not show.',
        SAFETY,
      ],
      avoid: ['Do not let it walk or run around.', 'Do not give food, water or medicines.'],
    };
  }
  if (flags.has('eye_injury')) {
    return {
      title: 'Eye injury',
      steps: [
        'Stop your pet rubbing or pawing the eye (a cone or holding its paws helps).',
        'If there is dirt in the eye, rinse gently with clean, lukewarm water or saline.',
        'Go to the vet now: eyes can get worse within hours.',
      ],
      avoid: [
        'Do not put human eye drops or creams in the eye.',
        'Do not try to remove anything stuck in the eye.',
      ],
    };
  }
  if (signs.has('pus') || signs.has('bad_smell')) {
    return {
      title: 'Possible infection or abscess',
      steps: [
        'Gently clean around the wound with clean water or saline.',
        'Stop your pet licking it (a cone or a clean T-shirt helps).',
        'See a vet within a day: infections usually need treatment.',
      ],
      avoid: ['Do not squeeze or burst a swelling.', ...WOUND_AVOID],
    };
  }
  if (cause === 'bite_fight') {
    return {
      title: 'Bite wound',
      steps: [
        'Rinse the bite well with clean water or saline.',
        'Press a clean cloth on it if it is bleeding.',
        'See a vet within a day, even if it looks small: bites often hide damage and infect.',
        'If the other animal was a stray or unknown, tell the vet (rabies risk).',
      ],
      avoid: WOUND_AVOID,
    };
  }
  const skin = (['hair_loss', 'itching', 'scabs'] as const).some((sign) => signs.has(sign));
  if (skinSuggested || (skin && !signs.has('open_wound') && !signs.has('bleeding'))) {
    return {
      title: 'Skin problem',
      steps: [
        'Stop your pet scratching or licking the area (a cone helps).',
        'Wash your hands after touching it, and keep it apart from other pets until a vet checks it: some skin problems, such as mange, spread.',
        'Keep up flea and tick treatment.',
      ],
      avoid: [
        'Do not use human creams, shampoos or medicines on the skin.',
        'Do not shave or cut the area yourself.',
      ],
    };
  }
  const woundReported =
    signs.has('open_wound') || signs.has('bleeding') || (cause ? INJURY_CAUSES.has(cause) : false);
  if (noWoundSeen && !woundReported) return GENERAL_FIRST_AID;
  return {
    title: 'Caring for the wound until you see a vet',
    steps: [
      'If it is bleeding, press a clean cloth firmly on it for several minutes.',
      'Rinse gently with clean water or saline.',
      'Stop your pet licking it (a cone or a clean T-shirt helps).',
      'See a vet if it is deep, longer than about 1 cm, swollen, hot or smelly.',
    ],
    avoid: WOUND_AVOID,
  };
}
