import { Navigation, Phone } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import {
  directionsUrl,
  distanceKm,
  formatDistance,
  nearbyVetsUrl,
  type LatLng,
} from '../../lib/maps';
import type { ClinicSummary } from './useClinics';
import './clinics.css';

/**
 * Further than this, a VetNexa clinic is not "near you": the Google map of the clinics around the
 * user is the better answer, so that is offered instead of a clinic hours away.
 */
export const NEAR_ENOUGH_KM = 25;

export interface RankedClinic {
  clinic: ClinicSummary;
  /** Kilometres from the user, or null without a position (or coordinates for the clinic). */
  distance: number | null;
}

/** Clinics with their distance from the user, nearest first (in the given order without one). */
export function rankByDistance(clinics: ClinicSummary[], from: LatLng | null): RankedClinic[] {
  const ranked = clinics.map((clinic) => ({
    clinic,
    distance:
      from && clinic.latitude !== null && clinic.longitude !== null
        ? distanceKm(from, { lat: clinic.latitude, lng: clinic.longitude })
        : null,
  }));
  if (from) ranked.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  return ranked;
}

/** The nearest clinic and, when it is closed, the nearest one open right now. */
export function pickNearest(ranked: RankedClinic[]) {
  const nearest = ranked.find(({ distance }) => distance !== null);
  const nearestOpen =
    nearest && !isOpen(nearest.clinic)
      ? ranked.find(({ clinic, distance }) => distance !== null && isOpen(clinic))
      : undefined;
  return { nearest, nearestOpen };
}

/** The single closest clinic, with one-tap call and directions. */
export const isOpen = (clinic: ClinicSummary) => clinic.isOpen24Hours || clinic.isOpenNow;

const directionsTo = (clinic: ClinicSummary) =>
  directionsUrl(
    clinic.latitude !== null && clinic.longitude !== null
      ? { lat: clinic.latitude, lng: clinic.longitude }
      : `${clinic.name}, ${clinic.addressLine}, ${clinic.city}, Sri Lanka`,
  );

/**
 * VetNexa lists no clinic close to the user yet (for example in Galle), so point them to the
 * clinics around them on Google Maps instead of one that is hours away.
 */
export function NoListedClinicNearby({
  position,
  nearestKm,
  headingLevel: Heading = 'h2',
}: {
  position: LatLng;
  nearestKm: number;
  headingLevel?: 'h2' | 'h3' | 'h4';
}) {
  const titleId = useId();
  return (
    <section className="card nearest-clinic" aria-labelledby={titleId}>
      <p className="eyebrow">Clinics near you</p>
      <Heading id={titleId} className="nearest-clinic__name">
        See the vet clinics around you on the map below
      </Heading>
      <p className="nearest-clinic__meta">
        <span>
          VetNexa does not list a clinic in your area yet (the closest listed one is{' '}
          {formatDistance(nearestKm).replace(' away', '')} away). The red pins on the Google map
          below are real vet clinics near you: tap one for its phone number and directions.
        </span>
      </p>
      <div className="nearest-clinic__actions">
        <a
          href={nearbyVetsUrl(position)}
          target="_blank"
          rel="noreferrer"
          className="btn btn--primary btn--sm"
        >
          <Navigation size={16} aria-hidden="true" /> Open nearby clinics in Google Maps
        </a>
      </div>
    </section>
  );
}

/**
 * The single closest clinic, with one-tap call and directions. When it is closed, the nearest
 * clinic that is open right now is offered too.
 */
export function NearestClinic({
  clinic,
  distance,
  openInstead,
  headingLevel: Heading = 'h2',
}: {
  clinic: ClinicSummary;
  distance: number;
  openInstead?: { clinic: ClinicSummary; distance: number };
  headingLevel?: 'h2' | 'h3' | 'h4';
}) {
  const labelId = useId();
  const titleId = useId();
  const open = clinic.isOpen24Hours
    ? 'Open 24 hours'
    : clinic.isOpenNow
      ? 'Open now'
      : 'Closed now';
  return (
    <section className="card nearest-clinic" aria-labelledby={`${labelId} ${titleId}`}>
      <p id={labelId} className="eyebrow">
        Nearest to you
      </p>
      <Heading id={titleId} className="nearest-clinic__name">
        <Link to={`/clinics/${clinic.slug}`}>{clinic.name}</Link>
      </Heading>
      <p className="nearest-clinic__meta">
        <span>{formatDistance(distance)}</span>
        <span className={isOpen(clinic) ? 'badge' : 'badge badge--warning'}>{open}</span>
        <span>
          {clinic.addressLine}, {clinic.city}
        </span>
      </p>
      <div className="nearest-clinic__actions">
        <a href={`tel:${clinic.phone}`} className="btn btn--primary btn--sm">
          <Phone size={16} aria-hidden="true" /> Call {clinic.phone}
        </a>
        <a
          href={directionsTo(clinic)}
          target="_blank"
          rel="noreferrer"
          className="btn btn--secondary btn--sm"
        >
          <Navigation size={16} aria-hidden="true" /> Directions
        </a>
      </div>
      {openInstead && (
        <p className="nearest-clinic__open">
          <span>
            <strong>Open now:</strong>{' '}
            <Link to={`/clinics/${openInstead.clinic.slug}`}>{openInstead.clinic.name}</Link>,{' '}
            {formatDistance(openInstead.distance)}
          </span>
          <a href={`tel:${openInstead.clinic.phone}`} className="btn btn--primary btn--sm">
            <Phone size={16} aria-hidden="true" /> Call
          </a>
          <a
            href={directionsTo(openInstead.clinic)}
            target="_blank"
            rel="noreferrer"
            className="btn btn--secondary btn--sm"
          >
            <Navigation size={16} aria-hidden="true" /> Directions
          </a>
        </p>
      )}
    </section>
  );
}
