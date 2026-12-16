/**
 * Display words that need no form checking. They live apart from the schemas so a page that only
 * shows them, like the home page, does not have to download the form-checking library at start-up.
 * Import them from '@vetnexa/shared/labels'; the main package exports them too.
 */
import type { Species } from './enums';
import type { AgeGroup } from './schemas/rescue-adoption';

export const SPECIES_LABELS: Record<Species, string> = {
  DOG: 'Dog',
  CAT: 'Cat',
};

export const AGE_GROUP_LABELS: Record<AgeGroup, string> = {
  BABY: 'Baby (under 6 months)',
  YOUNG: 'Young (6 months – 2 years)',
  ADULT: 'Adult (2 – 8 years)',
  SENIOR: 'Senior (8 years +)',
};
