import { MapPin, Siren } from 'lucide-react';
import { useId, useMemo } from 'react';
import { Link } from 'react-router';
import { LiveMap, type LiveMapClinic } from '../../components/maps/LiveMap';
import { LocationPanel } from '../../components/maps/LocationPanel';
import { Alert } from '../../components/ui/Alert';
import { currentAccuracyM, currentPosition, useLiveLocation } from '../../lib/maps';
import {
  NEAR_ENOUGH_KM,
  NearestClinic,
  NoListedClinicNearby,
  pickNearest,
  rankByDistance,
} from './NearestClinic';
import { useClinicSearch } from './useClinics';
import '../../components/maps/maps.css';
import './clinics.css';

/**
 * Shown right on a wound check result that needs urgent veterinary attention, so the owner does
 * not have to go looking: it finds where they are now (live, wherever they are), the nearest
 * clinic (and the nearest one open now) with Call and Directions, and a Google map of the vet
 * clinics around them. Nothing about the location is fixed: it follows the device.
 */
export function UrgentClinicFinder({
  headingLevel = 'h2',
  urgent = true,
}: {
  headingLevel?: 'h2' | 'h3';
  /** Urgent results say to go now; others to book a visit soon. */
  urgent?: boolean;
}) {
  const titleId = useId();
  const Heading = headingLevel;
  const cardHeading = headingLevel === 'h2' ? 'h3' : 'h4';
  const location = useLiveLocation({ auto: true });
  const me = currentPosition(location.state);
  const search = useClinicSearch({});

  const ranked = useMemo(() => rankByDistance(search.data?.clinics ?? [], me), [search.data, me]);
  const { nearest, nearestOpen } = pickNearest(ranked);
  const nearby: LiveMapClinic[] = ranked
    .filter(({ distance }) => distance !== null && distance <= NEAR_ENOUGH_KM)
    .map(({ clinic, distance }) => ({
      id: clinic.id,
      name: clinic.name,
      position: { lat: clinic.latitude!, lng: clinic.longitude! },
      phone: clinic.phone,
      href: `/clinics/${clinic.slug}`,
      distanceKm: distance,
    }));

  return (
    <section className="card urgent-clinics" aria-labelledby={titleId}>
      <Heading id={titleId} className="card-title">
        <Siren size={20} aria-hidden="true" />{' '}
        {urgent ? 'Get to a vet now: clinics near you' : 'See a vet soon: clinics near you'}
      </Heading>
      <p className="field__hint">
        {urgent
          ? 'Phone the clinic on the way so they are ready for your pet. If your pet is bleeding heavily, press firmly on the wound with a clean cloth while you travel.'
          : 'Phone the nearest clinic to book a visit in the next day or two, sooner if your pet gets worse.'}
      </p>

      <LocationPanel location={location} />
      {search.isError && <Alert tone="error">{search.error.message}</Alert>}

      {me && nearest && nearest.distance! > NEAR_ENOUGH_KM && (
        <NoListedClinicNearby
          position={me}
          nearestKm={nearest.distance!}
          headingLevel={cardHeading}
        />
      )}
      {nearest && nearest.distance! <= NEAR_ENOUGH_KM && (
        <NearestClinic
          clinic={nearest.clinic}
          distance={nearest.distance!}
          openInstead={nearestOpen && { ...nearestOpen, distance: nearestOpen.distance! }}
          headingLevel={cardHeading}
        />
      )}

      {me && (
        <LiveMap
          position={me}
          accuracyM={currentAccuracyM(location.state)}
          clinics={nearby}
          radiusKm={10}
          height={300}
          onPick={(position) =>
            location.choose({ position, label: 'the spot you tapped on the map' })
          }
        />
      )}

      <p className="urgent-clinics__more">
        <Link to="/clinics" className="link-button link-button--primary">
          <MapPin size={14} aria-hidden="true" /> See all clinics
        </Link>
      </p>
    </section>
  );
}
