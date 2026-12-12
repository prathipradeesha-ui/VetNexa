import { useEffect } from 'react';
import { matchPath, useLocation } from 'react-router';
import { useCurrentUser } from '../../features/auth/useAuth';

const SITE = 'VetNexa';
const HOME_TITLE = 'VetNexa – Rescue, adoption and care for dogs and cats';

/**
 * Browser tab title for each page, so tabs, history and screen readers say where you are
 * (WCAG 2.4.2 "Page titled"). The first matching pattern wins, so specific paths come first.
 */
const TITLES: [pattern: string, title: string][] = [
  ['/', HOME_TITLE],
  ['/about', 'About us'],
  ['/clinics', 'Find a veterinary clinic'],
  ['/clinics/:slug', 'Clinic details'],
  ['/adopt', 'Adopt a dog or cat'],
  ['/adopt/rescues/:id', 'Rescue profile'],
  ['/adopt/:id', 'Adopt this animal'],
  ['/emergency', 'Emergency help'],
  ['/assistant', 'Ask VetNexa'],
  ['/feedback', 'Usability survey'],
  ['/contact', 'Contact us'],
  ['/photo-credits', 'Photo credits'],
  ['/login', 'Sign in'],
  ['/register', 'Create an account'],
  ['/dashboard', 'Dashboard'],
  ['/dashboard/pets', 'My pets'],
  ['/dashboard/pets/new', 'Add a pet'],
  ['/dashboard/pets/:petId/edit', 'Edit pet'],
  ['/dashboard/pets/:petId/records/new', 'Add a health record'],
  ['/dashboard/pets/:petId/records/:recordId/edit', 'Edit health record'],
  ['/dashboard/pets/:petId', 'Pet profile'],
  ['/dashboard/patients/:petId', 'Patient record'],
  ['/dashboard/assessments', 'Wound checks'],
  ['/dashboard/assessments/new', 'New wound check'],
  ['/dashboard/assessments/:id', 'Wound check result'],
  ['/dashboard/consultations', 'Consultations'],
  ['/dashboard/consultations/new', 'Book a consultation'],
  ['/dashboard/consultations/:id', 'Consultation details'],
  ['/dashboard/applications', 'My adoption applications'],
  ['/dashboard/assistant', 'Ask VetNexa'],
  ['/dashboard/account', 'My account'],
  ['/dashboard/rescue', 'Rescue board'],
  ['/dashboard/rescue/new', 'Report an animal'],
  ['/dashboard/rescue/:id', 'Rescue report'],
  ['/dashboard/listings', 'Adoption listings'],
  ['/dashboard/listings/new', 'List an animal'],
  ['/dashboard/listings/:id/edit', 'Edit listing'],
  ['/dashboard/listings/:id', 'Manage listing'],
  ['/dashboard/rescue-profile', 'Rescue profile'],
  ['/dashboard/admin', 'Administration'],
  ['/dashboard/admin/users', 'Users – Administration'],
  ['/dashboard/admin/clinics', 'Clinics – Administration'],
  ['/dashboard/admin/clinics/new', 'Add a clinic – Administration'],
  ['/dashboard/admin/clinics/:id', 'Edit clinic – Administration'],
  ['/dashboard/admin/reviews', 'Reviews – Administration'],
  ['/dashboard/admin/rescue-reviews', 'Rescue reviews – Administration'],
  ['/dashboard/admin/messages', 'Messages – Administration'],
  ['/dashboard/admin/usability', 'Usability results – Administration'],
];

/** Rescuers look after rescued animals, so their pet pages use their own words. */
const RESCUER_TITLES: Record<string, string> = {
  'My pets': 'Animals in my care',
  'Add a pet': 'Add an animal',
  'Edit pet': 'Edit animal',
  'Pet profile': 'Animal profile',
};

/** Title for a path; unknown paths are the "page not found" page. */
export function titleFor(pathname: string, role?: string) {
  const match = TITLES.find(([pattern]) => matchPath(pattern, pathname));
  if (!match) return `Page not found – ${SITE}`;
  const title = (role === 'RESCUER' && RESCUER_TITLES[match[1]]) || match[1];
  return title === HOME_TITLE ? HOME_TITLE : `${title} – ${SITE}`;
}

/** Keeps document.title in step with the current page. Renders nothing. */
export function PageTitle() {
  const { pathname } = useLocation();
  const { data: user } = useCurrentUser();
  const role = user?.role;
  useEffect(() => {
    document.title = titleFor(pathname, role);
  }, [pathname, role]);
  return null;
}
