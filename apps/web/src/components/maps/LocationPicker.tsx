import { Check, Crosshair, LocateFixed, MapPin, Pencil, Search, Wifi, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useId, useReducer, useRef, useState } from 'react';
import { estimateFromInternet, type LatLng } from '../../lib/maps';
import {
  canConfirm,
  initialPin,
  locationPermission,
  lookUpAddress,
  PIN_FOCUS_ZOOM,
  PIN_STREET_ZOOM,
  pinReducer,
  ROUGH_READING_M,
  useDeviceLocation,
  type DeviceStatus,
} from '../../lib/pinPicker';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { ChooseLocation } from './ChooseLocation';

// The map is loaded only when the picker opens, so forms without a location stay small.
const PinPickerMap = lazy(() => import('./PinPickerMap'));

/** Town-level estimates are good to a few kilometres at best. */
const APPROXIMATE_ZOOM = 13;

interface LocationPickerProps {
  /** The confirmed location, or null. */
  value: LatLng | null;
  /** Called with the confirmed location, or null when it is removed. */
  onChange: (value: LatLng | null) => void;
  /** Called with the address of the confirmed location, when OpenStreetMap has one. */
  onAddress?: (address: string, at: LatLng) => void;
  /** Why the location is needed, shown before the browser asks for permission. */
  reason: string;
  /** Who will see the position. */
  privacyNote: string;
  /** Text of the confirm button. */
  confirmLabel?: string;
  /** Open the map straight away instead of showing a button first. */
  startOpen?: boolean;
  /** Called when the user closes the picker without confirming. */
  onCancel?: () => void;
}

const DEVICE_MESSAGE: Partial<Record<DeviceStatus, string>> = {
  denied:
    'Location is blocked for this site, so your position cannot be read. You can still drag the map to the spot or search for a place, or allow location in your browser settings and try again.',
  unavailable:
    'Your device could not find its position (no GPS or network signal). Try again outdoors, or drag the map to the spot.',
  timeout:
    'Finding your position took too long. Try again (outdoors works best), or drag the map to the spot.',
  unsupported:
    'This browser cannot share your location. Drag the map to the spot or search for a place.',
  insecure:
    'Browsers only share location on secure pages (an address starting with https://). Drag the map to the spot or search for a place.',
};

const metres = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

/**
 * The shared location picker, used wherever VetNexa needs a place: a report of an animal in need,
 * or where to look for the nearest clinics.
 *
 * A pin sits at the centre of the map. The device's position (with its real accuracy) moves the
 * pin until the user drags or taps the map; after that the pin is theirs. Nothing is used until
 * the user confirms the spot. The browser's location question only appears after the user has
 * been told why it is needed, unless they have already allowed it for this site.
 */
export function LocationPicker({
  value,
  onChange,
  onAddress,
  reason,
  privacyNote,
  confirmLabel = 'Confirm this location',
  startOpen = false,
  onCancel,
}: LocationPickerProps) {
  const [open, setOpen] = useState(startOpen);
  const [state, dispatch] = useReducer(pinReducer, value, initialPin);
  const device = useDeviceLocation(
    useCallback((fix) => dispatch({ type: 'fix', fix }), [dispatch]),
  );
  const [searching, setSearching] = useState(false);
  const [approx, setApprox] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [address, setAddress] = useState<
    { status: 'idle' | 'loading' | 'none' | 'error' } | { status: 'found'; text: string }
  >({ status: 'idle' });
  const lookup = useRef<AbortController | null>(null);

  // Start GPS by itself only if this site is already allowed; otherwise explain first.
  const [permission, setPermission] = useState<'granted' | 'prompt' | 'denied' | 'unknown'>();
  useEffect(() => {
    if (!open || state.confirmed) return;
    let cancelled = false;
    void locationPermission().then((answer) => {
      if (cancelled) return;
      setPermission(answer);
      if (answer === 'granted') device.start();
    });
    return () => {
      cancelled = true;
    };
    // Only when the picker opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Stop following the device once the spot is confirmed or the picker closes.
  const { stop } = device;
  useEffect(() => {
    if (!open || state.confirmed) stop();
  }, [open, state.confirmed, stop]);

  useEffect(() => () => lookup.current?.abort(), []);

  // A form that clears its location (for example after sending) also clears the picker.
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) {
    setSeenValue(value);
    if (value === null && state.confirmed) {
      dispatch({ type: 'reset' });
      setAddress({ status: 'idle' });
      setOpen(startOpen);
    }
  }

  const zoomHintId = useId();
  // The map's zoom: a pin can only be confirmed at street level, where it can be placed exactly.
  const [zoom, setZoom] = useState<number | null>(null);
  const zoomedIn = zoom !== null && zoom >= PIN_STREET_ZOOM;
  const readyToConfirm = canConfirm(state) && zoomedIn;

  const confirm = () => {
    if (!readyToConfirm || !state.pin) return;
    dispatch({ type: 'confirm' });
    onChange(state.pin);
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    setAddress({ status: 'loading' });
    const spot = state.pin;
    lookUpAddress(spot, controller.signal)
      .then((text) => {
        if (controller.signal.aborted) return;
        setAddress(text ? { status: 'found', text } : { status: 'none' });
        if (text) onAddress?.(text, spot);
      })
      .catch(() => !controller.signal.aborted && setAddress({ status: 'error' }));
  };

  const remove = () => {
    lookup.current?.abort();
    device.stop();
    dispatch({ type: 'reset' });
    setAddress({ status: 'idle' });
    setApprox('idle');
    setOpen(false);
    onChange(null);
  };

  const useApproximate = async () => {
    setApprox('loading');
    const place = await estimateFromInternet();
    if (!place) {
      setApprox('failed');
      return;
    }
    setApprox('idle');
    dispatch({ type: 'approximate', place });
  };

  if (!open) {
    return (
      <div className="location-picker">
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <MapPin size={16} aria-hidden="true" /> Mark the location on a map
        </Button>
        <p className="field__hint">{privacyNote}</p>
      </div>
    );
  }

  const { device: reading, pin, source, confirmed } = state;
  const deviceProblem = DEVICE_MESSAGE[device.status];
  const asking = device.status === 'asking';
  const rough = source === 'gps' && reading !== null && reading.accuracyM > ROUGH_READING_M;

  return (
    <div className="location-picker location-picker--open">
      {!confirmed && device.status === 'idle' && permission !== 'granted' && (
        <div className="location-picker__ask">
          <p>{reason}</p>
          <Button size="sm" onClick={device.start}>
            <Crosshair size={16} aria-hidden="true" /> Use my location (GPS)
          </Button>
          <p className="field__hint">
            Your browser will ask for permission. You can also drag the map to the spot yourself.
          </p>
        </div>
      )}

      <Suspense
        fallback={
          <div className="pin-picker-map" style={{ height: 300 }}>
            <span className="map-loading" role="status">
              <span>
                <span className="map-loading__spinner" aria-hidden="true" /> Loading map…
              </span>
            </span>
          </div>
        }
      >
        <PinPickerMap
          pin={pin}
          device={reading}
          locked={confirmed}
          focusZoom={source === 'approximate' ? APPROXIMATE_ZOOM : PIN_FOCUS_ZOOM}
          onUserMove={(to) => dispatch({ type: 'move', to })}
          onZoomChange={setZoom}
          height={confirmed ? 200 : 300}
          label={
            confirmed ? 'Map of the confirmed location' : 'Map: drag to put the pin on the spot'
          }
        />
      </Suspense>

      <div className="location-picker__status" role="status" aria-live="polite">
        {confirmed ? (
          <ConfirmedSummary pin={pin!} source={source} reading={reading} address={address} />
        ) : asking ? (
          <p>Finding your position… If your browser asks, choose Allow.</p>
        ) : source === 'gps' && reading ? (
          <p>
            <strong>Your device&rsquo;s position</strong>, accurate to about{' '}
            {metres(reading.accuracyM)}. The pin follows it until you move the map.
          </p>
        ) : source === 'manual' ? (
          <p>
            <strong>Pin placed by you.</strong>
            {reading && (
              <>
                {' '}
                Your device&rsquo;s own reading is accurate to about {metres(reading.accuracyM)}.
              </>
            )}{' '}
            Check it is on the right spot, then confirm.
          </p>
        ) : source === 'approximate' ? (
          <p>
            <strong>Approximate area only: {state.approximateLabel}.</strong> This was estimated
            from your internet connection and can be several kilometres off. Drag the map so the pin
            sits on the exact spot before confirming.
          </p>
        ) : (
          <p>Drag the map, tap it or search for a place to put the pin on the spot.</p>
        )}
      </div>

      {!confirmed && rough && (
        <Alert tone="warning">
          This is a rough reading (about {metres(reading!.accuracyM)}), probably from Wi-Fi or the
          mobile network rather than GPS. Drag the map so the pin sits on the exact spot.
        </Alert>
      )}
      {!confirmed && deviceProblem && <Alert tone="info">{deviceProblem}</Alert>}
      {approx === 'failed' && (
        <Alert tone="info">
          Your area could not be estimated. Drag the map to the spot or search for a place.
        </Alert>
      )}

      {!confirmed && (
        <>
          <div className="location-picker__actions">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                dispatch({ type: 'follow' });
                device.start();
              }}
            >
              <Crosshair size={16} aria-hidden="true" /> Locate me again
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!reading}
              onClick={() => dispatch({ type: 'recenter' })}
            >
              <LocateFixed size={16} aria-hidden="true" /> Recenter
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSearching((on) => !on)}>
              <Search size={16} aria-hidden="true" /> Search a place
            </Button>
            {!reading && source !== 'approximate' && (
              <Button
                variant="ghost"
                size="sm"
                loading={approx === 'loading'}
                loadingText="Estimating your area…"
                onClick={useApproximate}
              >
                <Wifi size={16} aria-hidden="true" /> Use my approximate area (town level)
              </Button>
            )}
          </div>
          {searching && (
            <ChooseLocation
              intro="Type a town, street or landmark. You can then drag the map to the exact spot."
              onChoose={(place) => {
                dispatch({ type: 'move', to: place.position });
                setSearching(false);
              }}
            />
          )}
          <div className="location-picker__confirm">
            <Button
              onClick={confirm}
              disabled={!readyToConfirm}
              aria-describedby={canConfirm(state) && !zoomedIn ? zoomHintId : undefined}
            >
              <Check size={16} aria-hidden="true" /> {confirmLabel}
            </Button>
            {(value || onCancel) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (value) {
                    dispatch({ type: 'move', to: value });
                    dispatch({ type: 'confirm' });
                  } else {
                    remove();
                  }
                  onCancel?.();
                }}
              >
                Cancel
              </Button>
            )}
          </div>
          {source === 'approximate' && (
            <p className="field__hint">
              An estimated area cannot be confirmed as the spot: move the pin first.
            </p>
          )}
          {canConfirm(state) && !zoomedIn && (
            <p className="location-picker__zoom-hint" id={zoomHintId}>
              Zoom in to place the pin exactly.
            </p>
          )}
          <p className="field__hint">
            When you confirm, the spot is sent to OpenStreetMap&rsquo;s free address service to look
            up the nearest address.
          </p>
        </>
      )}

      {confirmed && (
        <div className="location-picker__actions">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              lookup.current?.abort();
              setAddress({ status: 'idle' });
              dispatch({ type: 'edit' });
            }}
          >
            <Pencil size={16} aria-hidden="true" /> Change location
          </Button>
          <Button variant="ghost" size="sm" onClick={remove}>
            <X size={16} aria-hidden="true" /> Remove location
          </Button>
        </div>
      )}
      <p className="field__hint">{privacyNote}</p>
    </div>
  );
}

function ConfirmedSummary({
  pin,
  source,
  reading,
  address,
}: {
  pin: LatLng;
  source: string | null;
  reading: { accuracyM: number } | null;
  address: { status: string; text?: string };
}) {
  return (
    <div className="location-picker__summary">
      <p>
        <Check size={16} aria-hidden="true" /> <strong>Location confirmed</strong>{' '}
        <span className="location-picker__coords">
          ({pin.lat.toFixed(5)}, {pin.lng.toFixed(5)})
        </span>
      </p>
      <p className="field__hint">
        {source === 'gps' && reading
          ? `From your device's position, accurate to about ${metres(reading.accuracyM)}.`
          : 'Placed on the map by you.'}
      </p>
      <p>
        {address.status === 'loading' && 'Looking up the address…'}
        {address.status === 'found' && (
          <>
            Nearest address: {address.text}{' '}
            <span className="field__hint">(from OpenStreetMap, may be approximate)</span>
          </>
        )}
        {address.status === 'none' && 'OpenStreetMap has no address for this spot.'}
        {address.status === 'error' && 'The address could not be looked up right now.'}
      </p>
    </div>
  );
}
