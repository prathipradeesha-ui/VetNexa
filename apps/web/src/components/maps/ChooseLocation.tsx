import { MapPin, Search } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { searchPlaces, type PlaceResult } from '../../lib/maps';

/**
 * Lets people set where they are by typing a town, street or landmark. Computers have no GPS and
 * often cannot tell where they are, and some people keep location off; this way they still get
 * the nearest clinics from a real place they picked.
 */
export function ChooseLocation({
  onChoose,
  intro = 'Type your town, street or a landmark near you.',
}: {
  onChoose: (place: PlaceResult) => void;
  intro?: string;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'searching' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const pending = useRef<AbortController | null>(null);

  async function onSearch(event: FormEvent) {
    event.preventDefault();
    const words = query.trim();
    if (words.length < 2) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setStatus('searching');
    try {
      const found = await searchPlaces(words, controller.signal);
      setResults(found);
      setStatus('idle');
    } catch (error) {
      if (controller.signal.aborted) return;
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Place search failed.');
    }
  }

  return (
    <div className="choose-location">
      <form className="choose-location__form" role="search" onSubmit={onSearch}>
        <label htmlFor="choose-location-q" className="choose-location__label">
          <MapPin size={16} aria-hidden="true" /> Choose your location
        </label>
        <p className="field__hint">{intro}</p>
        <div className="choose-location__row">
          <input
            id="choose-location-q"
            className="input"
            type="search"
            placeholder="e.g. Kandy town, Galle Road Wellawatte"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="submit" className="btn btn--secondary" disabled={status === 'searching'}>
            <Search size={16} aria-hidden="true" />
            {status === 'searching' ? 'Searching…' : 'Find place'}
          </button>
        </div>
      </form>
      {status === 'error' && <p className="field__error">{message}</p>}
      {results && results.length === 0 && (
        <p className="field__hint">No place in Sri Lanka matches that. Try a nearby town.</p>
      )}
      {results && results.length > 0 && (
        <ul className="choose-location__results" aria-label="Matching places">
          {results.map((place) => (
            <li key={`${place.position.lat},${place.position.lng}`}>
              <button
                type="button"
                className="choose-location__result"
                onClick={() => {
                  setResults(null);
                  onChoose(place);
                }}
              >
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="field__hint">
        Place search by OpenStreetMap. Only the words you type are sent.
      </p>
    </div>
  );
}
