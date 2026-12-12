import { CalendarPlus, Copy, MessageCircle, MessageSquareText, Phone } from 'lucide-react';
import { useState } from 'react';
import { useCurrentUser } from '../auth/useAuth';

/** Sri Lankan mobile numbers (07X XXX XXXX) can receive WhatsApp and SMS; landlines cannot. */
export function mobileNumber(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (/^07\d{8}$/.test(digits)) return { local: digits, international: `94${digits.slice(1)}` };
  if (/^947\d{8}$/.test(digits)) return { local: `0${digits.slice(2)}`, international: digits };
  return null;
}

const TIMES = { morning: 'morning', afternoon: 'afternoon', evening: 'evening' } as const;

interface Details {
  species: 'dog' | 'cat';
  petName: string;
  reason: string;
  day: string;
  time: keyof typeof TIMES;
  name: string;
}

/** The message the clinic receives, in plain words. */
export function appointmentMessage(clinicName: string, d: Details) {
  const day = d.day
    ? new Date(`${d.day}T00:00:00`).toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
    : 'any day this week';
  return [
    `Hello ${clinicName},`,
    `I would like to book an appointment for my ${d.species}${d.petName.trim() ? `, ${d.petName.trim()}` : ''}.`,
    `Reason: ${d.reason.trim()}`,
    `Preferred time: ${day}, ${TIMES[d.time]}.`,
    d.name.trim() ? `My name is ${d.name.trim()}.` : '',
    'Please let me know a suitable time. (Sent from VetNexa)',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * "Request an appointment" for a clinic that is not on VetNexa's booking system: VetNexa writes
 * the message and opens WhatsApp, SMS or a phone call to the clinic, and the clinic answers the
 * person directly. Nothing is sent through VetNexa.
 */
export function ClinicAppointmentRequest({ name, phone }: { name: string; phone: string }) {
  const { data: user } = useCurrentUser();
  const [details, setDetails] = useState<Details>({
    species: 'dog',
    petName: '',
    reason: '',
    day: '',
    time: 'morning',
    name: user?.fullName ?? '',
  });
  const [copied, setCopied] = useState(false);
  const set = <K extends keyof Details>(key: K, value: Details[K]) => {
    setCopied(false);
    setDetails((current) => ({ ...current, [key]: value }));
  };
  const mobile = mobileNumber(phone);
  const ready = details.reason.trim().length >= 3;
  const message = appointmentMessage(name, details);
  const text = encodeURIComponent(message);
  const today = new Date().toISOString().slice(0, 10);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="card clinic-request" aria-labelledby="request-heading">
      <h2 id="request-heading" className="card-title">
        <CalendarPlus size={20} aria-hidden="true" /> Request an appointment
      </h2>
      <p className="field__hint">
        VetNexa writes the message for you; the clinic replies to you directly.
      </p>
      <div className="clinic-request__fields">
        <label className="field">
          <span className="field__label">Animal</span>
          <select
            className="select"
            value={details.species}
            onChange={(event) => set('species', event.target.value as Details['species'])}
          >
            <option value="dog">Dog</option>
            <option value="cat">Cat</option>
          </select>
        </label>
        <label className="field">
          <span className="field__label">Name (optional)</span>
          <input
            className="input"
            value={details.petName}
            maxLength={40}
            onChange={(event) => set('petName', event.target.value)}
          />
        </label>
        <label className="field clinic-request__wide">
          <span className="field__label">Reason</span>
          <input
            className="input"
            value={details.reason}
            maxLength={160}
            placeholder="For example: vaccination, limping, skin problem"
            onChange={(event) => set('reason', event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">Preferred day</span>
          <input
            className="input"
            type="date"
            min={today}
            value={details.day}
            onChange={(event) => set('day', event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">Time of day</span>
          <select
            className="select"
            value={details.time}
            onChange={(event) => set('time', event.target.value as Details['time'])}
          >
            <option value="morning">Morning</option>
            <option value="afternoon">Afternoon</option>
            <option value="evening">Evening</option>
          </select>
        </label>
        <label className="field clinic-request__wide">
          <span className="field__label">Your name (optional)</span>
          <input
            className="input"
            value={details.name}
            maxLength={60}
            onChange={(event) => set('name', event.target.value)}
          />
        </label>
      </div>

      {ready ? (
        <>
          <p className="clinic-request__preview" aria-label="Message to the clinic">
            {message}
          </p>
          <div className="clinic-request__actions">
            {mobile && (
              <>
                <a
                  className="btn btn--primary"
                  href={`https://wa.me/${mobile.international}?text=${text}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={18} aria-hidden="true" /> Send on WhatsApp
                </a>
                <a className="btn btn--secondary" href={`sms:${mobile.local}?&body=${text}`}>
                  <MessageSquareText size={18} aria-hidden="true" /> Send as SMS
                </a>
              </>
            )}
            <a className={mobile ? 'btn btn--secondary' : 'btn btn--primary'} href={`tel:${phone}`}>
              <Phone size={18} aria-hidden="true" /> Call {phone}
            </a>
            <button type="button" className="btn btn--secondary" onClick={copy}>
              <Copy size={18} aria-hidden="true" /> {copied ? 'Copied' : 'Copy message'}
            </button>
          </div>
          {!mobile && (
            <p className="field__hint">
              This clinic has a landline, so WhatsApp and SMS are not available. Call and read the
              message, or copy it.
            </p>
          )}
        </>
      ) : (
        <p className="field__hint">
          Add a short reason to see the message and the ways to send it.
        </p>
      )}
    </section>
  );
}
