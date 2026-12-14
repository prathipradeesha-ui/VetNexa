import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LatLng } from '../../lib/maps';
import { resetAddressLookup } from '../../lib/pinPicker';
import { LocationPicker } from './LocationPicker';

/** Confirm is enabled once the map reports a street-level zoom. */
async function confirmWhenReady(button: HTMLElement) {
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

type Permission = 'granted' | 'prompt' | 'denied';

/**
 * A fake device. `send` delivers a reading, `fail` an error (1 denied, 2 unavailable, 3 timeout).
 * `watching` counts how often the page asked for the position.
 */
function fakeDevice(permission: Permission = 'granted') {
  const device = {
    ok: null as PositionCallback | null,
    err: null as PositionErrorCallback | null,
    watching: 0,
    clearWatch: vi.fn(),
    send(lat: number, lng: number, accuracy: number) {
      act(() =>
        device.ok?.({
          coords: { latitude: lat, longitude: lng, accuracy },
          timestamp: Date.now(),
        } as GeolocationPosition),
      );
    },
    fail(code: 1 | 2 | 3) {
      act(() =>
        device.err?.({
          code,
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        } as GeolocationPositionError),
      );
    },
  };
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition: (ok: PositionCallback, err: PositionErrorCallback) => {
        device.ok = ok;
        device.err = err;
        device.watching += 1;
        return 9;
      },
      clearWatch: device.clearWatch,
    },
  });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: permission }) },
  });
  return device;
}

const changed = vi.fn<(value: LatLng | null) => void>();
const addressed = vi.fn<(address: string) => void>();
const latest = () => changed.mock.lastCall?.[0];

function Form({ startOpen = true }: { startOpen?: boolean }) {
  const [value, setValue] = useState<LatLng | null>(null);
  return (
    <MemoryRouter>
      <LocationPicker
        value={value}
        startOpen={startOpen}
        reason="Your location marks where the animal is."
        privacyNote="Only rescuers see it."
        onAddress={(address) => addressed(address)}
        onChange={(next) => {
          changed(next);
          setValue(next);
        }}
      />
    </MemoryRouter>
  );
}

const pinOnMap = async () => (await screen.findByTestId('pin-picker-map')).dataset['pin'];

/** Answers address lookups and place searches; fails the town estimate unless given. */
function fakeServices(town?: { city: string; latitude: number; longitude: number }) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes('/reverse?'))
      return Response.json({ display_name: 'Queens Hotel, Dalada Veediya, Kandy, Sri Lanka' });
    if (url.includes('nominatim.openstreetmap.org/search'))
      return Response.json([
        { display_name: 'Peradeniya, Kandy, Sri Lanka', lat: '7.2635', lon: '80.5954' },
      ]);
    if (url.includes('ipwho.is'))
      return town
        ? Response.json({ success: true, country_code: 'LK', ...town })
        : Response.json({ success: false });
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => resetAddressLookup());
afterEach(() => {
  vi.unstubAllGlobals();
  changed.mockReset();
  addressed.mockReset();
});

describe('shared location picker', () => {
  it('explains why before the browser asks, and only asks after a tap', async () => {
    const device = fakeDevice('prompt');
    fakeServices();
    render(<Form />);

    expect(await screen.findByText('Your location marks where the animal is.')).toBeVisible();
    expect(device.watching).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: /Use my location \(GPS\)/ }));
    expect(device.watching).toBe(1);
    expect(screen.getByText(/Finding your position/)).toBeInTheDocument();
  });

  it('starts GPS by itself when the site is already allowed, and shows the real accuracy', async () => {
    const device = fakeDevice('granted');
    fakeServices();
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));

    device.send(7.29355, 80.635, 12);
    expect(await pinOnMap()).toBe('7.293550,80.635000');
    expect(screen.getByText(/accurate to about 12 m/)).toBeInTheDocument();
    expect(screen.queryByText(/rough reading/)).not.toBeInTheDocument();
    // Nothing is used until the user confirms.
    expect(changed).not.toHaveBeenCalled();
  });

  it('warns about a rough reading, then follows the better one', async () => {
    const device = fakeDevice('granted');
    fakeServices();
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));

    device.send(7.3, 80.64, 800);
    expect(await screen.findByText(/This is a rough reading \(about 800 m\)/)).toBeInTheDocument();
    device.send(7.29355, 80.635, 15);
    expect(await pinOnMap()).toBe('7.293550,80.635000');
    expect(screen.queryByText(/rough reading/)).not.toBeInTheDocument();
  });

  it('keeps a spot the user picked when later GPS readings arrive', async () => {
    const device = fakeDevice('granted');
    fakeServices();
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));
    device.send(7.29355, 80.635, 30);

    await userEvent.click(screen.getByRole('button', { name: /Search a place/ }));
    await userEvent.type(screen.getByRole('searchbox'), 'Peradeniya');
    await userEvent.click(screen.getByRole('button', { name: /Find place/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Peradeniya, Kandy/ }));
    expect(await pinOnMap()).toBe('7.263500,80.595400');
    expect(screen.getByText(/Pin placed by you/)).toBeInTheDocument();

    device.send(7.2936, 80.6351, 6); // a better reading elsewhere
    expect(await pinOnMap()).toBe('7.263500,80.595400');
    expect(screen.getByText(/own reading is accurate to about 6 m/)).toBeInTheDocument();

    // "Recenter" puts the pin back on the device.
    await userEvent.click(screen.getByRole('button', { name: /Recenter/ }));
    expect(await pinOnMap()).toBe('7.293600,80.635100');
  });

  it('confirms the spot, then shows the nearest address and fills it in', async () => {
    const device = fakeDevice('granted');
    const fetchMock = fakeServices();
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));
    device.send(7.29321, 80.63855, 10);

    await confirmWhenReady(screen.getByRole('button', { name: /Confirm this location/ }));
    expect(latest()).toEqual({ lat: 7.29321, lng: 80.63855 });
    expect(
      await screen.findByText(/Nearest address: Queens Hotel, Dalada Veediya, Kandy/),
    ).toBeVisible();
    expect(screen.getByText(/accurate to about 10 m/)).toBeInTheDocument();
    expect(addressed).toHaveBeenCalledWith('Queens Hotel, Dalada Veediya, Kandy');
    // GPS stops once the spot is confirmed.
    expect(device.clearWatch).toHaveBeenCalled();
    // The address service was only called after confirming.
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/reverse?'))).toHaveLength(
      1,
    );
  });

  it('starts on the whole country, zooms in on each tap, and confirms only at street level', async () => {
    fakeDevice('prompt');
    fakeServices();
    render(<Form />);
    const map = await screen.findByTestId('pin-picker-map');
    await waitFor(() => expect(map.dataset['zoom']).toBe('7'));
    expect(map.dataset['pin']).toBe('');
    const confirmButton = screen.getByRole('button', { name: /Confirm this location/ });
    const tap = () => fireEvent.click(map.querySelector('.leaflet-container')!);

    tap();
    await waitFor(() => expect(map.dataset['zoom']).toBe('11'));
    expect(map.dataset['pin']).not.toBe('');
    expect(screen.getByText(/Pin placed by you/)).toBeInTheDocument();
    expect(screen.getByText('Zoom in to place the pin exactly.')).toBeVisible();
    expect(confirmButton).toBeDisabled();
    expect(confirmButton).toHaveAccessibleDescription('Zoom in to place the pin exactly.');

    tap();
    await waitFor(() => expect(map.dataset['zoom']).toBe('15'));
    expect(confirmButton).toBeDisabled();

    tap();
    await waitFor(() => expect(map.dataset['zoom']).toBe('17'));
    expect(confirmButton).toBeEnabled();
    expect(screen.queryByText('Zoom in to place the pin exactly.')).not.toBeInTheDocument();
  });

  it('zooms to street level when GPS answers after the whole-country map is showing', async () => {
    const device = fakeDevice('prompt');
    fakeServices();
    render(<Form />);
    const map = await screen.findByTestId('pin-picker-map');
    await waitFor(() => expect(map.dataset['zoom']).toBe('7'));

    await userEvent.click(screen.getByRole('button', { name: /Use my location \(GPS\)/ }));
    device.send(7.29355, 80.635, 12);
    await waitFor(() => expect(map.dataset['zoom']).toBe('17'));
    expect(screen.getByText(/accurate to about 12 m/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm this location/ })).toBeEnabled();
    expect(screen.queryByText('Zoom in to place the pin exactly.')).not.toBeInTheDocument();
  });

  it.each([
    [1, /Location is blocked for this site/],
    [2, /could not find its position/],
    [3, /took too long/],
  ] as const)('explains GPS error %i and lets the user carry on by hand', async (code, text) => {
    const device = fakeDevice('granted');
    fakeServices();
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));

    device.fail(code);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Search a place/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Confirm this location/ })).toBeDisabled();
  });

  it('says when the browser cannot share location at all', async () => {
    fakeServices();
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: async () => ({ state: 'prompt' }) },
    });
    const saved = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    // @ts-expect-error: simulate a browser without the Geolocation API.
    delete navigator.geolocation;
    try {
      render(<Form />);
      await userEvent.click(await screen.findByRole('button', { name: /Use my location \(GPS\)/ }));
      expect(screen.getByText(/This browser cannot share your location/)).toBeInTheDocument();
    } finally {
      if (saved) Object.defineProperty(navigator, 'geolocation', saved);
    }
  });

  it('uses a town-level estimate only when asked, and never confirms it as the spot', async () => {
    const device = fakeDevice('granted');
    const fetchMock = fakeServices({ city: 'Kandy', latitude: 7.29, longitude: 80.63 });
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));
    device.fail(2);

    // Not fetched by itself.
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('ipwho'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /Use my approximate area/ }));
    expect(await screen.findByText(/Approximate area only: Kandy/)).toBeInTheDocument();
    expect(await pinOnMap()).toBe('7.290000,80.630000');
    expect(screen.getByRole('button', { name: /Confirm this location/ })).toBeDisabled();
    expect(screen.getByText(/cannot be confirmed as the spot/)).toBeInTheDocument();
  });

  it('removes the location and starts again from the button', async () => {
    const device = fakeDevice('granted');
    fakeServices();
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));
    device.send(7.29355, 80.635, 10);
    await confirmWhenReady(screen.getByRole('button', { name: /Confirm this location/ }));
    await screen.findByText(/Nearest address/);

    await userEvent.click(screen.getByRole('button', { name: /Remove location/ }));
    expect(latest()).toBeNull();
    expect(screen.getByRole('button', { name: /Mark the location on a map/ })).toBeInTheDocument();
  });

  it('lets the user change a confirmed spot', async () => {
    const device = fakeDevice('granted');
    fakeServices();
    render(<Form />);
    await waitFor(() => expect(device.watching).toBe(1));
    device.send(7.29355, 80.635, 10);
    await confirmWhenReady(screen.getByRole('button', { name: /Confirm this location/ }));
    await userEvent.click(screen.getByRole('button', { name: /Change location/ }));

    expect(screen.getByRole('button', { name: /Confirm this location/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Cancel/ })).toBeInTheDocument();
  });
});
