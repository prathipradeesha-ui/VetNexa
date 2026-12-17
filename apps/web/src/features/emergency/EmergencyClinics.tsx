import { Crosshair, Navigation, Phone, Siren } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { MapView, type MapPlace } from '../../components/maps/MapView';
import { LocationPanel } from '../../components/maps/LocationPanel';
import { LiveMap } from '../../components/maps/LiveMap';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import {
  currentAccuracyM,
  currentPosition,
  directionsUrl,
  distanceKm,
  formatDistance,
  useLiveLocation,
} from '../../lib/maps';
import { useOnlineStatus } from '../../pwa/useOnlineStatus';
import { useClinicSearch } from '../clinics/useClinics';
import { EMERGENCY_FILTERS, loadSavedClinics, saveClinics, type SavedClinic } from './savedClinics';

type ListedClinic = SavedClinic & { isOpenNow?: boolean };

const savedDate = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Vet clinics nearest first once the user shares their location, with emergency and 24-hour
 * clinics marked. Without
 * internet it uses the list saved on the phone, so the call buttons still work.
 */
export function EmergencyClinics() {
  const search = useClinicSearch(EMERGENCY_FILTERS);
  const online = useOnlineStatus();
  // In an emergency every second counts, so the nearest clinic is found as the page opens.
  const tracker = useLiveLocation({ auto: true });
  // Live GPS, or the place the user chose (computers without GPS, location turned off).
  const me = currentPosition(tracker.state);
  const following = tracker.state.status === 'live';
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (search.data) saveClinics(search.data.clinics);
  }, [search.data]);

  // Back online after a failed load: fetch the live list again.
  const { isError, refetch } = search;
  useEffect(() => {
    if (online && isError) void refetch();
  }, [online, isError, refetch]);

  const live = search.data?.clinics;
  const saved = useMemo(
    () => (!live && (search.isError || !online) ? loadSavedClinics() : null),
    [live, search.isError, online],
  );

  const clinics = useMemo(() => {
    const source: ListedClinic[] = live ?? saved?.clinics ?? [];
    const list = source.map((clinic) => ({
      clinic,
      distance:
        me && clinic.latitude !== null && clinic.longitude !== null
          ? distanceKm(me, { lat: clinic.latitude, lng: clinic.longitude })
          : null,
    }));
    if (me) list.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    return list;
  }, [live, saved, me]);

  // The map needs internet, so offline it is left out and the list does the work.
  const places: MapPlace[] =
    !online || saved
      ? []
      : clinics
          .filter(({ clinic }) => clinic.latitude !== null && clinic.longitude !== null)
          .map(({ clinic, distance }) => ({
            id: clinic.id,
            position: { lat: clinic.latitude!, lng: clinic.longitude! },
            title: clinic.name,
            subtitle: [clinic.phone, distance !== null ? formatDistance(distance) : null]
              .filter(Boolean)
              .join(' · '),
            href: `/clinics/${clinic.slug}`,
            highlight: true,
          }));
  const nearest = clinics[0]?.clinic;
  const nearestKm = clinics[0]?.distance ?? null;

  return (
    <section className="card emergency-section" aria-labelledby="emergency-clinics-title">
      <h2 id="emergency-clinics-title" className="card-title">
        <Siren size={20} aria-hidden="true" /> Nearest vet clinics
      </h2>
      <div className="emergency-clinics__actions">
        <Button
          onClick={following ? tracker.stop : tracker.start}
          loading={tracker.state.status === 'locating'}
          loadingText="Finding you…"
          variant={following ? 'secondary' : 'primary'}
        >
          <Crosshair size={18} aria-hidden="true" />{' '}
          {following ? 'Stop live location' : 'Find the nearest'}
        </Button>
        {me && nearest && (
          <a href={`tel:${nearest.phone}`} className="btn btn--primary emergency-call">
            <Phone size={18} aria-hidden="true" /> Call {nearest.name}
            {nearestKm !== null && ` (${formatDistance(nearestKm).replace(' away', '')})`}
          </a>
        )}
      </div>
      <LocationPanel location={tracker} />
      <p className="field__hint">
        Finding the nearest clinic does not send your location to VetNexa: the list is sorted on
        your device, and Google Maps uses your location to show every vet clinic around you.
        Distances are measured in a straight line; by road it is usually further.
      </p>

      {saved && (
        <Alert tone="info">
          {online ? 'VetNexa cannot be reached right now.' : 'You are offline.'} This is the clinic
          list saved on this phone on {savedDate(saved.savedAt)}. Phone ahead to check the clinic is
          open.
        </Alert>
      )}
      {!online && (
        <p className="field__hint">
          The map needs an internet connection, so offline the clinics are shown as a list. Once
          your location is found, the nearest are listed first.
        </p>
      )}
      {search.isError && !saved && (
        <Alert tone="error">
          {online
            ? search.error.message
            : 'You are offline and no clinic list has been saved on this phone yet. Phone your own vet, or try again when you have a connection.'}
        </Alert>
      )}
      {search.isSuccess && clinics.length === 0 && (
        <p>
          No clinics are listed yet. <Link to="/clinics">See all clinics</Link>.
        </p>
      )}
      {me && places.length > 0 && (
        <LiveMap
          position={me}
          accuracyM={currentAccuracyM(tracker.state)}
          clinics={clinics
            .filter(({ clinic }) => clinic.latitude !== null && clinic.longitude !== null)
            .map(({ clinic, distance }) => ({
              id: clinic.id,
              name: clinic.name,
              position: { lat: clinic.latitude!, lng: clinic.longitude! },
              phone: clinic.phone,
              href: `/clinics/${clinic.slug}`,
              distanceKm: distance,
            }))}
          height={300}
          onPick={(position) =>
            tracker.choose({ position, label: 'the spot you tapped on the map' })
          }
        />
      )}
      {!me && places.length > 0 && (
        <MapView
          label="Map of emergency clinics"
          places={places}
          selectedId={selectedId ?? places[0]?.id ?? null}
          onSelect={setSelectedId}
          userLocation={me}
          height={300}
        />
      )}
      <ul className="emergency-clinic-list">
        {clinics.slice(0, 6).map(({ clinic, distance }) => (
          <li key={clinic.id}>
            <div>
              <strong>{clinic.name}</strong>
              <span>
                {clinic.city}
                {clinic.isOpen24Hours
                  ? ' · Open 24 hours'
                  : clinic.hasEmergency
                    ? ' · Emergency care'
                    : clinic.isOpenNow
                      ? ' · Open now'
                      : ''}
                {distance !== null && ` · ${formatDistance(distance)}`}
              </span>
            </div>
            <div className="emergency-clinic-list__actions">
              <a href={`tel:${clinic.phone}`} className="btn btn--primary btn--sm">
                <Phone size={15} aria-hidden="true" /> Call
              </a>
              <a
                href={directionsUrl(
                  clinic.latitude !== null && clinic.longitude !== null
                    ? { lat: clinic.latitude, lng: clinic.longitude }
                    : `${clinic.name}, ${clinic.city}, Sri Lanka`,
                )}
                target="_blank"
                rel="noreferrer"
                className="btn btn--secondary btn--sm"
              >
                <Navigation size={15} aria-hidden="true" /> Directions
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
