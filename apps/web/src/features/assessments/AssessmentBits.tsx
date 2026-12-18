import {
  PHOTO_NOT_CONFIRMED_MARKERS,
  SEVERITY_LABELS,
  type TriageDetails,
  type TriageInput,
  WOUND_CLASS_LABELS,
  type WoundSeverity,
} from '@vetnexa/shared';
import { FlaskConical, Siren } from 'lucide-react';
import { Link } from 'react-router';

const severityTone: Record<WoundSeverity, string> = {
  MINOR: 'badge',
  MODERATE: 'badge badge--warning',
  SEVERE: 'badge badge--danger',
  UNCERTAIN: 'badge badge--info',
};

export function SeverityBadge({ severity }: { severity: WoundSeverity }) {
  return <span className={severityTone[severity]}>{SEVERITY_LABELS[severity]}</span>;
}

/** Signs that need a vet straight away, whatever a photo or the model suggests. */
export function EmergencyNotice() {
  return (
    <div className="emergency-notice" role="note">
      <Siren size={20} aria-hidden="true" />
      <p>
        <strong>Emergency?</strong> If your pet is bleeding heavily, struggling to breathe, has
        collapsed or was hit by a vehicle, do not wait for an assessment.{' '}
        <Link to="/clinics?emergency=true">Find an emergency clinic now</Link>.
      </p>
    </div>
  );
}

/**
 * Shown whenever the wound-type result came from a model trained on synthetic images, not real
 * wounds. It also says that the separate open-wound check was trained on real photos.
 */
export function DemoModelNotice() {
  return (
    <div className="demo-notice" role="note">
      <FlaskConical size={20} aria-hidden="true" />
      <p>
        <strong>Demonstration model for the wound type.</strong>{' '}
        <span className="phone-only">
          Do not rely on the wound type. The open-wound check uses real photos.
        </span>
        <span className="phone-hide">
          The wound type (cut, bite, burn and so on) comes from a practice model trained on drawn
          images, not real wounds, so do not rely on it. The separate open-wound check, when shown,
          was trained on real dog and cat photos, but it is still a research prototype. The urgency
          also uses your answers, and any danger sign always makes the result urgent.
        </span>
      </p>
    </div>
  );
}

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** "21 Nov 2026, 14:05" in the viewer's time zone. */
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

export const percent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * How closely a photo matched what a model learned, in words. The photo models' scores are not
 * calibrated probabilities (they have not been checked against vet-confirmed cases), so they are
 * never shown as a percentage, which would read as "the chance your pet has this".
 */
export function matchStrength(score: number): string {
  if (score >= 0.85) return 'strong match';
  if (score >= 0.7) return 'moderate match';
  return 'weak match';
}

/** Shown wherever a model's match is given. */
export const MODEL_SCORE_NOTE =
  'This says how closely the photo matched the examples the model learned from. It is not the chance that your pet has this problem, and it is not a diagnosis.';

/**
 * False when the triage set the photo aside (it counted for 0%, for example because it does not
 * look like a wound photo), so the photo model's confidence says nothing about the result.
 */
export function photoWasUsed(details: TriageDetails | null): boolean {
  const photo = details?.inputs.find((input) => input.source === 'image');
  return !photo || photo.weight > 0;
}

export type PhotoSetAside = 'no_wound_seen' | 'set_aside';

/**
 * Why a photo input counted for 0%: the photo was assessed but an open wound was not confirmed (a
 * negative result is never used to lower the urgency), or the photo was set aside (it looked
 * unlike the photos the model knows). Null when the photo counted.
 */
export function setAsideReason(input: TriageInput): PhotoSetAside | null {
  if (input.source !== 'image' || input.weight > 0) return null;
  return (input.notes ?? []).some((note) =>
    PHOTO_NOT_CONFIRMED_MARKERS.some((marker) => note.toLowerCase().includes(marker)),
  )
    ? 'no_wound_seen'
    : 'set_aside';
}

export function photoSetAside(details: TriageDetails | null): PhotoSetAside | null {
  const photo = details?.inputs.find((input) => input.source === 'image');
  return photo ? setAsideReason(photo) : null;
}

export const PHOTO_SET_ASIDE_TEXT: Record<PhotoSetAside, string> = {
  no_wound_seen:
    'Your photo was assessed, but the photo check could not confirm an open wound. It can miss wounds (about one in five), so this was not used to lower the urgency. The urgency comes from your answers and the safety rules.',
  set_aside:
    'Your photo was checked but set aside: it did not look like the photos the model was trained on, so its answer could not be trusted. The urgency comes from your answers and the safety rules.',
};

/**
 * One line describing a stored check in a list. The wound type and confidence are only shown
 * when the photo model's answer was actually used: an uncertain answer, or a photo that was left
 * out as unfamiliar, gives no wound type at all.
 */
export function photoFinding(result: {
  status: 'ASSESSED' | 'UNCERTAIN';
  predictedClass: string;
  confidence: number;
  triageDetails: TriageDetails | null;
}): string {
  const setAside = photoSetAside(result.triageDetails);
  if (setAside === 'no_wound_seen') return 'Photo assessed: open wound not confirmed';
  if (setAside) return 'Photo set aside · result from your answers';
  if (result.status === 'UNCERTAIN') return 'Photo model not confident enough to name a wound type';
  const label = WOUND_CLASS_LABELS[result.predictedClass] ?? result.predictedClass;
  return `Photo model: ${label} · ${matchStrength(result.confidence)}`;
}
