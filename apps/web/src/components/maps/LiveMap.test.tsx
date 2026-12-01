import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LiveMap, metresPerPixel, offsetInPixels, zoomForRadius } from './LiveMap';

// Mattakkuliya, Colombo.
const here = { lat: 6.9737, lng: 79.8706 };

const show = (position = here, radiusKm: number | null = 10) =>
  render(
    <MemoryRouter>
      <LiveMap position={position} accuracyM={20} clinics={[]} radiusKm={radiusKm} />
    </MemoryRouter>,
  );

describe('LiveMap without a Google Maps key', () => {
  it('shows the Google vet clinics around the user, centred on them, with the user on top', () => {
    show();
    expect(
      screen.getByTitle(/vet clinics around you, centred on where you are now/).getAttribute('src'),
    ).toBe(
      'https://maps.google.com/maps?q=veterinary%20clinic&ll=6.9737,79.8706&z=13&output=embed',
    );
    // Right on the centre while nothing has moved.
    expect(screen.getByTestId('live-map-you').style.transform).toBe(
      'translate(calc(-50% + 0px), calc(-50% + 0px))',
    );
    // Tapping the map opens the same search in Google Maps.
    for (const link of screen.getAllByRole('link', { name: /Google Maps/ })) {
      expect(link).toHaveAttribute(
        'href',
        'https://www.google.com/maps/search/veterinary%20clinic/@6.9737,79.8706,14z',
      );
    }
  });

  it('moves the dot as the user walks, and re-centres the map after about 300 m', () => {
    const { rerender } = show();
    const frame = () =>
      screen
        .getByTitle(/vet clinics around you/)
        .getAttribute('src')!
        .match(/ll=([^&]+)/)![1];

    // About 110 m north: the map stays, the dot moves up the screen.
    const north = { lat: here.lat + 0.001, lng: here.lng };
    rerender(
      <MemoryRouter>
        <LiveMap position={north} accuracyM={20} clinics={[]} radiusKm={10} />
      </MemoryRouter>,
    );
    expect(frame()).toBe('6.9737,79.8706');
    const { y } = offsetInPixels(here, north, 13);
    expect(y).toBeLessThan(0);
    const shownY = Number(
      screen
        .getByTestId('live-map-you')
        .style.transform.match(/calc\(-50% ([+-]) ([\d.]+)px\)\)$/)!
        .slice(1)
        .join(''),
    );
    expect(shownY).toBeCloseTo(y, 2);

    // About 550 m north: the map re-centres on the user and the dot is back in the middle.
    const further = { lat: here.lat + 0.005, lng: here.lng };
    rerender(
      <MemoryRouter>
        <LiveMap position={further} accuracyM={20} clinics={[]} radiusKm={10} />
      </MemoryRouter>,
    );
    expect(frame()).toBe('6.9787,79.8706');
    expect(screen.getByTestId('live-map-you').style.transform).toBe(
      'translate(calc(-50% + 0px), calc(-50% + 0px))',
    );
  });

  it('works out map scale and zoom like Google does', () => {
    // At zoom 13 near the equator one pixel is about 19 m.
    expect(metresPerPixel(here.lat, 13)).toBeCloseTo(18.97, 1);
    expect(zoomForRadius(2)).toBe(15);
    expect(zoomForRadius(5)).toBe(14);
    expect(zoomForRadius(25)).toBe(13);
    expect(zoomForRadius(null)).toBe(13);
  });
});
