import {
  Clock,
  Crosshair,
  List,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Search,
  Siren,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { MapView, type MapPlace } from '../../components/maps/MapView';
import { LocationPanel } from '../../components/maps/LocationPanel';
import { LiveMap, type LiveMapClinic } from '../../components/maps/LiveMap';
import { StarRating } from '../../components/ui/Stars';
import {
  currentAccuracyM,
  currentPosition,
  directionsUrl,
  distanceKm,
  formatDistance,
  nearbyVetsUrl,
  useLiveLocation,
  type LatLng,
} from '../../lib/maps';
import { useClinicSearch, type ClinicFilters, type ClinicSummary } from './useClinics';
import './clinics.css';

/**
 * Further than this, a VetNexa clinic is not "near you": the Google map of the clinics around the
 * user is the better answer, so that is offered instead of a clinic hours away.
 */
const NEAR_ENOUGH_KM = 25;

/** Distances people can choose to search within; null means any distance. */
const RADIUS_OPTIONS = [2, 5, 10, 25, null] as const;
type Radius = (typeof RADIUS_OPTIONS)[number];

/** Reads the filters from the address bar, so searches can be bookmarked and shared. */
function useFiltersFromUrl(): [ClinicFilters, (next: ClinicFilters) => void] {
  const [params, setParams] = useSearchParams();
  const filters: ClinicFilters = {
    q: params.get('q') ?? undefined,
    city: params.get('city') ?? undefined,
    service: params.get('service') ?? undefined,
    emergency: params.get('emergency') === 'true',
    openNow: params.get('openNow') === 'true',
    sort: params.get('sort') === 'name' ? 'name' : 'rating',
  };
  const update = (next: ClinicFilters) => {
    const merged = { ...filters, ...next };
    const out = new URLSearchParams();
    if (merged.q) out.set('q', merged.q);
    if (merged.city) out.set('city', merged.city);
    if (merged.service) out.set('service', merged.service);
    if (merged.emergency) out.set('emergency', 'true');
    if (merged.openNow) out.set('openNow', 'true');
    if (merged.sort === 'name') out.set('sort', 'name');
    setParams(out, { replace: true });
  };
  return [filters, update];
}

export function ClinicsPage() {
  const [filters, setFilters] = useFiltersFromUrl();
  const [text, setText] = useState(filters.q ?? '');
  const search = useClinicSearch(filters);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Starts as soon as the page opens, so the nearest clinics show without pressing anything.
  const live = useLiveLocation({ auto: true });
  // Live GPS, or the place the user chose (computers without GPS, location turned off).
  const me = currentPosition(live.state);
  const following = live.state.status === 'live';
  const [radiusKm, setRadiusKm] = useState<Radius>(10);

  /** With the user's location: nearest first, with the distance on every card. */
  const clinics = useMemo(() => {
    const list = (search.data?.clinics ?? []).map((clinic) => ({
      clinic,
      distance:
        me && clinic.latitude !== null && clinic.longitude !== null
          ? distanceKm(me, { lat: clinic.latitude, lng: clinic.longitude })
          : null,
    }));
    if (me) list.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    return list;
  }, [search.data, me]);

  /** With the user's location, only the clinics inside the chosen radius are listed. */
  const shown =
    me && radiusKm !== null
      ? clinics.filter(({ distance }) => distance !== null && distance <= radiusKm)
      : clinics;
  const nearest = me ? clinics.find(({ distance }) => distance !== null) : undefined;
  /** If the nearest clinic is closed, the nearest one that is open right now. */
  const nearestOpen =
    nearest && !isOpen(nearest.clinic)
      ? clinics.find(({ clinic, distance }) => distance !== null && isOpen(clinic))
      : undefined;

  const places: MapPlace[] = shown
    .filter(({ clinic }) => clinic.latitude !== null && clinic.longitude !== null)
    .map(({ clinic, distance }) => ({
      id: clinic.id,
      position: { lat: clinic.latitude!, lng: clinic.longitude! },
      title: clinic.name,
      subtitle: [
        `${clinic.addressLine}, ${clinic.city}`,
        clinic.isOpen24Hours ? 'Open 24 hours' : clinic.isOpenNow ? 'Open now' : 'Closed now',
        distance !== null ? formatDistance(distance) : null,
      ]
        .filter(Boolean)
        .join(' · '),
      href: `/clinics/${clinic.slug}`,
      highlight: clinic.hasEmergency || clinic.isOpen24Hours,
    }));
  const activeId = selectedId ?? places[0]?.id ?? null;
  const liveMapClinics: LiveMapClinic[] = shown
    .filter(({ clinic }) => clinic.latitude !== null && clinic.longitude !== null)
    .map(({ clinic, distance }) => ({
      id: clinic.id,
      name: clinic.name,
      position: { lat: clinic.latitude!, lng: clinic.longitude! },
      phone: clinic.phone,
      href: `/clinics/${clinic.slug}`,
      distanceKm: distance,
    }));
  const hasFilters = Boolean(
    filters.q || filters.city || filters.service || filters.emergency || filters.openNow,
  );

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    setFilters({ q: text.trim() || undefined });
  };
  const clearAll = () => {
    setText('');
    setFilters({
      q: undefined,
      city: undefined,
      service: undefined,
      emergency: false,
      openNow: false,
    });
  };

  return (
    <>
      <section className="page-hero clinics-hero">
        <div className="container">
          <span className="eyebrow">Clinic discovery</span>
          <h1>Find a veterinary clinic</h1>
          <p className="lead">
            Search clinics across Sri Lanka by location and service, check opening hours and read
            reviews from other pet owners.
          </p>
          <form className="clinic-search" role="search" onSubmit={onSearch}>
            <label htmlFor="clinic-q" className="sr-only">
              Search clinics
            </label>
            <Search size={20} className="clinic-search__icon" aria-hidden="true" />
            <input
              id="clinic-q"
              className="input clinic-search__input"
              type="search"
              placeholder="Clinic name, town or district"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button type="submit" className="btn btn--primary">
              Search
            </button>
          </form>
        </div>
      </section>

      <section className="section clinics-section">
        <div className="container">
          <div className="clinic-filters" role="group" aria-label="Filters">
            <select
              className="select"
              aria-label="City"
              value={filters.city ?? ''}
              onChange={(event) => setFilters({ city: event.target.value || undefined })}
            >
              <option value="">All cities</option>
              {search.data?.facets.cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
            <select
              className="select"
              aria-label="Service"
              value={filters.service ?? ''}
              onChange={(event) => setFilters({ service: event.target.value || undefined })}
            >
              <option value="">All services</option>
              {search.data?.facets.services.map((service) => (
                <option key={service} value={service}>
                  {service}
                </option>
              ))}
            </select>
            <label className="toggle-chip">
              <input
                type="checkbox"
                checked={filters.emergency ?? false}
                onChange={(event) => setFilters({ emergency: event.target.checked })}
              />
              <Siren size={16} aria-hidden="true" /> Emergency care
            </label>
            <label className="toggle-chip">
              <input
                type="checkbox"
                checked={filters.openNow ?? false}
                onChange={(event) => setFilters({ openNow: event.target.checked })}
              />
              <Clock size={16} aria-hidden="true" /> Open now
            </label>
            <button
              type="button"
              className="toggle-chip"
              aria-pressed={following}
              onClick={following ? live.stop : live.start}
              disabled={live.state.status === 'locating'}
            >
              {following ? (
                <span className="live-dot" aria-hidden="true" />
              ) : (
                <Crosshair size={16} aria-hidden="true" />
              )}
              {live.state.status === 'locating'
                ? 'Finding you…'
                : following
                  ? 'Live location on'
                  : 'Near me'}
            </button>
            <select
              className="select clinic-filters__sort"
              aria-label="Sort by"
              value={filters.sort}
              onChange={(event) => setFilters({ sort: event.target.value as 'rating' | 'name' })}
            >
              <option value="rating">Highest rated</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>

          <LocationPanel location={live} />
          {me && nearest && nearest.distance! > NEAR_ENOUGH_KM && (
            <NoListedClinicNearby position={me} nearestKm={nearest.distance!} />
          )}
          {nearest && nearest.distance! <= NEAR_ENOUGH_KM && (
            <NearestClinic
              clinic={nearest.clinic}
              distance={nearest.distance!}
              openInstead={nearestOpen && { ...nearestOpen, distance: nearestOpen.distance! }}
            />
          )}
          {me && (
            <div className="radius-choice" role="group" aria-label="Show clinics within">
              <span className="radius-choice__label">Within</span>
              {RADIUS_OPTIONS.map((option) => (
                <button
                  key={option ?? 'any'}
                  type="button"
                  className="toggle-chip"
                  aria-pressed={radiusKm === option}
                  onClick={() => setRadiusKm(option)}
                >
                  {option === null ? 'Any distance' : `${option} km`}
                </button>
              ))}
            </div>
          )}
          {me && (
            <section className="live-map-section" aria-labelledby="live-map-title">
              <h2 id="live-map-title" className="nearby-vets__title">
                You and the vet clinics around you
              </h2>
              <LiveMap
                position={me}
                accuracyM={currentAccuracyM(live.state)}
                clinics={liveMapClinics}
                radiusKm={radiusKm}
              />
            </section>
          )}

          <div className="clinic-view-toggle" role="group" aria-label="Show results as">
            <button
              type="button"
              className="toggle-chip"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List size={16} aria-hidden="true" /> List
            </button>
            <button
              type="button"
              className="toggle-chip"
              aria-pressed={view === 'map'}
              onClick={() => setView('map')}
            >
              <MapIcon size={16} aria-hidden="true" /> Map
            </button>
          </div>

          <div className="clinic-results__summary" aria-live="polite">
            {search.isSuccess && (
              <p>
                {me
                  ? `${shown.length} VetNexa clinic${shown.length === 1 ? '' : 's'} ${
                      radiusKm === null ? 'found' : `within ${radiusKm} km`
                    }, nearest first`
                  : `${search.data.total} clinic${search.data.total === 1 ? '' : 's'} found`}
                {hasFilters && (
                  <button type="button" className="link-button" onClick={clearAll}>
                    <X size={14} aria-hidden="true" /> Clear filters
                  </button>
                )}
              </p>
            )}
          </div>

          {search.isPending && <p className="muted">Loading clinics…</p>}
          {search.isError && <Alert tone="error">{search.error.message}</Alert>}

          {search.isSuccess && search.data.total === 0 && (
            <div className="card empty-state">
              <p>No clinics match these filters. Try another city or fewer filters.</p>
              <button type="button" className="btn btn--secondary btn--sm" onClick={clearAll}>
                Clear filters
              </button>
            </div>
          )}

          {search.isSuccess && search.data.total > 0 && shown.length === 0 && nearest && (
            <div className="card empty-state">
              <p>
                No VetNexa clinic is within {radiusKm} km of you. The nearest is{' '}
                <strong>{nearest.clinic.name}</strong>, {formatDistance(nearest.distance!)}. The
                Google map above shows every other vet clinic near you.
              </p>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setRadiusKm(null)}
              >
                Show all distances
              </button>
            </div>
          )}

          {search.isSuccess && search.data.total > 0 && view === 'list' && (
            <ul className={`clinic-grid ${search.isPlaceholderData ? 'is-updating' : ''}`}>
              {shown.map(({ clinic, distance }) => (
                <li key={clinic.id}>
                  <ClinicCard clinic={clinic} distance={distance} />
                </li>
              ))}
            </ul>
          )}

          {search.isSuccess && search.data.total > 0 && view === 'map' && (
            <div className="clinic-map-layout">
              <div className="clinic-map-layout__map">
                <MapView
                  label="Map of veterinary clinics"
                  places={places}
                  selectedId={activeId}
                  onSelect={setSelectedId}
                  userLocation={me}
                  height={520}
                />
              </div>
              <ul className="clinic-map-layout__list">
                {shown.map(({ clinic, distance }) => (
                  <li key={clinic.id}>
                    <ClinicCard
                      clinic={clinic}
                      distance={distance}
                      selected={clinic.id === activeId}
                      onShowOnMap={
                        clinic.latitude !== null ? () => setSelectedId(clinic.id) : undefined
                      }
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/** The single closest clinic, with one-tap call and directions. */
const isOpen = (clinic: ClinicSummary) => clinic.isOpen24Hours || clinic.isOpenNow;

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
function NoListedClinicNearby({ position, nearestKm }: { position: LatLng; nearestKm: number }) {
  return (
    <section className="card nearest-clinic" aria-labelledby="no-nearby-title">
      <p className="eyebrow">Clinics near you</p>
      <h2 id="no-nearby-title" className="nearest-clinic__name">
        See the vet clinics around you on the map below
      </h2>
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
function NearestClinic({
  clinic,
  distance,
  openInstead,
}: {
  clinic: ClinicSummary;
  distance: number;
  openInstead?: { clinic: ClinicSummary; distance: number };
}) {
  const open = clinic.isOpen24Hours
    ? 'Open 24 hours'
    : clinic.isOpenNow
      ? 'Open now'
      : 'Closed now';
  return (
    <section
      className="card nearest-clinic"
      aria-labelledby="nearest-clinic-label nearest-clinic-title"
    >
      <p id="nearest-clinic-label" className="eyebrow">
        Nearest to you
      </p>
      <h2 id="nearest-clinic-title" className="nearest-clinic__name">
        <Link to={`/clinics/${clinic.slug}`}>{clinic.name}</Link>
      </h2>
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

function ClinicCard({
  clinic,
  distance = null,
  selected = false,
  onShowOnMap,
}: {
  clinic: ClinicSummary;
  distance?: number | null;
  selected?: boolean;
  onShowOnMap?: () => void;
}) {
  const destination =
    clinic.latitude !== null && clinic.longitude !== null
      ? { lat: clinic.latitude, lng: clinic.longitude }
      : `${clinic.name}, ${clinic.addressLine}, ${clinic.city}, Sri Lanka`;
  return (
    <article className={`card clinic-card${selected ? ' clinic-card--selected' : ''}`}>
      {clinic.imageUrl && (
        <img
          className="clinic-card__photo"
          src={clinic.imageUrl}
          alt=""
          loading="lazy"
          width={1200}
          height={800}
        />
      )}
      <div className="clinic-card__badges">
        <OpenBadge clinic={clinic} />
        {(clinic.hasEmergency || clinic.isOpen24Hours) && (
          <span className="badge badge--danger">
            <Siren size={12} aria-hidden="true" /> Emergency
          </span>
        )}
      </div>
      <h2 className="clinic-card__name">
        <Link to={`/clinics/${clinic.slug}`}>{clinic.name}</Link>
      </h2>
      <p className="clinic-card__rating">
        {clinic.reviewCount > 0 ? (
          <>
            <StarRating value={clinic.averageRating} />
            <strong>{clinic.averageRating.toFixed(1)}</strong>
            <span className="muted">
              ({clinic.reviewCount} review{clinic.reviewCount === 1 ? '' : 's'})
            </span>
          </>
        ) : (
          <span className="muted">No reviews yet</span>
        )}
      </p>
      <p className="clinic-card__line">
        <MapPin size={15} aria-hidden="true" /> {clinic.addressLine}, {clinic.city}
        {distance !== null && (
          <span className="clinic-card__distance">{formatDistance(distance)}</span>
        )}
      </p>
      <p className="clinic-card__line">
        <Phone size={15} aria-hidden="true" /> <a href={`tel:${clinic.phone}`}>{clinic.phone}</a>
      </p>
      <ul className="service-tags" aria-label="Services">
        {clinic.services.slice(0, 4).map((service) => (
          <li key={service}>{service}</li>
        ))}
        {clinic.services.length > 4 && <li>+{clinic.services.length - 4} more</li>}
      </ul>
      <div className="clinic-card__actions">
        <a href={`tel:${clinic.phone}`} className="btn btn--secondary btn--sm">
          <Phone size={15} aria-hidden="true" /> Call
        </a>
        <a
          href={directionsUrl(destination)}
          target="_blank"
          rel="noreferrer"
          className="btn btn--secondary btn--sm"
        >
          <Navigation size={15} aria-hidden="true" /> Directions
        </a>
        {onShowOnMap && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onShowOnMap}>
            <MapPin size={15} aria-hidden="true" /> Show on map
          </button>
        )}
      </div>
    </article>
  );
}

export function OpenBadge({
  clinic,
}: {
  clinic: Pick<ClinicSummary, 'isOpenNow' | 'isOpen24Hours'>;
}) {
  if (clinic.isOpen24Hours) return <span className="badge">Open 24 hours</span>;
  return clinic.isOpenNow ? (
    <span className="badge">Open now</span>
  ) : (
    <span className="badge badge--neutral">Closed now</span>
  );
}
