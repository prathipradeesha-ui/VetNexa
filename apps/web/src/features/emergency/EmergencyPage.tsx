import {
  Camera,
  BookOpen,
  HeartPulse,
  Megaphone,
  MessageCircleQuestion,
  ScanSearch,
  ShieldAlert,
  Siren,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useOnlineStatus } from '../../pwa/useOnlineStatus';
import { useCurrentUser } from '../auth/useAuth';
import { DangerSignCheck } from './DangerSignCheck';
import { FirstAidGuides } from './FirstAidGuides';
import { useEmergencyStatus } from './useEmergency';
import { EmergencyClinics } from './EmergencyClinics';
import { GuestRescueForm } from './GuestRescueForm';
import { GuestWoundCheck } from './GuestWoundCheck';
import { woundCheckForReport, type AttachedWoundCheck } from './woundCheckSummary';
import '../../pages/pages.css';
import '../pets/pets.css';
import './emergency.css';

const FIRST_STEPS = [
  'Keep yourself safe. Injured animals may bite, even pets that are usually gentle.',
  'Press a clean cloth firmly on any bleeding and keep pressing.',
  'Keep the animal calm, still and warm (or cool if it is overheated).',
  'Do not give food, drink or human medicines.',
  'Call a clinic before you travel so they can prepare.',
];

/** Essential help for emergencies, without signing in. */
export function EmergencyPage() {
  const { data: user } = useCurrentUser();
  const online = useOnlineStatus();
  // The latest wound check on this page, offered to the rescue report below.
  const [woundCheck, setWoundCheck] = useState<AttachedWoundCheck | null>(null);
  // The photo check needs the server; if it cannot be reached, offer the offline check instead.
  const status = useEmergencyStatus();
  const { isError: statusFailed, refetch: recheckStatus } = status;
  useEffect(() => {
    if (online && statusFailed) void recheckStatus();
  }, [online, statusFailed, recheckStatus]);
  const canCheckPhoto = online && !statusFailed;

  return (
    <>
      <section className="page-hero emergency-hero">
        <div className="container">
          <span className="eyebrow">
            <Siren size={16} aria-hidden="true" /> Emergency help, no account needed
          </span>
          <h1>Is your dog or cat in danger?</h1>
          <p className="lead">
            {canCheckPhoto
              ? 'Take a photo of the wound for a quick check, then see the nearest vet clinics and directions from where you are. No account needed.'
              : 'Check for danger signs, see first aid and call the nearest vet clinic. These work on this phone without internet.'}
          </p>
          <nav className="emergency-jump" aria-label="Emergency options">
            <a href="#wound-check-title" className="btn btn--primary">
              {canCheckPhoto ? (
                <>
                  <Camera size={18} aria-hidden="true" /> Take a photo
                </>
              ) : (
                <>
                  <ShieldAlert size={18} aria-hidden="true" /> Check danger signs
                </>
              )}
            </a>
            <a href="#emergency-clinics-title" className="btn btn--secondary">
              <Siren size={18} aria-hidden="true" /> Nearest clinic
            </a>
            <a href="#report-title" className="btn btn--secondary">
              <Megaphone size={18} aria-hidden="true" /> Report an animal
            </a>
            <a href="#first-aid-guides-title" className="btn btn--secondary">
              <BookOpen size={18} aria-hidden="true" /> First aid
            </a>
          </nav>
        </div>
      </section>

      <section className="section">
        <div className="container emergency-layout">
          <div className="emergency-layout__main">
            <section className="card emergency-section" aria-labelledby="wound-check-title">
              <h2 id="wound-check-title" className="card-title">
                {canCheckPhoto ? (
                  <>
                    <ScanSearch size={20} aria-hidden="true" /> Check a wound with your camera
                  </>
                ) : (
                  <>
                    <ShieldAlert size={20} aria-hidden="true" /> Check for danger signs
                  </>
                )}
              </h2>
              {canCheckPhoto ? (
                <>
                  <p className="field__hint phone-hide">
                    A quick, cautious first look at a wound or skin problem, combining your photo
                    with what you tell us. It is not a diagnosis.
                  </p>
                  <GuestWoundCheck
                    onResult={(result) => setWoundCheck(result && woundCheckForReport(result))}
                  />
                </>
              ) : (
                <>
                  <p className="field__hint">
                    {online
                      ? 'VetNexa cannot be reached right now, so the photo check cannot run.'
                      : 'You are offline, so the photo check cannot run: it needs the VetNexa server.'}{' '}
                    Tick any danger signs below instead. This check works on this phone without
                    internet.
                  </p>
                  <DangerSignCheck />
                </>
              )}
            </section>

            <EmergencyClinics />

            <section className="card emergency-section" aria-labelledby="report-title">
              <h2 id="report-title" className="card-title">
                <Megaphone size={20} aria-hidden="true" /> Report an animal in need
              </h2>
              <p className="field__hint">
                For injured or abandoned dogs and cats that are not yours. Your report goes on the
                rescue list that rescuers check.
              </p>
              <GuestRescueForm woundCheck={woundCheck} />
            </section>

            <FirstAidGuides />
          </div>

          <aside className="emergency-layout__side">
            <section className="card" aria-labelledby="first-steps-title">
              <h2 id="first-steps-title" className="card-title">
                <HeartPulse size={20} aria-hidden="true" /> First steps
              </h2>
              <ol className="first-steps">
                {FIRST_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <Link to="/assistant" className="btn btn--secondary btn--sm">
                <MessageCircleQuestion size={16} aria-hidden="true" /> Ask the pet-care assistant
              </Link>
            </section>
            {!user && (
              <section className="card emergency-account">
                <h2 className="card-title">Save time next time</h2>
                <p>
                  With a free account you can keep your pets' health records, save wound checks and
                  book consultations.
                </p>
                <div className="emergency-account__buttons">
                  <Link to="/register" className="btn btn--primary btn--sm">
                    Create an account
                  </Link>
                  <Link to="/login" className="btn btn--ghost btn--sm">
                    Sign in
                  </Link>
                </div>
              </section>
            )}
          </aside>
        </div>
      </section>
    </>
  );
}
