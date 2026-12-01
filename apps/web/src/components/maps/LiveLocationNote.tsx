/** Shown while VetNexa follows the user's location, so it is always clear that it is on. */
export function LiveLocationNote({ accuracyM }: { accuracyM: number }) {
  const accuracy = accuracyM < 1000 ? `${accuracyM} m` : `${(accuracyM / 1000).toFixed(1)} km`;
  return (
    <p className="live-location">
      <span className="live-dot" aria-hidden="true" />
      <span>
        <strong>Live location on.</strong> The nearest clinics update as you move (accurate to about{' '}
        {accuracy}).
      </span>
    </p>
  );
}
