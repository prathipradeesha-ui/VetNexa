import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { MapView, type MapPlace } from './MapView';

// Mattakkuliya, Colombo, and a clinic about 5 km away.
const here = { lat: 6.97371, lng: 79.87062 };
const clinic: MapPlace = {
  id: 'clinic',
  title: 'Colombo Animal Clinic',
  position: { lat: 6.9271, lng: 79.8612 },
};

const frameSrc = (place: MapPlace, userLocation: typeof here | null) => {
  render(
    <MemoryRouter>
      <MapView label="Map of clinics" places={[place]} userLocation={userLocation} />
    </MemoryRouter>,
  );
  return screen.getByTitle(/Map of clinics/).getAttribute('src')!;
};

describe('the keyless Google map', () => {
  it('shows the route from the person to the clinic when their position is known', () => {
    const src = frameSrc(clinic, here);
    expect(src).toContain('saddr=6.9737,79.8706');
    expect(src).toContain('daddr=6.9271,79.8612');
    expect(screen.getByText(/route from your location/)).toBeInTheDocument();
  });

  it('shows only the clinic when the position is not known', () => {
    const src = frameSrc(clinic, null);
    expect(src).not.toContain('saddr');
    expect(src).toContain('q=6.9271%2C79.8612');
  });

  it('never draws a route to an approximate rescue area', () => {
    const src = frameSrc({ ...clinic, approximateRadiusM: 1000 }, here);
    expect(src).not.toContain('saddr');
  });
});
