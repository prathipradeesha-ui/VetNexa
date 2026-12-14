import { useCallback, useEffect, useRef, useState } from 'react';
import { isBetterFix, type LatLng, type LiveFix, type PlaceResult } from './maps';

/**
 * Rules for the shared location picker (a map with a pin fixed at its centre).
 *
 * - While nobody has touched the map, the pin follows the device's best reading.
 * - Once the user drags or taps the map, the pin is theirs: later readings still update the
 *   blue "device" dot and its accuracy, but never move the pin.
 * - "Recenter" puts the pin back on the device's reading, and the pin follows it again.
 * - A town-level estimate is only used when the user asks for it, and it cannot be confirmed
 *   until the user has moved the pin to the real spot.
 * - A confirmed location is locked until the user chooses to change it.
 */

/** Where the pin's position came from. */
export type PinSource = 'gps' | 'manual' | 'approximate';

export interface PinState {
  /** The device's best reading so far (the blue dot). */
  device: LiveFix | null;
  /** Where the pin is. */
  pin: LatLng | null;
  source: PinSource | null;
  /** The estimated town, while the pin is on a town-level estimate. */
  approximateLabel: string | null;
  confirmed: boolean;
}

export type PinAction =
  | { type: 'fix'; fix: LiveFix }
  /** The user dragged or tapped the map, or picked a searched place. */
  | { type: 'move'; to: LatLng }
  | { type: 'recenter' }
  /** "Locate me again": the pin follows the device again, even after the user moved it. */
  | { type: 'follow' }
  | { type: 'approximate'; place: PlaceResult }
  | { type: 'confirm' }
  /** Unlock a confirmed location to change it. */
  | { type: 'edit' }
  | { type: 'reset' };

export const initialPin = (value?: LatLng | null): PinState =>
  value
    ? { device: null, pin: value, source: 'manual', approximateLabel: null, confirmed: true }
    : { device: null, pin: null, source: null, approximateLabel: null, confirmed: false };

export function pinReducer(state: PinState, action: PinAction): PinState {
  switch (action.type) {
    case 'fix': {
      const device =
        !state.device || isBetterFix(state.device, action.fix) ? action.fix : state.device;
      const follows =
        !state.confirmed &&
        (state.source === null || state.source === 'gps' || state.source === 'approximate');
      return follows
        ? { ...state, device, pin: device.position, source: 'gps', approximateLabel: null }
        : { ...state, device };
    }
    case 'move':
      if (state.confirmed) return state;
      return { ...state, pin: action.to, source: 'manual', approximateLabel: null };
    case 'recenter':
      if (state.confirmed || !state.device) return state;
      return { ...state, pin: state.device.position, source: 'gps', approximateLabel: null };
    case 'follow':
      if (state.confirmed) return state;
      return state.device
        ? { ...state, pin: state.device.position, source: 'gps', approximateLabel: null }
        : { ...state, source: state.source === 'manual' ? null : state.source };
    case 'approximate':
      // Never replaces a GPS reading or a spot the user chose.
      if (state.confirmed || state.source === 'gps' || state.source === 'manual') return state;
      return {
        ...state,
        pin: action.place.position,
        source: 'approximate',
        approximateLabel: action.place.label,
      };
    case 'confirm':
      return canConfirm(state) ? { ...state, confirmed: true } : state;
    case 'edit':
      return { ...state, confirmed: false };
    case 'reset':
      return initialPin();
  }
}

/** A town-level estimate is never confirmed as the spot: the user must move the pin first. */
export const canConfirm = (state: PinState) =>
  state.pin !== null && state.source !== null && state.source !== 'approximate';

/** Above this a GPS reading is called rough, and the user is asked to check the pin. */
export const ROUGH_READING_M = 100;

/**
 * The closest the map is zoomed out while a pin can still be confirmed ("street level").
 * At zoom 16 one screen pixel is about 2.4 m across in Sri Lanka, so streets, junctions and
 * buildings are visible and a pin a few pixels off is still within a few tens of metres. Zoomed
 * out further, one tap can be hundreds of metres to kilometres off.
 */
export const PIN_STREET_ZOOM = 16;

/** Zoom used when the map first jumps to a GPS reading or a searched place. */
export const PIN_FOCUS_ZOOM = 17;

/** How many zoom levels one tap on a zoomed-out map moves in. */
const TAP_ZOOM_STEP = 4;

/** Ground distance covered by one screen pixel, in metres (Web Mercator map tiles). */
export function metresPerPixel(lat: number, zoom: number): number {
  return (156_543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/**
 * The zoom after a tap at `zoom`: below street level a tap zooms in on that area, a few levels
 * at a time so each tap can be aimed more closely; at street level it only moves the pin.
 */
export function zoomAfterTap(zoom: number): number {
  if (zoom >= PIN_STREET_ZOOM) return zoom;
  const next = zoom + TAP_ZOOM_STEP;
  return next >= PIN_STREET_ZOOM ? PIN_FOCUS_ZOOM : next;
}

// ── Device location ──

export type DeviceStatus =
  | 'idle'
  | 'asking'
  | 'tracking'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported'
  | 'insecure';

/** How long to wait for a first reading before saying it timed out. */
export const FIRST_FIX_TIMEOUT_MS = 20_000;

/** What the browser says about location permission for this site, when it can say. */
export async function locationPermission(): Promise<'granted' | 'prompt' | 'denied' | 'unknown'> {
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' });
    return status ? status.state : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Follows the device's position with high accuracy while `start` is active, calling `onFix` for
 * every reading. Each way it can fail gets its own status, so the user is told what happened.
 * The readings stay in the browser.
 */
export function useDeviceLocation(onFix: (fix: LiveFix) => void) {
  const [status, setStatus] = useState<DeviceStatus>('idle');
  const watchId = useRef<number | null>(null);
  const finished = useRef(false);
  const gotFix = useRef(false);
  const latestOnFix = useRef(onFix);
  useEffect(() => {
    latestOnFix.current = onFix;
  });

  const stop = useCallback(() => {
    finished.current = true;
    if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  const start = useCallback(() => {
    stop();
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setStatus('insecure');
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unsupported');
      return;
    }
    finished.current = false;
    gotFix.current = false;
    setStatus('asking');
    const id = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        gotFix.current = true;
        setStatus('tracking');
        latestOnFix.current({
          position: { lat: coords.latitude, lng: coords.longitude },
          accuracyM: Math.round(coords.accuracy),
          at: timestamp ?? Date.now(),
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          stop();
          setStatus('denied');
          return;
        }
        // Once there is a reading, a slow or missing update keeps the last one.
        if (gotFix.current) return;
        stop();
        setStatus(error.code === error.TIMEOUT ? 'timeout' : 'unavailable');
      },
      { enableHighAccuracy: true, timeout: FIRST_FIX_TIMEOUT_MS, maximumAge: 0 },
    );
    if (finished.current) {
      navigator.geolocation.clearWatch(id);
      return;
    }
    watchId.current = id;
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { status, start, stop };
}

// ── Address lookup ──

/** OpenStreetMap's address service allows at most one request a second. */
const NOMINATIM_GAP_MS = 1100;
let lastLookupAt = 0;
const addressCache = new Map<string, string | null>();

/** For tests: forget cached addresses and the last lookup time. */
export function resetAddressLookup() {
  lastLookupAt = 0;
  addressCache.clear();
}

/**
 * The nearest address OpenStreetMap knows for a confirmed spot, or null when it has none. Only
 * called after the user confirms, at most once a second, and the result is reused for the same
 * spot. The coordinates are sent to OpenStreetMap's free address service (Nominatim).
 */
export async function lookUpAddress(at: LatLng, signal?: AbortSignal): Promise<string | null> {
  const key = `${at.lat.toFixed(5)},${at.lng.toFixed(5)}`;
  if (addressCache.has(key)) return addressCache.get(key)!;
  const wait = lastLookupAt + NOMINATIM_GAP_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastLookupAt = Date.now();
  const url =
    'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18' +
    `&lat=${at.lat.toFixed(6)}&lon=${at.lng.toFixed(6)}`;
  const response = await fetch(url, { headers: { 'Accept-Language': 'en' }, signal });
  if (!response.ok) throw new Error('The address could not be looked up right now.');
  const data = (await response.json()) as { display_name?: string; error?: string };
  const address = data.display_name ? data.display_name.replace(/, Sri Lanka$/, '') : null;
  addressCache.set(key, address);
  return address;
}
