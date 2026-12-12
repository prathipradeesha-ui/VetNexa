import {
  SEVERITY_LABELS,
  WOUND_CLASS_LABELS,
  type TriageDetails,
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

/** Shown whenever the result came from a model trained on synthetic images, not real wounds. */
export function DemoModelNotice() {
  return (
    <div className="demo-notice" role="note">
      <FlaskConical size={20} aria-hidden="true" />
      <p>
        <strong>Demonstration model.</strong>{' '}
        <span className="phone-only">Do not rely on it to name the wound type.</span>
        <span className="phone-hide">
          The wound-type photo model is still a practice model (trained on drawn images, not real
          wounds), so do not rely on it to name the wound. The urgency also uses your answers, and
          any danger sign always makes the result urgent.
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
 * False when the triage set the photo aside (it counted for 0%, for example because it does not
 * look like a wound photo), so the photo model's confidence says nothing about the result.
 */
export function photoWasUsed(details: TriageDetails | null): boolean {
  const photo = details?.inputs.find((input) => input.source === 'image');
  return !photo || photo.weight > 0;
}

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
  if (!photoWasUsed(result.triageDetails)) return 'Photo not used · result from your answers';
  if (result.status === 'UNCERTAIN') return 'Photo model not confident enough to name a wound type';
  const label = WOUND_CLASS_LABELS[result.predictedClass] ?? result.predictedClass;
  return `Photo model: ${label} · ${percent(result.confidence)} confidence`;
}
