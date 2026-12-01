import { Crosshair, MapPin, Wifi } from 'lucide-react';
import { useEffect, useState } from 'react';
import { APPROXIMATE_ACCURACY_M, type useLiveLocation } from '../../lib/maps';
import { Alert } from '../ui/Alert';
import { ChooseLocation } from './ChooseLocation';
import { LiveLocationNote } from './LiveLocationNote';
import { LocationBlockedNote } from './LocationBlockedNote';

/**
 * Everything about "where are you" in one place, the same on phones and computers. Nobody has to
 * type: live GPS when the device can give it, otherwise the town estimated from the internet
 * connection. Choosing a place by name is an extra, for when the estimate is not close enough.
 */
export function LocationPanel({ location }: { location: ReturnType<typeof useLiveLocation> }) {
  const { state, start, choose, estimate, retry } = location;
  const [choosing, setChoosing] = useState(false);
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
      {insecure && (
        <div className="live-location live-location--approximate" role="status">
          <Crosshair size={18} aria-hidden="true" />
          <span>
            <strong>Live location needs a secure link.</strong> This page was opened with an address
            starting with <strong>http://</strong>, and browsers only share location with{' '}
            <strong>https://</strong> pages. Open VetNexa from its https link instead. Until then,
            clinics near your area are shown.
          </span>
        </div>
      )}
      {state.status === 'blocked' && (
        <>
          <LocationBlockedNote />
          <p className="location-panel__actions">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={async () => setEstimateFailed(!(await estimate()))}
            >
              <Wifi size={16} aria-hidden="true" /> Use my approximate area instead
            </button>
          </p>
        </>
      )}
      {state.status === 'error' && <Alert tone="info">{state.message}</Alert>}
      {state.status === 'live' && <LiveLocationNote accuracyM={state.accuracyM} />}
      {state.status === 'estimated' && (
        <p className="live-location live-location--approximate" role="status">
          <Wifi size={16} aria-hidden="true" />
          <span>
            <strong>Showing clinics near {state.label}.</strong> This device did not share an exact
            location, so your area was estimated from your internet connection and can be a few
            kilometres off. For your exact spot, allow location for this site, or choose your place
            below.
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
