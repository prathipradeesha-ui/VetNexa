import { MapPinOff } from 'lucide-react';

/**
 * Location is switched off for VetNexa, so the nearest clinic cannot be worked out. The browser
 * will not ask again by itself, so this says how to turn it back on.
 */
export function LocationBlockedNote() {
  return (
    <div className="live-location live-location--approximate" role="status">
      <MapPinOff size={18} aria-hidden="true" />
      <span>
        <strong>Location is blocked for VetNexa,</strong> so the nearest clinics cannot be shown. To
        turn it on, tap the lock or settings icon next to the web address, allow{' '}
        <strong>Location</strong>, and reload the page. On a phone, also check that Location (GPS)
        is on. Or choose your location below.
      </span>
    </div>
  );
}
