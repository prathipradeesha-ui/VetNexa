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

/**
 * Rounds a position to a grid of about 550 m, so a map that follows a moving user only reloads
 * once they have moved a real distance, not on every small GPS update.
 */
export function snapToGrid(at: LatLng, step = 0.005): LatLng {
  const snap = (value: number) => Number((Math.round(value / step) * step).toFixed(4));
  return { lat: snap(at.lat), lng: snap(at.lng) };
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

export type LiveLocationState =
  | { status: 'off' }
  | { status: 'locating' }
  | { status: 'live'; position: LatLng; accuracyM: number }
  | { status: 'error'; message: string };

/**
 * Follows the user's location while they move, after they press a button. Each new position
 * re-sorts the clinics, so the nearest one stays up to date on the way. Like useGeolocation, the
 * position stays in the browser and is never sent to the server. Watching stops when the user
 * turns it off or leaves the page.
 */
export function useLiveLocation() {
  const [state, setState] = useState<LiveLocationState>({ status: 'off' });
  const watchId = useRef<number | null>(null);

  const clearWatch = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  const stop = useCallback(() => {
    clearWatch();
    setState({ status: 'off' });
  }, [clearWatch]);

  const start = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setState({ status: 'error', message: 'Your browser cannot share your location.' });
      return;
    }
    if (watchId.current !== null) return;
    setState({ status: 'locating' });
    watchId.current = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const position = { lat: coords.latitude, lng: coords.longitude };
        setState((previous) =>
          previous.status === 'live' &&
          distanceKm(previous.position, position) * 1000 < LIVE_MIN_MOVE_M
            ? previous
            : { status: 'live', position, accuracyM: Math.round(coords.accuracy) },
        );
      },
      (error) => {
        // A slow fix while already following keeps the last position; a refusal ends it.
        if (error.code === error.PERMISSION_DENIED) clearWatch();
        setState((previous) =>
          previous.status === 'live' && error.code !== error.PERMISSION_DENIED
            ? previous
            : { status: 'error', message: locationError(error) },
        );
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
    );
  }, [clearWatch]);

  useEffect(() => clearWatch, [clearWatch]);

  return { state, start, stop };
}
