import { AGE_GROUP_LABELS, SPECIES_LABELS } from '@vetnexa/shared/labels';
import {
  ArrowRight,
  BadgeCheck,
  Camera,
  ClipboardList,
  HeartHandshake,
  Heart,
  Hospital,
  ListChecks,
  MapPin,
  MessageCircleQuestion,
  Navigation,
  PawPrint,
  ScanSearch,
  ShieldCheck,
  Siren,
  Smartphone,
  Stethoscope,
  WifiOff,
} from 'lucide-react';
import { Link } from 'react-router';
import { useListings } from '../../features/adoption/useAdoption';
import { useCurrentUser } from '../../features/auth/useAuth';
import { useClinicSearch } from '../../features/clinics/useClinics';
import './home.css';

const audiences = [
  {
    icon: HeartHandshake,
    title: 'Rescuers and welfare organisations',
    to: '/register?role=RESCUER',
    action: 'Join as a rescuer',
    text: 'Take on rescue reports from the public, keep each animal’s health record and list rescued animals for adoption.',
  },
  {
    icon: PawPrint,
    title: 'Pet owners and adopters',
    to: '/register',
    action: 'Join as a pet owner',
    text: 'Check a wound or skin problem, keep vaccinations and vet visits in one place, and adopt a rescued dog or cat.',
  },
  {
    icon: Stethoscope,
    title: 'Veterinarians',
    to: '/register?role=VET',
    action: 'Join as a veterinarian',
    text: 'See a patient’s history and earlier wound checks before the consultation, and record treatment notes.',
  },
  {
    icon: Hospital,
    title: 'Clinics',
    to: '/clinics',
    action: 'Browse clinics',
    text: 'Show services, opening hours and emergency availability to people searching nearby.',
  },
];

const emergencySteps = [
  {
    icon: Camera,
    title: 'Take a photo',
    text: 'One tap opens the camera, or choose a photo from the gallery. VetNexa first checks the photo is clear and shows a dog or cat.',
  },
  {
    icon: ListChecks,
    title: 'Answer a few questions',
    text: 'Tap any danger signs. If the photo cannot tell enough, VetNexa asks the follow-up questions that matter for this case.',
  },
  {
    icon: Navigation,
    title: 'Get first aid and the nearest vet',
    text: 'See how urgent it is, the possible problem, first aid for the way, and the closest clinics on a map with directions.',
  },
];

const features: { icon: typeof Camera; title: string; text: string; to?: string }[] = [
  {
    icon: ScanSearch,
    title: 'Wound and skin check',
    to: '/emergency#wound-check-title',
    text: 'Photo plus symptoms give a cautious triage: routine, see a vet, urgent, or unable to assess.',
  },
  {
    icon: MapPin,
    title: 'Nearest clinics, live',
    to: '/clinics',
    text: 'Your position on a map with vets nearby, call buttons and directions in Google Maps.',
  },
  {
    icon: Siren,
    title: 'Rescue reports',
    to: '/emergency#report-title',
    text: 'Anyone can report an animal in need, with its location and wound check. Rescuers take it on.',
  },
  {
    icon: HeartHandshake,
    title: 'Free adoption',
    to: '/adopt',
    text: 'Adoption ads with photos. Rescuers read each application and choose the new home.',
  },
  {
    icon: ClipboardList,
    title: 'Health records',
    text: 'Profiles for pets and rescued animals, with vaccinations, treatments and reminders.',
  },
  {
    icon: Stethoscope,
    title: 'Vet consultations',
    text: 'Book in-person or video consultations with veterinarians.',
  },
  {
    icon: MessageCircleQuestion,
    title: 'Pet-care assistant',
    to: '/assistant',
    text: 'Everyday questions answered from a reviewed knowledge base, with sources.',
  },
  {
    icon: Smartphone,
    title: 'Works on any phone',
    text: 'Install it on the home screen; first aid and clinic numbers still work offline.',
  },
];

const rescueSteps = [
  {
    title: 'Report',
    text: 'Anyone can report an animal in need, with its location and an attached wound check.',
  },
  {
    title: 'Rescue',
    text: 'A rescuer takes the case on, sees the exact spot and the nearest clinic, and records the outcome.',
  },
  {
    title: 'Care',
    text: 'Each rescued animal gets a health record for treatments, vaccinations and reminders.',
  },
  { title: 'Adopt', text: 'Publish an adoption ad, read applications and choose the new home.' },
];

/** Real numbers from the live system; a dash while loading or if they cannot be read. */
function LiveFacts() {
  const clinics = useClinicSearch({});
  const listings = useListings({});
  const clinicList = clinics.data?.clinics ?? [];
  const emergency = clinicList.filter((c) => c.hasEmergency || c.isOpen24Hours).length;
  const facts = [
    { icon: Hospital, value: clinics.data ? clinicList.length : null, label: 'vet clinics listed' },
    {
      icon: Siren,
      value: clinics.data ? emergency : null,
      label: 'with emergency or 24-hour care',
    },
    {
      icon: PawPrint,
      value: listings.data ? listings.data.listings.length : null,
      label: 'rescued animals waiting for a home',
    },
    { icon: Heart, value: 'Free', label: 'for rescuers, welfare groups and pet owners' },
  ];
  return (
    <section className="facts" aria-label="VetNexa today">
      <div className="container facts__grid">
        {facts.map(({ icon: Icon, value, label }) => (
          <p key={label} className="facts__item">
            <span className="facts__icon" aria-hidden="true">
              <Icon size={20} />
            </span>
            <span className="facts__text">
              <strong>{value ?? '–'}</strong>
              <span>{label}</span>
            </span>
          </p>
        ))}
      </div>
    </section>
  );
}

/** The three newest adoption ads, straight from the adoption board. */
function WaitingForHome() {
  const { data, isError } = useListings({});
  const latest = data?.listings.slice(0, 3) ?? [];
  if (isError || (data && latest.length === 0)) return null;
  return (
    <section className="section" aria-labelledby="waiting-heading">
      <div className="container">
        <div className="section__header section__header--split">
          <div>
            <span className="eyebrow">Adoption</span>
            <h2 id="waiting-heading">Waiting for a home</h2>
          </div>
          <Link to="/adopt" className="btn btn--secondary">
            See all animals <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
        <ul className="waiting-grid">
          {(data ? latest : [null, null, null]).map((listing, index) =>
            listing ? (
              <li key={listing.id}>
                <Link to={`/adopt/${listing.id}`} className="waiting-card">
                  {listing.photoUrl ? (
                    <img src={listing.photoUrl} alt="" loading="lazy" />
                  ) : (
                    <span className="waiting-card__no-photo" aria-hidden="true">
                      <PawPrint size={36} />
                    </span>
                  )}
                  <span className="waiting-card__body">
                    <strong>{listing.name}</strong>
                    <span>
                      {SPECIES_LABELS[listing.species]} · {AGE_GROUP_LABELS[listing.ageGroup]} ·{' '}
                      {listing.city}
                    </span>
                  </span>
                </Link>
              </li>
            ) : (
              <li key={index} className="waiting-card waiting-card--loading" aria-hidden="true" />
            ),
          )}
        </ul>
      </div>
    </section>
  );
}

export function HomePage() {
  // Signed-in visitors go to their dashboard instead of being asked to join again.
  const { data: user } = useCurrentUser();
  const dashboardLabel =
    user?.role === 'RESCUER' ? 'Go to my rescue dashboard' : 'Go to my dashboard';
  return (
    <>
      {/* ── Hero ── */}
      <section className="hero">
        <div className="container hero__grid">
          <div className="hero__content">
            <span className="hero__pill">
              <MapPin size={16} aria-hidden="true" /> Made for dogs and cats in Sri Lanka
            </span>
            <h1 className="hero__title">
              Every dog and cat in need,{' '}
              <span className="hero__title-accent">from rescue to a new home.</span>
            </h1>
            <p className="lead hero__lead phone-only">
              Check a wound with a photo, find the nearest vet, and manage rescues and adoptions in
              one place.
            </p>
            <p className="lead hero__lead phone-hide">
              VetNexa helps rescuers and welfare organisations respond faster: check a wound with a
              photo, find the nearest vet, manage rescue cases and find rescued animals a caring
              home, with pet owners and veterinarians on the same platform.
            </p>
            <div className="hero__actions">
              {user ? (
                <Link to="/dashboard" className="btn btn--primary">
                  {dashboardLabel} <ArrowRight size={18} aria-hidden="true" />
                </Link>
              ) : (
                // Rescuer is pre-selected on the sign-up page; owners and vets can switch there.
                <Link to="/register?role=RESCUER" className="btn btn--primary">
                  Create a free account <ArrowRight size={18} aria-hidden="true" />
                </Link>
              )}
              <Link to="/emergency" className="btn btn--emergency">
                <Siren size={18} aria-hidden="true" /> Emergency help
              </Link>
            </div>
            {!user && (
              <p className="hero__signin">
                Already have an account? <Link to="/login">Sign in</Link>
              </p>
            )}
            <ul className="hero__points">
              <li>
                <BadgeCheck size={18} aria-hidden="true" /> Free to use
              </li>
              <li>
                <ShieldCheck size={18} aria-hidden="true" /> No account needed in an emergency
              </li>
              <li>
                <WifiOff size={18} aria-hidden="true" /> First aid works offline
              </li>
            </ul>
          </div>

          <div className="hero-photos">
            <img
              className="hero-photos__main"
              src="/images/home/sudu.webp"
              alt="A street dog looking out over the hills in Sri Lanka"
              width={1000}
              height={666}
              fetchPriority="high"
            />
            <img
              className="hero-photos__side"
              src="/images/home/luna.webp"
              alt="A tabby cat with blue eyes"
              width={832}
              height={1000}
            />
            <img
              className="hero-photos__small"
              src="/images/home/kalu.webp"
              alt="A black puppy sitting on sand"
              width={750}
              height={1000}
            />
            <Link to="/emergency" className="hero-photos__badge">
              <Camera size={18} aria-hidden="true" />
              <span>
                <strong>Hurt animal?</strong> Photo check, first aid and the nearest vet
              </span>
            </Link>
          </div>
        </div>
      </section>

      <LiveFacts />

      {/* ── Emergency flow ── */}
      <section className="section" aria-labelledby="emergency-heading">
        <div className="container">
          <div className="section__header section__header--center">
            <span className="eyebrow">Emergency help, no account needed</span>
            <h2 id="emergency-heading">When a dog or cat is hurt, three steps</h2>
          </div>
          <ol className="flow">
            {emergencySteps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="flow__step">
                <span className="flow__head">
                  <span className="flow__icon">
                    <Icon size={24} aria-hidden="true" />
                  </span>
                  <span className="flow__number" aria-hidden="true">
                    {index + 1}
                  </span>
                </span>
                <span className="sr-only">Step {index + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <p className="flow__cta">
            <Link to="/emergency" className="btn btn--emergency">
              <Siren size={18} aria-hidden="true" /> Open emergency help
            </Link>
          </p>
        </div>
      </section>

      {/* ── Rescue band ── */}
      <section className="section section--tint" aria-labelledby="rescue-heading">
        <div className="container rescue-band">
          <img
            src="/images/home/rani.webp"
            alt="A mother dog standing beside her puppies as they eat"
            width={1000}
            height={666}
            loading="lazy"
          />
          <div>
            <span className="eyebrow">Built for rescuers and welfare organisations</span>
            <h2 id="rescue-heading">From the first report to a forever home</h2>
            <ol className="rescue-steps">
              {rescueSteps.map(({ title, text }) => (
                <li key={title}>
                  <strong>{title}</strong>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
            <Link to={user ? '/dashboard' : '/register?role=RESCUER'} className="btn btn--primary">
              {user ? dashboardLabel : 'Join as a rescuer'}{' '}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <WaitingForHome />

      {/* ── Who it is for ── */}
      <section className="section section--tint" aria-labelledby="audiences-heading">
        <div className="container">
          <div className="section__header">
            <span className="eyebrow">One platform, four communities</span>
            <h2 id="audiences-heading">Designed around everyone who cares for animals</h2>
          </div>
          <div className="audience-grid">
            {audiences.map(({ icon: Icon, title, text, to, action }) => (
              <article key={title} className="audience-card">
                <span className="icon-tile">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
                {/* Signed-in visitors already have an account, so only non-sign-up links show. */}
                {(!user || !to.startsWith('/register')) && (
                  <Link to={to} className="audience-card__link">
                    {action} <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section id="features" className="section" aria-labelledby="features-heading">
        <div className="container">
          <div className="section__header section__header--center">
            <span className="eyebrow">Features</span>
            <h2 id="features-heading">Everything in one place</h2>
            <p className="muted">
              Each module works with the others, so information is entered once and used everywhere:
              a wound check can travel with a rescue report, and a rescued animal’s record follows
              it to adoption.
            </p>
          </div>
          <div className="feature-grid">
            {features.map(({ icon: Icon, title, text, to }) => (
              <article key={title} className="feature-card">
                <span className="feature-card__icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <h3>
                  {to ? (
                    <Link to={to} className="feature-card__link">
                      {title}
                    </Link>
                  ) : (
                    title
                  )}
                </h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── How the AI works, honestly ── */}
      <section id="how-it-works" className="section section--tint" aria-labelledby="ai-heading">
        <div className="container ai-grid">
          <div>
            <span className="eyebrow">How the check works</span>
            <h2 id="ai-heading">Cautious AI that knows its limits</h2>
            <p className="muted">
              VetNexa combines several checks and only trusts the evidence that is reliable for each
              photo. It never says an animal is healthy, and when it cannot tell, it says so.
            </p>
            <ul className="ai-points">
              <li>
                <strong>Photo checks:</strong> the photo must be clear and show a dog or cat; photos
                unlike anything the models know are set aside instead of guessed at.
              </li>
              <li>
                <strong>Skin-condition model:</strong> trained on real photos of dogs and cats to
                suggest conditions such as mange, ringworm or dermatitis.
              </li>
              <li>
                <strong>Your answers:</strong> danger signs always make the result urgent, and the
                symptoms you describe are weighed with the photo.
              </li>
              <li>
                <strong>Result:</strong> how urgent it is, the possible problem, first aid and the
                nearest clinics.
              </li>
            </ul>
          </div>
          <aside className="safety-card" aria-labelledby="safety-heading">
            <ShieldCheck size={28} aria-hidden="true" />
            <h3 id="safety-heading">Decision support, not a diagnosis</h3>
            <p>
              Every result is a preliminary check to help you act quickly and safely. It never
              replaces a veterinarian.
            </p>
            <ul>
              <li>Danger signs always lead to “go to a vet now”</li>
              <li>Blurry, dark or unsuitable photos are rejected rather than misread</li>
              <li>Each result shows how much each piece of evidence counted</li>
              <li>
                The wound-type photo model is still in testing on real photos, and results say so
                clearly
              </li>
            </ul>
          </aside>
        </div>
      </section>

      {/* ── Call to action ── */}
      <section className="cta-band">
        <div className="container cta-band__inner">
          <img
            className="cta-band__photo"
            src="/images/home/pepper-and-salt.webp"
            alt=""
            width={1000}
            height={664}
            loading="lazy"
          />
          <div>
            <h2>Help more animals find safe homes</h2>
            <p>
              Free for rescuers, welfare organisations, pet owners and veterinarians. Sign up and
              start straight away.
            </p>
          </div>
          <div className="cta-band__actions">
            {user ? (
              <Link to="/dashboard" className="btn btn--light">
                {dashboardLabel}
              </Link>
            ) : (
              <>
                <Link to="/register?role=RESCUER" className="btn btn--light">
                  Join as a rescuer
                </Link>
                <Link to="/register" className="cta-band__link">
                  I’m a pet owner <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link to="/register?role=VET" className="cta-band__link">
                  I’m a veterinarian <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link to="/login" className="cta-band__link">
                  Already have an account? Sign in <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
