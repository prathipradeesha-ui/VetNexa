import {
  AdvancedMarker,
  APIProvider,
  Circle,
  InfoWindow,
  Map,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { MapLoadingMessage, useMapFrameLoading } from './MapLoading';
import {
  distanceKm,
  formatDistance,
  GOOGLE_MAPS_API_KEY,
  GOOGLE_MAPS_MAP_ID,
  hasInteractiveMaps,
  nearbyVetsEmbedUrl,
  nearbyVetsUrl,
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

interface LiveMapProps {
  position: LatLng;
  accuracyM: number;
  clinics: LiveMapClinic[];
  /** Search radius drawn around the user; the map zooms to fit it. */
  radiusKm?: number | null;
  height?: number;
}

/** The keyless map reloads when it moves, so it re-centres only after a real distance. */
const RECENTRE_AFTER_M = 300;

/**
 * A zoom level for the chosen radius. Google only labels clinics when zoomed in a little, so the
 * free map never zooms out further than 13; the radius buttons still filter the list.
 */
export function zoomForRadius(radiusKm: number | null | undefined) {
  if (radiusKm === null || radiusKm === undefined) return 13;
  if (radiusKm <= 2) return 15;
  if (radiusKm <= 5) return 14;
  return 13;
}

/** Metres covered by one screen pixel on a Google map at this latitude and zoom. */
export function metresPerPixel(lat: number, zoom: number) {
  return (156_543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/**
 * Where a position sits on a map centred on `centre`, in pixels from the middle: x to the east,
 * y to the south (screen direction).
 */
export function offsetInPixels(centre: LatLng, position: LatLng, zoom: number) {
  const perPixel = metresPerPixel(centre.lat, zoom);
  const east = (position.lng - centre.lng) * 111_320 * Math.cos((centre.lat * Math.PI) / 180);
  const north = (position.lat - centre.lat) * 110_540;
  return { x: east / perPixel, y: -north / perPixel };
}

/**
 * Google map of where the user is now. With a Google Maps key it is fully interactive: a blue dot
 * that follows the user, how accurate the position is, the chosen radius and the VetNexa clinics
 * as pins. Without a key it is Google's free embed, with a pin exactly on the user.
 */
export function LiveMap(props: LiveMapProps) {
  return hasInteractiveMaps() ? <InteractiveLiveMap {...props} /> : <EmbedLiveMap {...props} />;
}

/**
 * One free Google map (no key) with both: the vet clinics Google knows around the user, and the
 * user's live position as a blue dot. Google's free embed cannot add a pin of our own, but it
 * centres exactly on the position it is given, so the dot is drawn over it: in the middle, and
 * moved by the right number of pixels as the user walks, until the map re-centres. The map itself
 * does not drag (that would leave the dot behind); tapping it opens the Google Maps app with the
 * same clinics and the user's own blue dot.
 */
function EmbedLiveMap({ position, accuracyM, radiusKm, height = 320 }: LiveMapProps) {
  // Exact position at first, then only after a real move (React's "adjust state while
  // rendering" pattern, so there is no extra render pass).
  const [centre, setCentre] = useState(position);
  if (distanceKm(centre, position) * 1000 > RECENTRE_AFTER_M) setCentre(position);
  const zoom = zoomForRadius(radiusKm);
  const { x, y } = offsetInPixels(centre, position, zoom);
  const ringPx = Math.min(accuracyM / metresPerPixel(position.lat, zoom), 160);
  const src = nearbyVetsEmbedUrl(centre, zoom);
  const frame = useMapFrameLoading(src);

  return (
    <figure className="map-embed live-map">
      <a
        className="live-map__frame"
        href={nearbyVetsUrl(position)}
        target="_blank"
        rel="noreferrer"
        style={{ height }}
        aria-label="Open Google Maps with the vet clinics around you"
      >
        <iframe
          title="Google Maps: vet clinics around you, centred on where you are now"
          src={src}
          onLoad={frame.onLoad}
          referrerPolicy="no-referrer-when-downgrade"
          tabIndex={-1}
        />
        {!frame.loaded && (
          <MapLoadingMessage slow={frame.slow} openUrl={nearbyVetsUrl(position)} insideLink />
        )}
        {ringPx > 12 && (
          <span
            className="live-map__ring"
            style={{
              width: ringPx * 2,
              height: ringPx * 2,
              transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`,
            }}
            aria-hidden="true"
          />
        )}
        <span
          className="live-map__you"
          style={{ transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}
          data-testid="live-map-you"
        >
          <span className="map-user-dot" aria-hidden="true" />
          <span className="live-map__you-label">You</span>
        </span>
      </a>
      <figcaption>
        <span>
          <span className="live-map__key live-map__key--me" aria-hidden="true" /> You (live) · red
          pins are vet clinics from Google
        </span>
        <a href={nearbyVetsUrl(position)} target="_blank" rel="noreferrer">
          <ExternalLink size={14} aria-hidden="true" /> Open in Google Maps
        </a>
      </figcaption>
    </figure>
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
            onClick={() => setOpenId(null)}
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
