import { Crosshair, Map as MapIcon, MapPin, Wifi } from 'lucide-react';
import { useEffect, useState } from 'react';
import { APPROXIMATE_ACCURACY_M, type useLiveLocation } from '../../lib/maps';
import { Alert } from '../ui/Alert';
import { ChooseLocation } from './ChooseLocation';
import { LiveLocationNote } from './LiveLocationNote';
import { LocationPicker } from './LocationPicker';
import { LocationBlockedNote } from './LocationBlockedNote';

/**
 * Everything about "where are you" in one place, the same on phones and computers: live GPS when
 * the device can give it, a spot set on the map, or a place chosen by name. The town estimated
 * from the internet connection is only used when the user taps for it, and is labelled as such.
 */
export function LocationPanel({ location }: { location: ReturnType<typeof useLiveLocation> }) {
  const { state, start, choose, estimate, retry } = location;
  const [choosing, setChoosing] = useState(false);
  const [onMap, setOnMap] = useState(false);
  const [estimateFailed, setEstimateFailed] = useState(false);
  // After a few seconds of waiting, say what may be holding it up and offer a button.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (state.status !== 'locating') return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [state.status]);
  const insecure = typeof window !== 'undefined' && window.isSecureContext === false;
  const inAppBrowser =
    typeof navigator !== 'undefined' &&
    /FBAN|FBAV|Instagram|Line\/|; wv\)/.test(navigator.userAgent);
  // Only when there is no position at all does the place search open by itself.
  const nothingToShow = state.status === 'error' || (state.status === 'blocked' && estimateFailed);
  const offerEstimate =
    state.status === 'error' || state.status === 'blocked' || (state.status === 'locating' && slow);
  const approximateButton = (
    <button
      type="button"
      className="btn btn--secondary btn--sm"
      onClick={async () => setEstimateFailed(!(await estimate()))}
    >
      <Wifi size={16} aria-hidden="true" /> Use my approximate area (town level)
    </button>
  );
  const mapButton = (
    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setOnMap(true)}>
      <MapIcon size={16} aria-hidden="true" /> Set it on the map
    </button>
  );

  if (onMap) {
    return (
      <div className="location-panel">
        <LocationPicker
          value={null}
          startOpen
          reason="Your location is used to find the vet clinics nearest to you."
          privacyNote="VetNexa does not save this spot; it sorts the clinics by distance in your browser. When you confirm, its coordinates are sent once to OpenStreetMap to look up the address."
          confirmLabel="Show clinics near this spot"
          onChange={(position) => {
            if (!position) return;
            choose({ label: 'the spot you set on the map', position });
          }}
          onAddress={(address, position) => choose({ label: address, position })}
          onCancel={() => setOnMap(false)}
        />
        <p className="location-panel__actions">
          <button type="button" className="link-button" onClick={() => setOnMap(false)}>
            Done
          </button>
        </p>
      </div>
    );
  }
  const rough =
    state.status === 'estimated' ||
    (state.status === 'live' && state.accuracyM > APPROXIMATE_ACCURACY_M);

  return (
    <div className="location-panel">
      {state.status === 'locating' && (
        <p className="live-location">
          <span className="live-dot" aria-hidden="true" /> Finding where you are…
        </p>
      )}
      {state.status === 'locating' && slow && (
        <div className="live-location live-location--approximate" role="status">
          <Crosshair size={18} aria-hidden="true" />
          <span>
            <strong>Still waiting for your location.</strong> If your browser shows a question about
            location, tap <strong>Allow</strong>. If nothing appeared, tap the button below. On a
            phone, make sure Location (GPS) is switched on.
            {inAppBrowser && (
              <>
                {' '}
                This page is open inside another app (such as Facebook or Instagram), which may
                block location: open it in <strong>Chrome</strong> or <strong>Safari</strong>{' '}
                instead.
              </>
            )}
          </span>
        </div>
      )}
      {state.status === 'locating' && slow && (
        <p className="location-panel__actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={retry}>
            <Crosshair size={16} aria-hidden="true" /> Use my live location
          </button>
        </p>
      )}
      {offerEstimate && (
        <p className="location-panel__actions">
          {mapButton}
          {approximateButton}
        </p>
      )}
      {estimateFailed && (
        <Alert tone="info">
          Your area could not be estimated. Set the spot on the map or choose your place.
        </Alert>
      )}
      {insecure && (
        <div className="live-location live-location--approximate" role="status">
          <Crosshair size={18} aria-hidden="true" />
          <span>
            <strong>Live location needs a secure link.</strong> This page was opened with an address
            starting with <strong>http://</strong>, and browsers only share location with{' '}
            <strong>https://</strong> pages. Open VetNexa from its https link instead, or set your
            spot on the map or use your approximate area below.
          </span>
        </div>
      )}
      {state.status === 'blocked' && <LocationBlockedNote />}
      {state.status === 'error' && <Alert tone="info">{state.message}</Alert>}
      {state.status === 'live' && <LiveLocationNote accuracyM={state.accuracyM} />}
      {state.status === 'estimated' && (
        <p className="live-location live-location--approximate" role="status">
          <Wifi size={16} aria-hidden="true" />
          <span>
            <strong>Showing clinics near {state.label} (approximate area).</strong> You asked for
            your area to be estimated from your internet connection, so it can be several kilometres
            off. For your exact spot, use live location or set it on the map.
          </span>
        </p>
      )}
      {state.status === 'chosen' && (
        <p className="live-location">
          <MapPin size={16} aria-hidden="true" />
          <span>
            Showing clinics near <strong>{state.label}</strong>, the place you chose.
          </span>
        </p>
      )}

      {nothingToShow || choosing ? (
        <ChooseLocation
          intro={
            nothingToShow
              ? 'Your device could not give a location. Type your town, street or a landmark near you instead.'
              : undefined
          }
          onChoose={(place) => {
            choose(place);
            setChoosing(false);
          }}
        />
      ) : (
        (state.status === 'live' || state.status === 'chosen' || state.status === 'estimated') && (
          <p className="location-panel__actions">
            {state.status !== 'live' && (
              <button type="button" className="link-button link-button--primary" onClick={start}>
                <Crosshair size={14} aria-hidden="true" /> Try my exact location
              </button>
            )}
            <button
              type="button"
              className="link-button link-button--primary"
              onClick={() => setOnMap(true)}
            >
              <MapIcon size={14} aria-hidden="true" /> Set it on the map
            </button>
            <button
              type="button"
              className="link-button link-button--primary"
              onClick={() => setChoosing(true)}
            >
              <MapPin size={14} aria-hidden="true" />
              {state.status === 'chosen'
                ? 'Change place'
                : rough
                  ? 'Not close enough? Choose your place'
                  : 'Not right? Choose your location'}
            </button>
          </p>
        )
      )}
    </div>
  );
}
