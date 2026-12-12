import {
  AdvancedMarker,
  APIProvider,
  Circle,
  InfoWindow,
  Map,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { Phone } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  formatDistance,
  GOOGLE_MAPS_API_KEY,
  GOOGLE_MAPS_MAP_ID,
  hasInteractiveMaps,
  type LatLng,
} from '../../lib/maps';

export interface LiveMapClinic {
  id: string;
  name: string;
  position: LatLng;
  phone: string;
  href?: string;
  distanceKm: number | null;
}

export interface LiveMapProps {
  position: LatLng;
  accuracyM: number;
  clinics: LiveMapClinic[];
  /** Search radius drawn around the user; the map zooms to fit it. */
  radiusKm?: number | null;
  height?: number;
  /** Called with the place the user taps on the map, to correct a rough location. */
  onPick?: (position: LatLng) => void;
}

/** A zoom level for the chosen radius (the Google map with a key). */
export function zoomForRadius(radiusKm: number | null | undefined) {
  if (radiusKm === null || radiusKm === undefined) return 13;
  if (radiusKm <= 2) return 15;
  if (radiusKm <= 5) return 14;
  return 13;
}

// The free map is loaded only when it is needed, so pages without a map stay small.
const OsmLiveMap = lazy(() => import('./OsmLiveMap'));

/**
 * Map of where the user is now: a blue dot that follows them, how accurate the position is, and
 * the VetNexa clinics as pins. With a Google Maps key it is a Google map; without one it is a free
 * OpenStreetMap map, so it works anywhere the project is run, with no key or account.
 */
export function LiveMap(props: LiveMapProps) {
  if (hasInteractiveMaps()) return <InteractiveLiveMap {...props} />;
  return (
    <Suspense
      fallback={
        <div className="map-view" style={{ height: props.height ?? 320 }}>
          <span className="map-loading" role="status">
            <span>
              <span className="map-loading__spinner" aria-hidden="true" /> Loading map…
            </span>
          </span>
        </div>
      }
    >
      <OsmLiveMap {...props} />
    </Suspense>
  );
}

/** Pans to keep the user in view, and zooms to the radius when it changes. */
function FollowUser({ position, radiusKm }: { position: LatLng; radiusKm?: number | null }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.setCenter(position);
    map.setZoom(zoomForRadius(radiusKm));
    // Zoom only when the map appears or the radius changes; moving is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, radiusKm]);
  useEffect(() => {
    if (!map) return;
    const bounds = map.getBounds();
    if (!bounds?.contains(position)) map.panTo(position);
  }, [map, position]);
  return null;
}

function InteractiveLiveMap({
  position,
  accuracyM,
  clinics,
  radiusKm,
  height = 320,
  onPick,
}: LiveMapProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = clinics.find((clinic) => clinic.id === openId) ?? null;

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY}>
      <figure className="live-map">
        <div
          className="map-view"
          style={{ height }}
          role="region"
          aria-label="Google map of your live location and nearby VetNexa clinics"
        >
          <Map
            mapId={GOOGLE_MAPS_MAP_ID}
            defaultCenter={position}
            defaultZoom={zoomForRadius(radiusKm)}
            gestureHandling="cooperative"
            streetViewControl={false}
            clickableIcons={false}
            onClick={(event) => {
              setOpenId(null);
              if (onPick && event.detail.latLng) onPick(event.detail.latLng);
            }}
          >
            <FollowUser position={position} radiusKm={radiusKm} />
            {radiusKm !== null && radiusKm !== undefined && (
              <Circle
                center={position}
                radius={radiusKm * 1000}
                strokeColor="#0a6c6c"
                strokeOpacity={0.7}
                strokeWeight={2}
                fillColor="#0a6c6c"
                fillOpacity={0.04}
                clickable={false}
              />
            )}
            {accuracyM > 0 && (
              <Circle
                center={position}
                radius={accuracyM}
                strokeColor="#2b6cb0"
                strokeOpacity={0.5}
                strokeWeight={1}
                fillColor="#2b6cb0"
                fillOpacity={0.15}
                clickable={false}
              />
            )}
            {clinics.map((clinic) => (
              <AdvancedMarker
                key={clinic.id}
                position={clinic.position}
                title={clinic.name}
                onClick={() => setOpenId(clinic.id)}
              >
                <Pin background="#c2412d" borderColor="#8f2c1e" glyphColor="#ffffff" />
              </AdvancedMarker>
            ))}
            <AdvancedMarker position={position} title="You are here">
              <span className="map-user-dot" />
            </AdvancedMarker>
            {open && (
              <InfoWindow
                position={open.position}
                onCloseClick={() => setOpenId(null)}
                headerContent={<strong>{open.name}</strong>}
              >
                <div className="map-info">
                  {open.distanceKm !== null && <p>{formatDistance(open.distanceKm)}</p>}
                  <div className="map-info__links">
                    <a href={`tel:${open.phone}`}>
                      <Phone size={14} aria-hidden="true" /> Call {open.phone}
                    </a>
                    {open.href && <Link to={open.href}>Details</Link>}
                  </div>
                </div>
              </InfoWindow>
            )}
          </Map>
        </div>
        <figcaption>
          <span className="live-map__key live-map__key--me" aria-hidden="true" /> You
          <span className="live-map__key live-map__key--ring" aria-hidden="true" /> How accurate
          your location is
          <span className="live-map__key live-map__key--clinic" aria-hidden="true" /> VetNexa
          clinics
        </figcaption>
      </figure>
    </APIProvider>
  );
}
