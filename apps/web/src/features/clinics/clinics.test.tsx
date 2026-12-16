import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { demoOwner, mockApi, renderRoute, signedOut } from '../../test/render';
import { resetAddressLookup } from '../../lib/pinPicker';

/** Confirm is enabled once the map reports a street-level zoom. */
async function confirmWhenReady(button: HTMLElement) {
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

// Leaflet draws on a real screen, which the test browser does not have. The live map's input
// (the user's position and the clinics) is checked here; the drawing is checked in a browser.
vi.mock('../../components/maps/LiveMap', () => ({
  LiveMap: ({
    position,
    clinics,
  }: {
    position: { lat: number; lng: number };
    clinics: { name: string }[];
  }) => (
    <div data-testid="live-map">
      {position.lat},{position.lng}: {clinics.map((c) => c.name).join(', ')}
    </div>
  ),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const summary = {
  id: 'c1',
  slug: 'green-paws',
  name: 'Green Paws Veterinary Clinic',
  addressLine: '38 Stanley Thilakaratne Mawatha',
  city: 'Nugegoda',
  district: 'Colombo',
  phone: '0112812236',
  services: ['Vaccination', 'Grooming'],
  hasEmergency: false,
  isOpen24Hours: false,
  isOpenNow: true,
  averageRating: 4.5,
  reviewCount: 2,
  imageUrl: null,
};
const facets = { cities: ['Kandy', 'Nugegoda'], services: ['Grooming', 'Vaccination'] };

const detail = {
  ...summary,
  description: 'Friendly neighbourhood clinic.',
  email: 'hello@greenpaws.lk',
  website: null,
  latitude: 6.87,
  longitude: 79.89,
  openingHours: { mon: '08:30-20:00', sun: 'Closed' },
  vets: [
    {
      id: 'v1',
      name: 'Dr. Ruwan Senanayake',
      specialization: 'Preventive care',
      yearsExperience: 8,
    },
  ],
  ratingDistribution: [
    { stars: 5, count: 1 },
    { stars: 4, count: 1 },
    { stars: 3, count: 0 },
    { stars: 2, count: 0 },
    { stars: 1, count: 0 },
  ],
  reviews: [
    {
      id: 'r1',
      rating: 5,
      title: 'Our regular clinic',
      comment: 'Always remembers our pets.',
      createdAt: '2026-10-01T00:00:00.000Z',
      author: 'Nimali P.',
      isMine: false,
    },
  ],
  myReview: null,
};

describe('clinic directory', () => {
  it('shows clinics with rating and opening status', async () => {
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics': { status: 200, body: { clinics: [summary], total: 1, facets } },
    });
    renderRoute('/clinics');

    const card = (await screen.findByRole('link', { name: summary.name })).closest('article')!;
    expect(within(card).getByRole('img', { name: '4.5 out of 5 stars' })).toBeInTheDocument();
    expect(within(card).getByText('Open now')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '0112812236' })).toHaveAttribute(
      'href',
      'tel:0112812236',
    );
    expect(screen.getByText('1 clinic found')).toBeInTheDocument();
  });

  it('turns filters into a shareable address and API query', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics': { status: 200, body: { clinics: [summary], total: 1, facets } },
      'GET /api/clinics?city=Kandy': { status: 200, body: { clinics: [], total: 0, facets } },
      'GET /api/clinics?city=Kandy&emergency=true': {
        status: 200,
        body: { clinics: [], total: 0, facets },
      },
    });
    const { router } = renderRoute('/clinics');

    await screen.findByRole('option', { name: 'Kandy' }); // filter options arrive with the results
    await userEvent.selectOptions(screen.getByLabelText('City'), 'Kandy');
    await userEvent.click(screen.getByLabelText(/Emergency care/));

    await waitFor(() => expect(router.state.location.search).toBe('?city=Kandy&emergency=true'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/clinics?city=Kandy&emergency=true',
      expect.anything(),
    );
    expect(await screen.findByText(/No clinics match these filters/)).toBeInTheDocument();
  });
});

describe('clinic page', () => {
  it('shows contact details, hours, verified vets and reviews', async () => {
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics/green-paws': { status: 200, body: { clinic: detail } },
    });
    renderRoute('/clinics/green-paws');

    expect(
      await screen.findByRole('heading', { name: summary.name, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Get directions/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=6.87%2C79.89',
    );
    // Without an API key the map is Google's keyless embed of the clinic's position.
    expect(screen.getByTitle(/Map showing/)).toHaveAttribute(
      'src',
      'https://maps.google.com/maps?q=6.87%2C79.89&z=15&output=embed',
    );
    // On a Sunday the row is announced as "Sunday (today)".
    expect(screen.getByRole('rowheader', { name: /^Sunday/ }).nextSibling).toHaveTextContent(
      'Closed',
    );
    expect(screen.getByText('Dr. Ruwan Senanayake')).toBeInTheDocument();
    expect(screen.getByText('Always remembers our pets.')).toBeInTheDocument();
    // Visitors are invited to sign in rather than shown a form.
    const reviews = within(screen.getByRole('region', { name: 'Reviews' }));
    expect(reviews.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Write a review' })).not.toBeInTheDocument();
  });

  it('shows the clinic photo when the clinic has shared one', async () => {
    const photo = '/clinic-photos/green-paws.webp';
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics/green-paws': {
        status: 200,
        body: { clinic: { ...detail, imageUrl: photo } },
      },
    });
    renderRoute('/clinics/green-paws');

    const image = await screen.findByRole('img', { name: `Photo of ${detail.name}` });
    expect(image).toHaveAttribute('src', photo);
  });

  it('lets a signed-in owner post a review', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': { status: 200, body: { user: demoOwner } },
      'GET /api/clinics/green-paws': { status: 200, body: { clinic: detail } },
      'PUT /api/clinics/green-paws/reviews/mine': {
        status: 200,
        body: { review: { id: 'r9', rating: 4, title: null, comment: 'Friendly and quick.' } },
      },
    });
    renderRoute('/clinics/green-paws');

    await userEvent.click(await screen.findByRole('button', { name: 'Post review' }));
    expect(await screen.findByText('Please choose a star rating')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: '4 stars, Very good' }));
    await userEvent.type(screen.getByLabelText('Your review'), 'Friendly and quick.');
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
      expect(JSON.parse(call![1]!.body as string)).toEqual({
        rating: 4,
        comment: 'Friendly and quick.',
      });
    });
  });

  it('explains why veterinarians cannot review', async () => {
    mockApi({
      'GET /api/auth/session': { status: 200, body: { user: { ...demoOwner, role: 'VET' } } },
      'GET /api/clinics/green-paws': { status: 200, body: { clinic: detail } },
    });
    renderRoute('/clinics/green-paws');

    expect(await screen.findByText(/written by pet owners and rescuers/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Post review' })).not.toBeInTheDocument();
  });
});

describe('clinic map and near me', () => {
  const located = (id: string, name: string, lat: number, lng: number) => ({
    ...summary,
    id,
    slug: id,
    name,
    latitude: lat,
    longitude: lng,
  });
  const kandy = located('k', 'Hillside Pet Care Centre', 7.29, 80.63);
  const colombo = located('c', 'Harbourview Animal Hospital', 6.93, 79.84);

  /** A phone that reports the given position as soon as location is asked for. */
  const phoneAt = (latitude: number, longitude: number, accuracy = 12) => {
    const watch = { move: (() => {}) as PositionCallback, clearWatch: vi.fn() };
    const at = (lat: number, lng: number, acc = accuracy) =>
      ({ coords: { latitude: lat, longitude: lng, accuracy: acc } }) as GeolocationPosition;
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        watchPosition: (ok: PositionCallback) => {
          watch.move = ok;
          ok(at(latitude, longitude));
          return 7;
        },
        clearWatch: watch.clearWatch,
      },
    });
    // `move` is looked up when called: the page only hands it over once it starts watching.
    return { move: (to: GeolocationPosition) => watch.move(to), clearWatch: watch.clearWatch, at };
  };
  const bothClinics = () =>
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics': { status: 200, body: { clinics: [kandy, colombo], total: 2, facets } },
    });

  it('finds the user and the nearest clinic as soon as the page opens', async () => {
    bothClinics();
    phoneAt(6.9, 79.85); // in Colombo, 3.5 km from Harbourview and about 90 km from Kandy
    renderRoute('/clinics');

    // Nothing to press: the nearest clinic, the live note and both maps appear by themselves.
    const nearest = await screen.findByRole('region', { name: /Nearest to you/ });
    expect(
      within(nearest).getByRole('link', { name: 'Harbourview Animal Hospital' }),
    ).toBeVisible();
    expect(within(nearest).getByText('3.5 km away')).toBeInTheDocument();
    expect(within(nearest).getByRole('link', { name: /Call/ })).toHaveAttribute(
      'href',
      `tel:${colombo.phone}`,
    );
    expect(screen.getByText(/accurate to about 12 m/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Live location on' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // One map: the user and the vet clinics around them (checked in LiveMap.test.tsx).
    expect(
      screen.getByRole('heading', { name: 'You and the vet clinics around you' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('live-map')).toHaveTextContent('6.9,79.85');
  });

  it('lists only the clinics inside the chosen radius, nearest first', async () => {
    bothClinics();
    phoneAt(6.9, 79.85);
    renderRoute('/clinics');

    // 10 km by default: Kandy is far outside it.
    expect(await screen.findByText('1 VetNexa clinic within 10 km, nearest first')).toBeVisible();
    expect(screen.getByTestId('live-map')).toHaveTextContent('Harbourview Animal Hospital');
    expect(screen.getByTestId('live-map')).not.toHaveTextContent('Hillside');

    // Nothing within 2 km: say so, name the nearest one, and offer every distance.
    await userEvent.click(screen.getByRole('button', { name: '2 km' }));
    expect(screen.getByText(/No VetNexa clinic is within 2 km of you/)).toHaveTextContent(
      'The nearest is Harbourview Animal Hospital, 3.5 km away',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show all distances' }));
    expect(screen.getByText('2 VetNexa clinics found, nearest first')).toBeVisible();
    const names = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(names.lastIndexOf('Harbourview Animal Hospital')).toBeLessThan(
      names.indexOf('Hillside Pet Care Centre'),
    );

    // With the position known, the Google map shows the route from the person to the clinic.
    await userEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(screen.getByTitle(/Map of veterinary clinics/).getAttribute('src')).toContain(
      'daddr=6.9300,79.8400',
    );
    await userEvent.click(screen.getAllByRole('button', { name: 'Show on map' })[1]!);
    expect(screen.getByTitle(/Map of veterinary clinics/).getAttribute('src')).toContain(
      'daddr=7.2900,80.6300',
    );
    expect(screen.getAllByRole('link', { name: /Directions/ })[0]).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps/dir/'),
    );
  });

  it('keeps the nearest clinic up to date while the user moves, until they turn it off', async () => {
    bothClinics();
    const phone = phoneAt(6.9, 79.85, 15); // in Colombo
    renderRoute('/clinics');

    const nearestName = () =>
      within(screen.getByRole('region', { name: /Nearest to you/ })).getByRole('link', {
        name: /Hospital|Centre/,
      }).textContent;
    expect(await screen.findByText(/Live location on\./)).toBeInTheDocument();
    expect(nearestName()).toBe('Harbourview Animal Hospital');

    // A few metres of GPS wobble changes nothing; driving to Kandy changes the nearest clinic.
    act(() => phone.move(phone.at(6.90005, 79.85005)));
    expect(nearestName()).toBe('Harbourview Animal Hospital');
    act(() => phone.move(phone.at(7.28, 80.62)));
    expect(nearestName()).toBe('Hillside Pet Care Centre');
    expect(screen.getByTestId('live-map')).toHaveTextContent('7.28,80.62');

    await userEvent.click(screen.getByRole('button', { name: 'Live location on' }));
    expect(phone.clearWatch).toHaveBeenCalledWith(7);
    expect(screen.getByRole('button', { name: 'Near me' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.queryByText(/Live location on\./)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Nearest to you/ })).not.toBeInTheDocument();
  });

  it('offers the nearest open clinic when the nearest one is closed', async () => {
    const closedNear = { ...colombo, isOpenNow: false, isOpen24Hours: false };
    const openFar = { ...located('n', 'Night Owl Vets', 6.95, 79.86), isOpenNow: true };
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics': {
        status: 200,
        body: { clinics: [openFar, closedNear], total: 2, facets },
      },
    });
    phoneAt(6.9, 79.85);
    renderRoute('/clinics');

    const nearest = await screen.findByRole('region', { name: /Nearest to you/ });
    expect(within(nearest).getByText('Closed now')).toBeInTheDocument();
    expect(within(nearest).getByText(/Open now:/).parentElement).toHaveTextContent(
      'Open now: Night Owl Vets, 5.7 km away',
    );
  });

  it('estimates the town only when asked, on a computer without GPS, and labels it approximate', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics': { status: 200, body: { clinics: [kandy, colombo], total: 2, facets } },
      'GET https://ipwho.is/': {
        status: 200,
        body: {
          success: true,
          country_code: 'LK',
          city: 'Colombo',
          latitude: 6.93,
          longitude: 79.85,
        },
      },
    });
    // The computer cannot find itself.
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        watchPosition: (_ok: PositionCallback, fail: PositionErrorCallback) => {
          fail({ code: 2, PERMISSION_DENIED: 1 } as GeolocationPositionError);
          return 4;
        },
        clearWatch: vi.fn(),
      },
    });
    renderRoute('/clinics');

    // The town estimate is offered, never fetched by itself.
    const approximate = await screen.findByRole('button', { name: /Use my approximate area/ });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('ipwho'))).toBe(false);
    expect(screen.getByRole('button', { name: /Set it on the map/ })).toBeInTheDocument();
    await userEvent.click(approximate);

    expect(
      await screen.findByText(/Showing clinics near Colombo \(approximate area\)\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/estimated from your internet connection/)).toBeInTheDocument();
    const nearest = screen.getByRole('region', { name: /Nearest to you/ });
    expect(
      within(nearest).getByRole('link', { name: 'Harbourview Animal Hospital' }),
    ).toBeVisible();
    expect(screen.getByTestId('live-map')).toHaveTextContent('6.93,79.85');
    // Typing a place is offered, not required.
    expect(screen.queryByLabelText(/Choose your location/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Choose your place/ })).toBeInTheDocument();
  });

  it('lets a pet owner set their spot on the map and sorts clinics from it', async () => {
    resetAddressLookup();
    mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics': { status: 200, body: { clinics: [kandy, colombo], total: 2, facets } },
      'GET https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=lk&limit=5&q=Mattakkuliya':
        {
          status: 200,
          body: [
            { display_name: 'Mattakkuliya, Colombo, Sri Lanka', lat: '6.9737', lon: '79.8706' },
          ],
        },
      'GET https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=6.973700&lon=79.870600':
        { status: 200, body: { display_name: 'Mattakkuliya Road, Colombo 15, Sri Lanka' } },
    });
    // A laptop without GPS. The real navigator stays (the map library reads it when it loads).
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (_ok: PositionCallback, fail: PositionErrorCallback) => {
          fail({ code: 2, PERMISSION_DENIED: 1, TIMEOUT: 3 } as GeolocationPositionError);
          return 3;
        },
        clearWatch: vi.fn(),
      },
    });
    onTestFinished(() => {
      // @ts-expect-error: jsdom has no geolocation of its own.
      delete navigator.geolocation;
    });
    renderRoute('/clinics');

    await userEvent.click(await screen.findByRole('button', { name: /Set it on the map/ }));
    await userEvent.click(screen.getByRole('button', { name: /Search a place/ }));
    await userEvent.type(screen.getByLabelText(/Choose your location/), 'Mattakkuliya');
    await userEvent.click(screen.getByRole('button', { name: 'Find place' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Mattakkuliya, Colombo' }));
    await confirmWhenReady(screen.getByRole('button', { name: /Show clinics near this spot/ }));

    expect(await screen.findByText(/Nearest address: Mattakkuliya Road, Colombo 15/)).toBeVisible();
    const nearest = screen.getByRole('region', { name: /Nearest to you/ });
    expect(
      within(nearest).getByRole('link', { name: 'Harbourview Animal Hospital' }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText(/the place you chose/)).toHaveTextContent(
      'Showing clinics near Mattakkuliya Road, Colombo 15',
    );
  });

  it('lets people on a computer choose their location when the device cannot give one', async () => {
    const fetchMock = mockApi({
      'GET /api/auth/session': signedOut,
      'GET /api/clinics': { status: 200, body: { clinics: [kandy, colombo], total: 2, facets } },
      'GET https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=lk&limit=5&q=Mattakkuliya':
        {
          status: 200,
          body: [
            {
              display_name: 'Mattakkuliya, Colombo, Western Province, Sri Lanka',
              lat: '6.9737',
              lon: '79.8706',
            },
          ],
        },
    });
    // A laptop without GPS: the browser gives up.
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        watchPosition: (_ok: PositionCallback, fail: PositionErrorCallback) => {
          fail({ code: 3, PERMISSION_DENIED: 1, TIMEOUT: 3 } as GeolocationPositionError);
          return 3;
        },
        clearWatch: vi.fn(),
      },
    });
    renderRoute('/clinics');

    await userEvent.type(await screen.findByLabelText(/Choose your location/), 'Mattakkuliya');
    await userEvent.click(screen.getByRole('button', { name: 'Find place' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Mattakkuliya, Colombo, Western Province' }),
    );

    expect(screen.getByText(/the place you chose/)).toHaveTextContent(
      'Showing clinics near Mattakkuliya, Colombo, Western Province',
    );
    const nearest = screen.getByRole('region', { name: /Nearest to you/ });
    expect(
      within(nearest).getByRole('link', { name: 'Harbourview Animal Hospital' }),
    ).toBeVisible();
    expect(screen.getByTestId('live-map')).toHaveTextContent('6.9737,79.8706');
    // Only the typed words went to the place search, never a position.
    const placeSearch = fetchMock.mock.calls.find(([url]) => String(url).includes('nominatim'));
    expect(String(placeSearch?.[0])).toMatch(/q=Mattakkuliya$/);
    expect(screen.getByRole('button', { name: /Try my exact location/ })).toBeInTheDocument();
  });

  it('says what to do when the location takes long, and asks again from a tap', async () => {
    bothClinics();
    const watchPosition = vi.fn(() => 5); // the browser never answers
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: { watchPosition, getCurrentPosition, clearWatch: vi.fn() },
    });
    renderRoute('/clinics');

    expect(
      await screen.findByText(/Still waiting for your location/, {}, { timeout: 6000 }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use my live location' }));
    expect(watchPosition).toHaveBeenCalledTimes(2);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  }, 10_000);

  it('explains that live location needs a secure link when opened over http', async () => {
    bothClinics();
    vi.stubGlobal('isSecureContext', false);
    const watchPosition = vi.fn();
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: { watchPosition, clearWatch: vi.fn() },
    });
    renderRoute('/clinics');

    expect(await screen.findByText(/Live location needs a secure link/)).toBeInTheDocument();
    expect(watchPosition).not.toHaveBeenCalled();
  });

  it('points to the Google map, not a far-away clinic, where VetNexa lists none nearby', async () => {
    bothClinics();
    phoneAt(6.0329, 80.2168); // Galle: Harbourview is about 100 km away
    renderRoute('/clinics');

    expect(
      await screen.findByRole('heading', {
        name: 'See the vet clinics around you on the map below',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Nearest to you/ })).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Open nearby clinics in Google Maps/ }),
    ).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/veterinary%20clinic/@6.0329,80.2168,14z',
    );
  });

  it('warns when the location is only a rough estimate', async () => {
    bothClinics();
    phoneAt(6.9, 79.85, 2400); // Wi-Fi or mobile-network estimate, not GPS
    renderRoute('/clinics');
    expect(
      await screen.findByText(/Your location is only approximate \(about 2.4 km\)/),
    ).toBeInTheDocument();
  });

  it('explains how to turn location on when it is blocked, without asking again', async () => {
    bothClinics();
    const watchPosition = vi.fn();
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: { watchPosition, clearWatch: vi.fn() },
      permissions: { query: () => Promise.resolve({ state: 'denied' }) },
    });
    renderRoute('/clinics');

    expect(await screen.findByText(/Location is blocked for VetNexa/)).toBeInTheDocument();
    expect(watchPosition).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: /Nearest to you/ })).not.toBeInTheDocument();
  });
});
