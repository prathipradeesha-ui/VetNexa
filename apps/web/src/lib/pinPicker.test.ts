import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveFix } from './maps';
import {
  canConfirm,
  initialPin,
  lookUpAddress,
  metresPerPixel,
  PIN_STREET_ZOOM,
  pinReducer,
  resetAddressLookup,
  zoomAfterTap,
  type PinAction,
  type PinState,
} from './pinPicker';

// Kandy Clock Tower. 0.0001 degrees of latitude is about 11 m.
const HERE = { lat: 7.29355, lng: 80.635 };
const fix = (accuracyM: number, at = 0, dLat = 0): LiveFix => ({
  position: { lat: HERE.lat + dLat, lng: HERE.lng },
  accuracyM,
  at,
});
const run = (...actions: PinAction[]) =>
  actions.reduce<PinState>((state, action) => pinReducer(state, action), initialPin());

describe('the shared location picker rules', () => {
  it('puts the pin on an accurate GPS reading', () => {
    const state = run({ type: 'fix', fix: fix(12) });
    expect(state).toMatchObject({ pin: HERE, source: 'gps', device: { accuracyM: 12 } });
    expect(canConfirm(state)).toBe(true);
  });

  it('moves from a rough reading to a better one', () => {
    const state = run(
      { type: 'fix', fix: fix(800, 0, 0.01) }, // Wi-Fi estimate, about 1 km off
      { type: 'fix', fix: fix(15, 3_000) }, // then GPS
    );
    expect(state.pin).toEqual(HERE);
    expect(state.device?.accuracyM).toBe(15);
  });

  it('never swaps a good reading for a much rougher one', () => {
    const state = run({ type: 'fix', fix: fix(15) }, { type: 'fix', fix: fix(900, 2_000, 0.02) });
    expect(state.pin).toEqual(HERE);
    expect(state.device?.accuracyM).toBe(15);
  });

  it('keeps a pin the user placed when later GPS readings arrive', () => {
    const chosen = { lat: 7.2932, lng: 80.6385 };
    const state = run(
      { type: 'fix', fix: fix(40) },
      { type: 'move', to: chosen },
      { type: 'fix', fix: fix(8, 5_000, 0.001) },
    );
    expect(state.pin).toEqual(chosen);
    expect(state.source).toBe('manual');
    // The device dot still updates.
    expect(state.device?.accuracyM).toBe(8);
  });

  it('recenters on the device, and "locate me again" follows it again', () => {
    const moved = run({ type: 'fix', fix: fix(10) }, { type: 'move', to: { lat: 7.3, lng: 80.6 } });
    expect(pinReducer(moved, { type: 'recenter' })).toMatchObject({ pin: HERE, source: 'gps' });
    const following = pinReducer(moved, { type: 'follow' });
    expect(following).toMatchObject({ pin: HERE, source: 'gps' });
    // Without any reading yet, "locate me again" waits for the next one.
    const noReading = run({ type: 'move', to: { lat: 7.3, lng: 80.6 } }, { type: 'follow' });
    expect(pinReducer(noReading, { type: 'fix', fix: fix(10) }).pin).toEqual(HERE);
  });

  it('uses a town-level estimate only when asked, and never confirms it as the spot', () => {
    const town = { label: 'Kandy', position: { lat: 7.29, lng: 80.63 } };
    const estimated = run({ type: 'approximate', place: town });
    expect(estimated).toMatchObject({ source: 'approximate', approximateLabel: 'Kandy' });
    expect(canConfirm(estimated)).toBe(false);
    expect(pinReducer(estimated, { type: 'confirm' }).confirmed).toBe(false);
    // Moving the pin to the real spot makes it confirmable.
    const moved = pinReducer(estimated, { type: 'move', to: HERE });
    expect(canConfirm(moved)).toBe(true);
    // A real GPS reading replaces the estimate.
    expect(pinReducer(estimated, { type: 'fix', fix: fix(20) })).toMatchObject({
      pin: HERE,
      source: 'gps',
    });
    // An estimate never replaces a GPS reading or a placed pin.
    const gps = run({ type: 'fix', fix: fix(20) });
    expect(pinReducer(gps, { type: 'approximate', place: town }).pin).toEqual(HERE);
  });

  it('locks a confirmed spot until the user changes it, and resets cleanly', () => {
    const confirmed = run({ type: 'fix', fix: fix(10) }, { type: 'confirm' });
    expect(confirmed.confirmed).toBe(true);
    const after = [
      { type: 'fix', fix: fix(5, 9_000, 0.002) },
      { type: 'move', to: { lat: 7.3, lng: 80.6 } },
      { type: 'recenter' },
    ].reduce<PinState>((s, a) => pinReducer(s, a as PinAction), confirmed);
    expect(after.pin).toEqual(HERE);
    expect(pinReducer(confirmed, { type: 'edit' }).confirmed).toBe(false);
    expect(pinReducer(confirmed, { type: 'reset' })).toEqual(initialPin());
  });

  it('cannot confirm with no pin', () => {
    expect(canConfirm(initialPin())).toBe(false);
  });
});

describe('looking up the address of a confirmed spot', () => {
  beforeEach(() => resetAddressLookup());
  afterEach(() => vi.unstubAllGlobals());

  it('returns the nearest OpenStreetMap address without "Sri Lanka", and reuses it', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ display_name: 'Queens Hotel, Dalada Veediya, Kandy, Sri Lanka' }),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await lookUpAddress(HERE)).toBe('Queens Hotel, Dalada Veediya, Kandy');
    expect(await lookUpAddress(HERE)).toBe('Queens Hotel, Dalada Veediya, Kandy');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain(
      'nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=7.293550&lon=80.635000',
    );
  });

  it('says when there is no address, and never invents one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'Unable to geocode' })),
    );
    expect(await lookUpAddress({ lat: 7.5, lng: 80.9 })).toBeNull();
  });

  it('waits at least a second between lookups (OpenStreetMap usage policy)', async () => {
    vi.useFakeTimers();
    const times: number[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        times.push(Date.now());
        return Response.json({ display_name: 'Somewhere' });
      }),
    );
    const first = lookUpAddress({ lat: 7.1, lng: 80.1 });
    const second = lookUpAddress({ lat: 7.2, lng: 80.2 });
    await vi.advanceTimersByTimeAsync(2_000);
    await Promise.all([first, second]);
    vi.useRealTimers();
    expect(times).toHaveLength(2);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(1_000);
  });
});

describe('street-level zoom for placing a pin', () => {
  it('is fine enough at the threshold, and far too coarse at the country view', () => {
    // Kandy (7.29 N) and Jaffna (9.66 N) cover the island's range of latitudes.
    for (const lat of [5.95, 7.29, 9.66]) {
      expect(metresPerPixel(lat, PIN_STREET_ZOOM)).toBeGreaterThan(2.3);
      expect(metresPerPixel(lat, PIN_STREET_ZOOM)).toBeLessThan(2.4);
      // A pin 10 px off is still within about 25 m: close to good phone GPS.
      expect(10 * metresPerPixel(lat, PIN_STREET_ZOOM)).toBeLessThan(25);
      // At the whole-country view (zoom 7) one pixel is more than a kilometre.
      expect(metresPerPixel(lat, 7)).toBeGreaterThan(1_000);
    }
    expect(PIN_STREET_ZOOM).toBe(16);
  });

  it('zooms in a few levels per tap until street level, then only moves the pin', () => {
    expect(zoomAfterTap(7)).toBe(11);
    expect(zoomAfterTap(11)).toBe(15);
    expect(zoomAfterTap(15)).toBe(17);
    expect(zoomAfterTap(13)).toBe(17);
    expect(zoomAfterTap(16)).toBe(16);
    expect(zoomAfterTap(18)).toBe(18);
  });
});
