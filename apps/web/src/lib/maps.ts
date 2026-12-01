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

const locationError = (error: GeolocationPositionError) =>
  error.code === error.PERMISSION_DENIED
    ? 'Location permission was declined. You can still search by town.'
    : 'Your location could not be found. You can still search by town.';

export type GeoState =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'ready'; position: LatLng }
  | { status: 'error'; message: string };

/**
 * Asks the browser for the user's location only when they press a button. The position stays
 * in the browser: it is used to sort and measure distances and is never sent to the server.
 */
export function useGeolocation() {
  const [state, setState] = useState<GeoState>({ status: 'idle' });

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setState({ status: 'error', message: 'Your browser cannot share your location.' });
      return;
    }
    setState({ status: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (position) =>
        setState({
          status: 'ready',
          position: { lat: position.coords.latitude, lng: position.coords.longitude },
        }),
      (error) => setState({ status: 'error', message: locationError(error) }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, []);

  return { state, locate };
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
  /** The town worked out from the internet connection, when the device cannot say where it is. */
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
/** How long to wait for the device before showing clinics near the estimated town. */
export const ESTIMATE_AFTER_MS = 8000;

/**
 * The user's town, estimated from their internet connection (IP address) with free services
 * that need no key. Used only when the device cannot give a location, so computers without GPS
 * still see the clinics around them without typing. Only Sri Lankan results are used.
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
 * nearest one stays up to date on the way. Like useGeolocation, the position stays in the browser
 * and is never sent to the server. Watching stops when the user turns it off or leaves the page.
 *
 * With `auto`, it starts as soon as the page opens: silently if the user has already allowed
 * location, with the browser's own question if not, and not at all if location is blocked.
 */
export function useLiveLocation({ auto = false }: { auto?: boolean } = {}) {
  const [state, setState] = useState<LiveLocationState>({ status: 'off' });
  const watchId = useRef<number | null>(null);
  const estimateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Set once the device gives any position, so no estimate is fetched needlessly. */
  const gotFix = useRef(false);
  /** One internet estimate per start is enough. */
  const estimating = useRef(false);

  const clearWatch = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
    watchId.current = null;
    if (estimateTimer.current !== null) clearTimeout(estimateTimer.current);
    estimateTimer.current = null;
  }, []);

  /**
   * Shows clinics near the town worked out from the internet connection. It never replaces a
   * real device position or a place the user chose. Returns whether a town was found.
   */
  const estimate = useCallback(async () => {
    if (estimating.current) return false;
    estimating.current = true;
    const place = await estimateFromInternet();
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
    // The page explains this; meanwhile the area estimated from the connection is used.
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      void estimate();
      return;
    }
    if (!('geolocation' in navigator)) {
      setState({ status: 'error', message: 'Your browser cannot share your location.' });
      return;
    }
    if (watchId.current !== null) return;
    gotFix.current = false;
    estimating.current = false;
    setState({ status: 'locating' });
    // Computers without GPS can take long or never answer: show the estimated town meanwhile.
    estimateTimer.current = setTimeout(() => {
      if (!gotFix.current) void estimate();
    }, ESTIMATE_AFTER_MS);
    watchId.current = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        gotFix.current = true;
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
        // The device could not find itself (common on computers): fall back to the town
        // estimated from the internet connection, and only then to an error.
        void estimate().then((found) => {
          if (found) return;
          setState((previous) =>
            previous.status === 'live' ||
            previous.status === 'estimated' ||
            previous.status === 'chosen'
              ? previous
              : { status: 'error', message: locationError(error) },
          );
        });
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }, [clearWatch, estimate]);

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

  /** For when location is blocked: the user asks for their estimated town with one tap. */
  const estimateNow = useCallback(() => {
    estimating.current = false;
    return estimate();
  }, [estimate]);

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
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }, [clearWatch, start]);

  return { state, start, stop, choose, estimate: estimateNow, retry };
}
