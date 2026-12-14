import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Circle, CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { distanceKm, SRI_LANKA_CENTER, type LatLng, type LiveFix } from '../../lib/maps';
import { PIN_FOCUS_ZOOM, PIN_STREET_ZOOM, zoomAfterTap } from '../../lib/pinPicker';

export interface PinPickerMapProps {
  /** Where the pin is (the map's centre). Null before any position is known. */
  pin: LatLng | null;
  /** The device's reading, drawn as a blue dot with its accuracy ring. */
  device: LiveFix | null;
  /** Called when the user drags or taps the map, with the new spot under the pin. */
  onUserMove: (to: LatLng) => void;
  /** A confirmed location: the map can be looked at but not moved. */
  locked?: boolean;
  /** Zoom used when the pin first jumps to a position (lower for a town-level estimate). */
  focusZoom?: number;
  /** Called with the map's zoom when it opens and after every zoom change. */
  onZoomChange?: (zoom: number) => void;
  height?: number;
  label: string;
}

/** Moves closer than this are not counted as the user moving the pin (zooming only). */
const SAME_SPOT_M = 1;

/**
 * Keeps the map centred on the pin, and reports the user's own moves. A move the code makes
 * (following the device, Recenter) is marked as such, so it is never taken for the user's.
 */
function PinController({
  pin,
  onUserMove,
  locked,
  focusZoom,
  onZoomChange,
}: Pick<PinPickerMapProps, 'pin' | 'onUserMove' | 'locked' | 'focusZoom' | 'onZoomChange'>) {
  const map = useMap();
  const latestOnZoom = useRef(onZoomChange);
  const codeMove = useRef(false);
  const pinRef = useRef(pin);
  const focused = useRef(pin !== null);
  const latestOnUserMove = useRef(onUserMove);
  useEffect(() => {
    latestOnUserMove.current = onUserMove;
    latestOnZoom.current = onZoomChange;
    pinRef.current = pin;
  });

  useEffect(() => {
    latestOnZoom.current?.(map.getZoom());
  }, [map]);

  useEffect(() => {
    if (!pin) return;
    const centre = map.getCenter();
    if (distanceKm({ lat: centre.lat, lng: centre.lng }, pin) * 1000 < SAME_SPOT_M) return;
    codeMove.current = true;
    // Jumping to a reading or a searched place: zoom in to street level if the user is zoomed
    // out, otherwise keep their zoom.
    const target = focusZoom ?? PIN_FOCUS_ZOOM;
    const zoom =
      focused.current && map.getZoom() >= Math.min(target, PIN_STREET_ZOOM)
        ? map.getZoom()
        : target;
    focused.current = true;
    map.setView(pin, zoom, { animate: false });
    codeMove.current = false;
    // Reported here too: map event listeners are re-attached after each render, so the map's own
    // zoom event from this move can arrive while none is listening.
    latestOnZoom.current?.(map.getZoom());
  }, [map, pin, focusZoom]);

  useEffect(() => {
    const handlers = [map.dragging, map.keyboard, map.boxZoom];
    handlers.forEach((handler) => (locked ? handler?.disable() : handler?.enable()));
  }, [map, locked]);

  useMapEvents({
    click(event) {
      if (locked) return;
      // Zoomed out, a tap zooms in on that area; at street level it just moves the pin there.
      const zoom = map.getZoom();
      const next = zoomAfterTap(zoom);
      if (next === zoom) map.panTo(event.latlng);
      else map.setView(event.latlng, next);
    },
    zoomend() {
      latestOnZoom.current?.(map.getZoom());
    },
    moveend() {
      if (locked || codeMove.current) return;
      const centre = map.getCenter();
      const to = { lat: centre.lat, lng: centre.lng };
      const current = pinRef.current;
      if (current && distanceKm(current, to) * 1000 < SAME_SPOT_M) return;
      latestOnUserMove.current(to);
    },
  });
  return null;
}

/**
 * The shared "PickMe-style" map: a pin fixed at the centre, so the user drags the map (or taps a
 * spot) to put the pin exactly where they mean. Free OpenStreetMap map, no key or account.
 * Zooming keeps the centre fixed, so zooming never moves the pin.
 */
export default function PinPickerMap({
  pin,
  device,
  onUserMove,
  locked = false,
  focusZoom,
  onZoomChange,
  height = 300,
  label,
}: PinPickerMapProps) {
  const start = pin ?? device?.position ?? SRI_LANKA_CENTER;
  const [zoomLabel, setZoomLabel] = useState<number | undefined>();
  const reportZoom = useCallback(
    (zoom: number) => {
      setZoomLabel(zoom);
      onZoomChange?.(zoom);
    },
    [onZoomChange],
  );
  return (
    <div
      className={`pin-picker-map${locked ? ' pin-picker-map--locked' : ''}`}
      style={{ height }}
      role="region"
      aria-label={label}
      data-testid="pin-picker-map"
      data-zoom={zoomLabel}
      data-pin={pin ? `${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}` : ''}
    >
      <MapContainer
        center={start}
        zoom={pin ? (focusZoom ?? PIN_FOCUS_ZOOM) : 7}
        scrollWheelZoom="center"
        touchZoom="center"
        doubleClickZoom="center"
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <PinController
          pin={pin}
          onUserMove={onUserMove}
          locked={locked}
          focusZoom={focusZoom}
          onZoomChange={reportZoom}
        />
        {device && device.accuracyM > 0 && (
          <Circle
            center={device.position}
            radius={device.accuracyM}
            pathOptions={{ color: '#2b6cb0', weight: 1, fillColor: '#2b6cb0', fillOpacity: 0.12 }}
            interactive={false}
          />
        )}
        {device && (
          <CircleMarker
            center={device.position}
            radius={7}
            pathOptions={{ color: '#ffffff', weight: 3, fillColor: '#2b6cb0', fillOpacity: 1 }}
            interactive={false}
          />
        )}
      </MapContainer>
      {pin && (
        <span className="pin-picker-map__pin" aria-hidden="true">
          <span className="pin-picker-map__head" />
          <span className="pin-picker-map__tip" />
        </span>
      )}
    </div>
  );
}
