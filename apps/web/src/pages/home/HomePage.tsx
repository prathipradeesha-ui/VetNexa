import {
  Siren,
  ArrowRight,
  BellRing,
  Bot,
  CalendarCheck,
  Camera,
  ClipboardList,
  HeartHandshake,
  Hospital,
  LayoutDashboard,
  MapPin,
  PawPrint,
  ShieldCheck,
  Smartphone,
  Star,
  Stethoscope,
  Users,
} from 'lucide-react';
import { Link } from 'react-router';
import { HeroPreview } from './HeroPreview';
import './home.css';

const audiences = [
  {
    icon: HeartHandshake,
    title: 'Rescuers and welfare organisations',
    text: 'Take on rescue reports from the public, list rescued animals for adoption and choose the right new home.',
  },
  {
    icon: PawPrint,
    title: 'Pet owners and adopters',
    text: 'Report an animal in need, adopt a rescued dog or cat, and keep its vaccinations and vet visits in one place.',
  },
  {
    icon: Stethoscope,
    title: 'Veterinarians',
    text: 'See a patient’s history before the consultation and record treatment notes owners can follow.',
  },
  {
    icon: Hospital,
    title: 'Clinics',
    text: 'Show your services, opening hours and emergency availability to people searching nearby.',
  },
];

const features = [
  {
    icon: Siren,
    title: 'Rescue reports',
    text: 'Anyone can report an injured or abandoned animal. A rescuer takes it on, sees the exact spot and marks it rescued.',
  },
  {
    icon: HeartHandshake,
    title: 'Free adoption',
    text: 'Adoption ads with up to five photos. Rescuers read each application and choose the new home.',
  },
  {
    icon: Star,
    title: 'Rescue profiles and reviews',
    text: 'Each rescue has a public profile, with star ratings and reviews from adopters.',
  },
  {
    icon: MapPin,
    title: 'Emergency help',
    text: 'First-aid steps that work even offline, plus the nearest emergency clinic with directions.',
  },
  {
    icon: Camera,
    title: 'AI wound assessment',
    text: 'Upload a photo of a dog or cat wound for a preliminary assessment and next steps.',
  },
  {
    icon: Hospital,
    title: 'Clinic discovery',
    text: 'Find clinics by city and service, see opening hours and read honest reviews.',
  },
  {
    icon: CalendarCheck,
    title: 'Consultations',
    text: 'Request in-person or video consultations with verified veterinarians.',
  },
  {
    icon: ClipboardList,
    title: 'Pet profiles and health records',
    text: 'Breed, age, weight and photos, with a timeline of vaccinations, treatments and medication.',
  },
  {
    icon: BellRing,
    title: 'Care reminders',
    text: 'Reminders before vaccinations, medication and follow-up checks are due.',
  },
  {
    icon: Bot,
    title: 'Pet-care assistant',
    text: 'Ask everyday questions about feeding, grooming, vaccination and behaviour.',
  },
  {
    icon: LayoutDashboard,
    title: 'Role-based dashboards',
    text: 'Rescuers, owners, vets and administrators each see exactly what they need.',
  },
  {
    icon: Smartphone,
    title: 'Install on your phone',
    text: 'Add VetNexa to your home screen and use it like an app, with emergency help offline.',
  },
];

const steps = [
  {
    title: 'Take a clear photo',
    text: 'Photograph the wound in good light. VetNexa checks the image is sharp and bright enough to assess.',
  },
  {
    title: 'Get a preliminary assessment',
    text: 'The model suggests the most likely wound type and how urgent it may be, with its confidence shown plainly.',
  },
  {
    title: 'Know what to do next',
    text: 'You receive first-aid guidance and, when needed, a recommendation to see a vet with nearby clinics listed.',
  },
];

export function HomePage() {
  return (
    <>
      {/* ── Hero ── */}
      <section className="hero">
        <div className="container hero__grid">
          <div className="hero__content">
            <span className="eyebrow">Rescue, welfare and healthcare for dogs and cats</span>
            <h1 className="hero__title">
              Every dog and cat in need,{' '}
              <span className="hero__title-accent">from rescue to a new home.</span>
            </h1>
            <p className="lead hero__lead">
              VetNexa is built for animal rescuers and welfare organisations. Take on rescue reports
              from the public, find rescued animals caring homes, and reach the right vet when it
              matters, with pet owners, veterinarians and clinics on the same platform.
            </p>
            <div className="hero__actions">
              <Link to="/register?role=RESCUER" className="btn btn--primary">
                Join as a rescuer <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link to="/adopt" className="btn btn--secondary">
                Adopt an animal
              </Link>
              <Link to="/emergency" className="btn btn--emergency">
                <Siren size={18} aria-hidden="true" /> Emergency help
              </Link>
            </div>
            <ul className="hero__points">
              <li>
                <ShieldCheck size={18} aria-hidden="true" /> Verified veterinarians only
              </li>
              <li>
                <Users size={18} aria-hidden="true" /> Built for rescuers, welfare groups, vets and
                owners
              </li>
            </ul>
          </div>
          <HeroPreview />
        </div>
      </section>

      {/* ── Who it is for ── */}
      <section className="section" aria-labelledby="audiences-heading">
        <div className="container">
          <div className="section__header">
            <span className="eyebrow">One platform, four communities</span>
            <h2 id="audiences-heading">Designed around everyone who cares for animals</h2>
          </div>
          <div className="audience-grid">
            {audiences.map(({ icon: Icon, title, text }) => (
              <article key={title} className="audience-card">
                <span className="icon-tile">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section id="features" className="section section--tint" aria-labelledby="features-heading">
        <div className="container">
          <div className="section__header section__header--center">
            <span className="eyebrow">Features</span>
            <h2 id="features-heading">From rescue report to forever home</h2>
            <p className="muted">
              From the first rescue report to adoption and the vet visits that follow, each module
              works with the others so information is entered once and used everywhere.
            </p>
          </div>
          <div className="feature-grid">
            {features.map(({ icon: Icon, title, text }) => (
              <article key={title} className="feature-card">
                <Icon size={22} className="feature-card__icon" aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── AI assessment ── */}
      <section id="how-it-works" className="section" aria-labelledby="ai-heading">
        <div className="container ai-grid">
          <div>
            <span className="eyebrow">AI wound assessment</span>
            <h2 id="ai-heading">Earlier answers when a dog or cat is hurt</h2>
            <p className="muted">
              Not sure if a cut or sore needs a vet tonight or can wait until morning? VetNexa’s
              image model gives a quick, cautious first opinion. The emergency check works without
              an account, so rescuers can use it in the field; signed-in rescuers and pet owners can
              save checks to an animal’s history and share them with the vet they book.
            </p>
            <ol className="steps">
              {steps.map((step, index) => (
                <li key={step.title} className="steps__item">
                  <span className="steps__number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <aside className="safety-card" aria-labelledby="safety-heading">
            <ShieldCheck size={28} aria-hidden="true" />
            <h3 id="safety-heading">Decision support, not a diagnosis</h3>
            <p>
              The assessment is a research prototype designed to support, never replace, a
              veterinarian. Every result shows how confident the model is, and when it is unsure it
              says so instead of guessing.
            </p>
            <ul>
              <li>Moderate or severe results always recommend a vet visit</li>
              <li>Blurry or dark photos are rejected rather than misread</li>
              <li>Model accuracy and limitations are published openly</li>
              <li>
                The current model was trained on computer-made test images and has not yet been
                validated on real wound photos
              </li>
            </ul>
          </aside>
        </div>
      </section>

      {/* ── Call to action ── */}
      <section className="cta-band">
        <div className="container cta-band__inner">
          <div>
            <h2>Help more animals find safe homes</h2>
            <p>
              Free for rescuers, welfare organisations and pet owners. An administrator approves
              each rescuer account, and veterinarians join after their licence is checked.
            </p>
          </div>
          <div className="cta-band__actions">
            <Link to="/register?role=RESCUER" className="btn btn--light">
              Join as a rescuer
            </Link>
            <Link to="/register" className="cta-band__link">
              I’m a pet owner <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/register?role=VET" className="cta-band__link">
              I’m a veterinarian <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
