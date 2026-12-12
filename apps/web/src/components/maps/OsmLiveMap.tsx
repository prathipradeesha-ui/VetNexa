import { divIcon, latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, Navigation, Phone } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { Link } from 'react-router';
import {
  directionsUrl,
  distanceKm,
  formatDistance,
  nearbyVetsUrl,
  type LatLng,
} from '../../lib/maps';
import type { LiveMapProps } from './LiveMap';

/** How many of the nearest clinics the first view is zoomed to show next to the user. */
const FIT_NEAREST = 3;
/** Clinics further than this are still pinned, but the first view does not zoom out for them. */
const FIT_WITHIN_KM = 25;

const clinicIcon = (nearest: boolean) =>
  divIcon({
    className: '',
    html: `<span class="osm-pin${nearest ? ' osm-pin--nearest' : ''}"></span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
    popupAnchor: [0, -24],
  });

/**
 * Zooms the first time to show the user with their nearest clinics, then keeps the user in view
 * as they move without undoing the user's own zooming.
 */
function FitAndFollow({ position, fitTo }: { position: LatLng; fitTo: LatLng[] }) {
  const map = useMap();
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current) {
      if (!map.getBounds().contains(position)) map.panTo(position);
      return;
    }
    fitted.current = true;
    if (fitTo.length === 0) {
      map.setView(position, 15);
      return;
    }
    map.fitBounds(latLngBounds([position, ...fitTo]), { padding: [36, 36], maxZoom: 16 });
  }, [map, position, fitTo]);
  return null;
}

/** A tap on the map (not on a pin) moves "you" there, for when the device's position is rough. */
function TapToPick({ onPick }: { onPick: (position: LatLng) => void }) {
  useMapEvents({ click: (event) => onPick({ lat: event.latlng.lat, lng: event.latlng.lng }) });
  return null;
}

/**
 * Free OpenStreetMap map (no key, no account), used when no Google Maps key is set. It shows the
 * user's exact position with how accurate it is, every VetNexa clinic as a pin (the nearest in a
 * stronger colour), and for each clinic Call and Google Maps directions from where the user is.
 */
export default function OsmLiveMap({
  position,
  accuracyM,
  clinics,
  height = 320,
  onPick,
}: LiveMapProps) {
  const sorted = useMemo(
    () =>
      clinics
        .map((clinic) => ({
          ...clinic,
          distanceKm: clinic.distanceKm ?? distanceKm(position, clinic.position),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm),
    [clinics, position],
  );
  const nearestId = sorted[0]?.id ?? null;
  const fitTo = useMemo(
    () =>
      sorted
        .filter((clinic) => clinic.distanceKm <= FIT_WITHIN_KM)
        .slice(0, FIT_NEAREST)
        .map((clinic) => clinic.position),
    // Only the first view uses this, so it is worked out once per set of clinics.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clinics.length],
  );

  return (
    <figure className="live-map">
      <div
        className="map-view osm-map"
        style={{ height }}
        role="region"
        aria-label="Map of your exact location and the nearest VetNexa clinics"
      >
        <MapContainer
          center={position}
          zoom={14}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            maxZoom={19}
          />
          <FitAndFollow position={position} fitTo={fitTo} />
          {onPick && <TapToPick onPick={onPick} />}
          {accuracyM > 0 && (
            <Circle
              center={position}
              radius={accuracyM}
              pathOptions={{ color: '#2b6cb0', weight: 1, fillColor: '#2b6cb0', fillOpacity: 0.15 }}
              interactive={false}
            />
          )}
          {sorted.map((clinic) => (
            <Marker
              key={clinic.id}
              position={clinic.position}
              icon={clinicIcon(clinic.id === nearestId)}
              title={clinic.name}
              alt={clinic.name}
            >
              <Popup>
                <div className="map-info">
                  <strong>{clinic.name}</strong>
                  <p>
                    {clinic.id === nearestId ? 'Nearest clinic · ' : ''}
                    {formatDistance(clinic.distanceKm)}
                  </p>
                  <div className="map-info__links">
                    <a href={`tel:${clinic.phone}`}>
                      <Phone size={14} aria-hidden="true" /> Call
                    </a>
                    <a href={directionsUrl(clinic.position)} target="_blank" rel="noreferrer">
                      <Navigation size={14} aria-hidden="true" /> Directions
                    </a>
                    {clinic.href && <Link to={clinic.href}>Details</Link>}
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
          <CircleMarker
            center={position}
            radius={8}
            pathOptions={{ color: '#ffffff', weight: 3, fillColor: '#2b6cb0', fillOpacity: 1 }}
          >
            <Popup>You are here</Popup>
          </CircleMarker>
        </MapContainer>
      </div>
      {onPick && (
        <p className="live-map__pick-hint">
          Not where you are? <strong>Tap the map at your exact place</strong> and the nearest
          clinics update.
        </p>
      )}
      <figcaption>
        <span className="live-map__key live-map__key--me" aria-hidden="true" /> You (live)
        <span className="live-map__key live-map__key--ring" aria-hidden="true" /> How accurate
        <span className="live-map__key live-map__key--nearest" aria-hidden="true" /> Nearest clinic
        <span className="live-map__key live-map__key--clinic" aria-hidden="true" /> Other clinics
        <a
          className="live-map__google"
          href={nearbyVetsUrl(position)}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink size={14} aria-hidden="true" /> All vets near you in Google Maps
        </a>
      </figcaption>
    </figure>
  );
}
