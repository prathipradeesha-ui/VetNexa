import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LiveMap, zoomForRadius, type LiveMapClinic } from './LiveMap';

// Mattakkuliya, Colombo.
const here = { lat: 6.9737, lng: 79.8706 };

const clinics: LiveMapClinic[] = [
  {
    id: 'far',
    name: 'Kandy Pet Hospital',
    position: { lat: 7.2906, lng: 80.6337 },
    phone: '0812345678',
    href: '/clinics/kandy-pet-hospital',
    distanceKm: null,
  },
  {
    id: 'near',
    name: 'Colombo Animal Clinic',
    position: { lat: 6.9271, lng: 79.8612 },
    phone: '0112345678',
    href: '/clinics/colombo-animal-clinic',
    distanceKm: null,
  },
];

const show = (position = here) =>
  render(
    <MemoryRouter>
      <LiveMap position={position} accuracyM={20} clinics={clinics} radiusKm={10} />
    </MemoryRouter>,
  );

describe('LiveMap without a Google Maps key (free OpenStreetMap map)', () => {
  it('shows the map with no key, with a credit to OpenStreetMap', async () => {
    show();
    const map = await screen.findByRole('region', {
      name: 'Map of your exact location and the nearest VetNexa clinics',
    });
    expect(within(map).getByRole('link', { name: 'OpenStreetMap' })).toBeInTheDocument();
  });

  it('pins every clinic and marks the nearest one', async () => {
    const { container } = show();
    await screen.findByRole('region', { name: /exact location/ });
    expect(container.querySelectorAll('.osm-pin')).toHaveLength(2);
    expect(container.querySelectorAll('.osm-pin--nearest')).toHaveLength(1);
    expect(screen.getByTitle('Colombo Animal Clinic')).toBeInTheDocument();
    expect(screen.getByTitle('Kandy Pet Hospital')).toBeInTheDocument();
  });

  it('offers every vet near the user in Google Maps', async () => {
    show();
    expect(
      await screen.findByRole('link', { name: /All vets near you in Google Maps/ }),
    ).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/veterinary%20clinic/@6.9737,79.8706,14z',
    );
  });

  it('works out the zoom for the Google map from the radius', () => {
    expect(zoomForRadius(2)).toBe(15);
    expect(zoomForRadius(5)).toBe(14);
    expect(zoomForRadius(25)).toBe(13);
    expect(zoomForRadius(null)).toBe(13);
  });
});
