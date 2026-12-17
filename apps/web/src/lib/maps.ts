import { useCallback, useEffect, useRef, useState } from 'react';

/** Google Maps settings from the build environment (see apps/web/.env.example). */
export const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
export const GOOGLE_MAPS_MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';
export const hasInteractiveMaps = () => GOOGLE_MAPS_API_KEY.length > 0;

export interface LatLng {
  lat: number;
  lng: number;
}

/** Centre of Sri Lanka, used before any location is known. */
export const SRI_LANKA_CENTER: LatLng = { lat: 7.8731, lng: 80.7718 };

/** Great-circle distance in kilometres (haversine formula). */
export function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(km: number) {
  return km < 1
    ? `${Math.round(km * 1000)} m away`
    : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;
}

/** Google Maps directions to a place (opens the Maps app on phones). */
export function directionsUrl(to: LatLng | string) {
  const destination = typeof to === 'string' ? to : `${to.lat},${to.lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

/** Google Maps page for a place. */
export function placeUrl(at: LatLng | string) {
  const query = typeof at === 'string' ? at : `${at.lat},${at.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Keyless Google Maps embed of one place, used when no API key is configured. */
export function embedUrl(at: LatLng | string, zoom = 15) {
  const query = typeof at === 'string' ? at : `${at.lat},${at.lng}`;
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${zoom}&output=embed`;
}

/**
 * Keyless Google Maps embed of the driving route from one point to another, so the map shows
 * both the person (the start circle) and the place. Positions are rounded to about 10 m, so a
 * live position that moves a little does not reload the map each time.
 */
export function routeEmbedUrl(from: LatLng, to: LatLng) {
  const point = (p: LatLng) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  return `https://maps.google.com/maps?saddr=${point(from)}&daddr=${point(to)}&dirflg=d&output=embed`;
}

/** What Google Maps searches for when showing every vet clinic around someone. */
export const NEARBY_VET_QUERY = 'veterinary clinic';

/** Keyless Google Maps embed searching for vet clinics around a position. */
export function nearbyVetsEmbedUrl(at: LatLng, zoom = 14) {
  return `https://maps.google.com/maps?q=${encodeURIComponent(NEARBY_VET_QUERY)}&ll=${at.lat},${at.lng}&z=${zoom}&output=embed`;
}

/** The same search in Google Maps itself (opens the Maps app on phones). */
export function nearbyVetsUrl(at: LatLng, zoom = 14) {
  return `https://www.google.com/maps/search/${encodeURIComponent(NEARBY_VET_QUERY)}/@${at.lat},${at.lng},${zoom}z`;
}

export const locationError = (error: GeolocationPositionError, online = navigator.onLine) =>
  error.code === error.PERMISSION_DENIED
    ? 'Location permission was declined. You can still search by town.'
    : !online
      ? 'No GPS signal yet. Offline, the phone has only GPS to find you, which is slow indoors: move near a window or outside and try again. The saved clinic list and call buttons still work.'
      : error.code === error.TIMEOUT
        ? 'Finding your location took too long. Try again (outdoors works best), or choose your place.'
        : 'Your device could not find its location. Try again, or choose your place.';

/**
 * Online, the phone can use Wi-Fi and mobile networks to find itself quickly, so a fresh
 * position is asked for. Offline it has only GPS, which can take a minute to get a first fix,
 * so it is given longer and a position from the last few minutes is accepted.
 */
export function locationOptions(online = navigator.onLine): PositionOptions {
  return online
    ? { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 }
    : { enableHighAccuracy: true, timeout: 60_000, maximumAge: 5 * 60_000 };
}

/** Moves smaller than this are GPS wobble, so the list is not re-sorted for them. */
export const LIVE_MIN_MOVE_M = 25;
/** Above this the position is a Wi-Fi or mobile-network estimate, not GPS. */
export const APPROXIMATE_ACCURACY_M = 500;
/** A good fix is kept over a much rougher one for this long, then the newest fix wins. */
const KEEP_GOOD_FIX_MS = 30_000;

export interface LiveFix {
  position: LatLng;
  accuracyM: number;
  /** When the device took the reading (ms since 1970). */
  at: number;
}

export type LiveLocationState =
  | { status: 'off' }
  | { status: 'locating' }
  | ({ status: 'live' } & LiveFix)
  /** The user or the browser has refused location for this site. */
  | { status: 'blocked' }
  | { status: 'error'; message: string }
  /** A place the user picked themselves, for computers without GPS or when location is off. */
  | { status: 'chosen'; position: LatLng; label: string }
  /** The town worked out from the internet connection, only when the user asks for it. */
  | { status: 'estimated'; position: LatLng; label: string; accuracyM: number };

/** The position to measure from: live, estimated, or the place the user chose. */
export function currentPosition(state: LiveLocationState): LatLng | null {
  return state.status === 'live' || state.status === 'chosen' || state.status === 'estimated'
    ? state.position
    : null;
}

/** How far the position can be off, in metres (0 for a place the user chose). */
export function currentAccuracyM(state: LiveLocationState) {
  return state.status === 'live' || state.status === 'estimated' ? state.accuracyM : 0;
}

/** An internet-connection estimate is only good to the town, so it is shown as about 5 km. */
export const INTERNET_ESTIMATE_ACCURACY_M = 5000;
/**
 * The user's town, estimated from their internet connection (IP address) with free services
 * that need no key (ipwho.is, then ipapi.co, which see the connection's IP address). Only used
 * when the user taps "Use my approximate area", and always shown as approximate, never as the
 * user's position. Only Sri Lankan results are used.
 */
export async function estimateFromInternet(): Promise<PlaceResult | null> {
  const sources = [
    async () => {
      const data = await (await fetch('https://ipwho.is/')).json();
      return data.success && data.country_code === 'LK'
        ? { label: data.city || data.region, lat: data.latitude, lng: data.longitude }
        : null;
    },
    async () => {
      const response = await fetch('https://ipapi.co/json/');
      if (!response.ok) return null;
      const data = await response.json();
      return data.country_code === 'LK'
        ? { label: data.city || data.region, lat: data.latitude, lng: data.longitude }
        : null;
    },
  ];
  for (const source of sources) {
    try {
      const found = await source();
      if (found && Number.isFinite(found.lat) && Number.isFinite(found.lng)) {
        return {
          label: String(found.label || 'your area'),
          position: { lat: found.lat, lng: found.lng },
        };
      }
    } catch {
      // Try the next service; with none, the user can still choose a place.
    }
  }
  return null;
}

export interface PlaceResult {
  label: string;
  position: LatLng;
}

/**
 * Finds Sri Lankan places by name with OpenStreetMap's free place search (Nominatim). Only the
 * words the user typed are sent, when they press Search; never their live location.
 */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=lk&limit=5&q=' +
    encodeURIComponent(query);
  const response = await fetch(url, { headers: { 'Accept-Language': 'en' }, signal });
  if (!response.ok) throw new Error('Place search is not available right now. Please try again.');
  const places = (await response.json()) as { display_name: string; lat: string; lon: string }[];
  return places.map((place) => ({
    label: place.display_name.replace(/, Sri Lanka$/, ''),
    position: { lat: Number(place.lat), lng: Number(place.lon) },
  }));
}

/**
 * Whether a new reading should replace the current one. Phones often send a rough Wi-Fi or
 * mobile-network estimate before (and sometimes between) GPS readings, so:
 * - a clearly more accurate reading always wins, even if it barely moved;
 * - a much rougher reading soon after a good one is ignored, so the position does not jump away;
 * - otherwise only real moves count, not GPS wobble.
 */
export function isBetterFix(current: LiveFix, next: LiveFix) {
  if (next.accuracyM <= current.accuracyM * 0.75) return true;
  const muchRougher = next.accuracyM > Math.max(current.accuracyM * 2, 100);
  if (muchRougher && next.at - current.at < KEEP_GOOD_FIX_MS) return false;
  return distanceKm(current.position, next.position) * 1000 >= LIVE_MIN_MOVE_M;
}

/**
 * Follows the user's location while they move. Each new position re-sorts the clinics, so the
 * nearest one stays up to date on the way. The position stays in the browser: the clinic search
 * never sends it to the server. Watching stops when the user turns it off or leaves the page.
 *
 * With `auto`, it starts as soon as the page opens: silently if the user has already allowed
 * location, with the browser's own question if not, and not at all if location is blocked.
 */
export function useLiveLocation({ auto = false }: { auto?: boolean } = {}) {
  const [state, setState] = useState<LiveLocationState>({ status: 'off' });
  const watchId = useRef<number | null>(null);
  /** One internet estimate at a time. */
  const estimating = useRef(false);

  const clearWatch = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  /**
   * Shows clinics near the town worked out from the internet connection. It never replaces a
   * real device position or a place the user chose. Returns whether a town was found.
   */
  const estimate = useCallback(async () => {
    if (estimating.current) return false;
    estimating.current = true;
    const place = await estimateFromInternet();
    estimating.current = false;
    if (!place) return false;
    setState((previous) =>
      previous.status === 'live' || previous.status === 'chosen'
        ? previous
        : {
            status: 'estimated',
            position: place.position,
            label: place.label,
            accuracyM: INTERNET_ESTIMATE_ACCURACY_M,
          },
    );
    return true;
  }, []);

  const stop = useCallback(() => {
    clearWatch();
    setState({ status: 'off' });
  }, [clearWatch]);

  const start = useCallback(() => {
    // Browsers only give location to secure (https) pages; elsewhere it fails without asking.
    // The page explains this and offers the approximate area or a place search instead.
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setState({
        status: 'error',
        message:
          'Live location needs a secure (https) link. Use your approximate area or choose your place instead.',
      });
      return;
    }
    if (!('geolocation' in navigator)) {
      setState({ status: 'error', message: 'Your browser cannot share your location.' });
      return;
    }
    if (watchId.current !== null) return;
    setState({ status: 'locating' });
    watchId.current = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const next: LiveFix = {
          position: { lat: coords.latitude, lng: coords.longitude },
          accuracyM: Math.round(coords.accuracy),
          at: timestamp ?? Date.now(),
        };
        setState((previous) =>
          previous.status === 'live' && !isBetterFix(previous, next)
            ? previous
            : { status: 'live', ...next },
        );
      },
      (error) => {
        // A refusal ends it; a slow fix while already following keeps the last position.
        if (error.code === error.PERMISSION_DENIED) {
          clearWatch();
          setState({ status: 'blocked' });
          return;
        }
        // The device could not find itself (common on computers). The approximate area is
        // offered as a button, never used without asking.
        setState((previous) =>
          previous.status === 'live' ||
          previous.status === 'estimated' ||
          previous.status === 'chosen'
            ? previous
            : { status: 'error', message: locationError(error) },
        );
      },
      locationOptions(),
    );
  }, [clearWatch]);

  useEffect(() => {
    if (!auto || !('geolocation' in navigator)) return clearWatch;
    let cancelled = false;
    const permissions = navigator.permissions?.query({ name: 'geolocation' });
    if (permissions) {
      permissions
        .then((status) => {
          if (cancelled) return;
          if (status.state === 'denied') setState({ status: 'blocked' });
          else start();
        })
        .catch(() => !cancelled && start());
    } else {
      // Older Safari cannot say in advance; asking is the only way to find out.
      queueMicrotask(() => !cancelled && start());
    }
    return () => {
      cancelled = true;
      clearWatch();
    };
  }, [auto, start, clearWatch]);

  /** Use a place the user picked instead of following them. */
  const choose = useCallback(
    (place: PlaceResult) => {
      clearWatch();
      setState({ status: 'chosen', position: place.position, label: place.label });
    },
    [clearWatch],
  );

  /** The user asks for their estimated town with one tap (never automatic). */
  const estimateNow = useCallback(() => estimate(), [estimate]);

  /**
   * Starts again from a tap. Some browsers only show the location question after the user taps
   * something, so this also asks once directly.
   */
  const retry = useCallback(() => {
    clearWatch();
    start();
    navigator.geolocation?.getCurrentPosition(
      () => {},
      () => {},
      locationOptions(),
    );
  }, [clearWatch, start]);

  return { state, start, stop, choose, estimate: estimateNow, retry };
}
