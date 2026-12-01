import { APPROXIMATE_ACCURACY_M } from '../../lib/maps';

const formatAccuracy = (metres: number) =>
  metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1)} km`;

/**
 * Shown while VetNexa follows the user's location, so it is always clear that it is on and how
 * far it can be trusted. A rough position (Wi-Fi or mobile network, not GPS) gets a warning,
 * because the "nearest" clinic may then be wrong.
 */
export function LiveLocationNote({ accuracyM }: { accuracyM: number }) {
  if (accuracyM > APPROXIMATE_ACCURACY_M) {
    return (
      <p className="live-location live-location--approximate" role="status">
        <span className="live-dot" aria-hidden="true" />
        <span>
          <strong>Your location is only approximate (about {formatAccuracy(accuracyM)}).</strong> It
          is an estimate from Wi-Fi or the mobile network, so the nearest clinic may be wrong. On a
          phone, turn on <strong>Location</strong> with <strong>Precise location</strong> (or GPS)
          and allow it for this site. Laptops have no GPS and can be kilometres off.
        </span>
      </p>
    );
  }
  return (
    <p className="live-location">
      <span className="live-dot" aria-hidden="true" />
      <span>
        <strong>Live location on.</strong> The nearest clinics update as you move (accurate to about{' '}
        {formatAccuracy(accuracyM)}).
      </span>
    </p>
  );
}
