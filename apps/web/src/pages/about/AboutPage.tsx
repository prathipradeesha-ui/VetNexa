import { Eye, HeartPulse, Lock, Phone, Scale, ShieldCheck, Target, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import { site } from '../../config/site';
import '../pages.css';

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

export function AboutPage() {
  return (
    <>
      <section className="page-hero">
        <div className="container">
          <span className="eyebrow">About VetNexa</span>
          <h1>Helping rescuers give every animal a second chance</h1>
          <p className="lead">
            VetNexa is an animal welfare and AI-assisted healthcare platform for dogs and cats. It
            is built first for rescuers and animal welfare organisations, to help them respond to
            animals in need and find them the homes they deserve. Pet owners, adopters and
            veterinarians use the same platform for everyday care.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container two-col">
          <div>
            <h2>
              <Target size={22} className="heading-icon" aria-hidden="true" />
              Our mission
            </h2>
            <p>
              Stray and abandoned animals depend on rescuers and welfare groups who struggle to hear
              about them in time and to find them safe homes. When an animal is hurt, the people who
              find it rarely know whether it needs a vet tonight or can wait. And once an animal has
              a home, its health information is often scattered across paper cards and phone photos.
            </p>
            <p>
              VetNexa brings all of this into one secure, easy-to-use platform: rescue reports and
              adoption tools, emergency help, a clinic directory, verified veterinarians, organised
              health records, and carefully designed AI that helps people notice problems earlier.
            </p>
          </div>
          <div>
            <h2>
              <Eye size={22} className="heading-icon" aria-hidden="true" />
              Our vision
            </h2>
            <p>
              A future where no dog or cat in need goes unnoticed, every rescued animal finds a
              caring home, and everyone looking after one can reach trustworthy veterinary advice.
            </p>
            <div className="callout">
              <strong>About our AI</strong>
              <p>
                VetNexa’s wound assessment is a decision-support prototype. Its performance and
                limitations are evaluated and published, and it always recommends professional
                veterinary attention when a wound may be serious.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--tint" aria-labelledby="values-heading">
        <div className="container">
          <div className="section__header">
            <span className="eyebrow">What we stand for</span>
            <h2 id="values-heading">Our values</h2>
          </div>
          <div className="value-grid">
            {values.map(({ icon: Icon, title, text }) => (
              <article key={title} className="card value-card">
                <Icon size={24} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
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
          <p className="muted about-contact-line">
            Questions or partnership ideas? <Link to="/contact">Get in touch</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
