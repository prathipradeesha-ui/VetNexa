import {
  ArrowRight,
  BookOpenCheck,
  Building2,
  CheckCircle2,
  Eye,
  FileHeart,
  HeartHandshake,
  HeartPulse,
  Home,
  Lock,
  MessageCircleQuestion,
  Phone,
  Scale,
  ScanSearch,
  ShieldCheck,
  Siren,
  Stethoscope,
  UserRound,
  Users,
} from 'lucide-react';
import { Link } from 'react-router';
import { site } from '../../config/site';
import '../pages.css';

const audiences = [
  { icon: HeartHandshake, label: 'Rescuers and welfare groups' },
  { icon: Users, label: 'Pet owners and adopters' },
  { icon: Stethoscope, label: 'Veterinarians and clinics' },
];

const mission = [
  {
    icon: Siren,
    title: 'A hurt animal is found',
    problem: 'The person who finds it rarely knows whether it needs a vet tonight or can wait.',
    answer: 'Emergency help gives first aid, a cautious photo check and the nearest clinics.',
  },
  {
    icon: HeartHandshake,
    title: 'Rescuers hear too late',
    problem: 'News of an animal in need often reaches rescuers by chance, hours or days later.',
    answer: 'Anyone can report an animal, and approved rescuers see the report and take it on.',
  },
  {
    icon: Home,
    title: 'A rescued animal needs a home',
    problem: 'Finding a caring adopter takes time that rescuers rarely have.',
    answer: 'Rescuers list animals for adoption and receive applications online.',
  },
  {
    icon: FileHeart,
    title: 'Health records are scattered',
    problem: 'Vaccinations and treatments are kept on paper cards and phone photos.',
    answer: 'Owners keep health records in one place and choose which vet can see them.',
  },
];

const offers = [
  {
    icon: Siren,
    title: 'Emergency help',
    text: 'First aid, a quick photo check and the nearest clinics, without an account.',
    to: '/emergency',
  },
  {
    icon: HeartHandshake,
    title: 'Rescue reports',
    text: 'Anyone can report an animal in need, and approved rescuers take the case on.',
    to: '/emergency#report-title',
  },
  {
    icon: FileHeart,
    title: 'Adoption',
    text: 'Rescued dogs and cats listed by registered rescuers, with online applications.',
    to: '/adopt',
  },
  {
    icon: Building2,
    title: 'Clinic directory',
    text: 'Vet clinics in Sri Lanka with hours, services, phone numbers and directions.',
    to: '/clinics',
  },
  {
    icon: ScanSearch,
    title: 'Wound and skin check',
    text: 'A cautious first look that combines a photo with your answers, never a diagnosis.',
    to: '/emergency#wound-check-title',
  },
  {
    icon: MessageCircleQuestion,
    title: 'Ask VetNexa',
    text: 'Answers to common dog and cat care questions from VetNexa’s own care articles.',
    to: '/assistant',
  },
];

const values = [
  {
    icon: HeartPulse,
    title: 'Animal welfare first',
    text: 'Every feature is judged by one question: does it help an animal get the right care sooner?',
  },
  {
    icon: ShieldCheck,
    title: 'Safe, honest AI',
    text: 'Our AI supports decisions but never replaces a veterinarian. It says how strongly a photo matched what it learned, and says so when it is not sure.',
  },
  {
    icon: Lock,
    title: 'Privacy by design',
    text: 'Medical records are visible only to the owner and the vets they consult. We never sell personal data.',
  },
  {
    icon: Scale,
    title: 'Trust and transparency',
    text: 'Vets register with their licence number, owners choose which vet sees each pet’s records, and reviews are moderated fairly.',
  },
];

const aiPoints = [
  'Emergency signs always lead to “go to a vet now”, whatever the photo shows.',
  'Blurry, dark or unsuitable photos are set aside instead of guessed at.',
  'Photo results are described as weak, moderate or strong matches, not as chances or diagnoses.',
];

export function AboutPage() {
  return (
    <>
      <section className="page-hero about-hero">
        <div className="container about-hero__grid">
          <div>
            <span className="eyebrow">About VetNexa</span>
            <h1>Helping rescuers give every animal a second chance</h1>
            <p className="lead">
              VetNexa is an animal welfare and AI-assisted healthcare platform for dogs and cats in
              Sri Lanka. It is built first for rescuers and welfare organisations, so they can reach
              animals in need sooner and find them the homes they deserve.
            </p>
            <ul className="about-audiences" aria-label="Who VetNexa is for">
              {audiences.map(({ icon: Icon, label }) => (
                <li key={label}>
                  <Icon size={16} aria-hidden="true" /> {label}
                </li>
              ))}
            </ul>
          </div>
          <figure className="about-hero__figure">
            <img
              className="about-hero__photo"
              src="/images/about/sigiriya.webp"
              alt="A local dog standing on a hilltop with Sigiriya rock behind it"
              width={1000}
              height={666}
            />
            <figcaption>Sigiriya, Sri Lanka. Photo: Abishek Palraj, CC BY-SA 4.0</figcaption>
          </figure>
        </div>
      </section>

      <section className="section" aria-labelledby="mission-heading">
        <div className="container">
          <div className="section__header">
            <span className="eyebrow">Our mission</span>
            <h2 id="mission-heading">Reach every animal in need sooner</h2>
            <p className="muted about-mission__intro">
              Four everyday problems shaped VetNexa. Each one has a clear answer on the platform.
            </p>
          </div>
          <ol className="about-mission">
            {mission.map(({ icon: Icon, title, problem, answer }) => (
              <li key={title} className="card about-mission__item">
                <span className="about-mission__icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <h3>{title}</h3>
                <p className="about-mission__problem">{problem}</p>
                <p className="about-mission__answer">
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{answer}</span>
                </p>
              </li>
            ))}
          </ol>
          <figure className="about-vision">
            <Eye size={28} aria-hidden="true" />
            <div>
              <figcaption>Our vision</figcaption>
              <blockquote>
                No dog or cat in need goes unnoticed, every rescued animal finds a caring home, and
                everyone looking after one can reach trustworthy veterinary advice.
              </blockquote>
            </div>
          </figure>
        </div>
      </section>

      <section className="section section--tint" aria-labelledby="offers-heading">
        <div className="container">
          <div className="section__header">
            <span className="eyebrow">What VetNexa brings together</span>
            <h2 id="offers-heading">Everything an animal in need may require</h2>
          </div>
          <ul className="about-offers">
            {offers.map(({ icon: Icon, title, text, to }) => (
              <li key={title}>
                <Link to={to} className="card about-offer">
                  <span className="about-offer__icon" aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <span>
                    <strong>{title}</strong>
                    <span className="about-offer__text">{text}</span>
                  </span>
                  <ArrowRight size={18} className="about-offer__arrow" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section" aria-labelledby="values-heading">
        <div className="container">
          <div className="section__header">
            <span className="eyebrow">What we stand for</span>
            <h2 id="values-heading">Our values</h2>
          </div>
          <div className="value-grid">
            {values.map(({ icon: Icon, title, text }) => (
              <article key={title} className="card value-card">
                <span className="value-card__icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tint" aria-labelledby="ai-heading">
        <div className="container about-ai">
          <div>
            <span className="eyebrow">About our AI</span>
            <h2 id="ai-heading">Decision support, not a diagnosis</h2>
            <p>
              VetNexa’s wound and skin checks are a research prototype that helps people act quickly
              and safely. Their results and limits are measured and published, and they never
              replace a veterinarian.
            </p>
          </div>
          <ul className="about-ai__points">
            {aiPoints.map((point) => (
              <li key={point}>
                <BookOpenCheck size={18} aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section" aria-labelledby="team-heading">
        <div className="container">
          <div className="section__header">
            <span className="eyebrow">The team</span>
            <h2 id="team-heading">Who is behind VetNexa</h2>
          </div>
          <article className="card person-card">
            <span className="person-card__avatar" aria-hidden="true">
              <UserRound size={34} />
            </span>
            <div>
              <h3>{site.owner.name}</h3>
              <p className="person-card__role">{site.owner.role}</p>
              <p>
                {site.owner.name} designed and developed VetNexa, from the platform architecture and
                user experience to the AI wound-assessment model.
              </p>
              <a href={`tel:${site.owner.phoneInternational}`} className="person-card__phone">
                <Phone size={16} aria-hidden="true" /> {site.owner.phone}
              </a>
            </div>
          </article>

          <div className="about-cta">
            <div>
              <h2>Questions or partnership ideas?</h2>
              <p>Rescue groups, clinics and veterinarians are welcome to get in touch.</p>
            </div>
            <div className="about-cta__actions">
              <Link to="/contact" className="btn btn--light">
                Contact us
              </Link>
              <Link to="/emergency" className="btn btn--outline-light">
                Emergency help
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
